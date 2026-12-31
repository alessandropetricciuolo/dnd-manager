import { ELDARIA_CAMPAIGN_ID } from "@/lib/eldaria-welcome";
import { sessionFormLocalToUtcIso } from "@/lib/session-datetime";
import {
  getReviewCampaignId,
  isReviewCampaignOwner,
  resolveTrustedProfileRole,
} from "../../../mobile/src/auth/access";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

const WIKI_GROUP_LABELS: Record<string, string> = {
  npc: "PNG",
  monster: "Mostri",
  location: "Luoghi",
  item: "Oggetti",
  faction: "Fazioni",
  lore: "Lore / Cronaca",
};

export interface RawManageProfileRow {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  display_name?: string | null;
  nickname?: string | null;
  avatar_url?: string | null;
  role?: string | null;
}

export function formatManagePersonLabel(p: RawManageProfileRow | null | undefined): string {
  if (!p) return "Avventuriero";
  const full = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
  if (full) return full;
  if (p.display_name?.trim()) return p.display_name.trim();
  if (p.nickname?.trim()) return p.nickname.trim();
  return `Utente ${p.id.slice(0, 8)}`;
}

export interface MobileManageCampaignRow {
  id: string;
  name: string;
  description: string | null;
  type: "oneshot" | "quest" | "long" | "torneo" | string | null;
  gm_id: string | null;
  is_public: boolean;
  concluded_at?: string | null;
  is_long_campaign?: boolean | null;
  long_registrations_open?: boolean | null;
  player_primer?: string | null;
  image_url?: string | null;
}

export interface MobileManagePartyRow {
  id: string;
  campaign_id: string;
  name: string;
  color: string | null;
  description: string | null;
}

export interface MobileManageMemberRow {
  player_id: string;
  party_id: string | null;
  xp_earned?: number | null;
}

export interface MobileManageCharacterRow {
  id: string;
  campaign_id: string;
  name: string;
  current_xp: number | null;
  assigned_to: string | null;
}

export interface MobileManageSessionRow {
  id: string;
  campaign_id: string | null;
  title: string | null;
  scheduled_at: string;
  status: string;
  max_players: number;
  notes?: string | null;
  location?: string | null;
  dm_id?: string | null;
  party_id?: string | null;
  chapter_title?: string | null;
  session_summary?: string | null;
  gm_private_notes?: string | null;
}

export interface MobileManageSignupRow {
  id: string;
  session_id: string;
  player_id: string;
  status: string;
  signed_up_at?: string | null;
  created_at?: string | null;
}

export interface MobileContentAccessItem {
  id: string;
  type: "wiki" | "map";
  name: string;
  groupLabel: string;
  visibility: "public" | "selective" | "secret";
  hasAccess: boolean;
}

export interface MobileCampaignManageDependencies {
  authenticateBearer: (accessToken: string) => Promise<{
    id: string;
    appMetadata: unknown;
  } | null>;
  getProfile: (userId: string) => Promise<RawManageProfileRow | null>;
  getProfilesByIds: (userIds: string[]) => Promise<RawManageProfileRow[]>;
  listAllProfilesForGuildGm: () => Promise<RawManageProfileRow[]>;
  getCampaign: (campaignId: string) => Promise<MobileManageCampaignRow | null>;
  listParties: (campaignId: string) => Promise<MobileManagePartyRow[]>;
  createParty: (
    campaignId: string,
    input: { name: string; color: string | null; description: string | null },
  ) => Promise<MobileManagePartyRow>;
  deleteParty: (campaignId: string, partyId: string) => Promise<boolean>;
  listMembers: (campaignId: string) => Promise<MobileManageMemberRow[]>;
  insertMember: (
    campaignId: string,
    playerId: string,
    partyId: string | null,
  ) => Promise<{ duplicate?: boolean }>;
  updateMemberParty: (
    campaignId: string,
    playerId: string,
    partyId: string | null,
  ) => Promise<void>;
  deleteMember: (campaignId: string, playerId: string) => Promise<void>;
  listCampaignSessions: (campaignId: string) => Promise<MobileManageSessionRow[]>;
  getSession: (sessionId: string) => Promise<MobileManageSessionRow | null>;
  createSessionRow: (input: {
    campaign_id: string;
    title: string | null;
    scheduled_at: string;
    max_players: number;
    location: string | null;
    notes: string | null;
    gm_private_notes: string | null;
    dm_id: string | null;
    party_id: string | null;
    chapter_title: string | null;
  }) => Promise<MobileManageSessionRow>;
  updateSessionRow: (
    sessionId: string,
    patch: Record<string, unknown>,
  ) => Promise<MobileManageSessionRow | null>;
  deleteSessionRow: (sessionId: string, campaignId: string) => Promise<void>;
  listSessionSignups: (sessionId: string) => Promise<MobileManageSignupRow[]>;
  listApprovedPlayerIdsAcrossSessions: (sessionIds: string[]) => Promise<string[]>;
  insertSessionSignups: (
    rows: Array<{ session_id: string; player_id: string; status: string }>,
  ) => Promise<{ duplicate?: boolean }>;
  getSignupById: (signupId: string) => Promise<MobileManageSignupRow | null>;
  updateSignupStatusRow: (signupId: string, status: string) => Promise<void>;
  deleteSignupRow: (signupId: string) => Promise<void>;
  getCharacterForAssign: (characterId: string) => Promise<MobileManageCharacterRow | null>;
  setCharacterAssignee: (
    characterId: string,
    playerId: string | null,
    actorId: string,
    campaignId: string,
    previousAssignee: string | null,
  ) => Promise<{ ok: boolean; error?: string }>;
  updateCampaignRow: (
    campaignId: string,
    patch: Record<string, unknown>,
  ) => Promise<MobileManageCampaignRow>;
  listContentItemsForCampaign: (
    campaignId: string,
    includeAdminOnly: boolean,
  ) => Promise<{
    wiki: Array<{
      id: string;
      name: string;
      type: string;
      visibility: "public" | "selective" | "secret";
    }>;
    maps: Array<{
      id: string;
      name: string;
      visibility: "public" | "selective" | "secret";
    }>;
  }>;
  getPlayerUnlocks: (
    campaignId: string,
    playerId: string,
  ) => Promise<{
    unlockedWikiIds: Set<string>;
    unlockedMapIds: Set<string>;
    selectiveWikiIds: Set<string>;
    selectiveMapIds: Set<string>;
  }>;
  applyPlayerContentChanges: (
    campaignId: string,
    playerId: string,
    changes: Array<{
      id: string;
      type: "wiki" | "map";
      visibility: "selective" | "secret";
      granted: boolean;
    }>,
  ) => Promise<void>;
  onMemberAddedSideEffects?: (campaignId: string, playerId: string) => Promise<void>;
  onCharacterAssignedSideEffects?: (
    campaignId: string,
    characterName: string,
    playerId: string,
  ) => Promise<void>;
  onCampaignUpdatedSideEffects?: (
    campaignId: string,
    becamePublic: boolean,
    campaignName: string,
    metaChanged: boolean,
  ) => Promise<void>;
  onSignupStatusSideEffects?: (
    campaignId: string,
    sessionId: string,
    playerId: string,
    prevStatus: string,
    nextStatus: string,
  ) => Promise<void>;
  onSessionCreatedSideEffects?: (
    campaignId: string,
    scheduledAt: string,
  ) => Promise<void>;
  concludeCampaign?: (campaignId: string, actorId: string) => Promise<string | null>;
  revalidateCampaign?: (campaignId: string) => void;
}

