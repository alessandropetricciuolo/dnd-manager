import { revalidatePath } from "next/cache";
import { it } from "date-fns/locale";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { ELDARIA_CAMPAIGN_ID } from "@/lib/eldaria-welcome";
import { sendJoinCampaignEmailIfEnabled } from "@/lib/campaign-long-emails";
import {
  getNotificationsPaused,
  getPlayerEmails,
  hasNotificationsDisabled,
} from "@/lib/player-emails";
import { escapeHtml, sendEmail, wrapInTemplate } from "@/lib/email";
import { incrementSessionsAttendedWithAdmin } from "@/lib/actions/gamification";
import {
  deleteCampaignMemorySource,
  syncCampaignMetaToCampaignMemory,
} from "@/lib/campaign-memory-indexer";
import { formatSessionInRome } from "@/lib/session-datetime";
import type {
  MobileCampaignManageDependencies,
  MobileManageCampaignRow,
  MobileManageCharacterRow,
  MobileManageMemberRow,
  MobileManagePartyRow,
  MobileManageSessionRow,
  MobileManageSignupRow,
  RawManageProfileRow,
} from "./campaign-manage-service";

function normalizeVisibility(
  raw: unknown,
  legacySecret?: boolean | null,
): "public" | "selective" | "secret" {
  if (raw === "secret" || raw === "selective" || raw === "public") return raw;
  return legacySecret ? "secret" : "public";
}

