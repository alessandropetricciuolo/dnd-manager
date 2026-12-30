import { resolveEffectiveCharacterFields, readCharacterSheetSnapshot, resolveCharacterSpellSlots, type CharacterSheetV1 } from "./character-sheet";
import { readExistingTrackedFeatures } from "./long-sheet-editor-model";
import { backgroundBySlug, raceBySlug } from "./character-build-catalog";
import type { CampaignCharacterRow } from "@/app/campaigns/character-actions";

/** Opening an editor must never derive or replace an existing sheet. */
export function createCharacterEditState(character: CampaignCharacterRow, isLong: boolean) {
  const effective = resolveEffectiveCharacterFields(character);
  const race = raceBySlug(character.race_slug);
  const subrace = race?.subraces?.find((r) => r.slug === character.subclass_slug);
  const background = backgroundBySlug(character.background_slug);
  const snapshot = readCharacterSheetSnapshot(character.rules_snapshot);
  const legacySlots = Object.fromEntries(resolveCharacterSpellSlots(character.rules_snapshot).map(({ level, count }) => [level, count]));
  const legacyPersonality = snapshot.personality && typeof snapshot.personality === "object" && !Array.isArray(snapshot.personality)
    ? snapshot.personality as CharacterSheetV1["personality"] : undefined;
  const sheet: CharacterSheetV1 = {
    ...(effective.sheet ?? { version: 1, source: isLong ? "manual" : "generator" }),
    ...(!effective.sheet && Object.keys(legacySlots).length ? { spellSlots: legacySlots } : {}),
    ...(!effective.sheet && legacyPersonality ? { personality: legacyPersonality } : {}),
    characterName: effective.name,
    ...(effective.characterClass ? { classLabel: effective.characterClass } : {}),
    ...(effective.classSubclass ? { classSubclass: effective.classSubclass } : {}),
    ...(effective.sheet?.source !== "recovered" && effective.level != null ? { level: effective.level } : {}),
    ...(effective.armorClass != null ? { armorClass: effective.armorClass } : {}),
    ...(effective.maxHp != null ? { hpMax: effective.maxHp } : {}),
    ...(!effective.sheet && race ? { raceLabel: race.label } : {}),
    ...(!effective.sheet && subrace ? { subraceLabel: subrace.label } : {}),
    ...(!effective.sheet && background ? { backgroundLabel: background.label } : {}),
  };
  return {
    sheet,
    level: effective.level ?? 1,
    recoveredPdfLevel: effective.recoveredPdfLevel,
    hasRecoveredLevelMismatch: effective.hasRecoveredLevelMismatch,
    build: {
      raceSlug: character.race_slug ?? "",
      subraceSlug: character.subclass_slug ?? "",
      classLabel: effective.characterClass ?? "",
      classSubclass: effective.classSubclass ?? "",
      backgroundSlug: character.background_slug ?? "",
    },
    trackedFeatures: readExistingTrackedFeatures(character.rules_snapshot),
  };
}
