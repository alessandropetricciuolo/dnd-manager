import { computeAutoSpellSlots, lookupClassRule5e } from "./character-rules-calc";
import type { CharacterSheetSpell } from "./character-sheet";

export const WARLOCK_MYSTIC_ARCANUM_LEVELS = [
  { minWarlockLevel: 11, spellLevel: 6 },
  { minWarlockLevel: 13, spellLevel: 7 },
  { minWarlockLevel: 15, spellLevel: 8 },
  { minWarlockLevel: 17, spellLevel: 9 },
] as const;

export function classSpellAccess(classLabel: string | null | undefined, level: number, subclass?: string | null) {
  const rule = lookupClassRule5e(classLabel, subclass, level);
  const slots = computeAutoSpellSlots(classLabel, subclass, level);
  const arcanumLevels: number[] = rule?.spellProgression === "pact"
    ? WARLOCK_MYSTIC_ARCANUM_LEVELS.filter(entry => level >= entry.minWarlockLevel).map(entry => entry.spellLevel)
    : [];
  return {
    listClass: rule?.spellProgression === "third" ? "Mago" : rule?.spellAbility && slots ? rule.canonicalLabel : null,
    maxLevel: Math.max(0, ...Object.keys(slots ?? {}).map(Number), ...arcanumLevels),
    arcanumLevels,
  };
}

export function isArcanum(spell: CharacterSheetSpell, levels: number[]) {
  // Le schede manuali precedenti possono avere solo nome e livello.
  return levels.includes(spell.level) && (!spell.origin || spell.origin === "arcanum" || spell.origin === "class");
}

function asArcanum(spell: CharacterSheetSpell): CharacterSheetSpell {
  const { prepared, ...rest } = spell;
  return { ...rest, origin: "arcanum", requiresSlot: false, usesPerRest: "1/riposo lungo" };
}

export function normalizeArcanumChoices(spells: CharacterSheetSpell[], levels: number[]) {
  const chosen = new Set<number>();
  return spells.map(spell => {
    if (spell.level >= 6 && (!spell.origin || spell.origin === "class" || spell.origin === "arcanum") &&
        !levels.includes(spell.level)) {
      throw new Error("Arcanum non ancora sbloccato.");
    }
    if (!isArcanum(spell, levels)) return spell;
    if (chosen.has(spell.level)) throw new Error(`Scegli un solo Arcanum di ${spell.level}° livello.`);
    chosen.add(spell.level);
    return asArcanum(spell);
  });
}

export type CompendiumSpell = CharacterSheetSpell & { sourceBook: string };

function spellNameKey(name: string) {
  return name.trim().toLowerCase().replace(/[’‘]/g, "'");
}

export function selectableSpells(
  list: CompendiumSpell[], existing: CharacterSheetSpell[], access: ReturnType<typeof classSpellAccess>, query: string,
) {
  const occupied = new Set(existing.filter(spell => isArcanum(spell, access.arcanumLevels)).map(spell => spell.level));
  const known = new Set(existing.map(spell => spellNameKey(spell.name)));
  const search = spellNameKey(query);
  return list.filter(spell => spell.level <= access.maxLevel && !occupied.has(spell.level) && !known.has(spellNameKey(spell.name)) &&
    spellNameKey(spell.name).includes(search));
}

export function classSpellMarkdown(list: CompendiumSpell[]) {
  const lines: string[] = [];
  const details: Record<string, string> = {};
  let lastLevel = -1;
  for (const spell of list) {
    if (spell.level !== lastLevel) {
      lastLevel = spell.level;
      lines.push(lastLevel ? `## ${lastLevel}° LIVELLO` : "## TRUCCHETTI");
    }
    lines.push(spell.name);
    if (spell.fullTextMd) details[spell.name] = spell.fullTextMd;
  }
  return { list: lines.join("\n"), details };
}