export interface AuthorizedGmActor {
  userId: string;
  role: "player" | "gm" | "admin";
  isAdmin: boolean;
  isReviewGm: boolean;
  canEditCampaignSettings: boolean;
  campaign: MobileManageCampaignRow;
  callerProfile: RawManageProfileRow;
}

async function authorizeGmForCampaign(
  campaignId: string,
  bearerToken: string | null,
  deps: MobileCampaignManageDependencies,
): Promise<
  | { ok: true; status: 200; actor: AuthorizedGmActor }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(campaignId)) {
    return { ok: false, status: 400, error: "invalid_campaign_id" };
  }
  if (!bearerToken?.trim()) {
    return { ok: false, status: 401, error: "auth_required" };
  }

  const authUser = await deps.authenticateBearer(bearerToken.trim());
  if (!authUser) {
    return { ok: false, status: 401, error: "auth_required" };
  }

  const [callerProfile, campaign] = await Promise.all([
    deps.getProfile(authUser.id),
    deps.getCampaign(campaignId),
  ]);

  const role = resolveTrustedProfileRole(callerProfile?.role);
  if (!role || !callerProfile) {
    return { ok: false, status: 403, error: "forbidden" };
  }
  if (!campaign) {
    return { ok: false, status: 404, error: "campaign_not_found" };
  }

  const reviewCampaignId = getReviewCampaignId(authUser.appMetadata);
  const reviewOwner = isReviewCampaignOwner(role, authUser.id, reviewCampaignId, {
    id: campaign.id,
    gm_id: campaign.gm_id,
    is_public: campaign.is_public,
  });

  // If review_gm_campaign_id is set on any account, strictly confine to that single campaign
  if (reviewCampaignId && campaign.id.toLowerCase() !== reviewCampaignId) {
    return { ok: false, status: 403, error: "forbidden" };
  }

  const isRealGmOrAdmin = (role === "gm" || role === "admin") && !reviewCampaignId;
  if (!isRealGmOrAdmin && !reviewOwner) {
    return { ok: false, status: 403, error: "forbidden" };
  }

  return {
    ok: true,
    status: 200,
    actor: {
      userId: authUser.id,
      role,
      isAdmin: role === "admin" && !reviewCampaignId,
      isReviewGm: reviewOwner || Boolean(reviewCampaignId),
      canEditCampaignSettings: isRealGmOrAdmin,
      campaign,
      callerProfile,
    },
  };
}

