import assert from "node:assert/strict";
import test from "node:test";
import {
  executeMobileCampaignManageAction,
  executeMobileSessionSignupsAction,
  getMobileCampaignManagementSnapshot,
  getMobilePlayerContentAccess,
  getMobileSessionSignupsSnapshot,
  syncMobilePlayerContentAccess,
  type MobileCampaignManageDependencies,
  type MobileManageCampaignRow,
  type MobileManageCharacterRow,
  type MobileManageMemberRow,
  type MobileManagePartyRow,
  type MobileManageSessionRow,
  type MobileManageSignupRow,
  type RawManageProfileRow,
} from "../campaign-manage-service";

const ELDARIA_ID = "d9962add-4d55-42ef-bfd7-96eddfe49969";
const LONG_CAMP_ID = "11111111-2222-4333-8444-555555555555";
const DEMO_CAMP_ID = "22222222-3333-4444-8555-666666666666";

const GM_USER_ID = "aaaaaaaa-1111-4111-8111-111111111111";
const REVIEW_GM_ID = "bbbbbbbb-2222-4222-8222-222222222222";
const PLAYER_1_ID = "cccccccc-3333-4333-8333-333333333333";
const PLAYER_2_ID = "dddddddd-4444-4444-8444-444444444444";
const PARTY_1_ID = "eeeeeeee-5555-4555-8555-555555555555";
const CHAR_1_ID = "ffffffff-6666-4666-8666-666666666666";
const SESSION_1_ID = "77777777-7777-4777-8777-777777777777";
const WIKI_SEL_ID = "88888888-8888-4888-8888-888888888888";
const MAP_SEC_ID = "99999999-9999-4999-8999-999999999999";

