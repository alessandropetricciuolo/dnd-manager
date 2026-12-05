import type { TamagotchiCareStat } from './character-tamagotchi';
import {
  CAULDRON_RECIPE_LENGTH,
  HEARTH_TOTAL_PUFFS,
  PANTRY_INGREDIENTS,
  cleanHygieneStain,
  createCauldronGame,
  createHearthGame,
  createHygieneGame,
  finishHygieneGame,
  pickCauldronIngredient,
  recordHearthPuff,
  serveCauldronMeal,
  startCauldronCooking,
  type IngredientId,
} from './care-mini-games';
import {
  bankCurrentTurn,
  createLocandiereMatch,
  rollCurrentTurn,
  shouldInnkeeperRollAgain,
  type DieValue,
  type LocandiereMove,
} from './locandiere-dice';

export type TavernGameEvidence =
  | { kind: 'cauldron'; recipe: IngredientId[]; picks: IngredientId[]; timing: number }
  | { kind: 'hearth'; levels: number[] }
  | { kind: 'hygiene'; hits: Array<{ stainId: string; count: number }> }
  | { kind: 'dice'; moves: LocandiereMove[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isIngredient(value: unknown): value is IngredientId {
  return PANTRY_INGREDIENTS.some((ingredient) => ingredient.id === value);
}

function isLevel(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isDie(value: unknown): value is DieValue {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
}

function isMove(value: unknown): value is LocandiereMove {
  return value === 'bank' || (Array.isArray(value) && value.length === 2 && value.every(isDie));
}

function isStainHit(value: unknown): value is { stainId: string; count: number } {
  return isRecord(value) && typeof value.stainId === 'string' && typeof value.count === 'number' &&
    Number.isInteger(value.count) && value.count > 0 && value.count <= 3;
}

export function readTavernGameEvidence(value: unknown): TavernGameEvidence | null {
  if (!isRecord(value)) return null;

  switch (value.kind) {
    case 'cauldron': {
      const { recipe, picks, timing } = value;
      if (!Array.isArray(recipe) || recipe.length !== CAULDRON_RECIPE_LENGTH || !recipe.every(isIngredient) ||
        new Set(recipe).size !== recipe.length || !Array.isArray(picks) || picks.length > 256 ||
        !picks.every(isIngredient) || !isLevel(timing)) return null;
      return { kind: 'cauldron', recipe, picks, timing };
    }
    case 'hearth': {
      const { levels } = value;
      if (!Array.isArray(levels) || levels.length !== HEARTH_TOTAL_PUFFS || !levels.every(isLevel)) return null;
      return { kind: 'hearth', levels };
    }
    case 'hygiene': {
      const { hits } = value;
      if (!Array.isArray(hits) || hits.length > 9 || !hits.every(isStainHit)) return null;
      return { kind: 'hygiene', hits: hits.map(({ stainId, count }) => ({ stainId, count })) };
    }
    case 'dice': {
      const { moves } = value;
      if (!Array.isArray(moves) || moves.length > 256 || !moves.every(isMove)) return null;
      return { kind: 'dice', moves };
    }
    default:
      return null;
  }
}

// Replay checks that the reported actions form a complete game under the shared rules.
// Inputs, timing, recipes and dice are still generated on the playing device.
export function evaluateTavernGameEvidence(stat: TamagotchiCareStat, evidence: TavernGameEvidence): boolean | null {
  switch (evidence.kind) {
    case 'cauldron': {
      if (stat !== 'hunger') return null;
      let state = startCauldronCooking({ ...createCauldronGame(() => 0), recipe: evidence.recipe });
      for (const pick of evidence.picks) {
        if (state.phase !== 'cooking') return null;
        state = pickCauldronIngredient(state, pick);
      }
      state = serveCauldronMeal(state, evidence.timing);
      return state.phase === 'completed' ? state.excellent : null;
    }
    case 'hearth': {
      if (stat !== 'energy') return null;
      const state = evidence.levels.reduce(recordHearthPuff, createHearthGame());
      return state.phase === 'completed' ? state.excellent : null;
    }
    case 'hygiene': {
      if (stat !== 'hygiene') return null;
      let state = createHygieneGame();
      for (const hit of evidence.hits) {
        const stain = state.stains.find(({ id }) => id === hit.stainId);
        if (!stain || stain.hitsRemaining !== stain.maxHits || hit.count > stain.maxHits) return null;
        for (let count = 0; count < hit.count; count += 1) state = cleanHygieneStain(state, hit.stainId);
      }
      state = finishHygieneGame(state);
      return state.phase === 'completed' ? state.excellent : null;
    }
    case 'dice': {
      if (stat !== 'happiness') return null;
      let state = createLocandiereMatch(0);
      for (const move of evidence.moves) {
        if (state.phase !== 'playing') return null;
        if (state.activeActor === 'innkeeper' && shouldInnkeeperRollAgain(state) === (move === 'bank')) return null;
        let face = 0;
        const next = move === 'bank'
          ? bankCurrentTurn(state)
          : rollCurrentTurn(state, () => (move[face++] - 0.5) / 6);
        if (next === state) return null;
        state = next;
      }
      return state.phase === 'finished' ? state.outcome === 'player_win' : null;
    }
  }
}
