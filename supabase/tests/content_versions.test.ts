import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyMobileCharacterOperation, type MobileCharacterOperation } from "../../mobile/src/lib/character-state";

const admin = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const wiki = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const character = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

type Version = Record<string, any>;

async function setup() {
  const db = new PGlite();
  // Default privileges mirror Supabase, so the migration's REVOKEs are really tested.
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid
    $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$
      SELECT jsonb_build_object('role', current_setting('role'))
    $$;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
    CREATE TABLE profiles(id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE, role text, first_name text, last_name text, nickname text, display_name text);
    CREATE TABLE campaigns(id uuid PRIMARY KEY, name text, gm_id uuid);
    CREATE TABLE sessions(id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns ON DELETE CASCADE, dm_id uuid);
    CREATE TABLE campaign_parties(id uuid PRIMARY KEY, campaign_id uuid, name text, color text, description text);
    CREATE TABLE campaign_members(id uuid DEFAULT gen_random_uuid(), campaign_id uuid, player_id uuid, party_id uuid, xp_earned int);
    CREATE TABLE mcp_write_audit(id bigint, campaign_id uuid, entity_id uuid, actor_id uuid, action text, revision int, created_at timestamptz);
    CREATE TABLE wiki_entities(id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns ON DELETE CASCADE, name text, content jsonb, visibility text, mcp_revision int DEFAULT 1, updated_at timestamptz DEFAULT now());
    CREATE TABLE campaign_characters(id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns ON DELETE CASCADE, name text,
      assigned_to uuid REFERENCES profiles ON DELETE SET NULL, current_xp int, level int, character_class text, class_subclass text,
      race_slug text, subclass_slug text, background_slug text, background text, image_url text, sheet_file_path text,
      template_id uuid, rules_snapshot jsonb, hit_points int, coins_gp int, updated_at timestamptz DEFAULT now());
    CREATE TABLE maps(id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns ON DELETE CASCADE, name text,
      wiki_entity_id uuid REFERENCES wiki_entities ON DELETE SET NULL);
    CREATE TABLE map_pins(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), map_id uuid REFERENCES maps ON DELETE CASCADE,
      link_entity_id uuid REFERENCES wiki_entities ON DELETE SET NULL, label text);
    CREATE TABLE wiki_relationships(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid REFERENCES campaigns ON DELETE CASCADE,
      source_id uuid REFERENCES wiki_entities ON DELETE CASCADE, target_id uuid REFERENCES wiki_entities ON DELETE CASCADE,
      target_map_id uuid, label text, relation_kind text);
    -- As in production, entity_id has no foreign key.
    CREATE TABLE entity_permissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid REFERENCES campaigns ON DELETE CASCADE,
      user_id uuid REFERENCES profiles ON DELETE CASCADE, entity_type text, entity_id uuid);
    CREATE TABLE explorations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), player_id uuid REFERENCES profiles ON DELETE CASCADE,
      entity_id uuid REFERENCES wiki_entities ON DELETE CASCADE);
    CREATE TABLE mission_encounter_monsters(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wiki_entity_id uuid REFERENCES wiki_entities ON DELETE CASCADE);
    CREATE TABLE gazette_event_entities(event_id uuid, wiki_entity_id uuid REFERENCES wiki_entities ON DELETE CASCADE,
      relationship text, created_by_gazette boolean, metadata jsonb, PRIMARY KEY (event_id, wiki_entity_id));
    CREATE TABLE eldaria_mcp_grants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES profiles ON DELETE CASCADE,
      draft_id uuid REFERENCES wiki_entities ON DELETE CASCADE);
    CREATE TABLE eldaria_mcp_summaries(entity_id uuid PRIMARY KEY REFERENCES wiki_entities ON DELETE CASCADE,
      author_id uuid REFERENCES profiles ON DELETE SET NULL);
    CREATE TABLE regia_extras(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid REFERENCES campaigns ON DELETE CASCADE,
      venue_id uuid REFERENCES wiki_entities ON DELETE SET NULL, promoted_id uuid REFERENCES wiki_entities ON DELETE SET NULL, notes text);
    CREATE TABLE torneo_team_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), character_id uuid REFERENCES campaign_characters ON DELETE CASCADE);
    CREATE TABLE torneo2_team_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), character_id uuid REFERENCES campaign_characters ON DELETE CASCADE);
    CREATE TABLE torneo2_match_participants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), character_id uuid REFERENCES campaign_characters ON DELETE CASCADE);
    CREATE TABLE session_hour_awards(session_id uuid REFERENCES sessions ON DELETE CASCADE, character_id uuid REFERENCES campaign_characters ON DELETE CASCADE, PRIMARY KEY (session_id, character_id));
    CREATE TABLE tavern_score_events(id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, character_id uuid REFERENCES campaign_characters ON DELETE CASCADE,
      player_id uuid REFERENCES profiles ON DELETE CASCADE);
    CREATE TABLE session_live_characters(character_id uuid PRIMARY KEY REFERENCES campaign_characters ON DELETE CASCADE);
    CREATE TABLE session_xp_awards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), player_id uuid REFERENCES profiles ON DELETE CASCADE,
      character_id uuid REFERENCES campaign_characters ON DELETE SET NULL);
    CREATE TABLE torneo_matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), winner_character_id uuid REFERENCES campaign_characters ON DELETE SET NULL, notes text);
    CREATE TABLE torneo2_matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), winner_character_id uuid REFERENCES campaign_characters ON DELETE SET NULL, notes text);
    INSERT INTO wiki_entities(id, name, content) VALUES ('${wiki}', 'Torre', '{"body":"a"}');
    INSERT INTO campaign_characters(id, name, rules_snapshot) VALUES ('${character}', 'PG', '{"temp_hp":0}');
  `);
  await db.exec(await readFile("supabase/migrations/20261226183400_admin_operations.sql", "utf8"));
  await db.exec(await readFile("supabase/migrations/20261230120000_content_versions.sql", "utf8"));
  return db;
}

async function versions(db: PGlite) {
  return (await db.query<Version>("SELECT * FROM content_versions ORDER BY id")).rows;
}

const edit = (body: string) => `UPDATE wiki_entities SET content = '{"body":"${body}"}'`;

test("an update keeps the previous row, play state alone creates nothing", async () => {
  const db = await setup();
  try {
    await db.exec("UPDATE wiki_entities SET name = name, mcp_revision = 2, updated_at = now() + interval '1 minute'");
    assert.equal((await versions(db)).length, 0);

    await db.exec(edit("b"));
    let rows = await versions(db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].table_name, "wiki_entities");
    assert.equal(rows[0].row_id, wiki);
    assert.equal(rows[0].operation, "update");
    assert.equal(rows[0].new_row, null);
    assert.deepEqual(rows[0].old_row.content, { body: "a" });
    assert.deepEqual(Object.keys(rows[0].changed), ["content"]);
    const checks = await db.query<Version>(`SELECT
      v.expires_at = v.created_at + interval '90 days' AS expiry,
      v.changed->>'content' = md5(to_jsonb(w)->>'content') AS hash
      FROM content_versions v, wiki_entities w`);
    assert.deepEqual(checks.rows, [{ expiry: true, hash: true }]);

    await db.exec(`
      UPDATE campaign_characters SET hit_points = 3, coins_gp = 9;
      UPDATE campaign_characters SET rules_snapshot = jsonb_set(rules_snapshot, '{usedSpellSlots}', '{"1":1}');
      UPDATE campaign_characters SET rules_snapshot = rules_snapshot || '{"temp_hp":4,"death_saves":{"success":1}}';
      UPDATE campaign_characters SET rules_snapshot = NULL;
      UPDATE campaign_characters SET rules_snapshot = '{"temp_hp":1}';
    `);
    assert.equal((await versions(db)).length, 1);

    await db.exec(`UPDATE campaign_characters SET rules_snapshot = jsonb_set(rules_snapshot, '{character_sheet}', '{"hpMax":9}')`);
    rows = await versions(db);
    assert.equal(rows.length, 2);
    assert.equal(rows[1].table_name, "campaign_characters");
    assert.deepEqual(Object.keys(rows[1].changed), ["rules_snapshot"]);
    // The fingerprint ignores play keys, so later play does not look like a conflict.
    const hash = await db.query<Version>(`SELECT md5(('{"character_sheet":{"hpMax":9}}'::jsonb)::text) AS h`);
    assert.equal(rows[1].changed.rules_snapshot, hash.rows[0].h);
    assert.deepEqual(rows[1].old_row.rules_snapshot, { temp_hp: 1 });
  } finally {
    await db.close();
  }
});

test("close saves by the same author merge, other authors and deletes do not", async () => {
  const db = await setup();
  try {
    await db.exec(`SET test.uid = '${admin}'; ${edit("b")};`);
    // Separate calls: separate transactions.
    await db.exec(`UPDATE wiki_entities SET name = 'Faro', content = '{"body":"c"}'`);
    let rows = await versions(db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].actor_id, admin);
    assert.deepEqual(rows[0].old_row.content, { body: "a" });
    assert.equal(rows[0].old_row.name, "Torre");
    assert.deepEqual(Object.keys(rows[0].changed).sort(), ["content", "name"]);
    assert.equal(rows[0].request_keys.length, 2);
    assert.ok(rows[0].last_at > rows[0].created_at);
    // A later save keeps earlier fields and replaces the fingerprint of repeated ones.
    await db.exec(edit("d"));
    const merged = await db.query<Version>(`SELECT v.changed = jsonb_build_object(
        'name', md5(to_jsonb(w.name)::text), 'content', md5(w.content::text)) AS ok
      FROM content_versions v, wiki_entities w`);
    assert.deepEqual(merged.rows, [{ ok: true }]);

    // Writes of one request share one key.
    await db.exec(`SET request.headers = '{"x-bd-request":"req-1"}'; ${edit("e")}; ${edit("f")};`);
    rows = await versions(db);
    assert.equal(rows[0].request_keys.filter((key: string) => key === "req-1").length, 1);

    // Another author breaks the chain: A, B, A.
    await db.exec(`RESET request.headers; SET test.uid = '${other}'; ${edit("g")};
      SET test.uid = '${admin}'; ${edit("h")};`);
    rows = await versions(db);
    assert.deepEqual(rows.map((row) => row.actor_id), [admin, other, admin]);

    // Outside the window, measured from the first save.
    await db.exec(`UPDATE content_versions SET created_at = created_at - interval '11 minutes'; ${edit("i")};`);
    assert.equal((await versions(db)).length, 4);

    await db.exec("DELETE FROM wiki_entities");
    rows = await versions(db);
    assert.equal(rows.length, 5);
    assert.equal(rows[4].operation, "delete");
    assert.deepEqual(rows[4].changed, {});
    assert.equal(rows[4].old_row.name, "Faro");
    assert.deepEqual(rows[4].old_row.content, { body: "i" });
  } finally {
    await db.close();
  }
});

test("a delete right after an update is a separate version", async () => {
  const db = await setup();
  try {
    await db.exec(`SET test.uid = '${admin}'; ${edit("b")}; DELETE FROM wiki_entities;`);
    const rows = await versions(db);
    assert.deepEqual(rows.map((row) => row.operation), ["update", "delete"]);
    assert.deepEqual(rows[1].old_row.content, { body: "b" });
    assert.equal(rows[1].old_row.id, wiki);
  } finally {
    await db.close();
  }
});

test("only a service request may name the actor", async () => {
  const db = await setup();
  try {
    await db.exec(`SET request.headers = '{"x-bd-actor":"${other}"}'; SET ROLE authenticated; ${edit("b")};
      SET ROLE service_role; ${edit("c")};`);
    assert.deepEqual((await versions(db)).map((row) => row.actor_id), [null, other]);
  } finally {
    await db.close();
  }
});

test("versions are unreadable and unwritable outside the server, rollback leaves none", async () => {
  const db = await setup();
  try {
    await db.transaction(async (tx) => {
      await tx.exec(edit("x"));
      await tx.rollback();
    });
    assert.equal((await versions(db)).length, 0);

    // No user and no headers (cron, scripts, SQL): saved, anonymous, never merged.
    await db.exec(`${edit("b")}; ${edit("c")};`);
    const rows = await versions(db);
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.actor_id === null && /^tx:\d+$/.test(row.request_keys[0])));

    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      await assert.rejects(db.query("SELECT * FROM content_versions"), /permission denied/);
      await assert.rejects(db.query("DELETE FROM content_versions"), /permission denied/);
    }
    await db.exec("SET ROLE service_role");
    assert.equal((await versions(db)).length, 2);
    await assert.rejects(db.query("DELETE FROM content_versions"), /permission denied/);
    await assert.rejects(db.query("UPDATE content_versions SET old_row = NULL"), /permission denied/);
    await assert.rejects(
      db.query("INSERT INTO content_versions(table_name,row_id,operation,expires_at) VALUES ('x','y','update',now())"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

test("a failed capture fails the change", async () => {
  const db = await setup();
  try {
    await db.exec("ALTER TABLE content_versions ADD CONSTRAINT broken CHECK (false)");
    await assert.rejects(db.query(edit("b")), /broken/);
    await assert.rejects(db.query("DELETE FROM campaign_characters"), /broken/);
    const kept = await db.query("SELECT content FROM wiki_entities");
    assert.deepEqual(kept.rows, [{ content: { body: "a" } }]);
  } finally {
    await db.close();
  }
});

const campaign = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

// Everything that points at the Wiki entry and the character of the fixture.
const links = `
  INSERT INTO auth.users VALUES ('${admin}', 'admin@example.test'), ('${other}', 'player@example.test');
  INSERT INTO profiles(id, role) VALUES ('${admin}', 'admin'), ('${other}', 'player');
  INSERT INTO campaigns VALUES ('${campaign}', 'Campagna', '${admin}');
  UPDATE wiki_entities SET campaign_id = '${campaign}';
  UPDATE campaign_characters SET campaign_id = '${campaign}', assigned_to = '${other}';
  INSERT INTO sessions VALUES (gen_random_uuid(), '${campaign}', '${admin}');
  INSERT INTO maps VALUES (gen_random_uuid(), '${campaign}', 'Mappa', '${wiki}');
  INSERT INTO map_pins(map_id, link_entity_id) SELECT id, '${wiki}' FROM maps;
  INSERT INTO wiki_entities(id, campaign_id, name) VALUES (gen_random_uuid(), '${campaign}', 'Faro');
  INSERT INTO wiki_relationships(campaign_id, source_id, target_id)
    SELECT '${campaign}', '${wiki}', id FROM wiki_entities WHERE name = 'Faro';
  INSERT INTO entity_permissions(campaign_id, user_id, entity_type, entity_id) VALUES ('${campaign}', '${other}', 'wiki', '${wiki}');
  INSERT INTO explorations(player_id, entity_id) VALUES ('${other}', '${wiki}');
  INSERT INTO mission_encounter_monsters(wiki_entity_id) VALUES ('${wiki}');
  INSERT INTO gazette_event_entities VALUES (gen_random_uuid(), '${wiki}', 'subject', true, '{}');
  INSERT INTO eldaria_mcp_grants(user_id, draft_id) VALUES ('${other}', '${wiki}');
  INSERT INTO eldaria_mcp_summaries VALUES ('${wiki}', '${admin}');
  INSERT INTO regia_extras(campaign_id, venue_id, promoted_id) VALUES ('${campaign}', '${wiki}', '${wiki}');
  INSERT INTO torneo_team_members(character_id) VALUES ('${character}');
  INSERT INTO torneo2_team_members(character_id) VALUES ('${character}');
  INSERT INTO torneo2_match_participants(character_id) VALUES ('${character}');
  INSERT INTO session_hour_awards SELECT id, '${character}' FROM sessions;
  INSERT INTO tavern_score_events(character_id, player_id) VALUES ('${character}', '${other}');
  INSERT INTO session_live_characters VALUES ('${character}');
  INSERT INTO session_xp_awards(player_id, character_id) VALUES ('${other}', '${character}');
  INSERT INTO torneo_matches(winner_character_id) VALUES ('${character}');
  INSERT INTO torneo2_matches(winner_character_id) VALUES ('${character}');
