import test from "node:test";
import assert from "node:assert/strict";
import { getClassSpells } from "../server/compendium-spell-search";
import { prepareLongCharacterSheetPatch } from "../character-sheet-mutations";
import { classSpellAccess, classSpellMarkdown, selectableSpells } from "../../../mobile/src/lib/character-spells";
import { projectMobileCharacter } from "../../../mobile/src/lib/character-projection";
import { applyMobileCharacterOperation, isMobileCharacterOperation } from "../../../mobile/src/lib/character-state";

test("Consultazione completa anche dopo il cambio di intestazione del Chierico", async () => {
  const spells = await getClassSpells("Chierico");
  assert.deepEqual([...new Set(spells.map(spell => spell.level))], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(spells.every(spell => !/CAPITOLO|^\d+$|INCANTESIMI DA/i.test(spell.name)));
  const catalog = classSpellMarkdown(spells);
  assert.match(catalog.list, /9° LIVELLO/);
  assert.ok(catalog.details["Resurrezione Pura"]);
  const choices = selectableSpells(spells, [], classSpellAccess("Chierico", 5), "");
  const selected = choices.find(spell => spell.level === 3)!;
  const { sourceBook: _book, ...spell } = selected;
  const saved = applyMobileCharacterOperation({
    character_class: "Chierico", level: 5, hit_points: 18, rules_snapshot: {},
    coins_gp: 0, coins_sp: 0, coins_cp: 0,
  }, { type: "upsertSpell", spell: { ...spell, prepared: true } });
  assert.equal(saved.rules_snapshot?.character_sheet.spells[0].prepared, true);
  assert.equal(saved.rules_snapshot?.character_sheet.spells[0].fullTextMd, selected.fullTextMd);
  assert.ok(choices.length > 25);
  assert.ok(choices.every(spell => spell.level <= 3));
  assert.equal(selectableSpells(spells, choices, classSpellAccess("Chierico", 5), "").length, 0);
});

test("Le liste di classe collegano i nomi alle descrizioni dei manuali locali", async () => {
  for (const label of ["Bardo", "Chierico", "Druido", "Mago", "Paladino", "Ranger", "Stregone", "Warlock", "Artefice"]) {
    const spells = await getClassSpells(label);
    assert.ok(spells.length);
    assert.deepEqual(spells.filter(spell => !spell.fullTextMd).map(spell => spell.name), [], label);
  }
});

test("Il Warlock sblocca un solo Arcanum per grado senza aumentare gli slot del Patto", async () => {
  const list = await getClassSpells("Warlock");
  for (const [level, count] of [[10, 0], [11, 1], [12, 1], [13, 2], [15, 3], [17, 4]]) {
    const access = classSpellAccess("Warlock", level);
    assert.equal(access.arcanumLevels.length, count);
    assert.equal(access.maxLevel, 5 + count);
  }
  const access = classSpellAccess("Warlock", 17);
  const spell = { level: 6, name: "Carne in Pietra", summary: "", prepared: true };
  assert.ok(selectableSpells(list, [spell], access, "").every(choice => choice.level !== 6));
  const existing = { name: "PG", level: 17, character_class: "Warlock", background: null, updated_at: "2026-12-29T10:00:00Z" };
  const saved = prepareLongCharacterSheetPatch(existing, {
    expectedUpdatedAt: existing.updated_at,
    identity: { name: existing.name },
    character_sheet: { version: 1, source: "manual", hpMax: 42, spells: [spell] },
  });
  assert.ok(saved.ok);
  const row = { ...existing, ...saved.patch, hit_points: 30, coins_gp: 0, coins_sp: 0, coins_cp: 0,
    rules_snapshot: saved.patch.rules_snapshot as Record<string, any> };
  assert.deepEqual(row.rules_snapshot.character_sheet.spellSlots, { 5: 4 });
  assert.equal(row.rules_snapshot.character_sheet.spells[0].origin, "arcanum");
  assert.equal(row.rules_snapshot.character_sheet.spells[0].requiresSlot, false);
  assert.equal(projectMobileCharacter(row).rules_snapshot?.spells?.[0].arcanum, true);
  assert.throws(() => applyMobileCharacterOperation(row, {
    type: "upsertSpell", spell: { ...spell, name: "Visione del Vero" },
  }), /solo Arcanum/);
  assert.throws(() => applyMobileCharacterOperation({ ...row, level: 11 }, {
    type: "upsertSpell", spell: { ...spell, level: 7 },
  }), /non ancora sbloccato/);
  const use = { type: "toggleArcanum", level: 6 } as const;
  assert.ok(isMobileCharacterOperation(use));
  const used = applyMobileCharacterOperation(row, use);
  const rested = applyMobileCharacterOperation({ ...row, ...used }, { type: "shortRest" });
  assert.deepEqual(rested.rules_snapshot?.usedArcanum, { 6: true });
  assert.deepEqual(rested.rules_snapshot?.usedSpellSlots, {});
  const recovered = applyMobileCharacterOperation({ ...row, ...rested }, { type: "longRest" });
  assert.equal(recovered.rules_snapshot?.usedArcanum, undefined);
});
