import test from "node:test";
import assert from "node:assert/strict";
import {
  countDamageDice,
  findSpellDiceFormulas,
  formatDamageFormula,
  getClassDamageBonus,
  parseExtraDamage,
  parseSpellRollFormula,
  parseWeaponDamage,
  parseWeaponDamageComponents,
  rollDamage,
  type DamageComponent,
} from "../weapon-damage";

test("parses a single d8 as one eight-sided die", () => {
  assert.deepEqual(parseWeaponDamage("1d8"), { diceCount: 1, die: "d8", modifier: 0 });
});

test("preserves multi-die count and numeric modifier", () => {
  assert.deepEqual(parseWeaponDamage("2d6 + 3"), { diceCount: 2, die: "d6", modifier: 3 });
});

test("derives a named ability modifier from the persisted score", () => {
  assert.deepEqual(parseWeaponDamage("1d8 + FOR", { str: 16 }), { diceCount: 1, die: "d8", modifier: 3 });
});

test("uses a persisted exact modifier when available", () => {
  assert.deepEqual(parseWeaponDamage("2d6 + DES", { dex: 14 }, { dex: 4 }), { diceCount: 2, die: "d6", modifier: 4 });
});

test("does not invent a missing ability modifier or accept incomplete formulas", () => {
  assert.equal(parseWeaponDamage("1d8 + FOR"), null);
  assert.equal(parseWeaponDamage("1d8 + PB"), null);
  assert.deepEqual(parseWeaponDamage("d8 + 3"), { diceCount: 1, die: "d8", modifier: 3 });
});

test("uses 2014 Sneak Attack and Rage progressions for Italian and English class names", () => {
  const sneakAttackDice = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10];
  for (const [index, diceCount] of sneakAttackDice.entries()) {
    const level = index + 1;
    for (const classLabel of [" Ladro ", "ROGUE"]) {
      const bonus = getClassDamageBonus(classLabel, level, "Perforante");
      assert.equal(bonus?.label, "Attacco Furtivo");
      assert.equal(bonus?.damageType, "Perforante");
      assert.equal(bonus?.diceCount, diceCount);
      assert.equal(bonus?.die, "d6");
      assert.equal(bonus?.modifier, 0);
    }
    for (const classLabel of ["Barbaro", "barbarian"]) {
      const bonus = getClassDamageBonus(classLabel, level, "Tagliente");
      assert.equal(bonus?.label, "Ira");
      assert.equal(bonus?.damageType, "Tagliente");
      assert.equal(bonus?.modifier, level >= 16 ? 4 : level >= 9 ? 3 : 2);
      assert.equal(bonus?.die, undefined);
    }
  }
});

test("skips class bonuses when class or class level cannot be determined", () => {
  for (const level of [undefined, null, 0, 21, 2.5, NaN]) {
    assert.equal(getClassDamageBonus("Ladro", level, "Perforante"), null);
    assert.equal(getClassDamageBonus("Barbaro", level, "Tagliente"), null);
  }
  for (const classLabel of [undefined, null, "", "Guerriero", "Ladro / Mago"]) {
    assert.equal(getClassDamageBonus(classLabel, 3, "Perforante"), null);
  }
});

test("parses a typed extra as a single dice pool or a positive flat amount", () => {
  assert.deepEqual(parseExtraDamage(" 2D6 - 1 ", "Extra", "Fuoco"), {
    label: "Extra", damageType: "Fuoco", diceCount: 2, die: "d6", modifier: -1,
  });
  assert.deepEqual(parseExtraDamage("d4 + 2", "Extra", "Freddo"), {
    label: "Extra", damageType: "Freddo", diceCount: 1, die: "d4", modifier: 2,
  });
  assert.deepEqual(parseExtraDamage("+3", "Extra", "Acido"), {
    label: "Extra", damageType: "Acido", modifier: 3,
  });
  for (const formula of ["", "0", "-2", "2.5", "1d3", "0d6", "21d6", "d6 + d8", "d6+3+2", "d6+FOR", "d6+"]) {
    assert.equal(parseExtraDamage(formula, "Extra", "Fuoco"), null);
  }
});

