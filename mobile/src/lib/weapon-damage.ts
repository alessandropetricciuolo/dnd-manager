import type { AbilityKey, DieType } from "../types";

const DAMAGE_ABILITIES: Record<string, AbilityKey> = {
  FOR: "str",
  DES: "dex",
  COS: "con",
  INT: "int",
  SAG: "wis",
  CAR: "cha",
  STR: "str",
  DEX: "dex",
  CON: "con",
  WIS: "wis",
  CHA: "cha",
};

export type WeaponDamageRoll = {
  diceCount: number;
  die: DieType;
  modifier: number;
};

export type DamageComponent = {
  label: string;
  damageType: string;
  diceCount?: number;
  die?: DieType;
  modifier: number;
};

export type DamageRollResult = {
  total: number;
  components: Array<DamageComponent & { rolls: number[]; total: number }>;
};

function resolveTokenValue(
  tokenRaw: string,
  abilities: Partial<Record<AbilityKey, number>>,
  abilityMods: Partial<Record<AbilityKey, number>>,
): number | null {
  const token = tokenRaw.toUpperCase();
  if (/^\d+$/.test(token)) {
    return Number.parseInt(token, 10);
  }
  const key = DAMAGE_ABILITIES[token];
  if (!key) return null;
  const score = abilities[key];
  const value = abilityMods[key] ?? (typeof score === "number" ? Math.floor((score - 10) / 2) : undefined);
  return value === undefined ? null : value;
}

/**
 * Parses weapon damage strings including versatile ("1d8+3 / 1d10+3", "1d8+3 (1d10+3)"),
 * extra numeric/ability modifiers ("1d8+FOR+1"), and trailing damage-type words ("1d8+3 taglienti").
 */
export function parseWeaponDamage(
  formula: string,
  abilities: Partial<Record<AbilityKey, number>> = {},
  abilityMods: Partial<Record<AbilityKey, number>> = {},
): WeaponDamageRoll | null {
  const parsed = parseWeaponDamageGroup(primaryWeaponFormula(formula), abilities, abilityMods);
  if (!parsed) return null;
  const { diceCount, die, modifier } = parsed;
  return { diceCount, die, modifier };
}

function primaryWeaponFormula(formula: string): string {
  return formula.split("/")[0]!.replace(/\([^)]*\)/g, " ").trim();
}

function parseWeaponDamageGroup(
  formula: string,
  abilities: Partial<Record<AbilityKey, number>>,
  abilityMods: Partial<Record<AbilityKey, number>>,
): (WeaponDamageRoll & { typeSuffix: string }) | null {
  const part = formula.trim();
  const dieMatch = part.match(/^(\d*)d(20|12|10|8|6|4|2)\b/i);
  if (!dieMatch) return null;

  const diceCount = Number.parseInt(dieMatch[1] || "1", 10);
  if (!Number.isInteger(diceCount) || diceCount < 1 || diceCount > 20) return null;

  let modifier = 0;
  let rest = part.slice(dieMatch[0].length).trim();

  while (rest.length > 0) {
    if (/^[+-]/.test(rest)) {
      const modMatch = rest.match(/^([+-])\s*(\d+(?!d\d)|FOR|DES|COS|INT|SAG|CAR|STR|DEX|CON|WIS|CHA)\b/i);
      if (!modMatch) return null;
      const sign = modMatch[1] === "-" ? -1 : 1;
      const val = resolveTokenValue(modMatch[2]!, abilities, abilityMods);
      if (val === null) return null;
      modifier += sign * val;
      rest = rest.slice(modMatch[0].length).trim();
      continue;
    }
    if (/^[a-zàèéìòù'\s]+$/i.test(rest)) {
      break;
    }
    return null;
  }

  return {
    diceCount,
    die: `d${dieMatch[2]}` as DieType,
    modifier,
    typeSuffix: rest,
  };
}

export function getClassDamageBonus(
  classLabel: string | null | undefined,
  level: number | null | undefined,
  damageType: string,
): (DamageComponent & { hint: string }) | null {
  if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > 20) return null;

  switch (classLabel?.trim().toLowerCase()) {
    case "ladro":
    case "rogue":
      return {
        label: "Attacco Furtivo",
        damageType,
        diceCount: Math.ceil(level / 2),
        die: "d6",
        modifier: 0,
        hint: "Una volta per turno, con arma accurata o a distanza. Serve vantaggio oppure un altro nemico del bersaglio entro 1,5 m, non incapacitato. In quel caso non devi avere svantaggio.",
      };
    case "barbaro":
    case "barbarian":
      return {
        label: "Ira",
        damageType,
        modifier: level >= 16 ? 4 : level >= 9 ? 3 : 2,
        hint: "Con Ira attiva e senza armatura pesante, su un attacco in mischia con arma usando la Forza.",
      };
    default:
      return null;
  }
}