export async function getMobileCampaignManagementSnapshot(
  campaignId: string,
  bearerToken: string | null,
  deps: MobileCampaignManageDependencies,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authorizeGmForCampaign(campaignId, bearerToken, deps);
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }
  const { actor } = auth;
  const { campaign } = actor;
  const isEldaria = campaign.id === ELDARIA_CAMPAIGN_ID;
  const isLong = campaign.type === "long";

  const [parties, members, sessions] = await Promise.all([
    deps.listParties(campaign.id),
    deps.listMembers(campaign.id),
    deps.listCampaignSessions(campaign.id),
  ]);

  const partyNameById = new Map(parties.map((p) => [p.id, p.name]));
  const memberByPlayerId = new Map(members.map((m) => [m.player_id, m]));

  // Approved/attended session players for character eligibility (matching web getCampaignEligiblePlayers)
  const sessionIds = sessions
    .filter(s => campaign.type !== "oneshot" || s.status === "scheduled")
    .map(s => s.id);
  const sessionPlayerIds =
    sessionIds.length > 0 ? await deps.listApprovedPlayerIdsAcrossSessions(sessionIds) : [];

  const knownPlayerIds = Array.from(
    new Set([...members.map((m) => m.player_id), ...sessionPlayerIds]),
  );

  let allProfiles: RawManageProfileRow[] = [];
  let knownProfiles: RawManageProfileRow[] = [];
  if (actor.isReviewGm) {
    // Strictly confine profile resolution for review GM to demo participants + self
    knownProfiles = await deps.getProfilesByIds(
      Array.from(new Set([...knownPlayerIds, actor.userId])),
    );
  } else {
    allProfiles = await deps.listAllProfilesForGuildGm();
    knownProfiles = allProfiles;
  }

  const profileById = new Map(knownProfiles.map((p) => [p.id, p]));

  const formattedMembers = members
    .map((m) => {
      const p = profileById.get(m.player_id);
      return {
        player_id: m.player_id,
        player_name: formatManagePersonLabel(p ?? { id: m.player_id }),
        avatar_url: p?.avatar_url ?? null,
        party_id: m.party_id ?? null,
        party_name: m.party_id ? partyNameById.get(m.party_id) ?? null : null,
        xp_earned: typeof m.xp_earned === "number" ? m.xp_earned : 0,
      };
    })
    .sort((a, b) => a.player_name.localeCompare(b.player_name, "it"));

  const assignablePlayersForCampaign =
    !actor.isReviewGm && isLong
      ? allProfiles
          .filter(
            (p) =>
              p.role !== "gm" &&
              p.role !== "admin" &&
              !memberByPlayerId.has(p.id),
          )
          .map((p) => ({
            id: p.id,
            label: formatManagePersonLabel(p),
            avatar_url: p.avatar_url ?? null,
          }))
          .sort((a, b) => a.label.localeCompare(b.label, "it"))
      : [];

  const gmAdminOptions = actor.isReviewGm
    ? [{ id: actor.userId, label: formatManagePersonLabel(actor.callerProfile) }]
    : allProfiles
        .filter((p) => p.role === "gm" || p.role === "admin")
        .map((p) => ({
          id: p.id,
          label: formatManagePersonLabel(p),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "it"));

  const eligibleMap = new Map<
    string,
    {
      id: string;
      label: string;
      isMaster?: boolean;
      party_id: string | null;
      party_name: string | null;
    }
  >();

  for (const pid of campaign.type === "oneshot" ? sessionPlayerIds : knownPlayerIds) {
    const p = profileById.get(pid);
    const mem = memberByPlayerId.get(pid);
    const partyId = mem?.party_id ?? null;
    eligibleMap.set(pid, {
      id: pid,
      label: formatManagePersonLabel(p ?? { id: pid }),
      party_id: partyId,
      party_name: partyId ? partyNameById.get(partyId) ?? null : null,
    });
  }

  // Eldaria allows assigning characters to Guild Masters as well (matching web page.tsx)
  if (isEldaria && !actor.isReviewGm) {
    for (const gm of gmAdminOptions) {
      if (!eligibleMap.has(gm.id)) {
        eligibleMap.set(gm.id, {
          id: gm.id,
          label: `${gm.label} (Master)`,
          isMaster: true,
          party_id: null,
          party_name: null,
        });
      }
    }
  }

  const eligibleCharacterAssignees = Array.from(eligibleMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label, "it"),
  );

  return {
    status: 200,
    body: {
      campaign: {
        id: campaign.id,
        name: campaign.name,
        description: campaign.description ?? null,
        type: campaign.type ?? "quest",
        gm_id: campaign.gm_id ?? null,
        is_public: Boolean(campaign.is_public),
        is_long_campaign: Boolean(campaign.is_long_campaign || isLong),
        long_registrations_open: campaign.long_registrations_open !== false,
        player_primer: campaign.player_primer ?? null,
        image_url: campaign.image_url ?? null,
        is_eldaria: isEldaria,
        concluded_at: campaign.concluded_at ?? null,
      },
      viewer: {
        isReviewGm: actor.isReviewGm,
        canEditCampaignSettings: actor.canEditCampaignSettings,
        isAdmin: actor.isAdmin,
      },
      parties,
      members: formattedMembers,
      assignablePlayersForCampaign,
      eligibleCharacterAssignees,
      gmAdminOptions,
    },
  };
}

