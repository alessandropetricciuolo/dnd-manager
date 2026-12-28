BEGIN;

SET LOCAL lock_timeout = '5s';

-- Reuse the existing caller-scoped membership check before removing direct
-- table privileges. Keep user-owned and super-admin access paths intact.
ALTER POLICY access_grants_select_own ON public.access_grants
  USING (
    public.is_super_admin()
    OR user_id = auth.uid()
    OR (organization_id IS NOT NULL AND public.is_org_member(organization_id, NULL::text[]))
  );

ALTER POLICY access_entitlements_select ON public.access_entitlements
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.access_grants AS g
      WHERE g.id = access_entitlements.grant_id
        AND (
          g.user_id = auth.uid()
          OR (g.organization_id IS NOT NULL AND public.is_org_member(g.organization_id, NULL::text[]))
        )
    )
  );

ALTER POLICY access_obligations_select ON public.access_obligations
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.access_grants AS g
      WHERE g.id = access_obligations.grant_id
        AND (
          g.user_id = auth.uid()
          OR (g.organization_id IS NOT NULL AND public.is_org_member(g.organization_id, NULL::text[]))
        )
    )
  );

ALTER TABLE public.organization_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.organization_invites, public.organization_members
  FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION
  public.create_personal_organization(uuid, text),
  public.create_organization_workspace(text)
  FROM PUBLIC, anon, authenticated;

COMMIT;
