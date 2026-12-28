import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySceneAction,
  clampScene,
  damageToHp,
  emptyScene,
  previewOutcome,
  publicScene,
  sceneActionSchema,
  type Outcome,
  type PcLimits,
  type SceneAction,
  type SceneState,
} from "../scene";

const PARTY = ["ada", "bruno", "carla", "dino"];
const LIMITS: PcLimits = Object.fromEntries(
  PARTY.map((id) => [id, { hp: 6, stress: 6, armor: 3, major: 8, severe: 16 }]),
);

const run = (state: SceneState, ...actions: SceneAction[]) =>
  actions.reduce((s, a) => applySceneAction(s, a, LIMITS), state);

const opened = () => run(emptyScene(), { type: "open", present: PARTY });

const bell = () =>
  run(
    opened(),
    { type: "counter.add", id: "bell", title: "Recuperare la campana", max: 4, kind: "progress", isPublic: true },
    { type: "counter.add", id: "patrol", title: "Arrivo della pattuglia", max: 3, kind: "consequence" },
  );

const values = (s: SceneState) => s.counters.map((c) => c.value);

const goblin: SceneAction = {
  type: "adversary.add",
  id: "g1",
  name: "Guardiano di prova",
  difficulty: 12,
  major: 7,
  severe: 12,
  hpMax: 4,
  stressMax: 2,
  attack: "Bastone +1, 1d6+2",
  notes: "",
};

test("apertura: Paura pari ai presenti (massimo 12), Speranza 2, nessun segno", () => {
  const s = opened();
  assert.equal(s.opened, true);
  assert.equal(s.fear, 4);
  assert.deepEqual(s.present, PARTY);
  assert.deepEqual(s.pcs.ada, { hpMarked: 0, stressMarked: 0, armorMarked: 0, hope: 2, notes: "" });
  const many = Array.from({ length: 14 }, (_, i) => `pg${i}`);
  assert.equal(run(emptyScene(), { type: "open", present: many }).fear, 12);
});

test("riaprire una scena aperta non azzera nulla", () => {
  const s = run(opened(), { type: "fear", delta: 2 });
  assert.equal(run(s, { type: "open", present: ["ada"] }), s);
});

test("prova della campana: successo con Paura, proiezione pubblica, annulla", () => {
  const before = bell();
  assert.equal(before.fear, 4);
  assert.deepEqual(values(before), [4, 3]);
  assert.equal(before.counters[1].isPublic, false);

  assert.deepEqual(previewOutcome(before, "success_fear", ["bell", "patrol"]), {
    fear: 5,
    counters: [
      { id: "bell", title: "Recuperare la campana", from: 4, to: 3 },
      { id: "patrol", title: "Arrivo della pattuglia", from: 3, to: 2 },
    ],
  });

  const after = run(before, { type: "outcome", outcome: "success_fear", counterIds: ["bell", "patrol"] });
  assert.equal(after.fear, 5);
  assert.deepEqual(values(after), [3, 2]);

  const shown = publicScene(after);
  assert.deepEqual(shown, { fear: 5, counters: [{ title: "Recuperare la campana", value: 3 }] });
  assert.ok(!JSON.stringify(shown).includes("pattuglia"));

  const undone = run(after, { type: "undo" });
  assert.equal(undone.fear, 4);
  assert.deepEqual(values(undone), [4, 3]);
  assert.deepEqual(undone, before);
});

test("gli altri quattro esiti", () => {
  const table: [Outcome, number[], number][] = [
    ["critical", [1, 3], 4],
    ["success_hope", [2, 3], 4],
    ["failure_hope", [4, 1], 4],
    ["failure_fear", [4, 0], 5],
  ];
  for (const [outcome, expected, fear] of table) {
    const s = run(bell(), { type: "outcome", outcome, counterIds: ["bell", "patrol"] });
    assert.deepEqual(values(s), expected, outcome);
    assert.equal(s.fear, fear, outcome);
  }
});

test("l'esito muove solo i conti scelti, che restano fra 0 e il massimo", () => {
  const s = run(
    bell(),
    { type: "outcome", outcome: "critical", counterIds: ["bell"] },
    { type: "outcome", outcome: "critical", counterIds: ["bell"] },
  );
  assert.deepEqual(values(s), [0, 3]);
  assert.deepEqual(values(run(s, { type: "counter.tick", id: "patrol", delta: 5 })), [0, 3]);
  assert.deepEqual(values(run(s, { type: "counter.tick", id: "patrol", delta: -9 })), [0, 0]);
});

test("conti: modifica, rimozione, id ripetuto", () => {
  const s = run(bell(), { type: "counter.update", id: "bell", title: "Campana", max: 2, isPublic: false });
  assert.deepEqual(s.counters[0], {
    id: "bell",
    title: "Campana",
    max: 2,
    value: 2,
    kind: "progress",
    isPublic: false,
    effect: "",
  });
  assert.deepEqual(publicScene(s).counters, []);
  assert.deepEqual(run(s, { type: "counter.remove", id: "bell" }).counters.map((c) => c.id), ["patrol"]);
  assert.equal(run(s, { type: "counter.add", id: "bell", title: "Doppio", max: 3, kind: "progress" }), s);
});

