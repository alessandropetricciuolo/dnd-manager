import assert from "node:assert/strict";
import test from "node:test";
import { createCharacterEditState } from "../character-editor-state";
import { prepareCharacterEditorSnapshot } from "../character-sheet-mutations";
import type { CampaignCharacterRow } from "@/app/campaigns/character-actions";
import type { CharacterRulesSnapshotV1 } from "../character-rules-snapshot";

const row = (snapshot: Record<string, unknown>): CampaignCharacterRow => ({
  id: "pg", campaign_id: "camp", name: "Aria", character_class: "Mago", class_subclass: null,
  level: 5, armor_class: 14, hit_points: 9, current_xp: 500, assigned_to: "player",
  image_url: "/avatar", sheet_url: "https://example.com/sheet.pdf", background: "Storia",
  rules_snapshot: snapshot as CampaignCharacterRow["rules_snapshot"],
  created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-02T00:00:00.000Z",
});
const computed = { version: 1, computedAt: "now" } as unknown as CharacterRulesSnapshotV1;
const registry = { name: "Aria", characterClass: "Mago", classSubclass: null, armorClass: 14, level: 5 };

test("legacy editor hydrates only available values, including max HP, slots and personality", () => {
  const state = createCharacterEditState(row({
    max_hp: 25, spellSlots: [{ level: 1, count: 3 }], personality: { ideals: "Libertà" },
  }), true);
  assert.equal(state.sheet.hpMax, 25);
  assert.equal(state.sheet.armorClass, 14);
  assert.equal(state.level, 5);
  assert.deepEqual(state.sheet.spellSlots, { 1: 3 });
  assert.deepEqual(state.sheet.personality, { ideals: "Libertà" });
  assert.equal(state.sheet.abilities, undefined);
});

test("recovered sheet keeps original level and provenance while registry can change", () => {
  const previous = { character_sheet: { version: 1, source: "recovered", level: 2,
    recovery: { sourceFile: "original.pdf" }, hpMax: 20 }, usedSpellSlots: { 1: 2 } };
  const state = createCharacterEditState(row(previous), true);
  assert.equal(state.level, 5);
  assert.equal(state.sheet.level, 2);
  assert.equal(state.hasRecoveredLevelMismatch, true);
  const prepared = prepareCharacterEditorSnapshot({
    previous, computed, sheet: { ...state.sheet, level: 9, recovery: { sourceFile: "other.pdf" } },
    registry, replaceRecovered: false,
  });
  assert.equal(prepared.ok, true);
  if (!prepared.ok) return;
  const saved = prepared.snapshot.character_sheet as typeof state.sheet;
  assert.equal(saved.level, 2);
  assert.deepEqual(saved.recovery, { sourceFile: "original.pdf" });
  assert.deepEqual(prepared.snapshot.usedSpellSlots, { 1: 2 });
  const denied = prepareCharacterEditorSnapshot({
    previous, computed, sheet: { ...state.sheet, source: "manual" }, registry, replaceRecovered: false,
  });
  assert.equal(denied.ok, false);
});

test("editing custom data preserves live resources and feature uses", () => {
  const previous = {
    character_sheet: { version: 1, source: "generator", level: 5, hpMax: 25, armorClass: 14,
      abilities: { str: 16 }, spellSlots: { 1: 3 } },
    max_hp: 25, spellSlots: [{ level: 1, count: 3 }], usedSpellSlots: { 1: 2 },
    temp_hp: 4, hit_dice: { die: "d6", total: 5, current: 2 },
    features: [{ id: "f", name: "Scudo", source: "class", description: "", usesMax: 3, usesCurrent: 1, resetOn: "longRest" }],
    death_saves: { successes: 1, failures: 0 },
  };
  const state = createCharacterEditState(row(previous), false);
  const prepared = prepareCharacterEditorSnapshot({
    previous, computed, sheet: { ...state.sheet, armorClass: 18, abilities: { str: 19 } },
    registry: { ...registry, armorClass: 18 }, replaceRecovered: false,
    trackedFeatures: [{ id: "f", name: "Scudo nuovo", source: "class", description: "", usesMax: 3, resetOn: "longRest" }],
  });
  assert.equal(prepared.ok, true);
  if (!prepared.ok) return;
  assert.equal((prepared.snapshot.character_sheet as typeof state.sheet).source, "generator");
  assert.deepEqual((prepared.snapshot.character_sheet as typeof state.sheet).abilities, { str: 19 });
  assert.deepEqual(prepared.snapshot.usedSpellSlots, { 1: 2 });
  assert.equal(prepared.snapshot.temp_hp, 4);
  assert.deepEqual(prepared.snapshot.hit_dice, previous.hit_dice);
  assert.equal((prepared.snapshot.features as Array<{ usesCurrent: number }>)[0]?.usesCurrent, 1);
  assert.deepEqual(prepared.snapshot.death_saves, previous.death_saves);
});


test("editing or removing visible features retains entries the legacy reader cannot display", () => {
  const hidden = { id: "legacy", title: "Antico dono", uses: { current: 1, max: 3 } };
  const previous = {
    features: [
      { id: "visible", name: "Scudo", source: "class", description: "", usesMax: 3, usesCurrent: 1, resetOn: "longRest" },
      hidden,
    ],
  };
  const state = createCharacterEditState(row(previous), true);
  assert.equal(state.trackedFeatures.length, 1);
  const prepared = prepareCharacterEditorSnapshot({
    previous, computed, sheet: state.sheet, registry, replaceRecovered: false, trackedFeatures: [],
  });
  assert.equal(prepared.ok, true);
  if (!prepared.ok) return;
  assert.deepEqual(prepared.snapshot.features, [hidden]);
});