`;

async function removed(db: PGlite) {
  return (await versions(db)).filter((row) => row.operation !== "insert");
}

const tables = (rows: Version[]) => [...new Set(rows.map((row) => row.table_name))].sort();

test("deleting a Wiki entry keeps every cascaded and unlinked row", async () => {
  const db = await setup();
  try {
    await db.exec(links);
    // Rows that open access or add a link are recorded with their new value.
    const inserted = (await versions(db)).filter((row) => row.operation === "insert");
    assert.deepEqual(tables(inserted), ["entity_permissions", "explorations", "wiki_relationships"]);
    assert.ok(inserted.every((row) => row.old_row === null && row.new_row.id === row.row_id));
    await db.exec("DELETE FROM content_versions");
    // Unrelated edits of linked tables are not recorded.
    await db.exec("UPDATE maps SET name = 'x'; UPDATE map_pins SET label = 'x'; UPDATE regia_extras SET notes = 'x'; UPDATE torneo_matches SET notes = 'x'");
    assert.equal((await versions(db)).length, 0);

    // Permissions have no foreign key: they disappear only when removed explicitly.
    await db.exec(`DELETE FROM entity_permissions; DELETE FROM wiki_entities WHERE id = '${wiki}'`);
    const rows = await removed(db);
    assert.deepEqual(tables(rows), ["eldaria_mcp_grants", "eldaria_mcp_summaries", "entity_permissions", "explorations",
      "gazette_event_entities", "map_pins", "maps", "mission_encounter_monsters", "regia_extras", "wiki_entities", "wiki_relationships"]);
    const old = (table: string) => rows.find((row) => row.table_name === table)!.old_row;
    assert.equal(old("map_pins").link_entity_id, wiki);
    assert.equal(old("maps").wiki_entity_id, wiki);
    assert.equal(old("gazette_event_entities").wiki_entity_id, wiki);
    assert.ok(rows.some((row) => row.table_name === "regia_extras" && row.old_row.venue_id === wiki));
  } finally {
    await db.close();
  }
});

test("deleting a character keeps its cascaded and unlinked rows", async () => {
  const db = await setup();
  try {
    await db.exec(`${links}; DELETE FROM content_versions; DELETE FROM campaign_characters;`);
    const rows = await removed(db);
    assert.deepEqual(tables(rows), ["campaign_characters", "session_hour_awards", "session_live_characters",
      "session_xp_awards", "tavern_score_events", "torneo2_match_participants", "torneo2_matches",
      "torneo2_team_members", "torneo_matches", "torneo_team_members"]);
    for (const table of ["session_xp_awards", "torneo_matches", "torneo2_matches"]) {
      const row = rows.find((item) => item.table_name === table)!;
      assert.equal(row.operation, "update");
      assert.equal(row.old_row.character_id ?? row.old_row.winner_character_id, character);
    }
  } finally {
    await db.close();
  }
});

test("unlinks never merge: each keeps the link it removed", async () => {
  const db = await setup();
  try {
    const next = "dddddddd-0000-4000-8000-000000000002";
    await db.exec(`${links}; DELETE FROM content_versions; SET test.uid = '${admin}';
      INSERT INTO wiki_entities(id, name) VALUES ('${next}', 'Ponte');
      UPDATE map_pins SET link_entity_id = NULL;
      UPDATE map_pins SET link_entity_id = '${next}';
      UPDATE map_pins SET link_entity_id = NULL;`);
    const rows = (await versions(db)).filter((row) => row.table_name === "map_pins");
    assert.deepEqual(rows.map((row) => row.old_row.link_entity_id), [wiki, next]);
  } finally {
    await db.close();
  }
});

test("deleting a whole campaign still succeeds", async () => {
  const db = await setup();
  try {
    await db.exec(`${links}; DELETE FROM campaigns;`);
    assert.equal((await db.query("SELECT id FROM wiki_entities")).rows.length, 0);
    assert.equal((await db.query("SELECT id FROM campaign_characters")).rows.length, 0);
    const kept = await removed(db);
    assert.ok(tables(kept).includes("wiki_entities") && tables(kept).includes("campaign_characters"));
  } finally {
    await db.close();
  }
});

test("a sheet edit appears in the log and shares the request key with its version", async () => {
  const db = await setup();
  try {
    await db.exec(`SET request.headers = '{"x-bd-request":"req-1"}';
      UPDATE campaign_characters SET rules_snapshot = jsonb_set(rules_snapshot, '{character_sheet}', '{"hpMax":9}')`);
    const events = (await db.query<Version>("SELECT * FROM admin_operation_events")).rows;
    assert.equal(events.length, 1);
    assert.equal(events[0].category, "character");
    assert.equal(events[0].action, "update");
    assert.deepEqual(events[0].fields, ["rules_snapshot"]);
    assert.deepEqual(events[0].previous_values, {});
    assert.deepEqual(events[0].new_values, {});
    assert.equal(events[0].request_key, "req-1");
    assert.equal((await versions(db))[0].request_keys[0], "req-1");

    // Play state never reaches the log.
    await db.exec(`
      UPDATE campaign_characters SET rules_snapshot = jsonb_set(rules_snapshot, '{usedSpellSlots}', '{"1":1}');
      UPDATE campaign_characters SET rules_snapshot = rules_snapshot || '{"temp_hp":4,"death_saves":{"success":1}}';
      UPDATE campaign_characters SET hit_points = 2;
    `);
    assert.equal((await db.query("SELECT id FROM admin_operation_events")).rows.length, 1);

    await db.exec("RESET request.headers; UPDATE campaign_characters SET name = 'Altro'");
    const last = await db.query<Version>("SELECT fields, request_key FROM admin_operation_events ORDER BY id DESC LIMIT 1");
    assert.deepEqual(last.rows[0].fields, ["name"]);
    assert.match(last.rows[0].request_key, /^tx:\d+$/);
  } finally {
    await db.close();
  }
});

test("account deletion removes that player's versions and anonymises authorship", async () => {
  const db = await setup();
  try {
    // Only what complete_barber_account_deletion reads or writes.
    await db.exec(`
      CREATE SCHEMA storage;
      CREATE TABLE storage.objects(owner_id text, bucket_id text);
      CREATE TABLE whisper_reports(reporter_id uuid, reported_user_id uuid, reviewed_at timestamptz);
      CREATE TABLE account_deletion_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, status text,
        handled_at timestamptz, updated_at timestamptz, confirmation_email text);
      CREATE TABLE characters(assigned_to uuid);
      CREATE TABLE gm_attachments(uploaded_by uuid);
      CREATE TABLE access_grants(created_by uuid, updated_by uuid);
      CREATE TABLE access_obligation_responses(reopened_by uuid);
      CREATE TABLE ai_budget_ledger_entries(user_id uuid);
      CREATE TABLE ai_budget_ledgers(subscription_holder_user_id uuid);
      ${links}
      INSERT INTO campaign_characters(id, campaign_id, name) VALUES ('dddddddd-0000-4000-8000-000000000001', '${campaign}', 'PNG');
      SET test.uid = '${other}';
      ${edit("b")} WHERE id = '${wiki}';
      SET test.uid = '${admin}';
      UPDATE campaign_characters SET name = 'PG2' WHERE id = '${character}';
      UPDATE campaign_characters SET name = 'PNG2' WHERE name = 'PNG';
      RESET test.uid;
      UPDATE eldaria_mcp_summaries SET author_id = '${other}';
      DELETE FROM eldaria_mcp_summaries;
    `);
    assert.ok((await versions(db)).some((row) => row.actor_id === other));

    await db.exec(`SELECT complete_barber_account_deletion('${other}', '${admin}')`);
    const rows = await versions(db);
    for (const row of rows) {
      for (const data of [row.old_row, row.new_row]) {
        for (const key of ["assigned_to", "player_id", "user_id"]) assert.notEqual(data?.[key], other);
      }
      assert.notEqual(row.actor_id, other);
    }
    // Summaries are kept, without their author.
    const summaries = rows.filter((row) => row.table_name === "eldaria_mcp_summaries");
    assert.deepEqual(summaries.map((row) => row.old_row), [{ entity_id: wiki, author_id: null }]);
    assert.ok(rows.every((row) => row.row_id !== character || row.table_name !== "campaign_characters"));
    // Other content survives, also the Wiki edit that player wrote.
    assert.ok(rows.some((row) => row.table_name === "wiki_entities" && row.row_id === wiki && row.actor_id === null));
    assert.ok(rows.some((row) => row.table_name === "campaign_characters" && row.old_row.name === "PNG"));

    for (const role of ["anon", "authenticated", "service_role"]) {
      await db.exec(`SET ROLE ${role}`);
      await assert.rejects(db.query(`SELECT purge_content_versions_for_user('${admin}')`), /permission denied/);
    }
  } finally {
    await db.close();
  }
});

const playSheet = {
  character_sheet: { hitDie: "d8", hitDiceTotal: 3 },
  hit_dice: { die: "d8", total: 3, current: 3 },
  features: [{ id: "f", name: "Ira", usesMax: 2, usesCurrent: 2 }],
  personality: { traits: "calmo" },
};

async function saveSheet(db: PGlite, snapshot: unknown) {
  await db.query("UPDATE campaign_characters SET rules_snapshot = $1::jsonb", [
    snapshot === null ? null : JSON.stringify(snapshot),
  ]);
}

// Versions and log events created by going from one sheet to another.
async function traces(db: PGlite, from: unknown, to: unknown) {
  await saveSheet(db, from);
  await db.exec("DELETE FROM content_versions; DELETE FROM admin_operation_events");
  await saveSheet(db, to);
  const events = await db.query("SELECT id FROM admin_operation_events");
  return [(await versions(db)).length, events.rows.length];
}

const playChanges: Record<string, Record<string, unknown>> = {
  temp_hp: { temp_hp: 4 },
  death_saves: { death_saves: { successes: 1, failures: 0 } },
  usedSpellSlots: { usedSpellSlots: { "1": 1 } },
  inspiration: { inspiration: true },
  exhaustion: { exhaustion: 2 },
  usedArcanum: { usedArcanum: { "6": true } },
  "hit_dice.current": { hit_dice: { die: "d8", total: 3, current: 1 } },
  "features[].usesCurrent": { features: [{ id: "f", name: "Ira", usesMax: 2, usesCurrent: 0 }] },
};

for (const [key, change] of Object.entries(playChanges)) {
  test(`play state ${key} creates no version and no log event`, async () => {
    const db = await setup();
    try {
      assert.deepEqual(await traces(db, playSheet, { ...playSheet, ...change }), [0, 0]);
    } finally {
      await db.close();
    }
  });
}

test("real sheet changes next to play state are still tracked", async () => {
  const db = await setup();
  try {
    const changes: Record<string, unknown>[] = [
      { hit_dice: { die: "d8", total: 4, current: 3 } },
      { hit_dice: { die: "d10", total: 3, current: 3 } },
      { features: [{ id: "f", name: "Ira", usesMax: 3, usesCurrent: 2 }] },
      { features: [] },
      { personality: { traits: "furioso" } },
      { character_sheet: { hitDie: "d8", hitDiceTotal: 4 } },
    ];
    for (const change of changes) {
      assert.deepEqual(await traces(db, playSheet, { ...playSheet, ...change, inspiration: true }), [1, 1],
        JSON.stringify(change));
    }
  } finally {
    await db.close();
  }
});

test("every play operation of the app on a fresh sheet leaves no trace", async () => {
  const db = await setup();
  try {
    // No hit_dice, features or resources yet: the first use creates them.
    const fresh = {
      character_sheet: {
        version: 1, source: "generator", hitDie: "d8", hitDiceTotal: 3, hpMax: 20, spellSlots: { "1": 2 },
      },
    };
    const operations: MobileCharacterOperation[] = [
      { type: "toggleInspiration" },
      { type: "spendHitDie", count: 1 },
      { type: "shortRest" },
      { type: "shortRestHitDie", hitPoints: 5 },
      { type: "longRest" },
      { type: "exhaustion", level: 1 },
      { type: "spellSlot", level: 1, usedCount: 1 },
      { type: "deathSaves", successes: 1, failures: 0 },
      { type: "hp", hitPoints: 3, tempHp: 2 },
    ];
    for (const operation of operations) {
      const next = applyMobileCharacterOperation(
        { hit_points: 4, rules_snapshot: fresh, coins_gp: 0, coins_sp: 0, coins_cp: 0, level: 3 },
        operation,
      );
      assert.deepEqual(await traces(db, fresh, next.rules_snapshot), [0, 0], operation.type);
    }
  } finally {
    await db.close();
  }
});

test("odd sheet shapes still save", async () => {
  const db = await setup();
  try {
    const shapes: unknown[] = [
      null, 5, "x", true, [], [1, { usesCurrent: 1 }], {},
      { features: null }, { features: 3 }, { features: "x" }, { features: {} },
      { features: [null, 1, "a", [], [{ usesCurrent: 1 }], {}] },
      { hit_dice: null }, { hit_dice: 2 }, { hit_dice: "d8" }, { hit_dice: [] }, { hit_dice: {} },
      { hit_dice: { total: 3 }, character_sheet: 7 }, { hit_dice: { total: 3 }, character_sheet: [] },
      { hit_dice: { total: null, die: null }, character_sheet: null },
    ];
    for (const shape of shapes) {
      await saveSheet(db, shape);
      await saveSheet(db, { name: "x" });
      await saveSheet(db, shape);
    }
    // SQL NULL and JSON null sheets are both handled.
    await saveSheet(db, null);
    await db.exec("UPDATE campaign_characters SET rules_snapshot = 'null'::jsonb");
    await db.exec("UPDATE campaign_characters SET name = 'Altro'");
  } finally {
    await db.close();
  }
});

test("only the server can call the play state filter", async () => {
  const db = await setup();
  try {
    for (const role of ["anon", "authenticated", "service_role"]) {
      await db.exec(`SET ROLE ${role}`);
      await assert.rejects(db.query("SELECT sheet_without_play_state('{}')"), /permission denied/);
    }
  } finally {
    await db.close();
  }
});
