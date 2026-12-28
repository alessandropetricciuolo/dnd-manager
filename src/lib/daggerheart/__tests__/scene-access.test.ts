import assert from "node:assert/strict";
import { test } from "node:test";
import { applySceneAction, emptyScene, type PcLimits, type SceneState } from "../scene";
import {
  checkSceneSession,
  latestPcResources,
  limitsFromDerived,
  planSceneChange,
  SCENE_STALE_ERROR,
} from "../scene-access";

const LIMITS: PcLimits = {
  ada: { hp: 6, stress: 6, armor: 3, major: 8, severe: 16 },
  bruno: { hp: 6, stress: 6, armor: 3, major: 8, severe: 16 },
};
const opened = () => applySceneAction(emptyScene(), { type: "open", present: ["ada"] }, LIMITS);
const stored = (state: SceneState, revision: number) => ({ state, revision });

test("limiti dai valori derivati", () => {
  assert.deepEqual(limitsFromDerived({ hp: 7, stress: 6, armorScore: 4, thresholds: { major: 9, severe: 18 } }), {
    hp: 7,
    stress: 6,
    armor: 4,
    major: 9,
    severe: 18,
  });
});

test("la sessione deve essere della campagna; scrivibile solo se programmata", () => {
  const session = { campaign_id: "c1", status: "scheduled" };
  assert.deepEqual(checkSceneSession(session, "c1"), { ok: true, readOnly: false });
  for (const status of ["completed", "cancelled"]) {
    assert.deepEqual(checkSceneSession({ ...session, status }, "c1"), { ok: true, readOnly: true });
  }
  assert.equal(checkSceneSession(session, "c2").ok, false);
  assert.equal(checkSceneSession(null, "c1").ok, false);
});

test("prima azione: revisione 0 senza riga, inserisce la revisione 1", () => {
  const plan = planSceneChange(null, 0, { type: "open", present: ["ada"] }, LIMITS);
  assert.ok(plan.ok);
  assert.equal(plan.write, true);
  assert.equal(plan.revision, 1);
  assert.equal(plan.state.opened, true);
});

test("revisione superata o inesistente: stale", () => {
  const row = stored(opened(), 3);
  for (const [current, sent] of [[row, 2], [row, 4], [null, 1]] as const) {
    assert.deepEqual(planSceneChange(current, sent, { type: "fear", delta: 1 }, LIMITS), {
      ok: false,
      error: SCENE_STALE_ERROR,
    });
  }
  assert.equal(SCENE_STALE_ERROR, "stale");
});

test("azione senza effetto: nessuna scrittura, stessa revisione", () => {
  const plan = planSceneChange(stored(opened(), 3), 3, { type: "counter.remove", id: "nessuno" }, LIMITS);
  assert.ok(plan.ok);
  assert.equal(plan.write, false);
  assert.equal(plan.revision, 3);
});

test("azione non valida o PG estraneo rifiutati", () => {
  for (const action of [null, { type: "boh" }, { type: "fear", delta: 1.5 }]) {
    assert.equal(planSceneChange(null, 0, action, LIMITS).ok, false);
  }
  assert.equal(planSceneChange(null, 0, { type: "open", present: ["estraneo"] }, LIMITS).ok, false);
  const row = stored(opened(), 1);
  assert.equal(planSceneChange(row, 1, { type: "setPresent", present: ["estraneo"] }, LIMITS).ok, false);
  // Un PG eliminato ma già presente può restare in elenco.
  assert.equal(
    planSceneChange(row, 1, { type: "setPresent", present: ["ada", "bruno"] }, { bruno: LIMITS.bruno }).ok,
    true,
  );
});

test("risorse del giocatore: lo stato più recente che include il PG, segni entro i massimi", () => {
  const older = applySceneAction(opened(), { type: "pc", characterId: "ada", field: "hpMarked", delta: 5 }, LIMITS);
  const without = applySceneAction(emptyScene(), { type: "open", present: ["bruno"] }, LIMITS);
  const limits = { ...LIMITS.ada, hp: 4 };
  assert.deepEqual(latestPcResources([without, older, opened()], "ada", limits), {
    hpMarked: 4,
    stressMarked: 0,
    armorMarked: 0,
    hope: 2,
    notes: "",
    limits,
  });
  assert.equal(latestPcResources([without, emptyScene()], "ada", limits), null);
});
