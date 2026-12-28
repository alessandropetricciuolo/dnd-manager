import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { assertImportTarget, readCatalogDir } from "../../scripts/import-daggerheart-catalog";
import { loadDhCatalog } from "../../src/lib/daggerheart/catalog.server";
import { DAGGERHEART_SYSTEM_ID as DH } from "../../src/lib/game-system";

const dndCampaign = "cccccccc-cccc-4ccc-8ccc-000000000001";
const dhCampaign = "cccccccc-cccc-4ccc-8ccc-000000000002";
const pg = (n: number) => `eeeeeeee-eeee-4eee-8eee-${String(n).padStart(12, "0")}`;
const dhSheet = JSON.stringify({ system: "daggerheart", schemaVersion: 1 });
const dndSheet = JSON.stringify({ max_hp: 10 });
const migration = (name: string) => readFile(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8");
const migrationB = () => migration("20261229120000_daggerheart_catalog_and_characters");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE campaigns(
      id uuid PRIMARY KEY, name text NOT NULL, type text,
      is_long_campaign boolean NOT NULL DEFAULT false
    );
    CREATE TABLE campaign_characters(
      id uuid PRIMARY KEY, campaign_id uuid NOT NULL REFERENCES campaigns(id), name text,
      rules_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    );
  `);
  await db.exec(await migration("20261228120000_campaign_game_system_daggerheart"));
  await db.exec(await migrationB());
  await db.exec(`
    INSERT INTO campaigns(id, name, type) VALUES ('${dndCampaign}', 'D&D', 'oneshot');
    INSERT INTO campaigns(id, name, type, game_system_id) VALUES ('${dhCampaign}', 'DH', 'oneshot', '${DH}');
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

const insert = (db: PGlite, n: number, campaign: string, sheet: string) =>
  db.query("INSERT INTO campaign_characters(id, campaign_id, name, rules_snapshot) VALUES ($1, $2, 'PG', $3)", [
    pg(n),
    campaign,
    sheet,
  ]);

test("anon e authenticated non leggono il catalogo", () =>
  withDb(async (db) => {
    await db.exec(`
      SET ROLE service_role;
      INSERT INTO dh_catalog_entries(version, kind, slug, name, page, data)
        VALUES ('v1', 'community', 'inventata', 'Inventata', 1, '{"features": []}');
      RESET ROLE;
    `);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      for (const sql of [
        "SELECT * FROM dh_catalog_entries",
        "UPDATE dh_catalog_entries SET name = 'X'",
        "DELETE FROM dh_catalog_entries",
        "INSERT INTO dh_catalog_entries(version, kind, slug, name, page, data) VALUES ('v', 'k', 's', 'n', 1, '{}')",
      ]) {
        await assert.rejects(() => db.exec(sql), /permission denied/);
      }
      await db.exec("RESET ROLE");
    }
    const table = await db.query<{ relrowsecurity: boolean; policies: number }>(`
      SELECT relrowsecurity, (SELECT count(*)::int FROM pg_policies WHERE tablename = 'dh_catalog_entries') AS policies
      FROM pg_class WHERE relname = 'dh_catalog_entries'
    `);
    assert.deepEqual(table.rows[0], { relrowsecurity: true, policies: 0 });
  }));

test("PG DH su campagna DH accettato", () =>
  withDb(async (db) => {
    await insert(db, 1, dhCampaign, dhSheet);
    await db.query("UPDATE campaign_characters SET rules_snapshot = rules_snapshot || '{\"level\": 2}' WHERE id = $1", [pg(1)]);
    await db.query("UPDATE campaign_characters SET name = 'Rinominato' WHERE id = $1", [pg(1)]);
  }));

test("PG D&D su DH rifiutato", () =>
  withDb(async (db) => {
    for (const sheet of [dndSheet, "{}", '{"system": "dnd5e"}']) {
      await assert.rejects(() => insert(db, 1, dhCampaign, sheet), /daggerheart_dnd_character_blocked/);
    }
    await assert.rejects(
      () => db.query("INSERT INTO campaign_characters(id, campaign_id) VALUES ($1, $2)", [pg(1), dhCampaign]),
      /daggerheart_dnd_character_blocked/,
    );
    await insert(db, 2, dndCampaign, dndSheet);
    await assert.rejects(
      () => db.query("UPDATE campaign_characters SET campaign_id = $1 WHERE id = $2", [dhCampaign, pg(2)]),
      /daggerheart_dnd_character_blocked/,
    );
  }));

test("PG DH su D&D rifiutato", () =>
  withDb(async (db) => {
    await assert.rejects(() => insert(db, 1, dndCampaign, dhSheet), /daggerheart_character_wrong_campaign/);
    await insert(db, 2, dhCampaign, dhSheet);
    await assert.rejects(
      () => db.query("UPDATE campaign_characters SET campaign_id = $1 WHERE id = $2", [dndCampaign, pg(2)]),
      /daggerheart_character_wrong_campaign/,
    );
    await insert(db, 3, dndCampaign, dndSheet);
    await assert.rejects(
      () => db.query("UPDATE campaign_characters SET rules_snapshot = $1 WHERE id = $2", [dhSheet, pg(3)]),
      /daggerheart_character_wrong_campaign/,
    );
  }));

