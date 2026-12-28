import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const campaign = "cccccccc-cccc-4ccc-8ccc-000000000001";
const session = "dddddddd-dddd-4ddd-8ddd-000000000001";
const migration = () =>
  readFile(new URL("../migrations/20261229150000_daggerheart_scene_states.sql", import.meta.url), "utf8");

async function withDb(run: (db: PGlite) => Promise<void>) {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
      CREATE TABLE campaigns(id uuid PRIMARY KEY);
      CREATE TABLE sessions(id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns(id));
    `);
    await db.exec(await migration());
    await db.exec(`
      INSERT INTO campaigns(id) VALUES ('${campaign}');
      INSERT INTO sessions(id, campaign_id) VALUES ('${session}', '${campaign}');
    `);
    await run(db);
  } finally {
    await db.close();
  }
}

const insert = `INSERT INTO dh_scene_states(session_id, campaign_id, state) VALUES ('${session}', '${campaign}', '{}')`;

test("anon e authenticated non leggono né scrivono le scene", () =>
  withDb(async (db) => {
    await db.exec(`SET ROLE service_role; ${insert}; RESET ROLE;`);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      for (const sql of [
        "SELECT * FROM dh_scene_states",
        "UPDATE dh_scene_states SET revision = 9",
        "DELETE FROM dh_scene_states",
        insert,
      ]) {
        await assert.rejects(() => db.exec(sql), /permission denied/);
      }
      await db.exec("RESET ROLE");
    }
    const table = await db.query(`
      SELECT relrowsecurity, (SELECT count(*)::int FROM pg_policies WHERE tablename = 'dh_scene_states') AS policies
      FROM pg_class WHERE relname = 'dh_scene_states'
    `);
    assert.deepEqual(table.rows[0], { relrowsecurity: true, policies: 0 });
  }));

test("service_role: una scena per sessione, revisione da 0, aggiornamento condizionato", () =>
  withDb(async (db) => {
    await db.exec("SET ROLE service_role");
    await db.exec(insert);
    await assert.rejects(() => db.exec(insert), /duplicate key/);
    const bump = () =>
      db.query("UPDATE dh_scene_states SET revision = revision + 1 WHERE session_id = $1 AND revision = 0", [session]);
    assert.equal((await bump()).affectedRows, 1);
    assert.equal((await bump()).affectedRows, 0);
  }));

test("migrazione rieseguibile e cancellazione a cascata", () =>
  withDb(async (db) => {
    await db.exec(insert);
    await db.exec(await migration());
    const count = async () =>
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM dh_scene_states")).rows[0].n;
    assert.equal(await count(), 1);
    await db.exec(`DELETE FROM sessions WHERE id = '${session}'`);
    assert.equal(await count(), 0);
  }));