export async function executeMobileCampaignManageAction(
  campaignId: string,
  bearerToken: string | null,
  payload: Record<string, unknown> | null,
  deps: MobileCampaignManageDependencies,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authorizeGmForCampaign(campaignId, bearerToken, deps);
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }
  const { actor } = auth;
  const { campaign } = actor;
  const action = typeof payload?.action === "string" ? payload.action : "";

  if (campaign.concluded_at && action !== "conclude_campaign") {
    return { status: 409, body: { error: "campaign_concluded", message: "La campagna è conclusa." } };
  }
  switch (action) {
    case "add_member": {
      if (campaign.type !== "long") {
        return {
          status: 400,
          body: { error: "long_campaign_only", message: "La lista membri riguarda solo le campagne Long." },
        };
      }
      if (actor.isReviewGm) {
        return {
          status: 403,
          body: {
            error: "review_gm_restricted",
            message: "Nell'account demo non è possibile iscrivere utenti esterni.",
          },
        };
      }
      const playerId = typeof payload?.playerId === "string" ? payload.playerId.trim() : "";
      const partyIdRaw = typeof payload?.partyId === "string" ? payload.partyId.trim() : "";
      const partyId = partyIdRaw || null;
      if (!isValidUuid(playerId)) {
        return { status: 400, body: { error: "invalid_player_id", message: "Giocatore non valido." } };
      }
      if (partyId && !isValidUuid(partyId)) {
        return { status: 400, body: { error: "invalid_party_id", message: "Gruppo non valido." } };
      }
      if (partyId) {
        const parties = await deps.listParties(campaign.id);
        if (!parties.some((p) => p.id === partyId)) {
          return { status: 400, body: { error: "party_not_found", message: "Gruppo non trovato in questa campagna." } };
        }
      }
      const targetProfile = await deps.getProfile(playerId);
      if (!targetProfile) {
        return { status: 404, body: { error: "player_not_found", message: "Giocatore non trovato." } };
      }
      if (targetProfile.role === "gm" || targetProfile.role === "admin") {
        return {
          status: 400,
          body: { error: "invalid_role", message: "Non puoi iscrivere un GM/Admin come giocatore." },
        };
      }
      const inserted = await deps.insertMember(campaign.id, playerId, partyId);
      if (inserted.duplicate) {
        return {
          status: 409,
          body: { error: "already_member", message: "Giocatore già iscritto alla campagna." },
        };
      }
      if (deps.onMemberAddedSideEffects) {
        await deps.onMemberAddedSideEffects(campaign.id, playerId);
      }
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: { ok: true, message: "Giocatore aggiunto alla campagna." },
      };
    }

    case "remove_member": {
      const playerId = typeof payload?.playerId === "string" ? payload.playerId.trim() : "";
      if (!isValidUuid(playerId)) {
        return { status: 400, body: { error: "invalid_player_id", message: "Giocatore non valido." } };
      }
      await deps.deleteMember(campaign.id, playerId);
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: { ok: true, message: "Membro rimosso dalla campagna." },
      };
    }

    case "assign_member_party": {
      const playerId = typeof payload?.playerId === "string" ? payload.playerId.trim() : "";
      const partyIdRaw = typeof payload?.partyId === "string" ? payload.partyId.trim() : "";
      const partyId = partyIdRaw || null;
      if (!isValidUuid(playerId)) {
        return { status: 400, body: { error: "invalid_player_id", message: "Giocatore non valido." } };
      }
      if (partyId) {
        if (!isValidUuid(partyId)) {
          return { status: 400, body: { error: "invalid_party_id", message: "Gruppo non valido." } };
        }
        const parties = await deps.listParties(campaign.id);
        if (!parties.some((p) => p.id === partyId)) {
          return { status: 400, body: { error: "party_not_found", message: "Gruppo non valido per questa campagna." } };
        }
      }
      await deps.updateMemberParty(campaign.id, playerId, partyId);
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: { ok: true, message: "Gruppo aggiornato." },
      };
    }

    case "create_party": {
      if (campaign.type !== "long") {
        return {
          status: 400,
          body: { error: "long_campaign_only", message: "I gruppi sono previsti solo per le campagne Long." },
        };
      }
      const name = typeof payload?.name === "string" ? payload.name.trim() : "";
      const color = typeof payload?.color === "string" && payload.color.trim() ? payload.color.trim() : null;
      const description =
        typeof payload?.description === "string" && payload.description.trim()
          ? payload.description.trim()
          : null;
      if (!name) {
        return { status: 400, body: { error: "missing_name", message: "Il nome del gruppo è obbligatorio." } };
      }
      const party = await deps.createParty(campaign.id, { name, color, description });
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: { ok: true, party, message: "Gruppo creato." },
      };
    }

    case "delete_party": {
      const partyId = typeof payload?.partyId === "string" ? payload.partyId.trim() : "";
      if (!isValidUuid(partyId)) {
        return { status: 400, body: { error: "invalid_party_id", message: "Gruppo non valido." } };
      }
      const deleted = await deps.deleteParty(campaign.id, partyId);
      if (!deleted) {
        return { status: 404, body: { error: "party_not_found", message: "Gruppo non trovato in questa campagna." } };
      }
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: { ok: true, message: "Gruppo eliminato." },
      };
    }

    case "assign_character": {
      const characterId = typeof payload?.characterId === "string" ? payload.characterId.trim() : "";
      const rawPlayerId = payload?.playerId;
      const playerId =
        typeof rawPlayerId === "string" && rawPlayerId.trim() ? rawPlayerId.trim() : null;
      if (!isValidUuid(characterId)) {
        return { status: 400, body: { error: "invalid_character_id", message: "Personaggio non valido." } };
      }
      if (playerId !== null && !isValidUuid(playerId)) {
        return { status: 400, body: { error: "invalid_player_id", message: "Giocatore non valido." } };
      }

      const char = await deps.getCharacterForAssign(characterId);
      if (!char || char.campaign_id !== campaign.id) {
        return { status: 404, body: { error: "character_not_found", message: "Personaggio non trovato in questa campagna." } };
      }

      if (actor.isReviewGm && playerId !== null) {
        const demoMembers = await deps.listMembers(campaign.id);
        if (!demoMembers.some((m) => m.player_id === playerId) && playerId !== actor.userId) {
          return { status: 403, body: { error: "review_gm_restricted", message: "Giocatore fuori dal perimetro demo." } };
        }
      }

      const res = await deps.setCharacterAssignee(
        char.id,
        playerId,
        actor.userId,
        campaign.id,
        char.assigned_to ?? null,
      );
      if (!res.ok) {
        return {
          status: 500,
          body: { error: "assign_failed", message: res.error === "oneshot_booking_required"
            ? "Per assegnare il PG serve una prenotazione confermata a un tavolo aperto."
            : res.error || "Errore nell'assegnazione del personaggio." },
        };
      }

      if (playerId && !actor.isReviewGm && deps.onCharacterAssignedSideEffects) {
        await deps.onCharacterAssignedSideEffects(campaign.id, char.name, playerId);
      }
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: {
          ok: true,
          assigned_to: playerId,
          message: playerId ? "Personaggio assegnato al giocatore." : "Personaggio scollegato.",
        },
      };
    }

    case "conclude_campaign": {
      if (!actor.canEditCampaignSettings) {
        return { status: 403, body: { error: "forbidden" } };
      }
      if (!deps.concludeCampaign || !["quest", "long"].includes(campaign.type ?? "")) {
        return { status: 400, body: { error: "campaign_conclusion_unsupported" } };
      }
      const error = await deps.concludeCampaign(campaign.id, actor.userId);
      if (error) {
        return { status: 409, body: { error: "campaign_conclusion_failed", message: error } };
      }
      deps.revalidateCampaign?.(campaign.id);
      return { status: 200, body: { ok: true, message: "Campagna conclusa." } };
    }

    case "update_campaign_settings": {
      if (!actor.canEditCampaignSettings) {
        return {
          status: 403,
          body: {
            error: "review_gm_readonly_settings",
            message: "Le impostazioni della campagna demo sono in sola lettura per l'account di review.",
          },
        };
      }

      const patch: Record<string, unknown> = {};
      let metaChanged = false;
      let becamePublic = false;

      if (typeof payload?.name === "string") {
        const trimmedName = payload.name.trim();
        if (!trimmedName) {
          return { status: 400, body: { error: "missing_name", message: "Il titolo della campagna è obbligatorio." } };
        }
        patch.name = trimmedName;
        metaChanged = true;
      }

      if (payload?.description !== undefined) {
        patch.description =
          typeof payload.description === "string" && payload.description.trim()
            ? payload.description.trim()
            : null;
        metaChanged = true;
      }

      if (typeof payload?.isPublic === "boolean") {
        patch.is_public = payload.isPublic;
        if (payload.isPublic && !campaign.is_public) {
          becamePublic = true;
        }
      }

      if (typeof payload?.longRegistrationsOpen === "boolean") {
        if (campaign.type !== "long" || campaign.id === ELDARIA_CAMPAIGN_ID) {
          return {
            status: 400,
            body: {
              error: "registrations_toggle_unsupported",
              message: "L'apertura/chiusura iscrizioni autonome non è applicabile a questa campagna.",
            },
          };
        }
        patch.long_registrations_open = payload.longRegistrationsOpen;
      }

      if (payload?.playerPrimer !== undefined) {
        patch.player_primer =
          typeof payload.playerPrimer === "string" && payload.playerPrimer.trim()
            ? payload.playerPrimer.trim()
            : null;
        if (patch.player_primer !== null) {
          patch.is_long_campaign = true;
        }
      }

      if (Object.keys(patch).length === 0) {
        return { status: 200, body: { ok: true, campaign, message: "Nessuna modifica." } };
      }

      const updated = await deps.updateCampaignRow(campaign.id, patch);
      if (deps.onCampaignUpdatedSideEffects) {
        await deps.onCampaignUpdatedSideEffects(
          campaign.id,
          becamePublic,
          updated.name,
          metaChanged,
        );
      }
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: {
          ok: true,
          campaign: {
            id: updated.id,
            name: updated.name,
            description: updated.description ?? null,
            type: updated.type ?? "quest",
            gm_id: updated.gm_id ?? null,
            is_public: Boolean(updated.is_public),
            is_long_campaign: Boolean(updated.is_long_campaign || updated.type === "long"),
            long_registrations_open: updated.long_registrations_open !== false,
            player_primer: updated.player_primer ?? null,
            image_url: updated.image_url ?? null,
            is_eldaria: updated.id === ELDARIA_CAMPAIGN_ID,
          },
          message: "Impostazioni campagna salvate.",
        },
      };
    }

    case "create_session": {
      const dateRaw = typeof payload?.date === "string" ? payload.date.trim() : "";
      const timeRaw = typeof payload?.time === "string" && payload.time.trim() ? payload.time.trim() : "20:00";
      let scheduledAtIso: string;
      if (dateRaw) {
        try {
          scheduledAtIso = sessionFormLocalToUtcIso(
            dateRaw,
            timeRaw.includes(":") ? timeRaw : `${timeRaw}:00`,
          );
        } catch {
          return { status: 400, body: { error: "invalid_date", message: "Data o orario non validi." } };
        }
      } else {
        const scheduledAt =
          typeof payload?.scheduled_at === "string" ? payload.scheduled_at.trim() : "";
        if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) {
          return { status: 400, body: { error: "invalid_date", message: "Data o orario non validi." } };
        }
        scheduledAtIso = new Date(scheduledAt).toISOString();
      }
      const maxPlayersRaw = Number(payload?.max_players ?? 6);
      const maxPlayers = Number.isFinite(maxPlayersRaw)
        ? Math.max(1, Math.min(20, Math.round(maxPlayersRaw)))
        : 6;
      const rawLocation =
        typeof payload?.location === "string" && payload.location.trim()
          ? payload.location.trim()
          : null;
      const rawNotes =
        typeof payload?.notes === "string" && payload.notes.trim() ? payload.notes.trim() : null;
      const notes = rawNotes ?? rawLocation ?? null;
      const gmPrivateNotes =
        typeof payload?.gm_private_notes === "string" && payload.gm_private_notes.trim()
          ? payload.gm_private_notes.trim()
          : null;
      const dmIdRaw =
        typeof payload?.dm_id === "string" && payload.dm_id.trim() ? payload.dm_id.trim() : null;
      const dmId = actor.isReviewGm
        ? actor.userId
        : dmIdRaw && isValidUuid(dmIdRaw)
          ? dmIdRaw
          : actor.userId;

      const isLong = campaign.type === "long";
      const partyIdRaw =
        isLong && typeof payload?.party_id === "string" && payload.party_id.trim()
          ? payload.party_id.trim()
          : null;
      let partyId: string | null = null;
      if (partyIdRaw) {
        if (!isValidUuid(partyIdRaw)) {
          return { status: 400, body: { error: "invalid_party_id", message: "Gruppo non valido." } };
        }
        const parties = await deps.listParties(campaign.id);
        if (!parties.some((p) => p.id === partyIdRaw)) {
          return { status: 400, body: { error: "party_not_found", message: "Gruppo non valido per questa campagna." } };
        }
        partyId = partyIdRaw;
      }

      const chapterTitle =
        isLong && typeof payload?.chapter_title === "string" && payload.chapter_title.trim()
          ? payload.chapter_title.trim()
          : null;

      const created = await deps.createSessionRow({
        campaign_id: campaign.id,
        title: null,
        scheduled_at: scheduledAtIso,
        max_players: maxPlayers,
        location: null,
        notes,
        gm_private_notes: gmPrivateNotes,
        dm_id: dmId,
        party_id: partyId,
        chapter_title: chapterTitle,
      });

      let participantsAutoAdded = 0;
      if (isLong && partyId) {
        const members = await deps.listMembers(campaign.id);
        const partyPlayerIds = Array.from(
          new Set(
            members
              .filter((m) => m.party_id === partyId && isValidUuid(m.player_id))
              .map((m) => m.player_id),
          ),
        );
        if (partyPlayerIds.length > 0) {
          await deps.insertSessionSignups(
            partyPlayerIds.map((pid) => ({
              session_id: created.id,
              player_id: pid,
              status: "approved",
            })),
          );
          participantsAutoAdded = partyPlayerIds.length;
        }
      }

      if (!actor.isReviewGm && deps.onSessionCreatedSideEffects) {
        await deps.onSessionCreatedSideEffects(campaign.id, created.scheduled_at);
      }

      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: {
          ok: true,
          session: created,
          participantsAutoAdded,
          message:
            participantsAutoAdded > 0
              ? `Sessione creata! Partecipanti del gruppo aggiunti automaticamente (${participantsAutoAdded}).`
              : "Sessione creata!",
        },
      };
    }

    case "update_session": {
      const sessionId = typeof payload?.sessionId === "string" ? payload.sessionId.trim() : "";
      if (!isValidUuid(sessionId)) {
        return { status: 400, body: { error: "invalid_session_id", message: "Sessione non valida." } };
      }
      const existing = await deps.getSession(sessionId);
      if (!existing || existing.campaign_id !== campaign.id) {
        return { status: 404, body: { error: "session_not_found", message: "Sessione non trovata in questa campagna." } };
      }

      if (payload?.status === "completed") {
        return {
          status: 400,
          body: {
            error: "close_requires_pc_wizard",
            message:
              "La chiusura definitiva della sessione (con assegnazione PE, ore vissute e rilascio PG) si completa dal PC. Da mobile usa Presenze & Bozza XP.",
          },
        };
      }

      const patch: Record<string, unknown> = {};
      if (payload?.title !== undefined) {
        patch.title =
          typeof payload.title === "string" && payload.title.trim() ? payload.title.trim() : null;
      }
      const updDateRaw = typeof payload?.date === "string" ? payload.date.trim() : "";
      if (updDateRaw) {
        const updTimeRaw =
          typeof payload?.time === "string" && payload.time.trim() ? payload.time.trim() : "20:00";
        try {
          patch.scheduled_at = sessionFormLocalToUtcIso(
            updDateRaw,
            updTimeRaw.includes(":") ? updTimeRaw : `${updTimeRaw}:00`,
          );
        } catch {
          return { status: 400, body: { error: "invalid_date", message: "Data o orario non validi." } };
        }
      } else if (typeof payload?.scheduled_at === "string") {
        if (Number.isNaN(Date.parse(payload.scheduled_at))) {
          return { status: 400, body: { error: "invalid_date", message: "Data o orario non validi." } };
        }
        patch.scheduled_at = new Date(payload.scheduled_at).toISOString();
      }
      if (payload?.max_players !== undefined) {
        const mp = Number(payload.max_players);
        if (Number.isFinite(mp)) {
          patch.max_players = Math.max(1, Math.min(20, Math.round(mp)));
        }
      }
      if (payload?.location !== undefined) {
        patch.location =
          typeof payload.location === "string" && payload.location.trim()
            ? payload.location.trim()
            : null;
      }
      if (payload?.notes !== undefined) {
        patch.notes =
          typeof payload.notes === "string" && payload.notes.trim() ? payload.notes.trim() : null;
      }
      if (payload?.gm_private_notes !== undefined) {
        patch.gm_private_notes =
          typeof payload.gm_private_notes === "string" && payload.gm_private_notes.trim()
            ? payload.gm_private_notes.trim()
            : null;
      }
      if (payload?.dm_id !== undefined && !actor.isReviewGm) {
        const rawDm = typeof payload.dm_id === "string" && payload.dm_id.trim() ? payload.dm_id.trim() : null;
        if (rawDm && !isValidUuid(rawDm)) {
          return { status: 400, body: { error: "invalid_dm_id", message: "Master non valido." } };
        }
        patch.dm_id = rawDm;
      }
      if (payload?.party_id !== undefined && campaign.type === "long") {
        const rawParty =
          typeof payload.party_id === "string" && payload.party_id.trim()
            ? payload.party_id.trim()
            : null;
        if (rawParty) {
          if (!isValidUuid(rawParty)) {
            return { status: 400, body: { error: "invalid_party_id", message: "Gruppo non valido." } };
          }
          const parties = await deps.listParties(campaign.id);
          if (!parties.some((p) => p.id === rawParty)) {
            return { status: 400, body: { error: "party_not_found", message: "Gruppo non valido per questa campagna." } };
          }
        }
        patch.party_id = rawParty;
      }
      if (payload?.chapter_title !== undefined && campaign.type === "long") {
        patch.chapter_title =
          typeof payload.chapter_title === "string" && payload.chapter_title.trim()
            ? payload.chapter_title.trim()
            : null;
      }
      if (payload?.status === "scheduled" || payload?.status === "cancelled") {
        patch.status = payload.status;
      }

      const updated = await deps.updateSessionRow(sessionId, patch);
      deps.revalidateCampaign?.(campaign.id);
      return {
        status: 200,
        body: { ok: true, session: updated ?? { ...existing, ...patch }, message: "Sessione aggiornata." },
      };
    }

    case "delete_session": {
      const sessionId = typeof payload?.sessionId === "string" ? payload.sessionId.trim() : "";
      if (!isValidUuid(sessionId)) {
        return { status: 400, body: { error: "invalid_session_id", message: "Sessione non valida." } };
      }
      const existing = await deps.getSession(sessionId);
      if (!existing || existing.campaign_id !== campaign.id) {
        return { status: 404, body: { error: "session_not_found", message: "Sessione non trovata in questa campagna." } };
      }
      await deps.deleteSessionRow(sessionId, campaign.id);
      deps.revalidateCampaign?.(campaign.id);
      return { status: 200, body: { ok: true, message: "Sessione eliminata." } };
    }

    default:
      return { status: 400, body: { error: "unsupported_action", message: "Azione non supportata." } };
  }
}

