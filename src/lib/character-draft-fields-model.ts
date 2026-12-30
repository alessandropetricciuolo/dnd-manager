import { deriveCharacterSheetRules } from "./character-rules-calc";
import type { CharacterSheetV1 } from "./character-sheet";

const CALCULATION_INPUTS: ReadonlyArray<keyof CharacterSheetV1> = [
  "abilities", "abilityMods", "savingThrows", "skills", "jackOfAllTrades",
  "passivePerceptionBonus", "initiativeBonus", "manualHitDiceOverride", "hitDie",
  "hitDiceTotal", "spellcastingAbility", "spellDcBonus", "spellAttackBonusExtra",
  "manualSpellSlotsOverride", "spellSlots",
];

/** Recalculate only when a rule input changes, retaining unrelated generated details. */
export function updateCharacterDraftField<K extends keyof CharacterSheetV1>(
  sheet: CharacterSheetV1,
  key: K,
  value: CharacterSheetV1[K] | undefined,
): CharacterSheetV1 {
  const next = { ...sheet };
  if (value === undefined) delete next[key];
  else next[key] = value;
  if (next.source === "recovered" || !CALCULATION_INPUTS.includes(key)) return next;
  return deriveCharacterSheetRules(next, {
    characterClass: next.classLabel ?? null,
    classSubclass: next.classSubclass ?? null,
    level: Math.max(1, Math.min(20, next.level ?? 1)),
    applyClassSaveDefaults: true,
  });
}
