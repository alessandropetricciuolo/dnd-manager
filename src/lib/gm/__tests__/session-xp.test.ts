import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeSessionXpAwards,
  monsterXp,
  type StoredXpState,
} from "../session-xp";
import { resolveXpPayload, sessionXpDraftSchema } from "../session-xp-draft";
import { computeSessionCloseXpFromDraft } from "../session-close-draft";
import type { CampaignCharacterRow } from "@/app/campaigns/character-actions";
import type { InitiativeEntry } from "@/components/gm/initiative-tracker";
const characters = [
  { id: "a", assigned_to: "p1" },
  { id: "b", assigned_to: "p2" },
] as CampaignCharacterRow[];
const xp: StoredXpState = {
  version: 2,
  extraXpManual: 0,
  bankedMonsterXp: 1000,
  perCharacter: { a: { plus: 0, minus: 0, customXp: 0 } },
};
test("an explicit zero survives alongside the common quota", () => {
  const result = computeSessionXpAwards({
    characters,
    attendance: { p1: "attended", p2: "attended" },
    xpState: xp,
  });
  assert.equal(result.basePerPlayer, 500);
  assert.deepEqual(result.awards, [
    { playerId: "p1", xp: 0 },
    { playerId: "p2", xp: 500 },
  ]);
});
test("absent players do not receive awards and the pool is redistributed", () => {
  const result = computeSessionXpAwards({
    characters,
    attendance: { p1: "absent", p2: "attended" },
    xpState: xp,
  });
  assert.deepEqual(result.awards, [{ playerId: "p2", xp: 1000 }]);
});
test("banking dead monsters preserves the total after clearing the roster", () => {
  const entries = [
    { type: "monster", hp: 0, exp: 500 },
    { type: "monster", hp: 1, exp: 900 },
  ] as InitiativeEntry[];
  const initial = computeSessionXpAwards({
    characters,
    xpState: xp,
    initiativeEntries: entries,
  });
  const banked = computeSessionXpAwards({
    characters,
    xpState: {
      ...xp,
      bankedMonsterXp: xp.bankedMonsterXp + monsterXp(entries),
    },
    initiativeEntries: [],
  });
  assert.equal(initial.totalBaseXp, banked.totalBaseXp);
  assert.equal(monsterXp([]), 0);
});
const mixedLevels = [3, 3, 4, 5].map((level, index) => ({
  id: String(index), assigned_to: `p${index}`, level,
})) as CampaignCharacterRow[];

test("the close-session draft transfers 20% of monster XP from the highest level to the lowest", () => {
  const result = computeSessionCloseXpFromDraft({
    redistributeCombatXpByLevel: true,
    xpState: { ...xp, bankedMonsterXp: 800, extraXpManual: 400, perCharacter: {} },
    initiativeEntries: [{ type: "monster", hp: 0, exp: 200 }] as InitiativeEntry[],
  }, mixedLevels);
  assert.deepEqual(result.perPlayerXpAwards?.map(({ xp }) => xp), [400, 400, 350, 250]);
});

test("absent characters are excluded before the level comparison and manual corrections still apply", () => {
  const result = computeSessionXpAwards({
    characters: mixedLevels,
    attendance: { p3: "absent" },
    xpState: {
      ...xp,
      bankedMonsterXp: 900,
      perCharacter: { "0": { plus: 1, minus: 0, customXp: 0 } },
    },
    redistributeCombatXpByLevel: true,
  });
  assert.deepEqual(result.computedXpByCharacterId, { "0": 410, "1": 360, "2": 180, "3": 0 });
  assert.deepEqual(result.awards.map(({ xp }) => xp), [0, 360, 180]);
});

test("multiple donors split the deduction and all indivisible monster XP is awarded", () => {
  const roster = [...mixedLevels, { ...mixedLevels[3], id: "4", assigned_to: "p4" }];
  const result = computeSessionXpAwards({
    characters: roster.reverse(),
    xpState: { ...xp, bankedMonsterXp: 758, perCharacter: {} },
    redistributeCombatXpByLevel: true,
  });
  assert.deepEqual(result.finalXpByCharacterId, { "0": 182, "1": 182, "2": 152, "3": 121, "4": 121 });
});

test("the bonus is capped by the highest-level characters' monster XP", () => {
  const roster = Array.from({ length: 8 }, (_, index) => ({
    id: String(index), assigned_to: `p${index}`, level: index === 7 ? 5 : 3,
  })) as CampaignCharacterRow[];
  const result = computeSessionXpAwards({
    characters: roster,
    xpState: { ...xp, bankedMonsterXp: 560, extraXpManual: 80, perCharacter: {} },
    redistributeCombatXpByLevel: true,
  });
  assert.deepEqual(result.awards.map(({ xp }) => xp), [90, 90, 90, 90, 90, 90, 90, 10]);
});

test("equal levels, manual group XP alone, and the classic screen keep the equal split", () => {
  const unmodifiedXp = { ...xp, perCharacter: {} };
  for (const result of [
    computeSessionXpAwards({ characters: mixedLevels, xpState: unmodifiedXp }),
    computeSessionXpAwards({
      characters: mixedLevels.map((character) => ({ ...character, level: 3 })),
      xpState: unmodifiedXp,
      redistributeCombatXpByLevel: true,
    }),
    computeSessionXpAwards({
      characters: mixedLevels,
      xpState: { ...unmodifiedXp, bankedMonsterXp: 0, extraXpManual: 1000 },
      redistributeCombatXpByLevel: true,
    }),
  ]) {
    assert.deepEqual(result.awards.map(({ xp }) => xp), [250, 250, 250, 250]);
  }
});

test("zero and an empty array never revive a persisted award", () => {
  assert.deepEqual(
    resolveXpPayload(
      { xpGained: 0, perPlayerXpAwards: [] },
      { xpGained: 500, perPlayerXpAwards: [{ playerId: "p1", xp: 500 }] },
    ),
    { xpGained: 0, perPlayerXpAwards: [] },
  );
});
test("draft validation rejects invalid amounts, attendance, and identities", () => {
  const playerId = "00000000-0000-4000-8000-000000000001";
  const draft = {
    attendance: { [playerId]: "attended" },
    xpGained: 0,
    perPlayerXpAwards: [{ playerId, xp: 0 }],
  };
  assert.equal(sessionXpDraftSchema.safeParse(draft).success, true);
  assert.equal(
    sessionXpDraftSchema.safeParse({ ...draft, xpGained: -1 }).success,
    false,
  );
  assert.equal(
    sessionXpDraftSchema.safeParse({
      ...draft,
      attendance: { [playerId]: "confirmed" },
    }).success,
    false,
  );
});
