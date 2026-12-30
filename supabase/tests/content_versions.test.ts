import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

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
    CREATE TABLE wiki_entities(id uuid PRIMARY KEY, name text, content jsonb, mcp_revision int DEFAULT 1, updated_at timestamptz DEFAULT now());
    CREATE TABLE campaign_characters(id uuid PRIMARY KEY, name text, rules_snapshot jsonb, hit_points int, coins_gp int, updated_at timestamptz DEFAULT now());
    INSERT INTO wiki_entities(id, name, content) VALUES ('${wiki}', 'Torre', '{"body":"a"}');
    INSERT INTO campaign_characters(id, name, rules_snapshot) VALUES ('${character}', 'PG', '{"temp_hp":0}');
  `);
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