export async function getMobilePlayerContentAccess(
  campaignId: string,
  playerId: string | null,
  bearerToken: string | null,
  deps: MobileCampaignManageDependencies,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authorizeGmForCampaign(campaignId, bearerToken, deps);
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }
  const { actor } = auth;
  if (!isValidUuid(playerId)) {
    return { status: 400, body: { error: "invalid_player_id", message: "Giocatore non valido." } };
  }

  const members = await deps.listMembers(campaignId);
  if (!members.some((m) => m.player_id === playerId)) {
    return {
      status: 400,
      body: { error: "not_campaign_member", message: "Il giocatore non appartiene a questa campagna Long." },
    };
  }

  const [catalog, unlocks] = await Promise.all([
    deps.listContentItemsForCampaign(campaignId, actor.isAdmin),
    deps.getPlayerUnlocks(campaignId, playerId),
  ]);

  const wikiItems: MobileContentAccessItem[] = catalog.wiki.map((w) => ({
    id: w.id,
    type: "wiki",
    name: w.name,
    groupLabel: WIKI_GROUP_LABELS[w.type] ?? "Wiki",
    visibility: w.visibility,
    hasAccess:
      w.visibility === "public"
        ? true
        : w.visibility === "secret"
          ? unlocks.unlockedWikiIds.has(w.id)
          : unlocks.selectiveWikiIds.has(w.id),
  }));

  const mapItems: MobileContentAccessItem[] = catalog.maps.map((m) => ({
    id: m.id,
    type: "map",
    name: m.name,
    groupLabel: "Mappe",
    visibility: m.visibility,
    hasAccess:
      m.visibility === "public"
        ? true
        : m.visibility === "secret"
          ? unlocks.unlockedMapIds.has(m.id)
          : unlocks.selectiveMapIds.has(m.id),
  }));

  const items = [...mapItems, ...wikiItems].sort((a, b) => a.name.localeCompare(b.name, "it"));
  return { status: 200, body: { items } };
}

