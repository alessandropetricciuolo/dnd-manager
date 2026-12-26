import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const admin = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const player = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const campaign = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const wiki = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const character = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

async function setup() {
  const db = new PGlite();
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
    CREATE TABLE profiles(id uuid PRIMARY KEY, role text, first_name text, last_name text, nickname text, display_name text);
    CREATE TABLE campaigns(id uuid PRIMARY KEY, name text, admin_drafts_enabled boolean, gm_id uuid);
    CREATE TABLE maps(id uuid PRIMARY KEY, name text);
    CREATE TABLE wiki_entities(id uuid PRIMARY KEY, campaign_id uuid, name text, content jsonb, visibility text);
    CREATE TABLE wiki_relationships(id uuid DEFAULT gen_random_uuid(), campaign_id uuid, source_id uuid, target_id uuid, target_map_id uuid, label text, relation_kind text);
    CREATE TABLE entity_permissions(id uuid DEFAULT gen_random_uuid(), campaign_id uuid, entity_id uuid, entity_type text, user_id uuid);
    CREATE TABLE explorations(id uuid DEFAULT gen_random_uuid(), entity_id uuid, player_id uuid);
    CREATE TABLE campaign_parties(id uuid PRIMARY KEY, campaign_id uuid, name text, color text, description text);
    CREATE TABLE campaign_members(id uuid DEFAULT gen_random_uuid(), campaign_id uuid, player_id uuid, party_id uuid, xp_earned int, CONSTRAINT campaign_members_campaign_id_player_id_key UNIQUE (campaign_id, player_id));
    CREATE TABLE campaign_characters(id uuid PRIMARY KEY, campaign_id uuid, name text, assigned_to uuid, current_xp int,
      level int, character_class text, class_subclass text, race_slug text, subclass_slug text, background_slug text,
      background text, image_url text, sheet_file_path text, template_id uuid, hit_points int);
    CREATE FUNCTION public.is_global_admin() RETURNS boolean LANGUAGE sql AS $$ SELECT auth.uid() = '${admin}' $$;
    INSERT INTO profiles VALUES ('${admin}', 'admin', 'Master'), ('${player}', 'player', 'Giocatore');
    INSERT INTO campaigns VALUES ('${campaign}', 'Campagna', true);
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
  `);
  await db.exec(await readFile("supabase/migrations/20260910140000_mcp_admin_only.sql", "utf8"));
  await db.exec(`
    ALTER TABLE mcp_write_audit DROP CONSTRAINT mcp_write_audit_entity_id_fkey;
    GRANT SELECT ON mcp_write_audit TO service_role;
    SET test.uid = '${admin}';
    INSERT INTO wiki_entities(id, campaign_id, name) VALUES ('${wiki}', '${campaign}', 'Torre');
    INSERT INTO mcp_write_audit(campaign_id,entity_id,action,revision)
      VALUES ('${campaign}',gen_random_uuid(),'wiki_entities.update',3);
  `);
  await db.exec(await readFile("supabase/migrations/20261002120000_allow_all_gms_to_close_sessions.sql", "utf8"));
  await db.exec(await readFile("supabase/migrations/20261015185941_fix_character_xp_campaign_id_ambiguity.sql", "utf8"));
  await db.exec(await readFile("supabase/migrations/20261226183400_admin_operations.sql", "utf8"));
  return db;
}

test("Wiki history survives missing references, new revisions appear once, and rolled-back edits leave no entries", async () => {
  const db = await setup();
  try {
    await db.exec(`
      SET request.headers = '{"x-bd-origin":"mcp","x-bd-actor":"${player}"}';
      SET ROLE authenticated;
      UPDATE wiki_entities SET name = name;
      UPDATE wiki_entities SET content = '{"body":"Testo riservato"}', visibility = 'secret';
    `);
    await db.transaction(async (tx) => {
      await tx.exec("UPDATE wiki_entities SET name = 'Annullata'");
      await tx.rollback();
    });
    await assert.rejects(db.query("SELECT * FROM admin_operation_log"), /permission denied/);
    await assert.rejects(db.query("DELETE FROM admin_operation_events"), /permission denied/);
    await db.exec("SET ROLE service_role");
    const result = await db.query("SELECT * FROM admin_operation_log ORDER BY historical, revision");
    assert.equal(result.rows.length, 3);
    const [edit, original, missing] = result.rows as Record<string, unknown>[];
    assert.equal(edit.actor_id, admin);
    assert.equal(edit.origin, "mcp");
    assert.equal(edit.action, "visibility");
    assert.deepEqual(edit.fields, ["content", "visibility"]);
    assert.deepEqual(edit.new_values, { visibility: "secret" });
    assert.equal(JSON.stringify(result.rows).includes("Testo riservato"), false);
    assert.equal(original.historical, true);
    assert.equal(original.subject_label, "Torre");
    assert.equal(missing.actor_id, null);
    assert.equal(missing.subject_label, null);
    await db.exec("DELETE FROM wiki_entities");
    const deleted = await db.query("SELECT subject_label FROM admin_operation_log WHERE action = 'delete'");
    assert.deepEqual(deleted.rows, [{ subject_label: "Torre" }]);
    await assert.rejects(db.query("DELETE FROM admin_operation_events"), /permission denied/);
  } finally {
    await db.close();
  }
});

test("Service requests attribute changes to the verified actor and skip gameplay and mirrored XP", async () => {
  const db = await setup();
  try {
    await db.exec(`
      RESET test.uid;
      SET ROLE service_role;
      SET request.headers = '{"x-bd-actor":"${admin}","x-bd-origin":"mobile"}';
      INSERT INTO campaign_members(campaign_id, player_id, xp_earned) VALUES ('${campaign}', '${player}', 0);
      INSERT INTO campaign_characters(id,campaign_id,name,current_xp) VALUES ('${character}','${campaign}','PG',0);
      SELECT assign_character_with_xp('${character}', '${campaign}', '${player}', '${admin}', NULL);
      UPDATE campaign_characters SET hit_points = 10;
      UPDATE campaign_members SET xp_earned = 100;
      UPDATE campaign_characters SET current_xp = 100;
      UPDATE campaign_characters SET current_xp = 100;
      UPDATE profiles SET role = 'gm' WHERE id = '${player}';
      INSERT INTO entity_permissions(campaign_id,entity_id,entity_type,user_id) VALUES ('${campaign}','${wiki}','wiki','${player}');
      DELETE FROM entity_permissions;
    `);
    await assert.rejects(db.query(`SELECT assign_character_with_xp('${character}', '${campaign}', NULL, '${admin}', NULL)`), /character_assignment_conflict/);
    const result = await db.query("SELECT * FROM admin_operation_log WHERE NOT historical ORDER BY occurred_at");
    const rows = result.rows as Record<string, unknown>[];
    assert.deepEqual(rows.map(row => row.action), ["insert", "insert", "assign", "xp", "update", "insert", "delete"]);
    assert.ok(rows.every(row => row.actor_id === admin && row.origin === "mobile"));
    assert.equal(rows[2].player_id, player);
    assert.deepEqual(rows[3].previous_values, { current_xp: 0 });
    assert.deepEqual(rows[3].new_values, { current_xp: 100 });
    assert.deepEqual(rows[4].previous_values, { role: "player" });
    assert.deepEqual(rows[4].new_values, { role: "gm" });
    await db.exec("SET ROLE authenticated; UPDATE campaign_characters SET assigned_to = NULL");
    await db.exec("SET ROLE service_role");
    const anonymous = await db.query("SELECT actor_id, previous_player_id FROM admin_operation_events WHERE action = 'unassign'");
    assert.deepEqual(anonymous.rows, [{ actor_id: null, previous_player_id: player }]);
  } finally {
    await db.close();
  }
});

test("Assignment, XP and the log roll back together on failed synchronization", async () => {
  const db = await setup();
  try {
    await db.exec(`
      INSERT INTO campaign_characters(id, campaign_id, name, current_xp) VALUES ('${character}', '${campaign}', 'PG', 12);
      ALTER TABLE campaign_members ADD CHECK (xp_earned < 10);
      SET ROLE authenticated;
    `);
    const assign = `SELECT assign_character_with_xp('${character}', '${campaign}', '${player}', '${admin}', NULL)`;
    await assert.rejects(db.query(assign), /permission denied/);
    await db.exec("SET ROLE service_role");
    await assert.rejects(db.query(assign), /check constraint/);
    assert.deepEqual((await db.query("SELECT assigned_to FROM campaign_characters")).rows, [{ assigned_to: null }]);
    assert.deepEqual((await db.query("SELECT action FROM admin_operation_log WHERE NOT historical")).rows, [{ action: "insert" }]);
  } finally {
    await db.close();
  }
});