test("update che sostituisce lo snapshot DH con D&D rifiutato, anche se la RLS nasconde la campagna", () =>
  withDb(async (db) => {
    await insert(db, 1, dhCampaign, dhSheet);
    await db.exec(`
      ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
      ALTER TABLE campaign_characters ENABLE ROW LEVEL SECURITY;
      CREATE POLICY open_characters ON campaign_characters FOR ALL TO authenticated USING (true) WITH CHECK (true);
      SET ROLE authenticated;
    `);
    for (const sheet of [dndSheet, "{}"]) {
      await assert.rejects(
        () => db.query("UPDATE campaign_characters SET rules_snapshot = $1 WHERE id = $2", [sheet, pg(1)]),
        /daggerheart_dnd_character_blocked/,
      );
    }
  }));

test("PG D&D invariati", () =>
  withDb(async (db) => {
    await insert(db, 1, dndCampaign, dndSheet);
    await db.query("INSERT INTO campaign_characters(id, campaign_id) VALUES ($1, $2)", [pg(2), dndCampaign]);
    await db.query("UPDATE campaign_characters SET rules_snapshot = $1, name = 'Nuovo' WHERE id = $2", ["{}", pg(1)]);
  }));

test("migrazione rieseguibile, trigger unico e funzione non eseguibile", () =>
  withDb(async (db) => {
    await db.exec(`
      INSERT INTO dh_catalog_entries(version, kind, slug, name, page, data)
        VALUES ('v1', 'community', 'inventata', 'Inventata', 1, '{}');
    `);
    await db.exec(await migrationB());
    const state = await db.query(`
      SELECT (SELECT count(*)::int FROM dh_catalog_entries) AS entries,
        (SELECT count(*)::int FROM pg_trigger WHERE tgname = 'block_daggerheart_dnd_character') AS triggers,
        prosecdef, proconfig,
        has_function_privilege('anon', oid, 'EXECUTE') AS anon,
        has_function_privilege('authenticated', oid, 'EXECUTE') AS auth
      FROM pg_proc WHERE proname = 'block_daggerheart_dnd_character'
    `);
    assert.deepEqual(state.rows, [
      { entries: 1, triggers: 1, prosecdef: true, proconfig: ['search_path=""'], anon: false, auth: false },
    ]);
  }));

// --- lettura e importazione del catalogo (voci inventate) ---

const entry = (slug: string) => ({
  kind: "community",
  slug,
  name: `Comunità ${slug}`,
  page: 1,
  data: { features: [{ name: "Privilegio", text: "Testo inventato" }] },
});

/** Imita le due letture di supabase-js: versione più recente, poi pagine di voci. */
function fakeAdmin(rows: (ReturnType<typeof entry> & { version: string; imported_at: string })[]) {
  return {
    from() {
      let result = [...rows];
      const query = {
        select: () => query,
        eq: (column: "version", value: string) => ((result = result.filter((r) => r[column] === value)), query),
        order: (column: "imported_at" | "slug" | "kind", options?: { ascending?: boolean }) => {
          const sign = options?.ascending === false ? -1 : 1;
          result.sort((a, b) => sign * a[column].localeCompare(b[column]));
          return query;
        },
        range: (from: number, to: number) => ((result = result.slice(from, to + 1)), query),
        limit: (n: number) => ((result = result.slice(0, n)), query),
        then: (resolve: (value: unknown) => void) => resolve({ data: result.slice(0, 1000), error: null }),
      };
      return query;
    },
  } as unknown as Parameters<typeof loadDhCatalog>[0];
}

test("loadDhCatalog: vuoto, ultima versione importata e oltre mille voci", async () => {
  assert.equal(await loadDhCatalog(fakeAdmin([])), null);
  const rows = [
    { ...entry("vecchia"), version: "v9", imported_at: "2026-01-01T00:00:00Z" },
    ...Array.from({ length: 1001 }, (_, i) => ({ ...entry(`voce-${i}`), version: "v1", imported_at: "2026-02-01T00:00:00Z" })),
  ];
  const catalog = await loadDhCatalog(fakeAdmin(rows));
  assert.equal(catalog?.version, "v1");
  assert.equal(catalog?.entries.length, 1001);
  assert.deepEqual(Object.keys(catalog!.entries[0]).sort(), ["data", "kind", "name", "page", "slug"]);
});

test("readCatalogDir: indica file e voce non validi o doppi", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "dh-"));
  const put = (file: string, value: unknown) => writeFile(path.join(dir, file), JSON.stringify(value));
  try {
    await assert.rejects(() => readCatalogDir(dir), /nessun file \.json/i);
    await put("a.json", [entry("uno")]);
    await put("b.json", [entry("due")]);
    assert.deepEqual((await readCatalogDir(dir)).map((e) => e.slug), ["uno", "due"]);
    await put("b.json", [entry("due"), { ...entry("rotta"), page: 0 }]);
    await assert.rejects(() => readCatalogDir(dir), /b\.json, voce 2 \(rotta\): page/);
    await put("b.json", [entry("uno")]);
    await assert.rejects(() => readCatalogDir(dir), /b\.json, voce 1 \(uno\): doppione/);
    await put("b.json", { non: "array" });
    await assert.rejects(() => readCatalogDir(dir), /b\.json: .*array/);
    await writeFile(path.join(dir, "b.json"), "{");
    await assert.rejects(() => readCatalogDir(dir), /b\.json: JSON non valido/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("l'importazione rifiuta il progetto di produzione", () => {
  assert.throws(() => assertImportTarget("https://wgygueccztselxysletl.supabase.co"), /produzione/);
  assert.doesNotThrow(() => assertImportTarget("https://progetto-inventato.supabase.co"));
});
