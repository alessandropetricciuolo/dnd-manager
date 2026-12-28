import test from "node:test";
import assert from "node:assert/strict";
import { executeContent } from "../service";
import { hasXpAward } from "@/lib/daggerheart-guard";
import { DAGGERHEART_SYSTEM_ID, DND5E_SYSTEM_ID } from "@/lib/game-system";

const campaign = "11111111-1111-4111-8111-111111111111";
const sessionId = "22222222-2222-4222-8222-222222222222";
const missionId = "33333333-3333-4333-8333-333333333333";
const player = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

/** Ogni scrittura viene registrata: un rifiuto deve arrivare prima della prima. */
function fakeDb(gameSystemId: string) {
  const writes: string[] = [];
  const db: any = {
    from(table: string) {
      const q: any = {};
      for (const method of ["select", "eq", "in", "or", "order", "range", "ilike", "limit"]) q[method] = () => q;
      for (const method of ["insert", "update", "delete", "upsert"]) q[method] = () => { writes.push(`${method}:${table}`); return q; };
      const row = () => {
        if (table === "campaigns") return { id: campaign, type: "oneshot", gm_id: actor, game_system_id: gameSystemId };
        if (table === "profiles") return { role: "admin" };
        return { id: sessionId, status: "scheduled", mcp_status: "draft", mcp_revision: 1, type: "lore", content: {} };
      };
      q.maybeSingle = async () => ({ data: row(), error: null });
      q.single = async () => ({ data: row(), error: null });
      q.then = (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve);
      return q;
    },
    async rpc(name: string) { writes.push(`rpc:${name}`); return { data: null, error: { message: "unexpected rpc" } }; },
  };
  return { db, writes };
}

const run = (gameSystemId: string, operation: string, args: Record<string, unknown>) => {
  const fake = fakeDb(gameSystemId);
  const result = executeContent({ db: fake.db, userId: actor, isAdmin: true }, { operation, args: { campaign_id: campaign, ...args } } as any, { createAdmin: () => fake.db });
  return { fake, result };
};

const rejected = (error: any) => error.status === 409 && /Daggerheart/.test(error.message);

const close = { session_id: sessionId, attendance: { [player]: "attended" }, elapsed_hours: 3, summary: "Fine.", gm_private_notes: "" };
const confirm = { confirm_close: true, proposal_token: "a".repeat(64), proposal_updated_at: "2026-12-28T10:00:00Z" };

test("hasXpAward riconosce solo PE maggiori di zero", () => {
  assert.equal(hasXpAward(0, []), false);
  assert.equal(hasXpAward(0, [{ xp: 0 }]), false);
  assert.equal(hasXpAward(null, undefined), false);
  assert.equal(hasXpAward(1, []), true);
  assert.equal(hasXpAward(0, [{ xp: 0 }, { xp: 5 }]), true);
});

test("Daggerheart rifiuta le operazioni D&D prima di scrivere", async () => {
  const cases: [string, Record<string, unknown>][] = [
    ["create_monster", { name: "Orco", body: "x" }],
    ["create_mission_encounter", { mission_id: missionId, name: "Agguato" }],
    ["replace_encounter_monsters", { encounter_id: missionId, monsters: [{ wiki_entity_id: sessionId, quantity: 1 }] }],
    ["prepare_session_close", { ...close, xp_gained: 100 }],
    ["prepare_session_close", { ...close, xp_gained: 0, per_player_xp_awards: [{ playerId: player, xp: 10 }] }],
    ["close_session", { ...close, ...confirm, xp_gained: 100 }],
  ];
  for (const [operation, args] of cases) {
    const { fake, result } = run(DAGGERHEART_SYSTEM_ID, operation, args);
    await assert.rejects(result, rejected, operation);
    assert.deepEqual(fake.writes, [], operation);
  }
});

test("le operazioni neutre e le campagne D&D non sono toccate", async () => {
  const neutral = run(DAGGERHEART_SYSTEM_ID, "create_lore", { name: "Leggenda", body: "x" });
  await neutral.result;
  assert.deepEqual(neutral.fake.writes, ["insert:wiki_entities"]);

  const dnd = run(DND5E_SYSTEM_ID, "create_monster", { name: "Orco", body: "x" });
  await dnd.result;
  assert.deepEqual(dnd.fake.writes, ["insert:wiki_entities"]);
});