export function parseExtraDamage(formula: string, label: string, damageType: string): DamageComponent | null {
  const input = formula.trim();
  if (/^\+?\d+$/.test(input)) {
    const modifier = Number(input);
    return Number.isSafeInteger(modifier) && modifier > 0 ? { label, damageType, modifier } : null;
  }

  const match = input.match(/^(\d*)d(20|12|10|8|6|4|2)(?:\s*([+-])\s*(\d+))?$/i);
  if (!match) return null;

  const [, count, sides, sign, amount] = match;
  const diceCount = Number(count || "1");
  const modifier = Number(amount ?? "0") * (sign === "-" ? -1 : 1);
  if (diceCount < 1 || diceCount > 20 || !Number.isSafeInteger(modifier)) return null;

  return { label, damageType, diceCount, die: `d${sides}` as DieType, modifier };
}

export function parseWeaponDamageComponents(
  formula: string,
  label: string,
  damageType: string,
  abilities: Partial<Record<AbilityKey, number>> = {},
  abilityMods: Partial<Record<AbilityKey, number>> = {},
): DamageComponent[] | null {
  const components: DamageComponent[] = [];
  for (const part of splitDiceGroups(primaryWeaponFormula(formula))) {
    const parsed = parseWeaponDamageGroup(part, abilities, abilityMods);
    if (parsed) {
      const { typeSuffix, ...roll } = parsed;
      components.push({ ...roll, label, damageType: typeSuffix || damageType });
    } else {
      const fixed = parseExtraDamage(part, label, damageType);
      if (!fixed) return null;
      components.push(fixed);
    }
  }
  return components;
}

function splitDiceGroups(formula: string): string[] {
  return formula.split(/\+\s*(?=\d*d\d)/i);
}

export function parseSpellRollFormula(formula: string, label: string, damageType: string): DamageComponent[] | null {
  const components: DamageComponent[] = [];
  for (const part of splitDiceGroups(formula.replace(/−/g, "-"))) {
    const component = parseExtraDamage(part, label, damageType);
    if (!component) return null;
    components.push(component);
  }
  return components;
}

export function findSpellDiceFormulas(...texts: Array<string | undefined>): string[] {
  const formulas = texts.flatMap((source) => {
    const text = source?.replace(/[*_`]/g, "") ?? "";
    return Array.from(text.matchAll(/\b\d*d(?:20|12|10|8|6|4|2)\b(?:\s*[+-]\s*\d+\b(?![.,]\d))?/gi), ([formula]) =>
      formula.toLowerCase().replace(/\s+/g, ""),
    );
  });
  return [...new Set(formulas)].filter((formula) => parseExtraDamage(formula, "", "") !== null);
}

export function formatDamageFormula(components: DamageComponent[], critical: boolean): string {
  return components.reduce((formula, { diceCount, die, modifier }) => {
    if (!diceCount || !die) {
      if (!formula) return String(modifier);
      return `${formula} ${modifier < 0 ? "-" : "+"} ${Math.abs(modifier)}`;
    }

    const dice = `${diceCount * (critical ? 2 : 1)}${die}`;
    const adjustment = modifier === 0 ? "" : ` ${modifier < 0 ? "-" : "+"} ${Math.abs(modifier)}`;
    return `${formula ? `${formula} + ` : ""}${dice}${adjustment}`;
  }, "");
}

function diceCountForDamage(component: DamageComponent, critical: boolean): number {
  return component.die ? (component.diceCount ?? 0) * (critical ? 2 : 1) : 0;
}

export function countDamageDice(components: DamageComponent[], critical: boolean): number {
  return components.reduce((total, component) => total + diceCountForDamage(component, critical), 0);
}

export function rollDamage(
  components: DamageComponent[],
  critical: boolean,
  random: () => number = Math.random,
  progress?: { previous: DamageRollResult | null; oneAtATime: boolean },
): DamageRollResult {
  let remaining = progress?.oneAtATime ? 1 : Infinity;
  const rolledComponents = components.map((component, index) => {
    const { die, modifier } = component;
    const sides = die ? Number(die.slice(1)) : 0;
    const previousRolls = progress?.previous?.components[index]?.rolls ?? [];
    const count = Math.min(diceCountForDamage(component, critical) - previousRolls.length, remaining);
    remaining -= count;
    const rolls = [...previousRolls, ...Array.from({ length: count }, () => Math.floor(random() * sides) + 1)];
    const total = rolls.reduce((sum, roll) => sum + roll, modifier);
    return { ...component, rolls, total };
  });

  return {
    total: Math.max(0, rolledComponents.reduce((sum, component) => sum + component.total, 0)),
    components: rolledComponents,
  };
}