test("critical damage doubles all dice pools and applies each flat modifier once", () => {
  const weapon: DamageComponent = { label: "Arma", damageType: "Tagliente", diceCount: 1, die: "d8", modifier: 3 };
  const extra: DamageComponent = { label: "Extra", damageType: "Fuoco", diceCount: 2, die: "d6", modifier: -1 };
  const rage: DamageComponent = { label: "Ira", damageType: "Tagliente", modifier: 2 };
  const components = [weapon, extra, rage];

  assert.equal(formatDamageFormula(components, false), "1d8 + 3 + 2d6 - 1 + 2");
  assert.equal(formatDamageFormula(components, true), "2d8 + 3 + 4d6 - 1 + 2");
  assert.deepEqual(rollDamage(components, true, () => 0.5), {
    total: 30,
    components: [
      { ...weapon, rolls: [5, 5], total: 13 },
      { ...extra, rolls: [4, 4, 4, 4], total: 15 },
      { ...rage, rolls: [], total: 2 },
    ],
  });
});

test("floors the final total at zero and retains the actual component subtotal", () => {
  const weapon: DamageComponent = { label: "Arma", damageType: "Contundente", diceCount: 1, die: "d4", modifier: -3 };
  assert.deepEqual(rollDamage([weapon], false, () => 0), {
    total: 0,
    components: [{ ...weapon, rolls: [1], total: -2 }],
  });
});

test("keeps mixed weapon dice and their damage types in the same roll", () => {
  const components = parseWeaponDamageComponents("1d8 + FOR taglienti + 2d6 fuoco", "Spada", "Fisico", {}, { str: 3 });
  assert.deepEqual(components, [
    { label: "Spada", damageType: "taglienti", diceCount: 1, die: "d8", modifier: 3 },
    { label: "Spada", damageType: "fuoco", diceCount: 2, die: "d6", modifier: 0 },
  ]);
  assert.equal(rollDamage(components!, false, () => 0).total, 6);
  assert.equal(parseWeaponDamageComponents("1d8+3 / 1d10+3", "Spada", "Fisico")?.[0]?.die, "d8");
  assert.equal(parseWeaponDamageComponents("1d8+FOR+1d6", "Spada", "Fisico"), null);
});

test("suggests separate editable formulas from spell text and rolls the selected groups together", () => {
  assert.deepEqual(findSpellDiceFormulas("Infligge **8d6** danni.", "Infligge 8D6, +1d6 a livelli superiori. Altro effetto: 1d4 + 1."), ["8d6", "1d6", "1d4+1"]);
  const spell = parseSpellRollFormula("20d6 + 20d6 + 3", "Sciame di Meteore", "");
  assert.ok(spell);
  assert.equal(countDamageDice(spell, false), 40);
  assert.equal(rollDamage(spell, false, () => 0).total, 43);
  assert.equal(parseSpellRollFormula("8d6 oppure 9d6", "Palla di Fuoco", ""), null);
  assert.equal(parseSpellRollFormula("8d6/2", "Palla di Fuoco", ""), null);
});

test("rolling one die then the remaining mixed dice preserves all the faces and adds bonuses once", () => {
  const spell = parseSpellRollFormula("1d8 + 2d6 + 3", "Incantesimo", "");
  assert.ok(spell);
  const partial = rollDamage(spell, false, () => 0.99, { previous: null, oneAtATime: true });
  assert.deepEqual(partial.components.map((group) => group.rolls), [[8], []]);
  const next = rollDamage(spell, false, () => 0.5, { previous: partial, oneAtATime: true });
  assert.deepEqual(next.components.map((group) => group.rolls), [[8], [4]]);
  const complete = rollDamage(spell, false, () => 0, { previous: next, oneAtATime: false });
  assert.deepEqual(complete.components.map((group) => group.rolls), [[8], [4, 1]]);
  assert.equal(complete.total, 16);
});
