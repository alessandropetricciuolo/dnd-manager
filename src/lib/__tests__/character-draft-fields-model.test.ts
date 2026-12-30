import assert from "node:assert/strict";
import test from "node:test";
import { updateCharacterDraftField } from "../character-draft-fields-model";
import { createCharacterSheetV1 } from "../character-sheet";

test("manual scores calculate class saves, skills and initiative", () => {
  const sheet = createCharacterSheetV1("manual", { classLabel: "Mago", level: 5 });
  const next = updateCharacterDraftField(sheet, "abilities", { int: 18, dex: 14, wis: 12 });
  assert.equal(next.abilityMods?.int, 4);
  assert.equal(next.savingThrows?.int?.proficient, true);
  assert.equal(next.savingThrows?.int?.value, 7);
  assert.equal(next.skills?.arcana?.value, 4);
  assert.equal(next.initiative, 2);
  assert.equal(next.passivePerception, 11);
  assert.equal(next.spellSaveDc, 15);
  assert.equal(sheet.abilities, undefined);
});

test("non-mechanical edits retain generated values and spell metadata", () => {
  const sheet = createCharacterSheetV1("generator", {
    classLabel: "Mago", level: 3, spellSaveDc: 19,
    spells: [{ name: "Luce", level: 0, summary: "", fullTextMd: "Testo", alwaysPrepared: true }],
  });
  const next = updateCharacterDraftField(sheet, "inventory", ["Corda"]);
  assert.equal(next.spellSaveDc, 19);
  assert.deepEqual(next.spells, sheet.spells);
  assert.equal(next.source, "generator");
});

test("recalculation keeps bonuses, expertise and manual spell slots", () => {
  const sheet = createCharacterSheetV1("manual", {
    classLabel: "Mago", level: 3, abilities: { int: 16 },
    skills: { arcana: { value: 7, proficient: true, expertise: true, bonusExtra: 1 } },
    manualSpellSlotsOverride: true, spellSlots: { 1: 7 },
  });
  const next = updateCharacterDraftField(sheet, "abilities", { int: 18 });
  assert.equal(next.skills?.arcana?.value, 9);
  assert.equal(next.skills?.arcana?.bonusExtra, 1);
  assert.deepEqual(next.spellSlots, { 1: 7 });
});

test("recovered sheets retain source values when edited", () => {
  const sheet = createCharacterSheetV1("recovered", { initiative: 9, abilities: { dex: 10 } });
  const next = updateCharacterDraftField(sheet, "abilities", { dex: 14 });
  assert.equal(next.initiative, 9);
  assert.equal(next.source, "recovered");
});
