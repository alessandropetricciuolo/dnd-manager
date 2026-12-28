import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = () =>
  readFile(new URL("../migrations/20261230100000_daggerheart_archive.sql", import.meta.url), "utf8");

async function withDb(run: (db: PGlite) => Promise<void>) {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    `);
    await db.exec(await migration());
    await run(db);
  } finally {
    await db.close();
  }
}

const insert = `INSERT INTO dh_archive_entries(kind, name, data) VALUES ('adversary', 'Prova', '{}')`;

test("anon e authenticated non leggono né scrivono l'archivio", () =>
  withDb(async (db) => {
    await db.exec(`SET ROLE service_role; ${insert}; RESET ROLE;`);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      for (const sql of ["SELECT * FROM dh_archive_entries", "UPDATE dh_archive_entries SET name = 'x'", "DELETE FROM dh_archive_entries", insert]) {
        await assert.rejects(() => db.exec(sql), /permission denied/);
      }
      await db.exec("RESET ROLE");
    }
    const table = await db.query(`
      SELECT relrowsecurity, (SELECT count(*)::int FROM pg_policies WHERE tablename = 'dh_archive_entries') AS policies
      FROM pg_class WHERE relname = 'dh_archive_entries'
    `);
    assert.deepEqual(table.rows[0], { relrowsecurity: true, policies: 0 });
  }));

test("solo avversari e ambienti; migrazione rieseguibile", () =>
  withDb(async (db) => {
    await db.exec(insert);
    await assert.rejects(() => db.exec(insert.replace("'adversary'", "'altro'")), /check/);
    await db.exec(await migration());
    assert.equal((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM dh_archive_entries")).rows[0].n, 1);
  }));
