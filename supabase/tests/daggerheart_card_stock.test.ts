import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const gm = "eeeeeeee-eeee-4eee-8eee-000000000001";
const migration = () =>
  readFile(new URL("../migrations/20261230120000_daggerheart_card_stock.sql", import.meta.url), "utf8");

async function withDb(run: (db: PGlite) => Promise<void>) {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    `);
    await db.exec(await migration());
    await db.exec(`INSERT INTO auth.users(id) VALUES ('${gm}')`);
    await run(db);
  } finally {
    await db.close();
  }
}

const insert = (owned = 1, key = "domain_card:carta-finta") =>
  `INSERT INTO dh_card_stock(gm_id, card_key, owned) VALUES ('${gm}', '${key}', ${owned})`;

test("anon e authenticated non leggono né scrivono le copie", () =>
  withDb(async (db) => {
    await db.exec(`SET ROLE service_role; ${insert()}; RESET ROLE;`);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      for (const sql of ["SELECT * FROM dh_card_stock", "UPDATE dh_card_stock SET owned = 9", "DELETE FROM dh_card_stock", insert(1, "x:y")]) {
        await assert.rejects(() => db.exec(sql), /permission denied/);
      }
      await db.exec("RESET ROLE");
    }
    const table = await db.query(`
      SELECT relrowsecurity, (SELECT count(*)::int FROM pg_policies WHERE tablename = 'dh_card_stock') AS policies
      FROM pg_class WHERE relname = 'dh_card_stock'
    `);
    assert.deepEqual(table.rows[0], { relrowsecurity: true, policies: 0 });
  }));

test("service_role: una riga per GM e carta, quantità 0-99, aggiornabile", () =>
  withDb(async (db) => {
    await db.exec("SET ROLE service_role");
    await db.exec(insert());
    await assert.rejects(() => db.exec(insert()), /duplicate key/);
    await assert.rejects(() => db.exec(insert(-1, "a:b")), /check constraint/);
    await assert.rejects(() => db.exec(insert(100, "a:c")), /check constraint/);
    await db.exec(`${insert(3)} ON CONFLICT (gm_id, card_key) DO UPDATE SET owned = EXCLUDED.owned`);
    assert.equal((await db.query<{ owned: number }>("SELECT owned FROM dh_card_stock")).rows[0].owned, 3);
  }));

test("migrazione rieseguibile e cancellazione con l'utente", () =>
  withDb(async (db) => {
    await db.exec(insert());
    await db.exec(await migration());
    const count = async () => (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM dh_card_stock")).rows[0].n;
    assert.equal(await count(), 1);
    await db.exec(`DELETE FROM auth.users WHERE id = '${gm}'`);
    assert.equal(await count(), 0);
  }));