export async function syncMobilePlayerContentAccess(
  campaignId: string,
  bearerToken: string | null,
  payload: Record<string, unknown> | null,
  deps: MobileCampaignManageDependencies,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authorizeGmForCampaign(campaignId, bearerToken, deps);
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }
  const { actor } = auth;

  const playerId = typeof payload?.playerId === "string" ? payload.playerId.trim() : "";
  const partyId = typeof payload?.partyId === "string" ? payload.partyId.trim() : "";
  const rawChanges = Array.isArray(payload?.changes) ? payload.changes : [];

  const members = await deps.listMembers(campaignId);
  let targetPlayerIds: string[] = [];

  if (partyId) {
    if (!isValidUuid(partyId)) {
      return { status: 400, body: { error: "invalid_party_id", message: "Gruppo non valido." } };
    }
    targetPlayerIds = members.filter((m) => m.party_id === partyId).map((m) => m.player_id);
    if (targetPlayerIds.length === 0) {
      return {
        status: 400,
        body: { error: "empty_party", message: "Nessun giocatore assegnato a questo gruppo." },
      };
    }
  } else if (isValidUuid(playerId)) {
    if (!members.some((m) => m.player_id === playerId)) {
      return {
        status: 400,
        body: { error: "not_campaign_member", message: "Il giocatore non appartiene a questa campagna." },
      };
    }
    targetPlayerIds = [playerId];
  } else {
    return { status: 400, body: { error: "missing_target", message: "Specifica un giocatore o un gruppo." } };
  }

  const catalog = await deps.listContentItemsForCampaign(campaignId, actor.isAdmin);
  const visibilityByKey = new Map<string, "public" | "selective" | "secret">();
  for (const w of catalog.wiki) visibilityByKey.set(`wiki:${w.id}`, w.visibility);
  for (const m of catalog.maps) visibilityByKey.set(`map:${m.id}`, m.visibility);

  const normalizedChanges: Array<{
    id: string;
    type: "wiki" | "map";
    visibility: "selective" | "secret";
    granted: boolean;
  }> = [];

  for (const raw of rawChanges) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const type = rec.type === "wiki" || rec.type === "map" ? rec.type : null;
    const granted = typeof rec.granted === "boolean" ? rec.granted : null;
    if (!isValidUuid(id) || !type || granted === null) continue;
    const vis = visibilityByKey.get(`${type}:${id}`);
    if (vis !== "selective" && vis !== "secret") continue;
    normalizedChanges.push({ id, type, visibility: vis, granted });
  }

  if (normalizedChanges.length === 0) {
    return { status: 200, body: { ok: true, message: "Nessuna modifica da applicare." } };
  }

  for (const pid of targetPlayerIds) {
    await deps.applyPlayerContentChanges(campaignId, pid, normalizedChanges);
  }

  deps.revalidateCampaign?.(campaignId);
  return {
    status: 200,
    body: {
      ok: true,
      updatedPlayersCount: targetPlayerIds.length,
      message:
        targetPlayerIds.length > 1
          ? `Sblocchi applicati a ${targetPlayerIds.length} membri del gruppo.`
          : "Sblocchi aggiornati.",
    },
  };
}