function createFixture() {
  const profiles: RawManageProfileRow[] = [
    { id: GM_USER_ID, first_name: "Alessandro", last_name: "Master", role: "gm" },
    { id: REVIEW_GM_ID, first_name: "Reviewer", last_name: "Store", role: "player" },
    { id: PLAYER_1_ID, first_name: "Marco", last_name: "Rossi", role: "player" },
    { id: PLAYER_2_ID, first_name: "Giulia", last_name: "Bianchi", role: "player" },
  ];

  const campaigns: Record<string, MobileManageCampaignRow> = {
    [ELDARIA_ID]: {
      id: ELDARIA_ID,
      name: "Eldaria",
      description: "Mondo persistente",
      type: "long",
      gm_id: GM_USER_ID,
      is_public: true,
      is_long_campaign: true,
      long_registrations_open: false,
      player_primer: "# Inizia qui",
    },
    [LONG_CAMP_ID]: {
      id: LONG_CAMP_ID,
      name: "Cronache del Nord",
      description: "Campagna lunga",
      type: "long",
      gm_id: GM_USER_ID,
      is_public: false,
      is_long_campaign: true,
      long_registrations_open: true,
      player_primer: "# Guida",
    },
    [DEMO_CAMP_ID]: {
      id: DEMO_CAMP_ID,
      name: "Demo Privata Review",
      description: "Campagna demo",
      type: "long",
      gm_id: REVIEW_GM_ID,
      is_public: false,
      is_long_campaign: true,
      long_registrations_open: false,
      player_primer: null,
    },
  };

  const parties: MobileManagePartyRow[] = [
    { id: PARTY_1_ID, campaign_id: LONG_CAMP_ID, name: "Compagnia del Ferro", color: "#C89D49", description: null },
  ];

  const members: Record<string, MobileManageMemberRow[]> = {
    [ELDARIA_ID]: [{ player_id: PLAYER_1_ID, party_id: null, xp_earned: 300 }],
    [LONG_CAMP_ID]: [{ player_id: PLAYER_1_ID, party_id: PARTY_1_ID, xp_earned: 600 }],
    [DEMO_CAMP_ID]: [{ player_id: PLAYER_1_ID, party_id: null, xp_earned: 0 }],
  };

  const characters: Record<string, MobileManageCharacterRow> = {
    [CHAR_1_ID]: {
      id: CHAR_1_ID,
      campaign_id: LONG_CAMP_ID,
      name: "Thorin",
      current_xp: 600,
      assigned_to: null,
    },
  };

  const sessions: Record<string, MobileManageSessionRow> = {
    [SESSION_1_ID]: {
      id: SESSION_1_ID,
      campaign_id: LONG_CAMP_ID,
      title: "Capitolo 1",
      scheduled_at: "2026-12-05T20:00:00.000Z",
      status: "scheduled",
      max_players: 5,
    },
  };

  const signups: MobileManageSignupRow[] = [];
  const appliedContentChanges: Array<{ playerId: string; count: number }> = [];
  let memberAddedHookCalled = false;
  const sessionCreatedHooks: Array<{ campaignId: string; scheduledAt: string }> = [];
  let createdSessionSeq = 0;

  const deps: MobileCampaignManageDependencies = {
    authenticateBearer: async (token) => {
      if (token === "gm-token") return { id: GM_USER_ID, appMetadata: {} };
      if (token === "player-token") return { id: PLAYER_1_ID, appMetadata: {} };
      if (token === "review-gm-token") {
        return {
          id: REVIEW_GM_ID,
          appMetadata: { review_gm_campaign_id: DEMO_CAMP_ID },
        };
      }
      return null;
    },
    getProfile: async (id) => profiles.find((p) => p.id === id) ?? null,
    getProfilesByIds: async (ids) => profiles.filter((p) => ids.includes(p.id)),
    listAllProfilesForGuildGm: async () => profiles,
    getCampaign: async (id) => campaigns[id] ?? null,
    listParties: async (cid) => parties.filter((p) => p.campaign_id === cid),
    createParty: async (cid, input) => {
      const row = { id: "12121212-1212-4212-8212-121212121212", campaign_id: cid, ...input };
      parties.push(row);
      return row;
    },
    deleteParty: async (cid, pid) => {
      const idx = parties.findIndex((p) => p.campaign_id === cid && p.id === pid);
      if (idx < 0) return false;
      parties.splice(idx, 1);
      return true;
    },
    listMembers: async (cid) => members[cid] ?? [],
    insertMember: async (cid, pid, partyId) => {
      const list = members[cid] ?? [];
      if (list.some((m) => m.player_id === pid)) return { duplicate: true };
      list.push({ player_id: pid, party_id: partyId, xp_earned: 0 });
      members[cid] = list;
      return {};
    },
    updateMemberParty: async (cid, pid, partyId) => {
      const list = members[cid] ?? [];
      for (const m of list) if (m.player_id === pid) m.party_id = partyId;
    },
    deleteMember: async (cid, pid) => {
      members[cid] = (members[cid] ?? []).filter((m) => m.player_id !== pid);
    },
    listCampaignSessions: async (cid) =>
      Object.values(sessions).filter((s) => s.campaign_id === cid),
    getSession: async (sid) => sessions[sid] ?? null,
    createSessionRow: async (input) => {
      createdSessionSeq += 1;
      const created: MobileManageSessionRow = {
        id: `34343434-3434-4434-8434-${String(createdSessionSeq).padStart(12, "0")}`,
        status: "scheduled",
        ...input,
      };
      sessions[created.id] = created;
      return created;
    },
    updateSessionRow: async (sid, patch) => {
      sessions[sid] = { ...sessions[sid], ...patch } as MobileManageSessionRow;
      return sessions[sid];
    },
    deleteSessionRow: async (sid) => {
      delete sessions[sid];
    },
    listSessionSignups: async (sid) => signups.filter((s) => s.session_id === sid),
    listApprovedPlayerIdsAcrossSessions: async () => [],
    insertSessionSignups: async (rows) => {
      for (const r of rows) {
        if (signups.some((s) => s.session_id === r.session_id && s.player_id === r.player_id)) {
          return { duplicate: true };
        }
        signups.push({
          id: `56565656-5656-4656-8656-${String(signups.length + 1).padStart(12, "0")}`,
          ...r,
        });
      }
      return {};
    },
    getSignupById: async (id) => signups.find((s) => s.id === id) ?? null,
    updateSignupStatusRow: async (id, status) => {
      const row = signups.find((s) => s.id === id);
      if (row) row.status = status;
    },
    deleteSignupRow: async (id) => {
      const idx = signups.findIndex((s) => s.id === id);
      if (idx >= 0) signups.splice(idx, 1);
    },
    getCharacterForAssign: async (id) => characters[id] ?? null,
    setCharacterAssignee: async (id, pid) => {
      characters[id].assigned_to = pid;
      return { ok: true };
    },
    updateCampaignRow: async (cid, patch) => {
      campaigns[cid] = { ...campaigns[cid], ...patch } as MobileManageCampaignRow;
      return campaigns[cid];
    },
    listContentItemsForCampaign: async () => ({
      wiki: [{ id: WIKI_SEL_ID, name: "Gilda delle Ombre", type: "faction", visibility: "selective" }],
      maps: [{ id: MAP_SEC_ID, name: "Mappa Sotterranei", visibility: "secret" }],
    }),
    getPlayerUnlocks: async () => ({
      unlockedWikiIds: new Set(),
      unlockedMapIds: new Set(),
      selectiveWikiIds: new Set([WIKI_SEL_ID]),
      selectiveMapIds: new Set(),
    }),
    applyPlayerContentChanges: async (_cid, pid, changes) => {
      appliedContentChanges.push({ playerId: pid, count: changes.length });
    },
    onMemberAddedSideEffects: async () => {
      memberAddedHookCalled = true;
    },
    onSessionCreatedSideEffects: async (campaignId, scheduledAt) => {
      sessionCreatedHooks.push({ campaignId, scheduledAt });
    },
  };

  return {
    deps,
    sessions,
    characters,
    signups,
    appliedContentChanges,
    sessionCreatedHooks,
    wasMemberHookCalled: () => memberAddedHookCalled,
  };
}