test("Paura fra 0 e 12; nascosta se il GM non la mostra", () => {
  assert.equal(run(opened(), { type: "fear", delta: 20 }).fear, 12);
  assert.equal(run(opened(), { type: "fear", delta: -20 }).fear, 0);
  assert.equal(publicScene(run(opened(), { type: "showFear", value: false })).fear, null);
});

test("soglie 8/16: 7, 8, 15, 16; danno nullo o negativo", () => {
  assert.deepEqual(
    [-3, 0, 1, 7, 8, 15, 16, 40].map((n) => damageToHp(n, 8, 16)),
    [0, 0, 1, 1, 2, 2, 3, 3],
  );
});

test("danno al PG: armatura usata finché ci sono caselle", () => {
  const hit: SceneAction = { type: "damage", target: { pc: "ada" }, amount: 16, useArmor: true };
  let s = run(opened(), hit);
  assert.equal(s.pcs.ada.hpMarked, 2);
  assert.equal(s.pcs.ada.armorMarked, 1);
  s = run(s, { type: "pc", characterId: "ada", field: "armorMarked", delta: 2 }, { type: "pc", characterId: "ada", field: "hpMarked", delta: -2 }, hit);
  assert.equal(s.pcs.ada.armorMarked, 3);
  assert.equal(s.pcs.ada.hpMarked, 3);
});

test("senza useArmor l'armatura resta libera; il danno nullo non la consuma", () => {
  const s = run(opened(), { type: "damage", target: { pc: "ada" }, amount: 8 });
  assert.equal(s.pcs.ada.hpMarked, 2);
  assert.equal(s.pcs.ada.armorMarked, 0);
  assert.equal(run(s, { type: "damage", target: { pc: "ada" }, amount: 0, useArmor: true }), s);
});

test("Stress forzato oltre il massimo: caselle disponibili e un solo PF", () => {
  const five = run(opened(), { type: "pc", characterId: "ada", field: "stressMarked", delta: 5 });
  const over = run(five, { type: "pc", characterId: "ada", field: "stressMarked", delta: 3 });
  assert.equal(over.pcs.ada.stressMarked, 6);
  assert.equal(over.pcs.ada.hpMarked, 1);
  const again = run(over, { type: "pc", characterId: "ada", field: "stressMarked", delta: 1 });
  assert.equal(again.pcs.ada.hpMarked, 2);
});

test("limiti di PF, Armatura e Speranza", () => {
  const s = run(
    opened(),
    { type: "pc", characterId: "ada", field: "hpMarked", delta: 99 },
    { type: "pc", characterId: "ada", field: "armorMarked", delta: 99 },
    { type: "pc", characterId: "ada", field: "hope", delta: 99 },
    { type: "pc", characterId: "bruno", field: "hope", delta: -99 },
    { type: "pc", characterId: "bruno", field: "stressMarked", delta: -99 },
  );
  assert.deepEqual(s.pcs.ada, { hpMarked: 6, stressMarked: 0, armorMarked: 3, hope: 6, notes: "" });
  assert.equal(s.pcs.bruno.hope, 0);
  assert.equal(s.pcs.bruno.stressMarked, 0);
});

test("PG assente o senza limiti: nessuna modifica", () => {
  const s = opened();
  assert.equal(run(s, { type: "pc", characterId: "ignoto", field: "hope", delta: 1 }), s);
  assert.equal(applySceneAction(s, { type: "pc", characterId: "ada", field: "hope", delta: 1 }, {}), s);
});

test("note del PG, annullabili", () => {
  const s = run(opened(), { type: "pc.notes", characterId: "ada", notes: "Vulnerabile" });
  assert.equal(s.pcs.ada.notes, "Vulnerabile");
  assert.equal(run(s, { type: "undo" }).pcs.ada.notes, "");
});

test("limiti ridotti: i segni rientrano nei nuovi massimi; un PG eliminato non blocca la scena", () => {
  const s = run(
    opened(),
    { type: "pc", characterId: "ada", field: "hpMarked", delta: 6 },
    { type: "pc", characterId: "ada", field: "armorMarked", delta: 3 },
    { type: "pc", characterId: "bruno", field: "hpMarked", delta: 4 },
  );
  const reduced: PcLimits = { ada: { hp: 5, stress: 6, armor: 1, major: 8, severe: 16 } };
  const clamped = clampScene(s, reduced);
  assert.equal(clamped.pcs.ada.hpMarked, 5);
  assert.equal(clamped.pcs.ada.armorMarked, 1);
  assert.equal(clamped.pcs.bruno.hpMarked, 4);
  assert.equal(s.pcs.ada.hpMarked, 6, "lo stato di partenza non cambia");
  assert.equal(clampScene(clamped, reduced), clamped);

  const next = applySceneAction(s, { type: "fear", delta: 1 }, reduced);
  assert.equal(next.pcs.ada.hpMarked, 5);
  assert.equal(applySceneAction(next, { type: "undo" }, reduced).pcs.ada.hpMarked, 5);
});