export function createSupabaseMobileCampaignManageDependencies(): MobileCampaignManageDependencies {
  // Service-role client is strictly gated behind verified Bearer authentication,
  // trusted profiles.role checks, and review_gm_campaign_id scoping inside campaign-manage-service.
  const admin: any = createSupabaseAdminClient();

  return {
    authenticateBearer: async (accessToken: string) => {
      const { data, error } = await admin.auth.getUser(accessToken);
      if (error || !data?.user) return null;
      return {
        id: data.user.id,
        appMetadata: data.user.app_metadata,
      };
    },

    getProfile: async (userId: string) => {
      const { data, error } = await admin
        .from("profiles")
        .select("id, first_name, last_name, display_name, nickname, avatar_url, role")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as RawManageProfileRow | null) ?? null;
    },

    getProfilesByIds: async (userIds: string[]) => {
      if (userIds.length === 0) return [];
      const { data, error } = await admin
        .from("profiles")
        .select("id, first_name, last_name, display_name, nickname, avatar_url, role")
        .in("id", userIds);
      if (error) throw new Error(error.message);
      return (data ?? []) as RawManageProfileRow[];
    },

    listAllProfilesForGuildGm: async () => {
      const { data, error } = await admin
        .from("profiles")
        .select("id, first_name, last_name, display_name, nickname, avatar_url, role");
      if (error) throw new Error(error.message);
      return (data ?? []) as RawManageProfileRow[];
    },

    getCampaign: async (campaignId: string) => {
      const { data, error } = await admin
        .from("campaigns")
        .select(
          "id, name, description, type, gm_id, is_public, is_long_campaign, long_registrations_open, player_primer, image_url",
        )
        .eq("id", campaignId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as MobileManageCampaignRow | null) ?? null;
    },

    listParties: async (campaignId: string) => {
      const { data, error } = await admin
        .from("campaign_parties")
        .select("id, campaign_id, name, color, description")
        .eq("campaign_id", campaignId)
        .order("name");
      if (error) throw new Error(error.message);
      return (data ?? []) as MobileManagePartyRow[];
    },

    createParty: async (campaignId, input) => {
      const { data, error } = await admin
        .from("campaign_parties")
        .insert({
          campaign_id: campaignId,
          name: input.name,
          color: input.color,
          description: input.description,
        })
        .select("id, campaign_id, name, color, description")
        .single();
      if (error) throw new Error(error.message);
      return data as MobileManagePartyRow;
    },

    deleteParty: async (campaignId, partyId) => {
      const { data: found } = await admin
        .from("campaign_parties")
        .select("id")
        .eq("id", partyId)
        .eq("campaign_id", campaignId)
        .maybeSingle();
      if (!found) return false;
      const { error } = await admin
        .from("campaign_parties")
        .delete()
        .eq("id", partyId)
        .eq("campaign_id", campaignId);
      if (error) throw new Error(error.message);
      return true;
    },

    listMembers: async (campaignId: string) => {
      const { data, error } = await admin
        .from("campaign_members")
        .select("player_id, party_id, xp_earned")
        .eq("campaign_id", campaignId);
      if (error) throw new Error(error.message);
      return (data ?? []) as MobileManageMemberRow[];
    },

    insertMember: async (campaignId, playerId, partyId) => {
      const { error } = await admin.from("campaign_members").insert({
        campaign_id: campaignId,
        player_id: playerId,
        party_id: partyId,
      });
      if (error) {
        if (error.code === "23505") return { duplicate: true };
        throw new Error(error.message);
      }
      return {};
    },

    updateMemberParty: async (campaignId, playerId, partyId) => {
      const { error } = await admin
        .from("campaign_members")
        .update({ party_id: partyId })
        .eq("campaign_id", campaignId)
        .eq("player_id", playerId);
      if (error) throw new Error(error.message);
    },

    deleteMember: async (campaignId, playerId) => {
      const { error } = await admin
        .from("campaign_members")
        .delete()
        .eq("campaign_id", campaignId)
        .eq("player_id", playerId);
      if (error) throw new Error(error.message);
    },

    listCampaignSessions: async (campaignId: string) => {
      const { data, error } = await admin
        .from("sessions")
        .select(
          "id, campaign_id, title, scheduled_at, status, max_players, notes, location, dm_id, party_id, chapter_title, session_summary, gm_private_notes",
        )
        .eq("campaign_id", campaignId)
        .order("scheduled_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as MobileManageSessionRow[];
    },

    getSession: async (sessionId: string) => {
      const { data, error } = await admin
        .from("sessions")
        .select(
          "id, campaign_id, title, scheduled_at, status, max_players, notes, location, dm_id, party_id, chapter_title, session_summary, gm_private_notes",
        )
        .eq("id", sessionId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as MobileManageSessionRow | null) ?? null;
    },

    createSessionRow: async (input) => {
      const { data, error } = await admin
        .from("sessions")
        .insert({
          campaign_id: input.campaign_id,
          title: input.title,
          scheduled_at: input.scheduled_at,
          status: "scheduled",
          max_players: input.max_players,
          location: input.location,
          notes: input.notes,
          gm_private_notes: input.gm_private_notes,
          dm_id: input.dm_id,
          ...(input.party_id ? { party_id: input.party_id } : {}),
          ...(input.chapter_title ? { chapter_title: input.chapter_title } : {}),
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return data as MobileManageSessionRow;
    },

    updateSessionRow: async (sessionId, patch) => {
      const { data, error } = await admin
        .from("sessions")
        .update({
          ...patch,
          updated_at: new Date().toISOString(),
        })
        .eq("id", sessionId)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as MobileManageSessionRow | null) ?? null;
    },

    deleteSessionRow: async (sessionId, campaignId) => {
      const { error } = await admin.from("sessions").delete().eq("id", sessionId);
      if (error) throw new Error(error.message);
      try {
        await Promise.all([
          deleteCampaignMemorySource(admin, campaignId, "session_summary", sessionId),
          deleteCampaignMemorySource(admin, campaignId, "session_note", sessionId),
        ]);
      } catch (err) {
        console.error("[mobile/manage] deleteSession memory cleanup", err);
      }
    },

    listSessionSignups: async (sessionId: string) => {
      const { data, error } = await admin
        .from("session_signups")
        .select("id, session_id, player_id, status, signed_up_at")
        .eq("session_id", sessionId)
        .order("signed_up_at", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []) as MobileManageSignupRow[];
    },

    listApprovedPlayerIdsAcrossSessions: async (sessionIds: string[]) => {
      if (sessionIds.length === 0) return [];
      const { data, error } = await admin
        .from("session_signups")
        .select("player_id")
        .in("session_id", sessionIds)
        .in("status", ["approved", "confirmed", "attended"]);
      if (error) throw new Error(error.message);
      return Array.from(
        new Set(
          ((data ?? []) as Array<{ player_id?: string | null }>)
            .map((r) => r.player_id)
            .filter((x): x is string => Boolean(x)),
        ),
      );
    },

    insertSessionSignups: async (rows) => {
      if (rows.length === 0) return {};
      const { error } = await admin.from("session_signups").insert(rows);
      if (error) {
        if (error.code === "23505") return { duplicate: true };
        throw new Error(error.message);
      }
      return {};
    },

    getSignupById: async (signupId: string) => {
      const { data, error } = await admin
        .from("session_signups")
        .select("id, session_id, player_id, status, signed_up_at")
        .eq("id", signupId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as MobileManageSignupRow | null) ?? null;
    },

    updateSignupStatusRow: async (signupId: string, status: string) => {
      const { error } = await admin
        .from("session_signups")
        .update({ status })
        .eq("id", signupId);
      if (error) throw new Error(error.message);
    },

    deleteSignupRow: async (signupId: string) => {
      const { error } = await admin.from("session_signups").delete().eq("id", signupId);
      if (error) throw new Error(error.message);
    },

    getCharacterForAssign: async (characterId: string) => {
      const { data, error } = await admin
        .from("campaign_characters")
        .select("id, campaign_id, name, current_xp, assigned_to")
        .eq("id", characterId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as MobileManageCharacterRow | null) ?? null;
    },

    setCharacterAssignee: async (
      characterId,
      playerId,
      actorId,
      currentXp,
      previousAssignee,
    ) => {
      const { error: updErr } = await admin
        .from("campaign_characters")
        .update({ assigned_to: playerId })
        .eq("id", characterId);
      if (updErr) {
        return { ok: false, error: updErr.message };
      }

      if (playerId) {
        const { error: syncXpError } = await admin.rpc("set_character_xp_canonical", {
          p_character_id: characterId,
          p_actor_id: actorId,
          p_next_xp: currentXp,
        });
        if (syncXpError) {
          await admin
            .from("campaign_characters")
            .update({ assigned_to: previousAssignee })
            .eq("id", characterId)
            .eq("assigned_to", playerId);
          return {
            ok: false,
            error: syncXpError.message || "Errore sincronizzazione PE dopo l'assegnazione.",
          };
        }
      }

      return { ok: true };
    },

    updateCampaignRow: async (campaignId, patch) => {
      const { data, error } = await admin
        .from("campaigns")
        .update({
          ...patch,
          updated_at: new Date().toISOString(),
        })
        .eq("id", campaignId)
        .select(
          "id, name, description, type, gm_id, is_public, is_long_campaign, long_registrations_open, player_primer, image_url",
        )
        .single();
      if (error) throw new Error(error.message);
      return data as MobileManageCampaignRow;
    },

    listContentItemsForCampaign: async (campaignId: string, includeAdminOnly: boolean) => {
      let wikiQuery = admin
        .from("wiki_entities")
        .select("id, name, type, visibility, is_secret, admin_only, is_campaign_document, archived_at")
        .eq("campaign_id", campaignId)
        .is("archived_at", null)
        .order("name");
      let mapQuery = admin
        .from("maps")
        .select("id, name, visibility, admin_only")
        .eq("campaign_id", campaignId)
        .order("name");

      if (!includeAdminOnly) {
        wikiQuery = wikiQuery.eq("admin_only", false);
        mapQuery = mapQuery.eq("admin_only", false);
      }

      const [wikiRes, mapRes] = await Promise.all([wikiQuery, mapQuery]);
      if (wikiRes.error) throw new Error(wikiRes.error.message);
      if (mapRes.error) throw new Error(mapRes.error.message);

      const wiki = ((wikiRes.data ?? []) as Array<Record<string, any>>)
        .filter((row) => !row.is_campaign_document)
        .map((row) => ({
          id: String(row.id),
          name: String(row.name ?? ""),
          type: String(row.type ?? "lore"),
          visibility: normalizeVisibility(row.visibility, row.is_secret),
        }));

      const maps = ((mapRes.data ?? []) as Array<Record<string, any>>).map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ""),
        visibility: normalizeVisibility(row.visibility),
      }));

      return { wiki, maps };
    },

    getPlayerUnlocks: async (campaignId: string, playerId: string) => {
      const [expRes, permRes] = await Promise.all([
        admin.from("explorations").select("entity_id, map_id").eq("player_id", playerId),
        admin
          .from("entity_permissions")
          .select("entity_id, entity_type")
          .eq("campaign_id", campaignId)
          .eq("user_id", playerId),
      ]);
      if (expRes.error) throw new Error(expRes.error.message);
      if (permRes.error) throw new Error(permRes.error.message);

      const unlockedWikiIds = new Set<string>();
      const unlockedMapIds = new Set<string>();
      for (const e of (expRes.data ?? []) as Array<{ entity_id?: string | null; map_id?: string | null }>) {
        if (e.entity_id) unlockedWikiIds.add(e.entity_id);
        if (e.map_id) unlockedMapIds.add(e.map_id);
      }

      const selectiveWikiIds = new Set<string>();
      const selectiveMapIds = new Set<string>();
      for (const p of (permRes.data ?? []) as Array<{ entity_id?: string | null; entity_type?: string | null }>) {
        if (!p.entity_id) continue;
        if (p.entity_type === "wiki") selectiveWikiIds.add(p.entity_id);
        if (p.entity_type === "map") selectiveMapIds.add(p.entity_id);
      }

      return { unlockedWikiIds, unlockedMapIds, selectiveWikiIds, selectiveMapIds };
    },

    applyPlayerContentChanges: async (campaignId, playerId, changes) => {
      for (const change of changes) {
        const isWiki = change.type === "wiki";
        if (change.visibility === "secret") {
          if (change.granted) {
            const { data: existing } = await admin
              .from("explorations")
              .select("id")
              .eq("player_id", playerId)
              .eq(isWiki ? "entity_id" : "map_id", change.id)
              .is(isWiki ? "map_id" : "entity_id", null)
              .limit(1)
              .maybeSingle();
            if (!existing) {
              const payload = isWiki
                ? { player_id: playerId, entity_id: change.id, map_id: null }
                : { player_id: playerId, map_id: change.id, entity_id: null };
              const { error } = await admin.from("explorations").insert(payload);
              if (error) throw new Error(error.message);
            }
          } else {
            const { error } = await admin
              .from("explorations")
              .delete()
              .eq("player_id", playerId)
              .eq(isWiki ? "entity_id" : "map_id", change.id);
            if (error) throw new Error(error.message);
          }
        } else if (change.visibility === "selective") {
          if (change.granted) {
            const { data: existingPerm } = await admin
              .from("entity_permissions")
              .select("id")
              .eq("campaign_id", campaignId)
              .eq("user_id", playerId)
              .eq("entity_type", change.type)
              .eq("entity_id", change.id)
              .limit(1)
              .maybeSingle();
            if (!existingPerm) {
              const { error } = await admin.from("entity_permissions").insert({
                campaign_id: campaignId,
                user_id: playerId,
                entity_type: change.type,
                entity_id: change.id,
              });
              if (error) throw new Error(error.message);
            }
          } else {
            const { error } = await admin
              .from("entity_permissions")
              .delete()
              .eq("campaign_id", campaignId)
              .eq("user_id", playerId)
              .eq("entity_type", change.type)
              .eq("entity_id", change.id);
            if (error) throw new Error(error.message);
          }
        }
      }
    },

    onMemberAddedSideEffects: async (campaignId, playerId) => {
      if (campaignId === ELDARIA_CAMPAIGN_ID) {
        try {
          revalidatePath("/dashboard");
          await sendJoinCampaignEmailIfEnabled(campaignId, playerId);
        } catch (err) {
          console.error("[mobile/manage] Eldaria welcome email failed", err);
        }
      }
    },

    onCharacterAssignedSideEffects: async (_campaignId, characterName, playerId) => {
      try {
        const paused = await getNotificationsPaused();
        const optedOut = await hasNotificationsDisabled(playerId);
        if (!paused && !optedOut) {
          const { data: authUser } = await admin.auth.admin.getUserById(playerId);
          const toEmail = authUser?.user?.email;
          if (toEmail) {
            void sendEmail({
              to: toEmail,
              subject: `Ti è stato assegnato un Personaggio: ${characterName}`,
              html: wrapInTemplate(
                `<p>Il Master ti ha assegnato il personaggio <strong>${escapeHtml(characterName)}</strong>.</p><p>Scopri il tuo background e la tua scheda sull'app e sul sito.</p>`,
              ),
            });
          }
        }
      } catch (err) {
        console.error("[mobile/manage] character assignment email failed", err);
      }
    },

    onCampaignUpdatedSideEffects: async (campaignId, becamePublic, campaignName, metaChanged) => {
      if (metaChanged) {
        try {
          await syncCampaignMetaToCampaignMemory(admin, campaignId);
        } catch (err) {
          console.error("[mobile/manage] syncCampaignMetaToCampaignMemory failed", err);
        }
      }
      if (becamePublic) {
        try {
          const playerEmails = await getPlayerEmails();
          if (playerEmails.length > 0) {
            void sendEmail({
              to: process.env.GMAIL_USER ?? "",
              bcc: playerEmails,
              subject: `Nuova Campagna Disponibile: ${campaignName || "Campagna"}`,
              html: wrapInTemplate(
                `<p>La campagna <strong>${escapeHtml(campaignName || "Campagna")}</strong> è ora pubblica.</p><p>Accedi all'app o al sito per scoprirla e iscriverti alle sessioni.</p>`,
              ),
            });
          }
        } catch (err) {
          console.error("[mobile/manage] public campaign email failed", err);
        }
      }
    },

    onSignupStatusSideEffects: async (_campaignId, sessionId, playerId, prevStatus, nextStatus) => {
      if (nextStatus === "attended" && prevStatus !== "attended") {
        try {
          await incrementSessionsAttendedWithAdmin(admin, playerId);
        } catch (err) {
          console.error("[mobile/manage] incrementSessionsAttended failed", err);
        }
      }
      if (nextStatus === "approved" && prevStatus !== "approved") {
        try {
          const paused = await getNotificationsPaused();
          const optedOut = await hasNotificationsDisabled(playerId);
          if (!paused && !optedOut) {
            const { data: sessionRow } = await admin
              .from("sessions")
              .select("title, scheduled_at")
              .eq("id", sessionId)
              .maybeSingle();
            const title = (sessionRow?.title ?? "").trim() || "Sessione";
            const { data: authUser } = await admin.auth.admin.getUserById(playerId);
            const toEmail = authUser?.user?.email;
            if (toEmail) {
              const dateLabel = sessionRow?.scheduled_at
                ? formatSessionInRome(sessionRow.scheduled_at, "EEEE d MMMM yyyy, HH:mm", { locale: it })
                : "";
              void sendEmail({
                to: toEmail,
                subject: "Prenotazione Confermata!",
                html: wrapInTemplate(
                  `<p>Il Master ti ha accettato per la sessione <strong>${escapeHtml(title)}</strong>${dateLabel ? ` del ${escapeHtml(dateLabel)}` : ""}.</p><p>Prepara i dadi!</p>`,
                ),
              });
            }
          }
        } catch (err) {
          console.error("[mobile/manage] signup approval email failed", err);
        }
      }
    },

    onSessionCreatedSideEffects: async (_campaignId, scheduledAt) => {
      try {
        const playerEmails = await getPlayerEmails();
        if (playerEmails.length > 0) {
          const dateLabel = formatSessionInRome(scheduledAt, "EEEE d MMMM yyyy, HH:mm", { locale: it });
          void sendEmail({
            to: process.env.GMAIL_USER ?? "",
            bcc: playerEmails,
            subject: `Nuova Sessione in Calendario per ${dateLabel}`,
            html: wrapInTemplate(
              `<p>È stata inserita una nuova sessione in calendario per il <strong>${escapeHtml(dateLabel)}</strong>.</p><p>Accedi al sito per iscriverti.</p>`,
            ),
          });
        }
      } catch (err) {
        console.error("[mobile/manage] session created email failed", err);
      }
    },

    revalidateCampaign: (campaignId: string) => {
      try {
        revalidatePath(`/campaigns/${campaignId}`);
        revalidatePath("/dashboard");
      } catch {
        // Ignore outside Next request lifecycle (e.g. unit tests)
      }
    },
  };
}