test("rejects unauthenticated and regular player requests", async () => {
  const { deps } = createFixture();
  const unauth = await getMobileCampaignManagementSnapshot(LONG_CAMP_ID, null, deps);
  assert.equal(unauth.status, 401);

  const playerRes = await getMobileCampaignManagementSnapshot(LONG_CAMP_ID, "player-token", deps);
  assert.equal(playerRes.status, 403);
});

test("isolates review_gm strictly to demo campaign with read-only settings and zero community enumeration", async () => {
  const { deps } = createFixture();

  // Access to real campaign is rejected
  const cross = await getMobileCampaignManagementSnapshot(LONG_CAMP_ID, "review-gm-token", deps);
  assert.equal(cross.status, 403);

  // Access to private demo campaign succeeds with isolated directory
  const own = await getMobileCampaignManagementSnapshot(DEMO_CAMP_ID, "review-gm-token", deps);
  assert.equal(own.status, 200);
  const viewer = own.body.viewer as { isReviewGm: boolean; canEditCampaignSettings: boolean };
  assert.equal(viewer.isReviewGm, true);
  assert.equal(viewer.canEditCampaignSettings, false);
  assert.deepEqual(own.body.assignablePlayersForCampaign, []);
  assert.equal((own.body.gmAdminOptions as unknown[]).length, 1);

  // Settings mutation on demo campaign is blocked
  const mut = await executeMobileCampaignManageAction(
    DEMO_CAMP_ID,
    "review-gm-token",
    { action: "update_campaign_settings", isPublic: true },
    deps,
  );
  assert.equal(mut.status, 403);
});

