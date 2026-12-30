import { classSpellAccess, normalizeArcanumChoices } from "../../mobile/src/lib/character-spells";
import { deriveCharacterSheetRules } from "./character-rules-calc";
import { isCharacterSheetV1, type CharacterSheetV1 } from "./character-sheet";

/** Apply the same rules used by the Long editor before saving or printing a draft. */
export function normalizeCharacterDraftSheet(
  sheet: CharacterSheetV1,
): { ok: true; sheet: CharacterSheetV1 } | { ok: false; error: string } {
  if (!isCharacterSheetV1(sheet) || sheet.source === "recovered") {
    return { ok: false, error: "Dati della scheda non validi." };
  }
  const level = sheet.level ?? 1;
  const next = sheet.source === "manual"
    ? deriveCharacterSheetRules(sheet, {
        characterClass: sheet.classLabel ?? null,
        classSubclass: sheet.classSubclass ?? null,
        level,
      })
    : { ...sheet };
  const { arcanumLevels, listClass } = classSpellAccess(sheet.classLabel, level, sheet.classSubclass);
  if (next.spells && listClass === "Warlock") {
    try {
      next.spells = normalizeArcanumChoices(next.spells, arcanumLevels);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Arcanum non validi." };
    }
  }
  return isCharacterSheetV1(next)
    ? { ok: true, sheet: next }
    : { ok: false, error: "Dati della scheda non validi." };
}
