import test from "node:test";
import assert from "node:assert/strict";
import {
  DAGGERHEART_SYSTEM_ID,
  DND5E_SYSTEM_ID,
  gameSystemIdOf,
  gameSystemOf,
  isValidSystemFormat,
  parseGameSystem,
} from "@/lib/game-system";

test("missing game_system field keeps the D&D 5e default", () => {
  assert.equal(parseGameSystem(undefined), "dnd5e");
  assert.equal(parseGameSystem(""), "dnd5e");
  assert.equal(parseGameSystem(null), "dnd5e");
});

test("known values are accepted and unknown values are rejected", () => {
  assert.equal(parseGameSystem("daggerheart"), "daggerheart");
  assert.equal(parseGameSystem(" DnD5e "), "dnd5e");
  assert.equal(parseGameSystem("pathfinder"), null);
});

test("system ids map to the documented values", () => {
  assert.equal(gameSystemIdOf("dnd5e"), DND5E_SYSTEM_ID);
  assert.equal(gameSystemIdOf("daggerheart"), DAGGERHEART_SYSTEM_ID);
  assert.equal(gameSystemOf(DAGGERHEART_SYSTEM_ID), "daggerheart");
  assert.equal(gameSystemOf(null), "dnd5e");
});

test("Daggerheart accepts one shot, quest and long, never torneo or a missing format", () => {
  for (const type of ["oneshot", "quest", "long"]) assert.equal(isValidSystemFormat("daggerheart", type), true, type);
  for (const type of ["torneo", null]) assert.equal(isValidSystemFormat("daggerheart", type), false);
  assert.equal(isValidSystemFormat("dnd5e", "torneo"), true);
});

test("the long-campaign flag on Daggerheart is only valid with the long format", () => {
  assert.equal(isValidSystemFormat("daggerheart", "long", true), true);
  assert.equal(isValidSystemFormat("daggerheart", "oneshot", true), false);
  assert.equal(isValidSystemFormat("daggerheart", "quest", true), false);
  assert.equal(isValidSystemFormat("dnd5e", "quest", true), true);
});
