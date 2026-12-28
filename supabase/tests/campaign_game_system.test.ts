import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  DAGGERHEART_SYSTEM_ID as DH,
  DND5E_SYSTEM_ID as DND,
  GAME_SYSTEM_LABELS,
  gameSystemIdOf,
  gameSystemOf,
  isDaggerheart,
  isValidSystemFormat,
} from "../../src/lib/game-system";

const player = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const id = (n: number) => `cccccccc-cccc-4ccc-8ccc-${String(n).padStart(12, "0")}`;
const pg = (n: number) => `eeeeeeee-eeee-4eee-8eee-${String(n).padStart(12, "0")}`;
const migration = async () =>
  (await Promise.all(
    ["20261228120000_campaign_game_system_daggerheart.sql", "20261229210000_daggerheart_formats.sql"].map((name) =>
      readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"),
    ),
  )).join("\n");

/** Schema versionato minimo; `production` aggiunge il residuo presente solo sul database reale. */
async function setup({ production = false } = {}) {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid
    $$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE campaigns(
      id uuid PRIMARY KEY, name text NOT NULL,
      type text CHECK (type IN ('oneshot', 'quest', 'long', 'torneo')),
      is_long_campaign boolean NOT NULL DEFAULT false
    );
    CREATE TABLE campaign_characters(id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns(id), name text);
    INSERT INTO profiles VALUES ('${player}');
  `);
  if (production) {
    await db.exec(`
      CREATE TABLE game_systems(
        id uuid PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE, description text,
        is_official_preset boolean NOT NULL, is_custom boolean NOT NULL,
        created_by_user_id uuid REFERENCES profiles(id), config jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK ((is_custom = false AND created_by_user_id IS NULL) OR (is_custom = true AND created_by_user_id IS NOT NULL))
      );
      ALTER TABLE game_systems ENABLE ROW LEVEL SECURITY;
      CREATE POLICY production_read ON game_systems FOR SELECT TO anon, authenticated
        USING (is_official_preset OR created_by_user_id = auth.uid());
      INSERT INTO game_systems(id, name, slug, is_official_preset, is_custom, config)
        VALUES ('${DND}', 'D&D 5e', 'dnd5e', true, false, '{"kept": true}');
      ALTER TABLE campaigns ADD COLUMN game_system_id uuid NOT NULL DEFAULT '${DND}'
        REFERENCES game_systems(id) ON DELETE RESTRICT;
    `);
  }
  await db.exec(`
    INSERT INTO campaigns(id, name, type, is_long_campaign) VALUES
      ('${id(1)}', 'Vecchia one shot', 'oneshot', false),
      ('${id(2)}', 'Vecchia long', 'long', true),
      ('${id(3)}', 'Senza formato', NULL, false);
    INSERT INTO campaign_characters VALUES ('${pg(1)}', '${id(2)}', 'Veterano');
  `);
  await db.exec(await migration());
  return db;
}

const campaign = (db: PGlite, n: number, system: string, type: string | null, long = false) =>
  db.query(
    "INSERT INTO campaigns(id, name, type, is_long_campaign, game_system_id) VALUES ($1, 'C', $2, $3, $4)",
    [id(n), type, long, system],
  );

for (const production of [false, true]) {
  const label = production ? "schema di produzione" : "database nuovo";

  test(`${label}: le campagne D&D restano invariate`, async () => {
    const db = await setup({ production });
    try {
      const systems = await db.query<{ game_system_id: string }>("SELECT DISTINCT game_system_id FROM campaigns");
      assert.deepEqual(systems.rows, [{ game_system_id: DND }]);
      await db.exec(`
        INSERT INTO campaign_characters VALUES ('${pg(2)}', '${id(1)}', 'Nuovo');
        UPDATE campaign_characters SET name = 'Rinominato' WHERE id = '${pg(1)}';
        UPDATE campaign_characters SET campaign_id = '${id(3)}' WHERE id = '${pg(1)}';
        UPDATE campaigns SET name = 'Rinominata', type = 'quest' WHERE id = '${id(1)}';
        INSERT INTO campaigns(id, name, type) VALUES ('${id(4)}', 'Predefinita', 'torneo');
      `);
      const rows = await db.query<{ game_system_id: string }>(`SELECT game_system_id FROM campaigns WHERE id = '${id(4)}'`);
      assert.equal(rows.rows[0].game_system_id, DND);
    } finally {
      await db.close();
    }
  });

  test(`${label}: Daggerheart in one shot, quest e long, sistema immutabile, nessun PG D&D`, async () => {
    const db = await setup({ production });
    try {
      await campaign(db, 10, DH, "oneshot");
      await campaign(db, 12, DH, "quest");
      await campaign(db, 13, DH, "long");
      await campaign(db, 14, DH, "long", true);
      await db.query("UPDATE campaigns SET name = 'Rinominata' WHERE id = $1", [id(10)]);
      await db.query("UPDATE campaigns SET type = 'long', is_long_campaign = true WHERE id = $1", [id(12)]);

      for (const [type, long] of [["torneo", false], [null, false], ["oneshot", true], ["quest", true]] as const) {
        await assert.rejects(() => campaign(db, 11, DH, type, long), /daggerheart_format_not_allowed/);
      }
      for (const patch of ["type = 'torneo'", "type = NULL", "is_long_campaign = true"]) {
        await assert.rejects(
          () => db.exec(`UPDATE campaigns SET ${patch} WHERE id = '${id(10)}'`),
          /daggerheart_format_not_allowed/,
        );
      }
      await assert.rejects(
        () => db.query("UPDATE campaigns SET game_system_id = $1 WHERE id = $2", [DH, id(1)]),
        /campaign_game_system_immutable/,
      );
      await assert.rejects(
        () => db.query("UPDATE campaigns SET game_system_id = $1 WHERE id = $2", [DND, id(10)]),
        /campaign_game_system_immutable/,
      );

      await assert.rejects(
        () => db.query("INSERT INTO campaign_characters VALUES ($1, $2, 'PG')", [pg(3), id(10)]),
        /daggerheart_dnd_character_blocked/,
      );
      await assert.rejects(
        () => db.query("UPDATE campaign_characters SET campaign_id = $1 WHERE id = $2", [id(10), pg(1)]),
        /daggerheart_dnd_character_blocked/,
      );
    } finally {
      await db.close();
    }
  });

  test(`${label}: i blocchi valgono per authenticated anche se la RLS nasconde la campagna`, async () => {
    const db = await setup({ production });
    try {
      await campaign(db, 10, DH, "oneshot");
      await db.exec(`
        ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
        CREATE POLICY hidden ON campaigns FOR SELECT TO authenticated USING (false);
        CREATE POLICY open_insert ON campaigns FOR INSERT TO authenticated WITH CHECK (true);
        ALTER TABLE campaign_characters ENABLE ROW LEVEL SECURITY;
        CREATE POLICY open_characters ON campaign_characters FOR ALL TO authenticated USING (true) WITH CHECK (true);
        SET ROLE authenticated;
      `);
      assert.equal((await db.query("SELECT * FROM campaigns")).rows.length, 0);
      await assert.rejects(
        () => db.query("INSERT INTO campaign_characters VALUES ($1, $2, 'PG')", [pg(3), id(10)]),
        /daggerheart_dnd_character_blocked/,
      );
      await assert.rejects(
        () => db.query("UPDATE campaign_characters SET campaign_id = $1 WHERE id = $2", [id(10), pg(1)]),
        /daggerheart_dnd_character_blocked/,
      );
      await assert.rejects(() => campaign(db, 11, DH, "torneo"), /daggerheart_format_not_allowed/);
      await db.query("INSERT INTO campaign_characters VALUES ($1, $2, 'PG')", [pg(4), id(1)]);
    } finally {
      await db.close();
    }
  });

  test(`${label}: sistemi leggibili, funzioni trigger non eseguibili, migrazione riapplicabile`, async () => {
    const db = await setup({ production });
    try {
      const snapshot = async () => (await db.query(`
        SELECT (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM game_systems s) AS systems,
          (SELECT jsonb_agg(policyname ORDER BY policyname) FROM pg_policies WHERE tablename = 'game_systems') AS policies,
          (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal) AS triggers
      `)).rows[0];
      const before = await snapshot();
      await db.exec(await migration());
      assert.deepEqual(await snapshot(), before);

      const functions = await db.query<{ prosecdef: boolean; proconfig: string[]; anon: boolean; auth: boolean }>(`
        SELECT prosecdef, proconfig,
          has_function_privilege('anon', oid, 'EXECUTE') AS anon,
          has_function_privilege('authenticated', oid, 'EXECUTE') AS auth
        FROM pg_proc WHERE proname IN ('enforce_campaign_game_system', 'block_daggerheart_dnd_character')
      `);
      assert.equal(functions.rows.length, 2);
      for (const fn of functions.rows) {
        assert.deepEqual(fn, { prosecdef: true, proconfig: ['search_path=""'], anon: false, auth: false });
      }

      for (const role of ["anon", "authenticated"]) {
        await db.exec(`SET ROLE ${role}`);
        const slugs = await db.query<{ slug: string }>("SELECT slug FROM game_systems ORDER BY slug");
        assert.deepEqual(slugs.rows.map((r) => r.slug), ["daggerheart", "dnd5e"]);
        if (!production) {
          await assert.rejects(() => db.exec("UPDATE game_systems SET name = 'X'"), /permission denied/);
        }
        await db.exec("RESET ROLE");
      }
      if (production) {
        const kept = await db.query<{ config: unknown }>(`SELECT config FROM game_systems WHERE id = '${DND}'`);
        assert.deepEqual(kept.rows[0].config, { kept: true });
      }
    } finally {
      await db.close();
    }
  });
}

test("la migrazione si ferma se lo slug daggerheart appartiene a un altro id", async () => {
  const db = await setup({ production: true });
  try {
    await db.exec(`UPDATE game_systems SET id = '${id(99)}' WHERE slug = 'daggerheart'`);
    await assert.rejects(async () => db.exec(await migration()), /daggerheart_game_system_id_mismatch/);
    await db.exec("ROLLBACK");
  } finally {
    await db.close();
  }
});

test("helper del sistema di gioco", () => {
  assert.equal(gameSystemOf(DH), "daggerheart");
  for (const other of [DND, null, undefined, "", "altro"]) assert.equal(gameSystemOf(other), "dnd5e");
  assert.equal(isDaggerheart(DH), true);
  assert.equal(isDaggerheart(null), false);
  assert.deepEqual(GAME_SYSTEM_LABELS, { dnd5e: "D&D 5e", daggerheart: "Daggerheart" });
  assert.equal(gameSystemIdOf("dnd5e"), DND);
  assert.equal(gameSystemIdOf("daggerheart"), DH);
  for (const type of ["oneshot", "quest", "long"]) assert.equal(isValidSystemFormat("daggerheart", type), true);
  for (const type of ["torneo", null]) {
    assert.equal(isValidSystemFormat("daggerheart", type), false);
    assert.equal(isValidSystemFormat("dnd5e", type), true);
  }
});