export async function getMobileSessionSignupsSnapshot(
  campaignId: string,
  sessionId: string,
  bearerToken: string | null,
  deps: MobileCampaignManageDependencies,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authorizeGmForCampaign(campaignId, bearerToken, deps);
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }
  if (!isValidUuid(sessionId)) {
    return { status: 400, body: { error: "invalid_session_id" } };
  }
  const { actor } = auth;
  const session = await deps.getSession(sessionId);
  if (!session || session.campaign_id !== actor.campaign.id) {
    return { status: 404, body: { error: "session_not_found" } };
  }

  const [signups, members] = await Promise.all([
    deps.listSessionSignups(sessionId),
    deps.listMembers(campaignId),
  ]);

  const signedPlayerIds = new Set(signups.map((s) => s.player_id));
  const isLong = actor.campaign.type === "long";

  let candidateProfilePool: RawManageProfileRow[] = [];
  if (actor.isReviewGm || isLong) {
    // Long campaigns (and review GM demo) only recruit from campaign_members!
    const neededIds = Array.from(
      new Set([...signups.map((s) => s.player_id), ...members.map((m) => m.player_id)]),
    );
    candidateProfilePool = neededIds.length > 0 ? await deps.getProfilesByIds(neededIds) : [];
  } else {
    candidateProfilePool = await deps.listAllProfilesForGuildGm();
  }

  const profileById = new Map(candidateProfilePool.map((p) => [p.id, p]));
  // Ensure any signup whose profile wasn't in candidateProfilePool is also resolved
  const missingSignupProfileIds = signups
    .map((s) => s.player_id)
    .filter((pid) => !profileById.has(pid));
  if (missingSignupProfileIds.length > 0) {
    const extra = await deps.getProfilesByIds(missingSignupProfileIds);
    for (const p of extra) profileById.set(p.id, p);
  }

  const formattedSignups = signups.map((s) => {
    const p = profileById.get(s.player_id);
    const label = formatManagePersonLabel(p ?? { id: s.player_id });
    return {
      id: s.id,
      session_id: s.session_id,
      player_id: s.player_id,
      status: s.status,
      signed_up_at: s.signed_up_at ?? s.created_at ?? null,
      created_at: s.created_at ?? null,
      playerProfile: {
        id: s.player_id,
        display_name: label,
        nickname: p?.nickname ?? label,
        avatar_url: p?.avatar_url ?? null,
      },
    };
  });

  const allowedMemberIds = isLong || actor.isReviewGm
    ? new Set(members.map((m) => m.player_id))
    : null;

  const candidates = Array.from(profileById.values())
    .filter((p) => {
      if (p.role === "gm" || p.role === "admin") return false;
      if (signedPlayerIds.has(p.id)) return false;
      if (allowedMemberIds && !allowedMemberIds.has(p.id)) return false;
      return true;
    })
    .map((p) => ({
      playerId: p.id,
      name: formatManagePersonLabel(p),
      avatarUrl: p.avatar_url ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "it"));

  return {
    status: 200,
    body: {
      signups: formattedSignups,
      candidates,
    },
  };
}

