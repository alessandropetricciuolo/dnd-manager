"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  canReadDhCharacter,
  DH_CATALOG_MISSING_ERROR,
  isDaggerheartSnapshot,
  readDhSheet,
} from "@/lib/daggerheart/access";
import { loadDhCatalog } from "@/lib/daggerheart/catalog.server";
import type { SheetChoices, SheetDerived } from "@/lib/daggerheart/derive";
import { manualStart } from "@/lib/daggerheart/manual";
import {
  clampScene,
  emptyScene,
  publicScene,
  type PcLimits,
  type SceneAction,
  type SceneCarry,
  type SceneState,
} from "@/lib/daggerheart/scene";
import {
  buildCarry,
  checkSceneSession,
  latestPcResources,
  limitsFromDerived,
  planSceneChange,
  SCENE_STALE_ERROR,
  type DhMyResources,
} from "@/lib/daggerheart/scene-access";
import { isDaggerheart } from "@/lib/game-system";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";

type CharResult<T> = { success: true; data: T } | { success: false; error: string };

export type DhScenePartyMember = {
  id: string;
  name: string;
  limits: PcLimits[string];
  derived: SheetDerived;
  choices: SheetChoices;
  /** Risorse annotate sulla scheda trascritta. */
  start?: ReturnType<typeof manualStart>;
};

export type DhScene = {
  revision: number;
  state: SceneState;
  readOnly: boolean;
  party: DhScenePartyMember[];
  /** Long: la Paura che l'apertura riprenderà; `null` se la partita parte dai presenti. */
  carriedFear: number | null;
};

export type DhPublicScene = { fear: number | null; counters: { title: string; value: number }[] };

type SceneRow = { revision: number; state: SceneState };

function failure(context: string, error: unknown): { success: false; error: string } {
  console.error(`[${context}]`, error);
  return { success: false, error: "Operazione Daggerheart non riuscita. Riprova." };
}

async function getViewer() {
  const { supabase, user, profile } = await getRequestAuthContext();
  if (!user) return null;
  return { supabase, userId: user.id, isGmOrAdmin: profile?.role === "gm" || profile?.role === "admin" };
}

/** Service role: chiamare solo dopo aver verificato i diritti di chi chiede. */
// `any`: `dh_scene_states` non è nei tipi generati del database.
const adminDb = () => createSupabaseAdminClient() as unknown as SupabaseClient<any, any, any>;

/** GM/Admin, campagna Daggerheart, sessione di quella campagna. */
async function requireDhSession(campaignId: string, sessionId: string) {
  const viewer = await getViewer();
  if (!viewer) return { error: "Non autenticato." } as const;
  if (!viewer.isGmOrAdmin) return { error: "Solo il Master può usare la Regia." } as const;
  const { data: campaign } = await viewer.supabase
    .from("campaigns")
    .select("game_system_id, type")
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign) return { error: "Campagna non trovata." } as const;
  const { game_system_id: systemId, type } = campaign as { game_system_id?: string | null; type?: string | null };
  if (!isDaggerheart(systemId)) {
    return { error: "Questa campagna non usa Daggerheart." } as const;
  }
  const db = adminDb();
  const { data: session, error } = await db
    .from("sessions")
    .select("campaign_id, status, party_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const check = checkSceneSession(session, campaignId);
  if (!check.ok) return { error: check.error } as const;
  const partyId = (session as { party_id?: string | null }).party_id ?? null;
  return { viewer, db, readOnly: check.readOnly, isLong: type === "long", partyId } as const;
}

async function readRow(db: SupabaseClient<any, any, any>, sessionId: string): Promise<SceneRow | null> {
  const { data, error } = await db
    .from("dh_scene_states")
    .select("revision, state")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as SceneRow | null;
}

/** PG Daggerheart leggibili della campagna, con i massimi ricalcolati; `null` senza catalogo. */
async function readParty(
  viewer: NonNullable<Awaited<ReturnType<typeof getViewer>>>,
  campaignId: string
): Promise<DhScenePartyMember[] | null> {
  const { data, error } = await viewer.supabase
    .from("campaign_characters")
    .select("id, name, rules_snapshot")
    .eq("campaign_id", campaignId)
    .order("name");
  if (error) throw new Error(error.message);
  const rows = (data ?? []).filter((row) => isDaggerheartSnapshot(row.rules_snapshot));
  if (rows.length === 0) return [];
  const catalog = await loadDhCatalog(createSupabaseAdminClient());
  if (!catalog) return null;
  return rows.flatMap((row) => {
    const sheet = readDhSheet(catalog, row.rules_snapshot);
    if (!sheet) return [];
    const { derived, choices } = sheet;
    const start = sheet.mode === "manual" ? { start: manualStart(sheet.manual) } : {};
    return [{ id: row.id, name: row.name, limits: limitsFromDerived(derived), derived, choices, ...start }];
  });
}

/** Solo Long: Paura e risorse lasciate dalle altre sessioni della campagna. One Shot e Quest partono pulite. */
async function readCarry(
  db: SupabaseClient<any, any, any>,
  campaignId: string,
  sessionId: string,
  partyId: string | null,
  party: DhScenePartyMember[]
): Promise<SceneCarry> {
  const { data, error } = await db
    .from("dh_scene_states")
    .select("state, sessions!inner(party_id)")
    .eq("campaign_id", campaignId)
    .neq("session_id", sessionId)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  const previous = ((data ?? []) as unknown as { state: SceneState; sessions: { party_id: string | null } }[]).map(
    (row) => ({ state: row.state, partyId: row.sessions.party_id })
  );
  return buildCarry(previous, partyId, Object.fromEntries(party.map((p) => [p.id, p.start ?? {}])));
}