test("avversari duplicati: ferite indipendenti", () => {
  const s = run(
    opened(),
    goblin,
    { type: "damage", target: { adversary: "g1" }, amount: 7, useArmor: true },
    { type: "adversary.duplicate", id: "g1", newId: "g2" },
    { type: "damage", target: { adversary: "g2" }, amount: 1 },
  );
  assert.deepEqual(
    s.adversaries.map((a) => [a.id, a.name, a.hpMarked, a.stressMarked]),
    [
      ["g1", "Guardiano di prova", 2, 0],
      ["g2", "Guardiano di prova", 1, 0],
    ],
  );
  assert.equal(run(s, { type: "adversary.duplicate", id: "g1", newId: "g2" }), s);
});

test("avversari: segni entro i massimi, modifica e rimozione", () => {
  const s = run(opened(), goblin, { type: "adversary.update", id: "g1", hpMarked: 9, stressMarked: 9 });
  assert.equal(s.adversaries[0].hpMarked, 4);
  assert.equal(s.adversaries[0].stressMarked, 2);
  assert.equal(run(s, { type: "adversary.update", id: "g1", hpMax: 2 }).adversaries[0].hpMarked, 2);
  assert.deepEqual(run(s, { type: "adversary.remove", id: "g1" }).adversaries, []);
});

test("storico di 20 passi; annulla senza storico non fa nulla", () => {
  const empty = emptyScene();
  assert.equal(run(empty, { type: "undo" }), empty);
  let s = opened();
  for (let i = 0; i < 25; i++) s = run(s, { type: "pc.notes", characterId: "ada", notes: `n${i}` });
  assert.equal(s.history.length, 20);
  for (let i = 0; i < 30; i++) s = run(s, { type: "undo" });
  assert.equal(s.pcs.ada.notes, "n4");
});

test("un'azione senza effetto non entra nello storico", () => {
  const s = run(opened(), { type: "fear", delta: 20 });
  assert.equal(run(s, { type: "fear", delta: 1 }), s);
});

test("schema delle azioni", () => {
  assert.ok(sceneActionSchema.safeParse({ type: "damage", target: { pc: "ada" }, amount: 9 }).success);
  assert.ok(sceneActionSchema.safeParse(goblin).success);
  for (const bad of [
    { type: "boh" },
    { type: "fear", delta: 1.5 },
    { type: "damage", target: {}, amount: 1 },
    { type: "counter.add", id: "x", title: "  ", max: 4, kind: "progress" },
    { type: "counter.add", id: "x", title: "X", max: 0, kind: "progress" },
    { type: "pc", characterId: "ada", field: "notes", delta: 1 },
    { type: "pc.notes", characterId: "__proto__", notes: "" },
  ]) {
    assert.equal(sceneActionSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("setPresent: tiene Paura e segni, i nuovi PG partono puliti, annullabile", () => {
  const start = run(
    emptyScene(),
    { type: "open", present: ["ada", "bruno"] },
    { type: "fear", delta: 3 },
    { type: "pc", characterId: "ada", field: "hpMarked", delta: 2 },
    { type: "pc", characterId: "bruno", field: "hope", delta: 1 },
  );
  const changed = run(start, { type: "setPresent", present: ["ada", "carla", "carla"] });
  assert.deepEqual(changed.present, ["ada", "carla"]);
  assert.equal(changed.fear, 5);
  assert.equal(changed.pcs.ada.hpMarked, 2);
  assert.deepEqual(changed.pcs.carla, { hpMarked: 0, stressMarked: 0, armorMarked: 0, hope: 2, notes: "" });

  // Chi rientra ritrova i propri segni.
  assert.equal(run(changed, { type: "setPresent", present: ["ada", "bruno"] }).pcs.bruno.hope, 3);

  const undone = run(changed, { type: "undo" });
  assert.deepEqual(undone.present, ["ada", "bruno"]);
  assert.equal(Object.hasOwn(undone.pcs, "carla"), false);
});

test("setPresent: nulla a scena chiusa o con gli stessi presenti", () => {
  const closed = emptyScene();
  assert.equal(run(closed, { type: "setPresent", present: ["ada"] }), closed);
  const s = opened();
  assert.equal(run(s, { type: "setPresent", present: [...PARTY].reverse() }), s);
});

test("setPresent: lo schema valida gli id", () => {
  assert.equal(sceneActionSchema.safeParse({ type: "setPresent", present: ["ada"] }).success, true);
  assert.equal(sceneActionSchema.safeParse({ type: "setPresent", present: ["__proto__"] }).success, false);
});