export async function executeMobileSessionSignupsAction(
  campaignId: string,
  sessionId: string,
  bearerToken: string | null,
  payload: Record<string, unknown> | null,
  deps: MobileCampaignManageDependencies,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authorizeGmForCampaign(campaignId, bearerToken, deps);
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }
  if (!isValidUuid(sessionId)) {
    return { status: 400, body: { error: "invalid_session_id", message: "Sessione non valida." } };
  }
  const { actor } = auth;
  const session = await deps.getSession(sessionId);
  if (!session || session.campaign_id !== actor.campaign.id) {
    return { status: 404, body: { error: "session_not_found", message: "Sessione non trovata." } };
  }

  const action = typeof payload?.action === "string" ? payload.action : "";

  if (action === "add_signup") {
    const playerId = typeof payload?.playerId === "string" ? payload.playerId.trim() : "";
    if (!isValidUuid(playerId)) {
      return { status: 400, body: { error: "invalid_player_id", message: "Giocatore non valido." } };
    }
    const targetProfile = await deps.getProfile(playerId);
    if (!targetProfile) {
      return { status: 404, body: { error: "player_not_found", message: "Giocatore non trovato." } };
    }
    if (targetProfile.role === "gm" || targetProfile.role === "admin") {
      return {
        status: 400,
        body: { error: "invalid_role", message: "Non puoi iscrivere un GM/Admin come giocatore." },
      };
    }

    if (actor.campaign.type === "long" || actor.isReviewGm) {
      const members = await deps.listMembers(campaignId);
      if (!members.some((m) => m.player_id === playerId)) {
        return {
          status: 400,
          body: {
            error: "not_campaign_member",
            message:
              "Nelle campagne Long puoi convocare alla sessione solo membri già iscritti alla campagna.",
          },
        };
      }
    }

    const res = await deps.insertSessionSignups([
      { session_id: sessionId, player_id: playerId, status: "approved" },
    ]);
    if (res.duplicate) {
      return {
        status: 409,
        body: { error: "already_signed_up", message: "Il giocatore è già iscritto a questa sessione." },
      };
    }
    deps.revalidateCampaign?.(campaignId);
    return {
      status: 200,
      body: { ok: true, message: "Giocatore convocato e approvato." },
    };
  }

  if (action === "update_status") {
    const signupId = typeof payload?.signupId === "string" ? payload.signupId.trim() : "";
    const status = typeof payload?.status === "string" ? payload.status.trim() : "";
    const allowedStatuses = new Set(["pending", "waitlist", "approved", "confirmed", "attended", "rejected", "absent"]);
    if (!isValidUuid(signupId) || !allowedStatuses.has(status)) {
      return { status: 400, body: { error: "invalid_input", message: "Stato o iscrizione non validi." } };
    }
    const existing = await deps.getSignupById(signupId);
    if (!existing || existing.session_id !== sessionId) {
      return { status: 404, body: { error: "signup_not_found", message: "Iscrizione non trovata." } };
    }
    await deps.updateSignupStatusRow(signupId, status);
    if (!actor.isReviewGm && deps.onSignupStatusSideEffects) {
      await deps.onSignupStatusSideEffects(
        campaignId,
        sessionId,
        existing.player_id,
        existing.status,
        status,
      );
    }
    deps.revalidateCampaign?.(campaignId);
    return { status: 200, body: { ok: true, message: "Stato iscrizione aggiornato." } };
  }

  if (action === "remove_signup") {
    const signupId = typeof payload?.signupId === "string" ? payload.signupId.trim() : "";
    if (!isValidUuid(signupId)) {
      return { status: 400, body: { error: "invalid_signup_id", message: "Iscrizione non valida." } };
    }
    const existing = await deps.getSignupById(signupId);
    if (!existing || existing.session_id !== sessionId) {
      return { status: 404, body: { error: "signup_not_found", message: "Iscrizione non trovata." } };
    }
    await deps.deleteSignupRow(signupId);
    deps.revalidateCampaign?.(campaignId);
    return { status: 200, body: { ok: true, message: "Iscritto rimosso dalla sessione." } };
  }

  return { status: 400, body: { error: "unsupported_action", message: "Azione non supportata." } };
}
