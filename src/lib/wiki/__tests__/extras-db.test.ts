import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("private identities, group snapshots, duplicate guards and atomic promotion", async () => {
  const db = new PGlite();
  const id = (n: number) =>
    "'00000000-0000-4000-8000-" + String(n).padStart(12, "0") + "'";
  const [c, city, venue, a, b, s1, s2, other] = [1, 2, 3, 4, 5, 6, 7, 8].map(
    id,
  );
  const one = async (sql: string) =>
    (await db.query<Record<string, unknown>>(sql)).rows[0];
  try {
    await db.exec(`
 create role anon; create role authenticated;
 create function is_gm_or_admin() returns boolean language sql as $$select current_setting('app.gm',true)='yes'$$;
 create table campaigns(id uuid primary key);
 create table maps(id uuid primary key,campaign_id uuid,map_type text,admin_only boolean default false);
 create table wiki_entities(id uuid primary key,campaign_id uuid,type text,name text,archived_at timestamptz,is_campaign_document boolean default false,admin_only boolean default false,image_url text,content jsonb,attributes jsonb,is_secret boolean,visibility text,global_status text,is_core boolean);
 create table wiki_relationships(campaign_id uuid,source_id uuid,target_map_id uuid,target_id uuid,label text,relation_kind text);
 create table sessions(id uuid primary key,campaign_id uuid,party_id uuid,title text);
 create table campaign_parties(id uuid primary key,campaign_id uuid,name text);
 grant select on all tables in schema public to authenticated;
 grant insert on wiki_entities,wiki_relationships to authenticated;
 insert into campaigns values(${c}),(${other});
 insert into maps values(${city},${c},'city');
 insert into wiki_entities(id,campaign_id,type,name) values(${venue},${c},'location','Taverna');
 insert into campaign_parties values(${a},${c},'A'),(${b},${c},'B');
 insert into sessions values(${s1},${c},${a},'Uno'),(${s2},${c},${b},'Due'),(${other},${other},null,'Altra');
 `);
    const dir = "supabase/migrations";
    const migration = readdirSync(dir).find((x) =>
      x.endsWith("_regia_campaign_extras.sql"),
    );
    await db.exec(readFileSync(dir + "/" + migration, "utf8"));
    const create = `insert into regia_extras(campaign_id,city_id,venue_id,name,image_url,portrait_hash)
 values(${c},${city},${venue},'Elio','/api/tg-image/test',repeat('a',64)) returning id`;
    await db.exec("set role authenticated; set app.gm='no'");
    await assert.rejects(one(create), /row-level security/);
    await db.exec("set app.gm='yes'");
    const x = "'" + (await one(create)).id + "'";
    await assert.rejects(one(create.replace("'Elio'", "'Altro'")), /unique/);
    await assert.rejects(
      one(create.replace("'Elio'", "' elio '").replace("'a',64", "'b',64")),
      /unique/,
    );
    await assert.rejects(
      one(create.replace(c, other).replace(venue, "null")),
      /row-level security/,
    );
    await db.exec("update regia_extras set notes='privato'");
    const record = (session: string) =>
      db.exec(
        `insert into regia_appearances(campaign_id,extra_id,session_id) values(${c},${x},${session})`,
      );
    await record(s1);
    await record(s2);
    await assert.rejects(record(s1), /unique/);
    await assert.rejects(record(other), /invalid session/);
    await db.exec(
      "update regia_appearances set met=true where session_id=" + s1,
    );
    await db.exec("set app.gm='no'");
    for (const table of ["regia_extras", "regia_appearances"])
      assert.equal((await one("select count(*)::int n from " + table)).n, 0);
    const promote = (rev: number) =>
      one(`select promote_regia_extra(${c},${x},${rev}) result`);
    await assert.rejects(promote(2));
    await db.exec("set app.gm='yes'");
    await assert.rejects(promote(1), /stale/);
    await db.exec(
      "reset role; revoke insert on wiki_relationships from authenticated; set role authenticated",
    );
    await assert.rejects(promote(2), /permission denied/);
    assert.equal(
      await one("select id from wiki_entities where type='npc'"),
      undefined,
    );
    await db.exec(
      "reset role; grant insert on wiki_relationships to authenticated; set role authenticated",
    );
    assert.deepEqual(await promote(2), await promote(2));
    assert.deepEqual(
      await one(
        "select content,visibility,image_url from wiki_entities where type='npc'",
      ),
      {
        content: { body: "" },
        visibility: "secret",
        image_url: "/api/tg-image/test",
      },
    );
    assert.equal(
      (await one("select count(*)::int n from wiki_relationships")).n,
      2,
    );
    assert.equal(
      (await one("select notes from regia_extras where promoted_id=id")).notes,
      "privato",
    );
    assert.deepEqual(
      (
        await db.query(
          "select party_name,met from regia_appearances order by party_name",
        )
      ).rows,
      [
        { party_name: "A", met: true },
        { party_name: "B", met: false },
      ],
    );
  } finally {
    await db.close();
  }
});