const limitsOf = (party: DhScenePartyMember[]): PcLimits => Object.fromEntries(party.map((p) => [p.id, p.limits]));

/** GM/Admin: la scena della sessione (vuota a revisione 0 se non esiste) e i PG della campagna. */
export async function getDhScene(campaignId: string, sessionId: string): Promise<CharResult<DhScene>> {
  try {
    const auth = await requireDhSession(campaignId, sessionId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const [row, party] = await Promise.all([readRow(auth.db, sessionId), readParty(auth.viewer, campaignId)]);
    if (!party) return { success: false, error: DH_CATALOG_MISSING_ERROR };
    const carry =
      auth.isLong && !row?.state.opened
        ? await readCarry(auth.db, campaignId, sessionId, auth.partyId, party)
        : undefined;
    return {
      success: true,
      data: {
        carriedFear: carry?.fear ?? null,
        revision: row?.revision ?? 0,
        state: clampScene(row?.state ?? emptyScene(), limitsOf(party)),
        readOnly: auth.readOnly,
        party,
      },
    };
  } catch (error) {
    return failure("getDhScene", error);
  }
}

/** GM/Admin: applica un comando alla revisione vista dal client. Errore `stale` se è superata. */
export async function applyDhSceneAction(
  campaignId: string,
  sessionId: string,
  revision: number,
  action: SceneAction
): Promise<CharResult<{ revision: number; state: SceneState }>> {
  try {
    const auth = await requireDhSession(campaignId, sessionId);
    if ("error" in auth) return { success: false, error: auth.error! };
    if (auth.readOnly) return { success: false, error: "La sessione è chiusa: la scena è in sola lettura." };
    const [row, party] = await Promise.all([readRow(auth.db, sessionId), readParty(auth.viewer, campaignId)]);
    if (!party) return { success: false, error: DH_CATALOG_MISSING_ERROR };

    // Il riporto serve solo quando un PG entra in scena.
    const carry =
      auth.isLong && (action?.type === "open" || action?.type === "setPresent")
        ? await readCarry(auth.db, campaignId, sessionId, auth.partyId, party)
        : undefined;
    const plan = planSceneChange(row, revision, action, limitsOf(party), carry);
    if (!plan.ok) return { success: false, error: plan.error };
    const data = { revision: plan.revision, state: plan.state };
    if (!plan.write) return { success: true, data };

    const values = { revision: plan.revision, state: plan.state, updated_at: new Date().toISOString() };
    if (!row) {
      const { error } = await auth.db
        .from("dh_scene_states")
        .insert({ ...values, session_id: sessionId, campaign_id: campaignId });
      // Un'altra finestra ha creato la scena nel frattempo.
      if (error?.code === "23505") return { success: false, error: SCENE_STALE_ERROR };
      if (error) return failure("applyDhSceneAction", error);
    } else {
      const { data: updated, error } = await auth.db
        .from("dh_scene_states")
        .update(values)
        .eq("session_id", sessionId)
        .eq("revision", revision)
        .select("session_id")
        .maybeSingle();
      if (error) return failure("applyDhSceneAction", error);
      if (!updated) return { success: false, error: SCENE_STALE_ERROR };
    }
    return { success: true, data };
  } catch (error) {
    return failure("applyDhSceneAction", error);
  }
}

/** GM/Admin (proiezione): solo Paura mostrata e conti pubblici. */
export async function getDhPublicScene(campaignId: string, sessionId: string): Promise<CharResult<DhPublicScene>> {
  try {
    const auth = await requireDhSession(campaignId, sessionId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const row = await readRow(auth.db, sessionId);
    return { success: true, data: row ? publicScene(row.state) : { fear: null, counters: [] } };
  } catch (error) {
    return failure("getDhPublicScene", error);
  }
}

/** GM o giocatore assegnato: le risorse del PG nella partita in corso più recente, altrimenti `null`. */
export async function getDhMyResources(characterId: string): Promise<CharResult<DhMyResources | null>> {
  try {
    const viewer = await getViewer();
    if (!viewer) return { success: false, error: "Non autenticato." };
    const { data: row } = await viewer.supabase
      .from("campaign_characters")
      .select("campaign_id, assigned_to, rules_snapshot")
      .eq("id", characterId)
      .maybeSingle();
    // Stesso messaggio per PG inesistente o altrui: il link non rivela nulla.
    if (!row || !canReadDhCharacter(viewer, row) || !isDaggerheartSnapshot(row.rules_snapshot)) {
      return { success: false, error: "Personaggio non trovato." };
    }

    // Long: le risorse restano fra una sessione e l'altra. Altrimenti solo la partita in corso.
    const { data: campaign } = await viewer.supabase.from("campaigns").select("type").eq("id", row.campaign_id).maybeSingle();
    const isLong = (campaign as { type?: string | null } | null)?.type === "long";
    let query = adminDb()
      .from("dh_scene_states")
      .select("state, sessions!inner(status)")
      .eq("campaign_id", row.campaign_id);
    if (!isLong) query = query.eq("sessions.status", "scheduled");
    const { data: scenes, error } = await query.order("updated_at", { ascending: false });
    if (error) return failure("getDhMyResources", error);
    const states = (scenes ?? []).map((s) => s.state as SceneState);
    if (!states.some((s) => (isLong || s.present.includes(characterId)) && Object.hasOwn(s.pcs, characterId))) {
      return { success: true, data: null };
    }

    const catalog = await loadDhCatalog(createSupabaseAdminClient());
    const sheet = catalog ? readDhSheet(catalog, row.rules_snapshot) : null;
    if (!sheet) return { success: true, data: null };
    const limits = limitsFromDerived(sheet.derived);
    return { success: true, data: latestPcResources(states, characterId, limits, isLong) };
  } catch (error) {
    return failure("getDhMyResources", error);
  }
}
