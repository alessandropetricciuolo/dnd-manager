/** Decisioni pure sulla scena salvata: chi può scrivere, con quale revisione, cosa vede il giocatore. */
import type { Derived } from "./derive";
import {
  applySceneAction,
  clampScene,
  emptyScene,
  sceneActionSchema,
  type PcLimits,
  type PcState,
  type SceneState,
} from "./scene";

/** Il client confronta l'errore con questa stringa e ricarica la scena. */
export const SCENE_STALE_ERROR = "stale";

export type DhMyResources = PcState & { limits: PcLimits[string] };

export function limitsFromDerived(
  derived: Pick<Derived, "hp" | "stress" | "armorScore" | "thresholds" | "hopeMax">,
): PcLimits[string] {
  const { hp, stress, armorScore, thresholds, hopeMax } = derived;
  return { hp, stress, armor: armorScore, major: thresholds.major, severe: thresholds.severe, ...(hopeMax ? { hope: hopeMax } : {}) };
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

  const next = applySceneAction(state, action, limits);
  const write = next !== state;
  return { ok: true, write, revision: write ? current + 1 : current, state: next };
}

/** `states` in ordine dal più recente: vale il primo in cui il PG è presente. */
export function latestPcResources(
  states: SceneState[],
  characterId: string,
  limits: PcLimits[string],
): DhMyResources | null {
  const scene = states.find((s) => s.present.includes(characterId) && Object.hasOwn(s.pcs, characterId));
  if (!scene) return null;
  return { ...clampScene(scene, { [characterId]: limits }).pcs[characterId], limits };
}
