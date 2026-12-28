import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { DAGGERHEART_SYSTEM_ID as DH } from "../../src/lib/game-system";

const uuid = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const [gm, player, dndCampaign, dhCampaign, dndSession, dhSession, dnd, dh] = [1, 2, 3, 4, 5, 6, 7, 8].map(uuid);
const dhSheet = JSON.stringify({ system: "daggerheart", schemaVersion: 1 });
const migration = (name: string) => readFile(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid
    $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    GRANT USAGE ON SCHEMA auth, public TO authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
    CREATE TABLE profiles (id uuid PRIMARY KEY, role text NOT NULL);
    CREATE TABLE campaigns (id uuid PRIMARY KEY, name text, type text NOT NULL, gm_id uuid REFERENCES profiles,
      is_public boolean NOT NULL DEFAULT false, is_long_campaign boolean NOT NULL DEFAULT false);
    CREATE TABLE sessions (id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns, dm_id uuid, status text);
    CREATE TABLE session_signups (session_id uuid REFERENCES sessions, player_id uuid REFERENCES profiles, status text);
    CREATE TABLE campaign_characters (
      id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns, assigned_to uuid REFERENCES profiles,
      name text NOT NULL DEFAULT 'PG', level integer NOT NULL DEFAULT 1, image_url text, hit_points integer,
      current_xp integer NOT NULL DEFAULT 0, coins_gp integer NOT NULL DEFAULT 0,
      coins_sp integer NOT NULL DEFAULT 0, coins_cp integer NOT NULL DEFAULT 0,
      rules_snapshot jsonb, updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE campaign_members (campaign_id uuid, player_id uuid, xp_earned integer,
      CONSTRAINT campaign_members_campaign_id_player_id_key UNIQUE (campaign_id, player_id));
    CREATE TABLE torneo_matches (id uuid PRIMARY KEY, campaign_id uuid, status text, match_kind text,
      team_a_id uuid, team_b_id uuid, team_c_id uuid, initiative_snapshot jsonb, initiative_updated_at timestamptz);
    CREATE TABLE torneo_team_members (team_id uuid, character_id uuid);
    CREATE TABLE torneo_live_sessions (id uuid PRIMARY KEY, campaign_id uuid, status text, created_by uuid,
      station1_match_id uuid, station2_match_id uuid);
    CREATE TABLE torneo2_matches (id uuid PRIMARY KEY, campaign_id uuid, status text, kind text, team_a_id uuid,
      team_b_id uuid, combat_state jsonb, combat_seq bigint DEFAULT 0, combat_origin text, combat_updated_at timestamptz);
    CREATE TABLE torneo2_team_members (team_id uuid, character_id uuid);
    CREATE TABLE torneo2_match_participants (match_id uuid, character_id uuid, team_id uuid);
    CREATE TABLE torneo2_live_sessions (id uuid PRIMARY KEY, campaign_id uuid, status text, created_by uuid,
      station1_match_id uuid, station2_match_id uuid);
    CREATE FUNCTION is_gm_or_admin() RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('gm', 'admin'))
    $$;
    CREATE FUNCTION session_actor_can_manage(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    GRANT SELECT ON profiles TO authenticated;
    INSERT INTO profiles VALUES ('${gm}', 'gm'), ('${player}', 'player');
  `);
  for (const name of [
    "20261015185941_fix_character_xp_campaign_id_ambiguity",
    "20261126111258_session_live",
    "20261127111046_extend_live_to_mobile_review_gm",
    "20261228120000_campaign_game_system_daggerheart",
    "20261229120000_daggerheart_catalog_and_characters",
    "20261229180000_daggerheart_dnd_protections",
  ]) await db.exec(await migration(name));
  const assign = (await migration("20261226183400_admin_operations"))
    .match(/CREATE FUNCTION public\.assign_character_with_xp[\s\S]*?\n\$\$;/);
  assert.ok(assign);
  await db.exec(assign[0]);
  await db.exec(`
    INSERT INTO campaigns (id, name, type, gm_id) VALUES ('${dndCampaign}', 'D&D', 'oneshot', '${gm}');
    INSERT INTO campaigns (id, name, type, gm_id, game_system_id) VALUES ('${dhCampaign}', 'DH', 'oneshot', '${gm}', '${DH}');
    INSERT INTO sessions VALUES ('${dndSession}', '${dndCampaign}', '${gm}', 'scheduled'),
      ('${dhSession}', '${dhCampaign}', '${gm}', 'scheduled');
    INSERT INTO session_signups VALUES ('${dndSession}', '${player}', 'confirmed'), ('${dhSession}', '${player}', 'confirmed');
    INSERT INTO campaign_characters (id, campaign_id, assigned_to, hit_points, rules_snapshot) VALUES
      ('${dnd}', '${dndCampaign}', '${player}', 10, '{"max_hp": 10}'),
      ('${dh}', '${dhCampaign}', '${player}', NULL, '${dhSheet}');
  `);
  return db;
}

async function withDb(run: (db: PGlite) => Promise<void>) {
  const db = await setup();
  try {
    await run(db);
  } finally {
    await db.close();
  }
}

test("PG Daggerheart: PE e monete rifiutati, anche per service_role; D&D invariato", () =>
  withDb(async (db) => {
    await db.exec("SET ROLE service_role");
    await assert.rejects(db.exec(`UPDATE campaign_characters SET current_xp = 100 WHERE id = '${dh}'`), /daggerheart_xp_blocked/);
    for (const column of ["coins_gp", "coins_sp", "coins_cp"]) {
      await assert.rejects(db.exec(`UPDATE campaign_characters SET ${column} = 1 WHERE id = '${dh}'`), /daggerheart_coins_blocked/);
    }
    for (const [column, error] of [["current_xp", /daggerheart_xp_blocked/], ["coins_gp", /daggerheart_coins_blocked/]] as const) {
      await assert.rejects(db.query(
        `INSERT INTO campaign_characters (id, campaign_id, rules_snapshot, ${column}) VALUES ($1, $2, $3, 5)`,
        [uuid(20), dhCampaign, dhSheet],
      ), error);
    }
    await db.exec(`UPDATE campaign_characters SET current_xp = 100, coins_gp = 3, coins_sp = 2, coins_cp = 1 WHERE id = '${dnd}'`);
  }));

test("PG Daggerheart: le scritture legittime restano possibili, assegnazione compresa", () =>
  withDb(async (db) => {
    await db.exec("SET ROLE service_role");
    await db.query(
      `INSERT INTO campaign_characters (id, campaign_id, rules_snapshot) VALUES ($1, $2, $3)`,
      [uuid(20), dhCampaign, dhSheet],
    );
    await db.exec(`UPDATE campaign_characters SET name = 'Nuovo', level = 2, image_url = '/r.png',
      rules_snapshot = rules_snapshot || '{"schemaVersion": 2}', current_xp = 0, coins_gp = 0, updated_at = now()
      WHERE id = '${dh}'`);
    const assign = (next: string | null, previous: string | null) => db.query(
      "SELECT assign_character_with_xp($1, $2, $3, $4, $5)", [dh, dhCampaign, next, gm, previous],
    );
    await assign(null, player);
    await assign(player, null);
    const row = await db.query<{ assigned_to: string; current_xp: number }>(
      "SELECT assigned_to, current_xp FROM campaign_characters WHERE id = $1", [dh],
    );
    assert.deepEqual(row.rows[0], { assigned_to: player, current_xp: 0 });
    await assert.rejects(db.query("SELECT set_character_xp_canonical($1, $2, 50)", [dh, gm]), /daggerheart_xp_blocked/);
  }));

test("live D&D: rifiutata per PG Daggerheart senza lasciare stato, invariata per D&D", () =>
  withDb(async (db) => {
    await db.query("SELECT set_config('test.uid', $1, false)", [gm]);
    await db.exec("SET ROLE authenticated");
    const start = (session: string, character: string, command: number) => db.query(
      "SELECT session_live_command('session', $1, $2, 'start', $3::jsonb)",
      [session, uuid(command), JSON.stringify({ characterIds: [character] })],
    );
    await assert.rejects(start(dhSession, dh, 30), /daggerheart_live_blocked/);
    await start(dndSession, dnd, 31);
    await db.exec("RESET ROLE");
    const contexts = await db.query("SELECT context_id FROM session_live_private.contexts");
    assert.deepEqual(contexts.rows, [{ context_id: dndSession }]);
  }));
