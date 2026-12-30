import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { characterDraftSections, renderCharacterDraftPdf } from "../character-draft-pdf";
import { sanitizeGmFeatures } from "../../character-sheet-mutations";
import type { CharacterSheetV1 } from "../../character-sheet";

const sheet: CharacterSheetV1 = {
  version: 1, source: "manual", characterName: "Arianna", classLabel: "Mago", level: 2,
  armorClass: 0, hpMax: 0, abilities: { int: 16 }, abilityMods: { int: 3 },
  savingThrows: { int: { value: 5, proficient: true } },
  skills: { arcana: { value: 7, expertise: true, bonusExtra: 2 } },
  initiative: -1, passivePerception: 10, spellSlots: { 1: 3 }, manualSpellSlotsOverride: true,
  classFeaturesMd: "Privilegio personalizzato", playerNotes: "Nota del GM",
  spells: [{ level: 1, name: "Scudo", summary: "Effetto", prepared: true, fullTextMd: "Testo completo" }],
};
const features = [{ id: "f1", name: "Scintilla", source: "class" as const, description: "Descrizione", usesMax: 3, resetOn: "shortRest" as const }];
test("bozza conserva valori, override, testi e capacità senza inventare campi", () => {
  const sections = characterDraftSections(sheet, features);
  const text = sections.map(s => s.body).join("\n");
  for (const value of ["Arianna", "Classe Armatura: 0", "PF massimi: 0", "+7", "maestria", "Slot livello 1: 3", "Testo completo", "Scintilla", "3 usi", "Nota del GM"]) assert.ok(text.includes(value), value);
  assert.ok(!text.includes("undefined"));
});
test("PDF reale parziale e completo leggibile da pdf-lib", async () => {
  const partial = await PDFDocument.load(await renderCharacterDraftPdf({ version: 1, source: "manual" }));
  assert.ok(partial.getPageCount() >= 2);
  const complete = await PDFDocument.load(await renderCharacterDraftPdf(sheet, "Una storia da raccontare.", features));
  assert.ok(complete.getPageCount() >= 3);
});
test("capacità a usi inizializzate e validate", () => {
  assert.equal(sanitizeGmFeatures(features, [])?.[0].usesCurrent, 3);
  assert.equal(sanitizeGmFeatures([{ ...features[0], usesMax: 0 }], []), null);
  assert.equal(sanitizeGmFeatures(features, [{ id: "f1", usesCurrent: 1 }])?.[0].usesCurrent, 1);
});
