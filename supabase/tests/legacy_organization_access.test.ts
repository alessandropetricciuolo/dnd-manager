import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const superAdmin = "33333333-3333-4333-8333-333333333333";
const newUser = "44444444-4444-4444-8444-444444444444";
const orgA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const orgB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const campaign = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

test("containment closes legacy organization access and preserves authorized paths", async () => {
  const { PGlite }: typeof import("@electric-sql/pglite") =
    await import(process.env.PGLITE_TEST_MODULE ?? "@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE ROLE supabase_auth_admin;
      CREATE SCHEMA auth;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role, supabase_auth_admin;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, raw_user_meta_data jsonb);
      GRANT INSERT ON auth.users TO supabase_auth_admin;
      CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, first_name text, last_name text, phone text);
      CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
      BEGIN
        INSERT INTO public.profiles (id, role, first_name, last_name, phone)
        VALUES (NEW.id, 'player',
          NULLIF(TRIM(NEW.raw_user_meta_data->>'first_name'), ''),
          NULLIF(TRIM(NEW.raw_user_meta_data->>'last_name'), ''),
          NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), ''));
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
        FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

      CREATE TABLE public.organization_invites (id integer PRIMARY KEY);
      CREATE TABLE public.organization_members (organization_id uuid, user_id uuid, role text);
      GRANT ALL ON public.organization_invites, public.organization_members
        TO PUBLIC, anon, authenticated, service_role;
      CREATE FUNCTION public.create_personal_organization(uuid, text) RETURNS integer
        LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;
      CREATE FUNCTION public.create_organization_workspace(text) RETURNS integer
        LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;
      GRANT EXECUTE ON FUNCTION public.create_personal_organization(uuid, text),
        public.create_organization_workspace(text) TO anon, authenticated, service_role;

      CREATE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT auth.uid() = '${superAdmin}'::uuid
      $$;
      CREATE FUNCTION public.is_org_member(p_org_id uuid, p_roles text[]) RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET row_security = off AS $$
        SELECT EXISTS (
          SELECT 1 FROM public.organization_members AS om
          WHERE om.organization_id = p_org_id AND om.user_id = auth.uid()
            AND (p_roles IS NULL OR om.role = ANY(p_roles))
        )
      $$;
      CREATE FUNCTION public.is_org_admin(p_org_id uuid) RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER AS $$
        SELECT public.is_org_member(p_org_id, ARRAY['owner', 'admin']::text[])
      $$;
      CREATE FUNCTION public.is_gm_or_admin() RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT auth.uid() = '${userA}'::uuid
      $$;
      CREATE FUNCTION public.is_campaign_staff_gm(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT false
      $$;
      CREATE TABLE public.campaigns (id uuid, gm_id uuid, organization_id uuid, is_public boolean);
      CREATE TABLE public.campaign_members (campaign_id uuid, player_id uuid);
      INSERT INTO public.campaigns VALUES ('${campaign}', '${userA}', NULL, false);
      INSERT INTO public.campaign_members VALUES ('${campaign}', '${userB}');

      CREATE TABLE public.access_grants (id integer PRIMARY KEY, user_id uuid, organization_id uuid);
      CREATE TABLE public.access_entitlements (grant_id integer REFERENCES public.access_grants);
      CREATE TABLE public.access_obligations (grant_id integer REFERENCES public.access_grants);
      GRANT SELECT ON public.access_grants, public.access_entitlements, public.access_obligations TO anon, authenticated;
      ALTER TABLE public.access_grants ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.access_entitlements ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.access_obligations ENABLE ROW LEVEL SECURITY;
      CREATE POLICY access_grants_select_own ON public.access_grants FOR SELECT TO authenticated
        USING (is_super_admin() OR user_id = auth.uid() OR EXISTS (
          SELECT 1 FROM public.organization_members AS om
          WHERE om.organization_id = access_grants.organization_id AND om.user_id = auth.uid()
        ));

      CREATE VIEW public.access_legacy_alpha_candidates WITH (security_invoker = true) AS
        SELECT organization_id FROM public.organization_members;
      GRANT SELECT ON public.access_legacy_alpha_candidates TO service_role;
      INSERT INTO public.organization_invites VALUES (1);
      INSERT INTO public.organization_members VALUES
        ('${orgA}', '${userA}', 'admin'), ('${orgB}', '${userB}', 'member');
      INSERT INTO public.access_grants VALUES
        (1, '${userA}', NULL), (2, '${userB}', NULL), (3, NULL, '${orgA}'), (4, NULL, '${orgB}');
      INSERT INTO public.access_entitlements VALUES (1), (2), (3), (4);
      INSERT INTO public.access_obligations VALUES (1), (2), (3), (4);
    `);
    for (const [table, policy] of [
      ["access_entitlements", "access_entitlements_select"],
      ["access_obligations", "access_obligations_select"],
    ]) {
      await db.exec(`
        CREATE POLICY ${policy} ON public.${table} FOR SELECT TO authenticated
          USING (is_super_admin() OR EXISTS (
            SELECT 1 FROM public.access_grants AS g
            WHERE g.id = ${table}.grant_id AND (
              g.user_id = auth.uid() OR EXISTS (
                SELECT 1 FROM public.organization_members AS om
                WHERE om.organization_id = g.organization_id AND om.user_id = auth.uid()
              )
            )
          ));
      `);
    }
    await db.exec(await readFile("supabase/migrations/20260626140000_guild_gm_full_campaign_access.sql", "utf8"));

    const actors = [
      { role: "anon", user: "", expected: [], view: false, manage: false },
      { role: "authenticated", user: userA, expected: [1, 3], view: true, manage: true },
      { role: "authenticated", user: userB, expected: [2, 4], view: true, manage: false },
      { role: "authenticated", user: superAdmin, expected: [1, 2, 3, 4], view: true, manage: true },
      { role: "authenticated", user: newUser, expected: [], view: false, manage: false },
    ] as const;
    const assertPermissions = async () => {
      for (const { role, user, expected, view, manage } of actors) {
        await db.exec(`RESET ROLE; SET ROLE ${role};`);
        await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user]);
        for (const [table, key] of [
          ["access_grants", "id"], ["access_entitlements", "grant_id"], ["access_obligations", "grant_id"],
        ]) {
          const result = await db.query<{ id: number }>(`SELECT ${key} AS id FROM public.${table} ORDER BY id`);
          assert.deepEqual(result.rows.map((row) => row.id), expected, table);
        }
        const { rows } = await db.query<{ view: boolean | null; manage: boolean | null }>(`
          SELECT coalesce(public.can_view_campaign($1), false) AS view,
            coalesce(public.can_manage_campaign_as_gm($1), false) AS manage
        `, [campaign]);
        assert.deepEqual(rows, [{ view, manage }]);
      }
      await db.exec("RESET ROLE;");
    };

    await assertPermissions();
    const migration = await readFile("supabase/migrations/20261223144336_contain_legacy_organization_access.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    await assertPermissions();

    for (const role of ["anon", "authenticated", "service_role"]) {
      const expected = role === "service_role";
      await db.exec(`RESET ROLE; SET ROLE ${role};`);
      const { rows } = await db.query(`
        SELECT
          has_table_privilege('public.organization_invites', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS invites,
          has_table_privilege('public.organization_members', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS members,
          has_function_privilege('public.create_personal_organization(uuid,text)', 'EXECUTE') AS personal,
          has_function_privilege('public.create_organization_workspace(text)', 'EXECUTE') AS workspace
      `);
      assert.deepEqual(rows, [{ invites: expected, members: expected, personal: expected, workspace: expected }], role);
    }
    assert.equal((await db.query("SELECT organization_id FROM public.access_legacy_alpha_candidates")).rows.length, 2);
    await db.exec("RESET ROLE; SET ROLE supabase_auth_admin;");
    await db.query("INSERT INTO auth.users (id, raw_user_meta_data) VALUES ($1, $2::jsonb)", [
      newUser,
      JSON.stringify({ first_name: " Nuovo " }),
    ]);
    await db.exec("RESET ROLE;");
    assert.deepEqual(
      (await db.query("SELECT role, first_name FROM public.profiles WHERE id = $1", [newUser])).rows,
      [{ role: "player", first_name: "Nuovo" }],
    );
    assert.deepEqual((await db.query(`
      SELECT relname, relrowsecurity FROM pg_class
      WHERE oid IN ('public.organization_invites'::regclass, 'public.organization_members'::regclass)
      ORDER BY relname
    `)).rows, [
      { relname: "organization_invites", relrowsecurity: true },
      { relname: "organization_members", relrowsecurity: true },
    ]);
  } finally {
    await db.close();
  }
});