test("Eldaria includes Guild Masters in character assignees and blocks autonomous registrations toggle", async () => {
  const fx = createFixture();
  const snap = await getMobileCampaignManagementSnapshot(ELDARIA_ID, "gm-token", fx.deps);
  assert.equal(snap.status, 200);
  const assignees = snap.body.eligibleCharacterAssignees as Array<{ id: string; label: string }>;
  assert.ok(assignees.some((a) => a.id === GM_USER_ID && a.label.includes("(Master)")));

  const regToggle = await executeMobileCampaignManageAction(
    ELDARIA_ID,
    "gm-token",
    { action: "update_campaign_settings", longRegistrationsOpen: true },
    fx.deps,
  );
  assert.equal(regToggle.status, 400);

  const admit = await executeMobileCampaignManageAction(
    ELDARIA_ID,
    "gm-token",
    { action: "add_member", playerId: PLAYER_2_ID },
    fx.deps,
  );
  assert.equal(admit.status, 200);
  assert.equal(fx.wasMemberHookCalled(), true);
});

test("assigns character, auto-enrolls party members on session creation, and blocks raw completed status", async () => {
  const fx = createFixture();

  const assignRes = await executeMobileCampaignManageAction(
    LONG_CAMP_ID,
    "gm-token",
    { action: "assign_character", characterId: CHAR_1_ID, playerId: PLAYER_1_ID },
    fx.deps,
  );
  assert.equal(assignRes.status, 200);
  assert.equal(fx.characters[CHAR_1_ID].assigned_to, PLAYER_1_ID);

  const createSess = await executeMobileCampaignManageAction(
    LONG_CAMP_ID,
    "gm-token",
    {
      action: "create_session",
      title: "Capitolo 2",
      scheduled_at: "2026-12-12T20:30:00.000Z",
      max_players: 5,
      party_id: PARTY_1_ID,
    },
    fx.deps,
  );
  assert.equal(createSess.status, 200);
  assert.equal(createSess.body.participantsAutoAdded, 1);
  assert.equal(fx.signups.length, 1);
  assert.equal(fx.signups[0].player_id, PLAYER_1_ID);

  const badComplete = await executeMobileCampaignManageAction(
    LONG_CAMP_ID,
    "gm-token",
    {
      action: "update_session",
      sessionId: SESSION_1_ID,
      status: "completed",
    },
    fx.deps,
  );
  assert.equal(badComplete.status, 400);
  assert.equal(badComplete.body.error, "close_requires_pc_wizard");
});

test("resolves content unlocks and applies party batch unlock", async () => {
  const fx = createFixture();

  const getRes = await getMobilePlayerContentAccess(
    LONG_CAMP_ID,
    PLAYER_1_ID,
    "gm-token",
    fx.deps,
  );
  assert.equal(getRes.status, 200);
  const items = getRes.body.items as Array<{ id: string; hasAccess: boolean }>;
  assert.equal(items.find((i) => i.id === WIKI_SEL_ID)?.hasAccess, true);
  assert.equal(items.find((i) => i.id === MAP_SEC_ID)?.hasAccess, false);

  const syncRes = await syncMobilePlayerContentAccess(
    LONG_CAMP_ID,
    "gm-token",
    {
      partyId: PARTY_1_ID,
      changes: [{ id: MAP_SEC_ID, type: "map", granted: true }],
    },
    fx.deps,
  );
  assert.equal(syncRes.status, 200);
  assert.equal(fx.appliedContentChanges.length, 1);
  assert.equal(fx.appliedContentChanges[0].playerId, PLAYER_1_ID);
});

