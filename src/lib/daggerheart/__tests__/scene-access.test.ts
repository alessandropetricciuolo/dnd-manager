import assert from "node:assert/strict";
import { test } from "node:test";
import { applySceneAction, emptyScene, type PcLimits, type SceneState } from "../scene";
import {
  buildCarry,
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

/** Una partita giocata: presenti, Paura e qualche segno. */
const played = (present: string[], fear: number, hp: number, notes = ""): SceneState => {
  let state = applySceneAction(emptyScene(), { type: "open", present }, LIMITS);
  state = { ...state, fear };
  state = applySceneAction(state, { type: "pc", characterId: present[0], field: "hpMarked", delta: hp }, LIMITS);
  return applySceneAction(state, { type: "pc.notes", characterId: present[0], notes }, LIMITS);
};

test("Long: la Paura viene dall'ultima partita dello stesso gruppo, le risorse dall'ultima di ogni PG", () => {
  const previous = [
    { partyId: "altro", state: played(["bruno"], 11, 2) },
    { partyId: "g1", state: played(["ada"], 7, 3, "Avvelenata") },
    { partyId: "g1", state: played(["ada", "bruno"], 2, 1) },
  ];
  const carry = buildCarry(previous, "g1", { carla: { hpMarked: 1, hope: 4 } });
  assert.equal(carry.fear, 7);
  assert.equal(carry.pcs.ada.hpMarked, 3);
  assert.equal(carry.pcs.ada.notes, "Avvelenata");
  assert.equal(carry.pcs.bruno.hpMarked, 2);
  // Chi non ha ancora giocato parte da quanto annotato sulla scheda.
  assert.deepEqual(carry.pcs.carla, { hpMarked: 1, stressMarked: 0, armorMarked: 0, hope: 4, notes: "" });
  assert.equal(buildCarry(previous, "nuovo", {}).fear, undefined);
  // Una scena preparata ma mai aperta non conta.
  assert.equal(buildCarry([{ partyId: null, state: { ...emptyScene(), fear: 9 } }], null, {}).fear, undefined);
});

test("all'apertura Paura e risorse riprendono, entro i massimi; chi entra dopo porta le sue", () => {
  const pc = (hpMarked: number, hope: number) => ({ hpMarked, stressMarked: 0, armorMarked: 0, hope, notes: "" });
  const carry = { fear: 9, pcs: { ada: pc(99, 5), bruno: pc(2, 0) } };
  const first = planSceneChange(null, 0, { type: "open", present: ["ada"] }, LIMITS, carry);
  assert.ok(first.ok);
  assert.equal(first.state.fear, 9);
  assert.deepEqual(first.state.pcs.ada, pc(6, 5));
  const second = planSceneChange(stored(first.state, 1), 1, { type: "setPresent", present: ["ada", "bruno"] }, LIMITS, carry);
  assert.ok(second.ok);
  assert.deepEqual(second.state.pcs.bruno, pc(2, 0));
  assert.equal(second.state.fear, 9);
  // Senza riporto (One Shot e Quest) la partita riparte pulita.
  const fresh = planSceneChange(null, 0, { type: "open", present: ["ada"] }, LIMITS);
  assert.ok(fresh.ok);
  assert.equal(fresh.state.fear, 1);
  assert.deepEqual(fresh.state.pcs.ada, pc(0, 2));
});

test("Long: le risorse restano leggibili anche fuori dalla partita in cui il PG era presente", () => {
  const absent = applySceneAction(played(["ada"], 1, 2), { type: "setPresent", present: ["bruno"] }, LIMITS);
  assert.equal(latestPcResources([absent], "ada", LIMITS.ada), null);
  assert.equal(latestPcResources([absent], "ada", LIMITS.ada, true)?.hpMarked, 2);
});

test("scheda trascritta incompleta: massimi non limitati e nessun danno calcolato senza soglie", () => {
  const limits = limitsFromDerived({ hp: null, stress: 6, armorScore: null, thresholds: { major: null, severe: 9 } });
  assert.deepEqual(limits, {
    hp: 12, stress: 6, armor: 12, major: 0, severe: 0, noThresholds: true,
    unknown: ["PF", "Armatura", "soglie"],
  });
  const max = { ada: limits };
  const state = applySceneAction(emptyScene(), { type: "open", present: ["ada"] }, max);
  assert.equal(applySceneAction(state, { type: "damage", target: { pc: "ada" }, amount: 30 }, max), state);
});
