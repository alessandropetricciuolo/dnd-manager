"use server";

import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { accountSafetyClient } from "@/utils/supabase/account-safety";
import { isSafeTelegramProxyPath } from "@/lib/security/url";
import { syncSecretWhisperToCampaignMemory } from "@/lib/campaign-memory-indexer";
import { WHISPER_RULES_REQUIRED } from "../../../mobile/src/lib/whisper-rules";
import { getWhisperSessionRoster } from "../../../mobile/src/lib/whisper-session-roster";
import { readSessionXpDraft } from "@/lib/gm/session-xp-draft-server";

type WhisperResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string; requiresRules?: boolean };

export type WhisperPlayer = {
  id: string;
  label: string;
  avatar_url: string | null;
  characterName?: string;
  canSend: boolean;
  archiveGmId?: string;
};

export type WhisperDirectory = {
  players: WhisperPlayer[];
  sessionPlayers: string[];
  sessionRosterAvailable: boolean;
  attendanceRecorded: boolean;
  incoming: { id: string; sender_id: string }[];
};

export async function getCampaignPlayersForWhispers(
  campaignId: string,
  sessionId: string | null,
): Promise<WhisperResult<WhisperDirectory>> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return { success: false, error: "Non autenticato." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  const isGmOrAdmin = profile?.role === "gm" || profile?.role === "admin";
  if (!isGmOrAdmin) return { success: false, error: "Solo il GM può aprire i Sussurri." };

  const threadQuery = supabase.from("secret_whispers").select("*").eq("campaign_id", campaignId);
  if (profile?.role !== "admin") {
    threadQuery.or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`);
  }
  const [campaign, sessions, members, characters, threads] = await Promise.all([
    supabase.from("campaigns").select("type, gm_id, concluded_at").eq("id", campaignId).single(),
    supabase.from("sessions").select("id, status").eq("campaign_id", campaignId),
    supabase.from("campaign_members").select("player_id").eq("campaign_id", campaignId),
    supabase.from("campaign_characters").select("name, assigned_to")
      .eq("campaign_id", campaignId).not("assigned_to", "is", null).order("name"),
    threadQuery.order("created_at", { ascending: false }),
  ]);
  if (!campaign.data || [sessions, members, characters, threads].some((result) => result.error)) {
    return { success: false, error: "Elenco dei giocatori non disponibile." };
  }
  const archiveGmId = profile?.role === "admin" && campaign.data.gm_id !== user.id
    ? campaign.data.gm_id : undefined;
  const sessionIds = (sessions.data ?? []).map((session) => session.id);
  const selectedSession = sessions.data?.find((session) => session.id === sessionId && session.status !== "cancelled");
  const [history, selectedSignups, draft] = await Promise.all([
    sessionIds.length > 0 ? supabase
      .from("session_signups")
      .select("player_id")
      .in("session_id", sessionIds)
      .in("status", ["approved", "confirmed", "attended", "absent"]) : null,
    selectedSession ? supabase.from("session_signups").select("player_id, status")
      .eq("session_id", selectedSession.id) : null,
    selectedSession ? readSessionXpDraft(user.id, selectedSession.id).catch(() => undefined) : null,
  ]);
  const playerIds = new Set([
    ...(history?.data ?? []).map((signup) => signup.player_id),
    ...(selectedSignups?.data ?? []).map((signup) => signup.player_id),
    ...(members.data ?? []).map((member) => member.player_id),
  ]);
  const characterNames = new Map<string, string>();
  for (const character of characters.data ?? []) {
    if (!character.assigned_to) continue;
    playerIds.add(character.assigned_to);
    const previous = characterNames.get(character.assigned_to);
    characterNames.set(character.assigned_to, previous ? `${previous}, ${character.name}` : character.name);
  }
  for (const thread of threads.data ?? []) {
    if (archiveGmId) {
      if (!thread.archived_at) continue;
      if (thread.sender_id === archiveGmId) playerIds.add(thread.receiver_id);
      if (thread.receiver_id === archiveGmId) playerIds.add(thread.sender_id);
    } else {
      playerIds.add(thread.sender_id === user.id ? thread.receiver_id : thread.sender_id);
    }
  }
  if (!archiveGmId) playerIds.delete(user.id);

  const ids = Array.from(playerIds);
  const profiles = ids.length > 0 ? await supabase
    .from("profiles")
    .select("id, first_name, last_name, display_name, avatar_url")
    .in("id", ids) : null;
  if (profiles?.error) return { success: false, error: "Nomi dei giocatori non disponibili." };
  const profilesById = new Map((profiles?.data ?? []).map((p) => [p.id, p]));
  const players = ids.map((id) => {
    const profile = profilesById.get(id);
    const full = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim();
    const characterName = characterNames.get(id);
    const label = full || profile?.display_name?.trim() || characterName || `Giocatore ${id.slice(0, 8)}`;
    const canSend = !campaign.data?.concluded_at && campaign.data?.gm_id === user.id &&
      (campaign.data?.type === "torneo" || characterNames.has(id));
    return { id, label, avatar_url: profile?.avatar_url ?? null, characterName, canSend, archiveGmId };
  }).sort((a, b) => a.label.localeCompare(b.label, "it"));
  const sessionRosterAvailable = Boolean(selectedSession && !selectedSignups?.error && draft !== undefined);
  const sessionPlayers = sessionRosterAvailable ? getWhisperSessionRoster(
    selectedSignups?.data ?? [],
    draft?.draft?.attendance,
  ).map((signup) => signup.player_id).filter((id) => id !== user.id) : [];
  const incoming = (threads.data ?? []).filter((row) => row.receiver_id === user.id && !row.archived_at && !row.read_at)
    .map(({ id, sender_id }) => ({ id, sender_id }));
  return {
    success: true,
    data: {
      players, sessionPlayers, sessionRosterAvailable, incoming,
      attendanceRecorded: Object.keys(draft?.draft?.attendance ?? {}).length > 0,
    },
  };
}

export type SecretWhisperRow = {
  read_at?: string | null;
  archived_at?: string | null;
  id: string;
  campaign_id: string;
  sender_id: string;
  receiver_id: string;
  message: string | null;
  image_url: string | null;
  created_at: string;
};

export async function acceptWhisperRules(): Promise<WhisperResult> {
  const supabase = accountSafetyClient(await createSupabaseServerClient());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Non autenticato." };
  const { error } = await supabase.rpc("accept_whisper_rules_v1");
  if (error) return { success: false, error: "Accettazione non riuscita." };
  return { success: true };
}

export async function getWhisperRulesStatus(): Promise<WhisperResult<boolean>> {
  const supabase = accountSafetyClient(await createSupabaseServerClient());
  const { data, error } = await supabase.rpc("has_whisper_rules_v1");
  if (error) return { success: false, error: "Impossibile verificare le regole di Whisper." };
  return { success: true, data };
}

export async function reportReceivedWhisper(whisperId: string): Promise<WhisperResult> {
  const supabase = accountSafetyClient(await createSupabaseServerClient());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Non autenticato." };
  const { data: whisper } = await supabase.from("secret_whispers")
    .select("id, sender_id, campaign_id").eq("id", whisperId).eq("receiver_id", user.id).maybeSingle();
  if (!whisper || whisper.sender_id === user.id) return { success: false, error: "Sussurro non disponibile." };

  const { error } = await supabase.from("whisper_reports").insert({
    whisper_id: whisper.id,
    reporter_id: user.id,
    reported_user_id: whisper.sender_id,
    campaign_id: whisper.campaign_id,
    reason: "Comportamento inappropriato",
  });
  if (error) return { success: false, error: "Impossibile inviare la segnalazione." };
  return { success: true };
}

/** Messaggi tra due utenti nella campagna (GM ↔ player). */
export async function getSecretWhispers(
  campaignId: string,
  currentUserId: string,
  otherUserId: string,
  archiveGmId?: string,
): Promise<WhisperResult<SecretWhisperRow[]>> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user || user.id !== currentUserId) {
    return { success: false, error: "Non autenticato." };
  }

  if (archiveGmId) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    const { data: campaign } = await supabase.from("campaigns").select("gm_id").eq("id", campaignId).single();
    if (profile?.role !== "admin" || campaign?.gm_id !== archiveGmId) {
      return { success: false, error: "Archivio non disponibile." };
    }
  }
  const partner = archiveGmId ?? currentUserId;
  const query = supabase
    .from("secret_whispers")
    .select("*")
    .eq("campaign_id", campaignId)
    .or(
      `and(sender_id.eq.${partner},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${partner})`
    );
  if (archiveGmId) query.not("archived_at", "is", null);
  const { data, error } = await query.order("created_at", { ascending: true });

  if (error) {
    console.error("[getSecretWhispers]", error);
    return { success: false, error: error.message ?? "Errore nel caricamento." };
  }
  return { success: true, data: (data ?? []) as SecretWhisperRow[] };
}

/** Invia un sussurro (messaggio e/o immagine). image_url: stesso formato Wiki (es. /api/tg-image/xxx). */
export async function insertSecretWhisper(
  campaignId: string,
  receiverId: string,
  payload: { message?: string | null; image_url?: string | null }
): Promise<WhisperResult<SecretWhisperRow>> {
  const supabase = accountSafetyClient(await createSupabaseServerClient());
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return { success: false, error: "Non autenticato." };

  const hasMessage = payload.message != null && payload.message.trim() !== "";
  const hasImage = payload.image_url != null && payload.image_url.trim() !== "";
  if (!hasMessage && !hasImage) {
    return { success: false, error: "Inserisci un messaggio o un'immagine." };
  }

  if (hasImage && !isSafeTelegramProxyPath(payload.image_url!)) {
    return { success: false, error: "URL immagine non valido." };
  }

  const { data, error } = await supabase
    .from("secret_whispers")
    .insert({
      campaign_id: campaignId,
      sender_id: user.id,
      receiver_id: receiverId,
      message: hasMessage ? payload.message!.trim() : null,
      image_url: hasImage ? payload.image_url!.trim() : null,
    })
    .select("id, campaign_id, sender_id, receiver_id, message, image_url, created_at")
    .single();

  if (error) {
    if (error.code === WHISPER_RULES_REQUIRED) {
      return { success: false, error: "Accetta le regole di Whisper prima di inviare.", requiresRules: true };
    }
    console.error("[insertSecretWhisper]", error);
    return { success: false, error: error.message ?? "Errore nell'invio." };
  }
  try {
    const admin = createSupabaseAdminClient();
    await syncSecretWhisperToCampaignMemory(admin, data.id, { campaignId });
  } catch (memoryErr) {
    console.error("[insertSecretWhisper] campaign memory sync", memoryErr);
  }
  return { success: true, data: data as SecretWhisperRow };
}