test("resolves session signups and scopes Long candidates strictly to campaign members", async () => {
  const fx = createFixture();

  // PLAYER_1_ID is in campaign_members of LONG_CAMP_ID; PLAYER_2_ID is NOT
  const snap = await getMobileSessionSignupsSnapshot(
    LONG_CAMP_ID,
    SESSION_1_ID,
    "gm-token",
    fx.deps,
  );
  assert.equal(snap.status, 200);
  const candidates = snap.body.candidates as Array<{ playerId: string; name: string }>;
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].playerId, PLAYER_1_ID);
  assert.equal(candidates[0].name, "Marco Rossi");

  // Adding non-member PLAYER_2_ID to a Long session fails cleanly
  const rejectNonMember = await executeMobileSessionSignupsAction(
    LONG_CAMP_ID,
    SESSION_1_ID,
    "gm-token",
    { action: "add_signup", playerId: PLAYER_2_ID },
    fx.deps,
  );
  assert.equal(rejectNonMember.status, 400);

  // Adding member PLAYER_1_ID succeeds
  const addMember = await executeMobileSessionSignupsAction(
    LONG_CAMP_ID,
    SESSION_1_ID,
    "gm-token",
    { action: "add_signup", playerId: PLAYER_1_ID },
    fx.deps,
  );
  assert.equal(addMember.status, 200);
});

test("create_session matches web parity: title=null, Europe/Rome DST, location->notes, default max_players=6, email hook", async () => {
  const fx = createFixture();

  // 1. Legacy mobile payload with title="." and location="Taverna del Drago" + date/time in winter CET
  const winterRes = await executeMobileCampaignManageAction(
    LONG_CAMP_ID,
    "gm-token",
    {
      action: "create_session",
      title: ".",
      date: "2026-12-10",
      time: "20:00",
      location: "Taverna del Drago",
    },
    fx.deps,
  );
  assert.equal(winterRes.status, 200);
  const winterSess = winterRes.body.session as MobileManageSessionRow;
  assert.equal(winterSess.title, null);
  assert.equal(winterSess.scheduled_at, "2026-12-10T19:00:00.000Z");
  assert.equal(winterSess.notes, "Taverna del Drago");
  assert.equal(winterSess.location, null);
  assert.equal(winterSess.max_players, 6);
  assert.equal(fx.sessionCreatedHooks.length, 1);
  assert.equal(fx.sessionCreatedHooks[0].campaignId, LONG_CAMP_ID);

  // 2. Summer CEST date/time without title and empty location -> notes=null, location=null
  const summerRes = await executeMobileCampaignManageAction(
    LONG_CAMP_ID,
    "gm-token",
    {
      action: "create_session",
      date: "2026-07-10",
      time: "20:00",
      location: "   ",
    },
    fx.deps,
  );
  assert.equal(summerRes.status, 200);
  const summerSess = summerRes.body.session as MobileManageSessionRow;
  assert.equal(summerSess.title, null);
  assert.equal(summerSess.scheduled_at, "2026-07-10T18:00:00.000Z");
  assert.equal(summerSess.notes, null);
  assert.equal(summerSess.location, null);
  assert.equal(fx.sessionCreatedHooks.length, 2);

  // 3. Review GM does NOT trigger player email broadcast
  const reviewRes = await executeMobileCampaignManageAction(
    DEMO_CAMP_ID,
    "review-gm-token",
    {
      action: "create_session",
      date: "2026-12-15",
      time: "21:00",
    },
    fx.deps,
  );
  assert.equal(reviewRes.status, 200);
  assert.equal(fx.sessionCreatedHooks.length, 2);

  // 4. update_session allows clearing legacy title to null and updating date/time in Europe/Rome
  const updRes = await executeMobileCampaignManageAction(
    LONG_CAMP_ID,
    "gm-token",
    {
      action: "update_session",
      sessionId: SESSION_1_ID,
      title: "",
      date: "2026-12-11",
      time: "20:00",
    },
    fx.deps,
  );
  assert.equal(updRes.status, 200);
  assert.equal(fx.sessions[SESSION_1_ID].title, null);
  assert.equal(fx.sessions[SESSION_1_ID].scheduled_at, "2026-12-11T19:00:00.000Z");
});
