CREATE TABLE public.mcp_session_close_receipts (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  receipt jsonb NOT NULL
);

ALTER TABLE public.mcp_session_close_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mcp_session_close_receipts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.close_session_from_mcp(
  p_session_id uuid, p_campaign_id uuid, p_actor_id uuid,
  p_request_id text, p_expected_updated_at timestamptz,
  p_attendance jsonb, p_xp_gained integer, p_per_player_xp_awards jsonb,
  p_summary text, p_gm_private_notes text, p_elapsed_hours integer,
  p_hour_updates jsonb, p_calendar_config jsonb, p_calendar_base_date jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
  v_session public.sessions%ROWTYPE;
  v_existing public.mcp_session_close_receipts%ROWTYPE;
  v_receipt jsonb;
BEGIN
  SELECT * INTO v_session FROM public.sessions
    WHERE id = p_session_id AND campaign_id = p_campaign_id FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.campaigns c
    JOIN public.profiles p ON p.id = p_actor_id
    WHERE c.id = p_campaign_id AND (p.role = 'admin' OR (p.role = 'gm' AND c.gm_id = p.id))
  ) THEN
    RAISE EXCEPTION 'session_close_not_authorized';
  END IF;

  -- Check the receipt under the same lock used by the website to close sessions.
  SELECT * INTO v_existing FROM public.mcp_session_close_receipts WHERE session_id = p_session_id;
  IF FOUND AND v_existing.request_id = p_request_id THEN
    RETURN jsonb_build_object('replayed', true, 'receipt', v_existing.receipt);
  END IF;
  IF FOUND OR v_session.status <> 'scheduled' THEN
    RAISE EXCEPTION 'mcp_session_close_conflict';
  END IF;
  IF p_expected_updated_at IS NULL OR v_session.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'mcp_session_close_stale';
  END IF;

  -- Refuse a changed roster instead of letting the shared close default an omitted signup to present.
  PERFORM 1 FROM public.session_signups WHERE session_id = p_session_id ORDER BY id FOR UPDATE;
  IF p_attendance IS DISTINCT FROM (
    SELECT COALESCE(jsonb_object_agg(player_id, p_attendance -> player_id::text), '{}'::jsonb)
    FROM public.session_signups
    WHERE session_id = p_session_id AND lower(status) IN ('approved', 'confirmed', 'attended', 'absent')
  ) THEN
    RAISE EXCEPTION 'mcp_session_close_attendance_changed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_per_player_xp_awards) award
    WHERE (p_attendance ->> (award ->> 'playerId')) IS DISTINCT FROM 'attended'
  ) THEN
    RAISE EXCEPTION 'mcp_session_close_attendance_changed';
  END IF;

  PERFORM public.close_session_with_xp_and_hours(
    p_session_id, p_actor_id, p_attendance, p_xp_gained, p_per_player_xp_awards,
    p_summary, p_gm_private_notes, p_elapsed_hours, p_hour_updates, p_calendar_config, p_calendar_base_date
  );

  SELECT jsonb_build_object(
    'success', true,
    'session', jsonb_build_object(
      'id', id, 'campaign_id', campaign_id, 'status', status, 'session_summary', session_summary,
      'gm_private_notes', gm_private_notes, 'elapsed_hours', elapsed_hours, 'is_pre_closed', is_pre_closed
    ),
    'attendance', p_attendance,
    'xp_ledger', (
      SELECT COALESCE(jsonb_agg(to_jsonb(xp) ORDER BY xp.player_id), '[]'::jsonb)
      FROM (
        SELECT campaign_id, player_id, character_id, xp_awarded, xp_after
        FROM public.session_xp_awards WHERE session_id = p_session_id
      ) xp
    ),
    'hours', jsonb_build_object(
      'requested', elapsed_hours, 'verified', true, 'characters', (
        SELECT COALESCE(jsonb_agg(to_jsonb(hours) ORDER BY hours.character_id), '[]'::jsonb)
        FROM (
          SELECT character_id, hours_awarded, hours_before, hours_after, calendar_date_after
          FROM public.session_hour_awards WHERE session_id = p_session_id
        ) hours
      )
    ),
    'message', 'Session, XP and character hours closed atomically and verified.'
  ) INTO STRICT v_receipt FROM public.sessions WHERE id = p_session_id AND status = 'completed';

  INSERT INTO public.mcp_session_close_receipts(session_id, request_id, receipt)
    VALUES (p_session_id, p_request_id, v_receipt);
  RETURN jsonb_build_object('replayed', false, 'receipt', v_receipt);
END;
$$;

REVOKE ALL ON FUNCTION public.close_session_from_mcp(uuid, uuid, uuid, text, timestamptz, jsonb, integer, jsonb, text, text, integer, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_session_from_mcp(uuid, uuid, uuid, text, timestamptz, jsonb, integer, jsonb, text, text, integer, jsonb, jsonb, jsonb)
  TO service_role;
GRANT SELECT, INSERT ON public.mcp_session_close_receipts TO service_role;
