/**
 * Pure life, death and resurrection rules of the Tavern character, shared by
 * the app and the server. No effect on the D&D sheet.
 */
import { zeroSinceIso, type TamagotchiLogEntry, type TamagotchiState } from './character-tamagotchi';
import { normalizeTamagotchiAppearance } from './tamagotchi-appearance';
import { TAVERN_WEARABLES } from './tavern-rewards';

export const TAVERN_DYING_HOURS = 48;
export const RESURRECTION_BAR = 50;

export type TavernLife = { status: 'alive' } | { status: 'dying' | 'dead'; diesAt: string };

/** `activeSinceIso` is null while the feature is switched off. */
export function getTavernLife(
  state: TamagotchiState,
  activeSinceIso: string | null,
  nowIso: string
): TavernLife {
  const nowMs = Date.parse(nowIso);
  const activeMs = activeSinceIso ? Date.parse(activeSinceIso) : NaN;
  if (!Number.isFinite(nowMs) || !Number.isFinite(activeMs) || nowMs < activeMs) {
    return { status: 'alive' };
  }
  const zeroSince = zeroSinceIso(state, nowIso);
  if (!zeroSince) return { status: 'alive' };

  // A new player gets the full countdown.
  const graceMs = Date.parse(state.graceSince ?? '');
  const startMs = Math.max(Date.parse(zeroSince), activeMs, Number.isFinite(graceMs) ? graceMs : 0);
  const diesMs = startMs + TAVERN_DYING_HOURS * 60 * 60 * 1000;
  return { status: nowMs >= diesMs ? 'dead' : 'dying', diesAt: new Date(diesMs).toISOString() };
}

/**
 * Starts a new life: score, trophies and milestone items are lost, the free
 * appearance and the memory of past lives remain. The caller decides whether
 * resurrection is allowed; `score` is the authoritative Tavern score.
 */
export function resurrectTamagotchi(
  state: TamagotchiState,
  score: number,
  characterName: string,
  nowIso: string
): TamagotchiState {
  const {
    dyingSince: _dyingSince,
    innkeeperTrophyUnlockedAt: _innkeeperTrophy,
    careExcellentCounts: _careCounts,
    unlockedCareTrophies: _careTrophies,
    appearance,
    ...kept
  } = state;

  const nextAppearance = { ...appearance };
  for (const [id, reward] of Object.entries(TAVERN_WEARABLES)) {
    if (nextAppearance[reward.slot] === id) delete nextAppearance[reward.slot];
  }
  const freeAppearance = normalizeTamagotchiAppearance(nextAppearance);

  const log: TamagotchiLogEntry = {
    id: `resurrection-${Date.parse(nowIso)}`,
    action: 'pet',
    text: `${characterName} è tornato in vita: una nuova avventura comincia in taverna.`,
    at: nowIso,
  };

  return {
    ...kept,
    ...(freeAppearance ? { appearance: freeAppearance } : {}),
    hunger: RESURRECTION_BAR,
    happiness: RESURRECTION_BAR,
    energy: RESURRECTION_BAR,
    hygiene: RESURRECTION_BAR,
    lastInteractionAt: nowIso,
    lastUpdatedAt: nowIso,
    recentLogs: [log, ...state.recentLogs].slice(0, 6),
    tavernScore: 0,
    tavernRewardUnlocked: false,
    bestScore: Math.max(state.bestScore ?? 0, score),
    deaths: (state.deaths ?? 0) + 1,
    bornAt: nowIso,
    stateVersion: (state.stateVersion ?? 0) + 1,
  };
}
