-- The mobile client counts occupied seats from the signup rows. Preserve that
-- read for eligible players and keep the existing own-signup and GM policies.
DROP POLICY IF EXISTS "Everyone can view signups" ON public.session_signups;

CREATE POLICY "Signups require an authenticated reader"
ON public.session_signups AS RESTRICTIVE FOR SELECT TO public
USING ((SELECT auth.uid()) IS NOT NULL);

CREATE POLICY "Eligible players can read session signups"
ON public.session_signups FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sessions AS session
    JOIN public.campaigns AS campaign ON campaign.id = session.campaign_id
    WHERE session.id = session_signups.session_id
      AND (
        EXISTS (
          SELECT 1
          FROM public.campaign_members AS member
          WHERE member.campaign_id = campaign.id
            AND member.player_id = (SELECT auth.uid())
        )
        OR (
          session.status = 'scheduled'
          AND campaign.is_public
          AND campaign.type <> 'long'
        )
      )
  )
);
