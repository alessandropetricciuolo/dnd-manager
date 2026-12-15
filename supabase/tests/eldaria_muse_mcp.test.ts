import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

import { ELDARIA_CAMPAIGN_ID } from "../../src/lib/eldaria-welcome";

const gm = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const secondGm = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const admin = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const otherCampaign = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const entries = {
  draft: "00000000-0000-4000-8000-000000000001",
  canonical: "00000000-0000-4000-8000-000000000002",
  admin: "00000000-0000-4000-8000-000000000003",
  document: "00000000-0000-4000-8000-000000000004",
  archived: "00000000-0000-4000-8000-000000000005",
  other: "00000000-0000-4000-8000-000000000006",
};
const completed = "11111111-1111-4111-8111-111111111111";
const scheduled = "22222222-2222-4222-8222-222222222222";
const foreignSession = "33333333-3333-4333-8333-333333333333";
const migration = "supabase/migrations/20261214123807_eldaria_muse_mcp.sql";

test("database enforces the GM grant, Wiki boundaries, revision and OAuth token lifecycle", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY, role text);
    CREATE FUNCTION public.is_global_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
      SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    $$;
    CREATE TABLE public.campaigns(id uuid PRIMARY KEY, admin_drafts_enabled boolean NOT NULL);
    CREATE TABLE public.wiki_entities (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid REFERENCES campaigns(id), type text, name text,
      content jsonb, admin_only boolean, is_campaign_document boolean, archived_at timestamptz, visibility text,
      is_secret boolean DEFAULT false, include_in_campaign_ai_memory boolean DEFAULT false,
      updated_at timestamptz DEFAULT now()
    );
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, campaign_id uuid REFERENCES campaigns(id), title text, status text,
      session_summary text, gm_private_notes text, scheduled_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
    );
    ALTER TABLE public.wiki_entities ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Test authenticated Wiki read" ON wiki_entities FOR SELECT TO authenticated USING (true);
    GRANT SELECT ON wiki_entities TO authenticated;
    CREATE TABLE public.campaign_memory_chunks(campaign_id uuid, source_type text, source_id uuid, admin_only boolean);
    CREATE TABLE public.explorations(entity_id uuid);
    CREATE TABLE public.entity_permissions(campaign_id uuid, entity_type text, entity_id uuid);
    GRANT SELECT, UPDATE ON profiles TO service_role;
    GRANT SELECT, INSERT, UPDATE ON wiki_entities TO service_role;
    GRANT SELECT ON sessions TO service_role;
    GRANT SELECT ON explorations, entity_permissions TO service_role;
    INSERT INTO profiles VALUES ('${gm}', 'gm'), ('${secondGm}', 'gm'), ('${admin}', 'admin');
    INSERT INTO campaigns VALUES ('${ELDARIA_CAMPAIGN_ID}', true), ('${otherCampaign}', true);
  `);
  await db.exec(await readFile("supabase/migrations/20260910140000_mcp_admin_only.sql", "utf8"));
  await db.exec(await readFile(migration, "utf8"));
  await db.exec(await readFile("supabase/migrations/20261215064137_eldaria_mcp_optional_draft.sql", "utf8"));

  const original = { body: "prima\r\nRiga prova\r\ndopo\r\n", description: "Preservare" };
  for (const [kind, id] of Object.entries(entries)) {
    await db.query(`INSERT INTO wiki_entities
      (id,campaign_id,type,name,content,admin_only,is_campaign_document,archived_at,visibility,mcp_status,mcp_revision) VALUES (
      $1, $2, 'lore', $3, $4, $5, $6, $7, 'secret', $8, 1
    )`, [
      id, kind === "other" ? otherCampaign : ELDARIA_CAMPAIGN_ID, `Prova ${kind}`, original,
      kind === "admin", kind === "document", kind === "archived" ? new Date() : null,
      kind === "canonical" ? "canonical" : "draft",
    ]);
  }

  for (const [id, campaign, status] of [
    [completed, ELDARIA_CAMPAIGN_ID, "completed"],
    [scheduled, ELDARIA_CAMPAIGN_ID, "scheduled"],
    [foreignSession, otherCampaign, "completed"],
  ]) {
    await db.query("INSERT INTO sessions(id,campaign_id,title,status,session_summary,gm_private_notes) VALUES ($1,$2,'Prova sessione',$3,'Esito pubblico','MINACCIA RISERVATA')",
      [id, campaign, status]);
  }

  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    await assert.rejects(db.query("SELECT * FROM eldaria_mcp_grants"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM eldaria_mcp_sessions"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM eldaria_mcp_summaries"), /permission denied/);
    await assert.rejects(db.query("SELECT eldaria_mcp_wiki('access', 'get_entity', '{}')"), /permission denied/);
    await assert.rejects(db.query("SELECT eldaria_mcp_exchange('client', 'refresh_token', 'x', NULL, 'y', 'z')"), /permission denied/);
    await db.exec("RESET ROLE");
  }

  const createSession = (user: string, code: string, client = "client") => db.query(
    `INSERT INTO eldaria_mcp_sessions(grant_id, client_id, challenge, code_hash)
     VALUES ((SELECT id FROM eldaria_mcp_grants WHERE user_id = $1), $2, 'challenge', $3)`,
    [user, client, code],
  );
  const exchange = async (kind: string, hash: string, access: string, refresh: string, challenge = "challenge", client = "client") =>
    (await db.query<{ ok: boolean }>("SELECT eldaria_mcp_exchange($1,$2,$3,$4,$5,$6) AS ok",
      [client, kind, hash, challenge, access, refresh])).rows[0].ok;
  const wiki = async (operation: string, args: object = {}, token = "access") =>
    (await db.query<{ result: any }>("SELECT eldaria_mcp_wiki($1,$2,$3) AS result", [token, operation, args])).rows[0].result;

  await db.exec("SET ROLE service_role");
  await db.query("INSERT INTO eldaria_mcp_grants (user_id,draft_id) VALUES ($1,$2)", [gm, entries.draft]);
  await assert.rejects(createSession(secondGm, "another-code"), /null value/);
  await createSession(gm, "code");
  assert.equal(await exchange("authorization_code", "code", "access", "refresh", "wrong"), false);
  assert.equal(await exchange("authorization_code", "code", "access", "refresh", "challenge", "another-client"), false);
  assert.equal(await exchange("authorization_code", "code", "access", "refresh"), true);
  assert.equal(await exchange("authorization_code", "code", "access2", "refresh2"), false);
  assert.deepEqual(await wiki("authorize_transport"), {});

  const search = await wiki("search_lore", { query: "prova", limit: 20, offset: 0 });
  assert.deepEqual(search.entities.map((entry: { id: string }) => entry.id).sort(), [entries.draft, entries.canonical]);
  assert.equal((await wiki("get_entity", { entity_id: entries.canonical })).entity.status, "canonical");
  for (const key of ["admin", "document", "archived", "other"] as const) {
    assert.equal((await wiki("get_entity", { entity_id: entries[key] })).error, "not_found");
  }

  const update = (entity_id: string, revision = 1, replacement = "Unica riga aggiornata") =>
    wiki("update_draft_line", { entity_id, revision, line_number: 2, replacement });
  for (const id of Object.values(entries).filter((id) => id !== entries.draft)) {
    assert.equal((await update(id)).error, "not_found");
  }
  assert.equal((await wiki("set_status", { entity_id: entries.draft, status: "canonical" })).error, "not_found");
  assert.equal((await update(entries.draft, 1, "prima\nseconda")).error, "invalid_line");
  await db.exec("RESET ROLE");
  await db.query("INSERT INTO explorations VALUES ($1)", [entries.draft]);
  await db.exec("SET ROLE service_role");
  assert.equal((await update(entries.draft)).error, "not_found");
  await db.exec("RESET ROLE; DELETE FROM explorations; SET ROLE service_role");
  const saved = await update(entries.draft);
  assert.equal(saved.entity.body, "prima\r\nUnica riga aggiornata\r\ndopo\r\n");
  assert.equal(saved.entity.revision, 2);
  assert.equal((await update(entries.draft)).error, "revision_conflict");
  assert.equal((await update(entries.draft, 2)).entity.revision, 2);
  assert.deepEqual((await db.query("SELECT content, visibility FROM wiki_entities WHERE id = $1", [entries.draft])).rows,
    [{ content: { ...original, body: saved.entity.body }, visibility: "secret" }]);
  await db.exec("RESET ROLE");
  assert.deepEqual((await db.query("SELECT actor_id, entity_id, revision FROM mcp_write_audit WHERE action = 'wiki_entities.update'")).rows,
    [{ actor_id: gm, entity_id: entries.draft, revision: 2 }]);
  await db.query("UPDATE wiki_entities SET mcp_status = 'canonical' WHERE id = $1", [entries.draft]);
  await db.exec("SET ROLE service_role");
  assert.equal((await update(entries.draft, 3)).error, "not_found");

  const memory = await wiki("search_memory", { query: "prova", limit: 20, offset: 0 });
  assert.deepEqual(memory.sources.map((row: { id: string }) => row.id).sort(), [entries.draft, entries.canonical, completed].sort());
  assert.deepEqual((await wiki("search_memory", { query: "MINACCIA RISERVATA", limit: 20, offset: 0 })).sources, []);
  const readSession = (session_id: string) => wiki("get_session_summary", { session_id });
  const session = await readSession(completed);
  assert.equal(session.source.body, "Esito pubblico");
  assert.doesNotMatch(JSON.stringify(session), /MINACCIA|gm_private_notes/);
  assert.equal((await readSession(scheduled)).error, "not_found");
  assert.equal((await readSession(foreignSession)).error, "not_found");

  const sources = [{ kind: "wiki", id: entries.canonical }, { kind: "session_summary", id: completed }];
  const summary = { title: "Sintesi di prova", body: "Testo di sintesi", sources };
  for (const source of [
    { kind: "wiki", id: entries.admin }, { kind: "wiki", id: entries.other },
    { kind: "wiki", id: entries.document }, { kind: "session_summary", id: foreignSession },
    { kind: "session_summary", id: scheduled }, { kind: "session_note", id: completed },
  ]) {
    assert.equal((await wiki("create_memory_summary", { ...summary, sources: [...sources, source] })).error, "unavailable_sources");
  }
  const created = (await wiki("create_memory_summary", summary)).entity;
  assert.equal(created.status, "draft");
  assert.deepEqual(created.sources, sources);
  assert.deepEqual((await db.query("SELECT visibility, admin_only, include_in_campaign_ai_memory FROM wiki_entities WHERE id = $1", [created.id])).rows,
    [{ visibility: "secret", admin_only: false, include_in_campaign_ai_memory: false }]);
  assert.equal((await wiki("search_memory", { query: "Sintesi di prova", limit: 20, offset: 0 })).sources[0].kind, "memory_summary");
  assert.equal((await wiki("get_entity", { entity_id: created.id })).entity.body, summary.body);
  assert.equal((await wiki("create_memory_summary", { ...summary, sources: [{ kind: "wiki", id: created.id }] })).error, "unavailable_sources");
  assert.equal((await wiki("update_memory_summary", { ...summary, entity_id: entries.canonical, revision: 1 })).error, "not_found");
  const changed = { ...summary, body: "Sintesi corretta", entity_id: created.id, revision: created.revision };
  assert.equal((await wiki("update_memory_summary", { ...changed, sources: [sources[1]] })).error, "missing_previous_sources");
  assert.equal((await wiki("update_memory_summary", changed)).entity.revision, 2);
  assert.equal((await wiki("update_memory_summary", changed)).error, "revision_conflict");
  await db.query("INSERT INTO eldaria_mcp_grants (user_id) VALUES ($1)", [secondGm]);
  await createSession(secondGm, "another-code");
  assert.equal(await exchange("authorization_code", "another-code", "another-access", "another-refresh"), true);
  assert.equal((await wiki("get_entity", { entity_id: created.id }, "another-access")).entity.body, changed.body);
  assert.equal((await wiki("get_entity", { entity_id: entries.draft }, "another-access")).entity.id, entries.draft);
  assert.equal((await wiki("update_draft_line",
    { entity_id: entries.draft, revision: 3, line_number: 2, replacement: "Tentativo" }, "another-access")).error, "not_found");
  assert.equal((await wiki("get_entity", { entity_id: entries.admin }, "another-access")).error, "not_found");
  assert.equal((await wiki("update_memory_summary", { ...changed, revision: 2 }, "another-access")).error, "not_found");
  await db.exec("RESET ROLE");
  await db.query("INSERT INTO campaign_memory_chunks VALUES ($1, 'wiki', $2, false)", [ELDARIA_CAMPAIGN_ID, created.id]);
  await db.query("UPDATE wiki_entities SET admin_only = true WHERE id = $1", [entries.canonical]);
  assert.deepEqual((await db.query("SELECT admin_only FROM wiki_entities WHERE id = $1", [created.id])).rows, [{ admin_only: true }]);
  assert.deepEqual((await db.query("SELECT admin_only FROM campaign_memory_chunks WHERE source_id = $1", [created.id])).rows, [{ admin_only: true }]);
  await assert.rejects(db.query("UPDATE wiki_entities SET admin_only = false WHERE id = $1", [created.id]),
    /eldaria_summary_has_unavailable_sources/);
  await db.exec("SET ROLE authenticated");
  assert.deepEqual((await db.query("SELECT id FROM wiki_entities WHERE id = $1", [created.id])).rows, []);
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [admin]);
  assert.deepEqual((await db.query("SELECT id, admin_only FROM wiki_entities WHERE id = $1", [created.id])).rows,
    [{ id: created.id, admin_only: true }]);
  await db.exec("RESET request.jwt.claim.sub; SET ROLE service_role");
  assert.equal((await wiki("get_entity", { entity_id: created.id })).error, "not_found");
  assert.deepEqual((await wiki("search_memory", { query: "Sintesi di prova", limit: 20, offset: 0 })).sources, []);
  assert.deepEqual((await wiki("search_lore", { query: "Sintesi di prova", limit: 20, offset: 0 })).entities, []);

  assert.equal(await exchange("refresh_token", "refresh", "access2", "refresh2"), true);
  assert.equal((await wiki("authorize_transport")).error, "unauthorized");
  assert.deepEqual(await wiki("authorize_transport", {}, "access2"), {});
  assert.equal(await exchange("refresh_token", "refresh", "access3", "refresh3"), false);
  assert.equal((await wiki("authorize_transport", {}, "access2")).error, "unauthorized");

  await createSession(gm, "next-code");
  assert.equal(await exchange("authorization_code", "next-code", "next-access", "next-refresh"), true);
  await db.exec("RESET ROLE");
  await db.query("UPDATE profiles SET role = 'player' WHERE id = $1", [gm]);
  assert.equal((await wiki("get_entity", { entity_id: entries.draft }, "next-access")).error, "unauthorized");
  assert.equal(await exchange("refresh_token", "next-refresh", "discarded-access", "discarded-refresh"), false);
  await db.query("UPDATE profiles SET role = 'gm' WHERE id = $1", [gm]);
  await db.exec("SET ROLE service_role");
  await db.query("DELETE FROM eldaria_mcp_grants WHERE user_id = $1", [gm]);
  assert.equal((await wiki("authorize_transport", {}, "next-access")).error, "unauthorized");
  assert.equal(await exchange("refresh_token", "next-refresh", "discarded-access", "discarded-refresh"), false);
  await db.query("INSERT INTO eldaria_mcp_grants (user_id,draft_id) VALUES ($1,$2)", [gm, entries.draft]);
  assert.equal((await wiki("authorize_transport", {}, "next-access")).error, "unauthorized");
});
