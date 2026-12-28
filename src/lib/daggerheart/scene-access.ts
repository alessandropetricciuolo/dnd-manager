/** Decisioni pure sulla scena salvata: chi può scrivere, con quale revisione, cosa vede il giocatore. */
import type { SheetDerived } from "./derive";
import {
  applySceneAction,
  clampScene,
  emptyScene,
  freshPc,
  sceneActionSchema,
  type PcLimits,
  type PcState,
  type SceneCarry,
  type SceneState,
} from "./scene";

/** Il client confronta l'errore con questa stringa e ricarica la scena. */
export const SCENE_STALE_ERROR = "stale";

export type DhMyResources = PcState & { limits: PcLimits[string] };

/** Caselle di regola: valgono quando la scheda trascritta non riporta il massimo. */
const SHEET_SLOTS = 12;

export function limitsFromDerived(
  derived: Pick<SheetDerived, "hp" | "stress" | "armorScore" | "thresholds" | "hopeMax">,
): PcLimits[string] {
  const { hp, stress, armorScore, thresholds, hopeMax } = derived;
  const { major, severe } = thresholds;
  const noThresholds = major === null || severe === null;
  const unknown = [
    hp === null ? "PF" : "",
    stress === null ? "Stress" : "",
    armorScore === null ? "Armatura" : "",
    noThresholds ? "soglie" : "",
  ].filter(Boolean);
  return {
    hp: hp ?? SHEET_SLOTS,
    stress: stress ?? SHEET_SLOTS,
    armor: armorScore ?? SHEET_SLOTS,
    major: noThresholds ? 0 : major,
    severe: noThresholds ? 0 : severe,
    ...(hopeMax ? { hope: hopeMax } : {}),
    ...(noThresholds ? { noThresholds } : {}),
    ...(unknown.length ? { unknown } : {}),
  };
}

/**
 * Campagne Long. `previous` sono le partite precedenti, dalla più recente: la Paura è quella dell'ultima dello
 * stesso gruppo, le risorse di ciascun PG quelle dell'ultima in cui compare; chi non ha mai giocato parte da
 * quanto annotato sulla scheda (`sheet`).
 */
export function buildCarry(
  previous: { partyId: string | null; state: SceneState }[],
  partyId: string | null,
  sheet: Record<string, Partial<Omit<PcState, "notes">>>,
): SceneCarry {
  const played = previous.filter((p) => p.state.opened);
  const fear = played.find((p) => p.partyId === partyId)?.state.fear;
  const pcs: SceneCarry["pcs"] = {};
  for (const [id, start] of Object.entries(sheet)) pcs[id] = { ...freshPc(), ...start };
  // Dalla più vecchia: la più recente sovrascrive.
  for (const { state } of [...played].reverse()) Object.assign(pcs, state.pcs);
  return { ...(fear === undefined ? {} : { fear }), pcs };
}

/** La sessione deve appartenere alla campagna; si scrive solo finché è programmata. */
export function checkSceneSession(
  session: { campaign_id: string | null; status: string } | null,
  campaignId: string,
): { ok: true; readOnly: boolean } | { ok: false; error: string } {
  if (!session || session.campaign_id !== campaignId) return { ok: false, error: "Sessione non trovata." };
  return { ok: true, readOnly: session.status !== "scheduled" };
}

/** `row` è la riga salvata, o `null` se la scena non esiste ancora (revisione 0). */
export function planSceneChange(
  row: { revision: number; state: SceneState } | null,
  revision: number,
  input: unknown,
  limits: PcLimits,
  carry?: SceneCarry,
): { ok: true; write: boolean; revision: number; state: SceneState } | { ok: false; error: string } {
  const parsed = sceneActionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Comando non valido." };
  const current = row?.revision ?? 0;
  if (revision !== current) return { ok: false, error: SCENE_STALE_ERROR };

  const state = row?.state ?? emptyScene();
  const action = parsed.data;
  if (
    (action.type === "open" || action.type === "setPresent") &&
    action.present.some((id) => !Object.hasOwn(limits, id) && !state.present.includes(id))
  ) {
    return { ok: false, error: "Personaggio non trovato nella campagna." };
  }

  const next = applySceneAction(state, action, limits, carry);
  const write = next !== state;
  return { ok: true, write, revision: write ? current + 1 : current, state: next };
}

/**
 * `states` in ordine dal più recente: vale il primo in cui il PG è presente. Con `persistent` (campagne Long)
 * le risorse restano sue anche dopo una partita saltata.
 */
export function latestPcResources(
  states: SceneState[],
  characterId: string,
  limits: PcLimits[string],
  persistent = false,
): DhMyResources | null {
  const scene = states.find((s) => (persistent || s.present.includes(characterId)) && Object.hasOwn(s.pcs, characterId));
  if (!scene) return null;
  return { ...clampScene(scene, { [characterId]: limits }).pcs[characterId], limits };
}
