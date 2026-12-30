import assert from "node:assert/strict";
import test from "node:test";
import { createCharacterSheetV1 } from "../character-sheet";
import { normalizeCharacterDraftSheet } from "../normalize-character-draft-sheet";

const spell = (level: number, name: string) => ({ level, name, summary: "", prepared: true });

test("manual partial drafts retain zero values and derive available rules", () => {
  const result = normalizeCharacterDraftSheet(createCharacterSheetV1("manual", {
    classLabel: "Mago", level: 5, hpMax: 0, armorClass: 0, abilities: { int: 18 },
  }));
  assert.ok(result.ok);
  assert.equal(result.sheet.hpMax, 0);
  assert.equal(result.sheet.armorClass, 0);
  assert.equal(result.sheet.spellSaveDc, 15);
  assert.equal(result.sheet.abilityMods?.int, 4);
  assert.equal(result.sheet.abilities?.dex, undefined);
  assert.equal(result.sheet.initiative, undefined);
  const empty = normalizeCharacterDraftSheet(createCharacterSheetV1("manual", {}));
  assert.ok(empty.ok);
  assert.equal(empty.sheet.hpMax, undefined);
  assert.equal(empty.sheet.armorClass, undefined);
});

test("Warlock drafts normalize Arcanum and reject duplicate or locked levels", () => {
  const base = { classLabel: "Warlock", level: 13 };
  const result = normalizeCharacterDraftSheet(createCharacterSheetV1("manual", {
    ...base, spells: [spell(6, "Carne in Pietra"), spell(7, "Esilio Eterno")],
  }));
  assert.ok(result.ok);
  assert.equal(result.sheet.spells?.[0]?.origin, "arcanum");
  assert.equal(result.sheet.spells?.[0]?.requiresSlot, false);
  assert.equal(result.sheet.spells?.[0]?.prepared, undefined);
  const duplicate = normalizeCharacterDraftSheet(createCharacterSheetV1("manual", {
    ...base, spells: [spell(6, "Primo"), spell(6, "Secondo")],
  }));
  assert.ok(!duplicate.ok);
  assert.match(duplicate.error, /un solo Arcanum di 6/i);
  const locked = normalizeCharacterDraftSheet(createCharacterSheetV1("manual", {
    ...base, spells: [spell(8, "Ottavo")],
  }));
  assert.ok(!locked.ok);
  assert.match(locked.error, /non ancora sbloccato/);
});

test("generated drafts retain custom rule data while validating Arcanum", () => {
  const result = normalizeCharacterDraftSheet(createCharacterSheetV1("generator", {
    classLabel: "Warlock", level: 11, spellSaveDc: 20, spells: [spell(6, "Primo")],
  }));
  assert.ok(result.ok);
  assert.equal(result.sheet.spellSaveDc, 20);
  assert.equal(result.sheet.spells?.[0]?.origin, "arcanum");
});
