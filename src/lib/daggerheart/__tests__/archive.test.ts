import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adversaryAddFromArchive,
  battlePoints,
  environmentSetFromArchive,
  parseArchiveInput,
  spentPoints,
} from "../archive";
import { applySceneAction, emptyScene, publicScene, sceneActionSchema, type PcLimits, type SceneAction, type SceneState } from "../scene";

const LIMITS: PcLimits = Object.fromEntries(["ada", "bruno"].map((id) => [id, { hp: 6, stress: 6, armor: 3, major: 8, severe: 16 }]));
const run = (state: SceneState, ...actions: SceneAction[]) => actions.reduce((s, a) => applySceneAction(s, a, LIMITS), state);
const opened = () => run(emptyScene(), { type: "open", present: ["ada", "bruno"] });

const guard = {
  name: "Sentinella di latta",
  rank: 2,
  role: "base",
  difficulty: 13,
  major: 8,
  severe: 15,
  hpMax: 5,
  stressMax: 3,
  attack: "+2 Alabarda",
  range: "Mischia",
  damage: "1d8+3 fis",
  experiences: "Ronda +2",
  motives: "Sorvegliare",
  features: [{ name: "Fischietto", type: "action", cost: "1 Stress", trigger: "quando viene ferita", text: "Chiama aiuto." }],
  notes: "",
};
const dock = {
  name: "Banchina di vetro",
  rank: 1,
  envType: "attraversamento",
  difficulty: null,
  impulses: "Cedere",
  threats: "Marea",
  adversaries: "Sentinelle",
  features: [{ name: "Scricchiolio", type: "reaction", cost: "1 Paura", trigger: "un fallimento", text: "Si apre una crepa." }],
  counters: [{ title: "La marea sale", max: 4, kind: "consequence", trigger: "ogni fallimento", advance: "di 1", effect: "Acqua" }],
  notes: "",
};

const parsed = <T extends "adversary" | "environment">(kind: T, data: unknown) => {
  const result = parseArchiveInput(kind, data);
  assert.ok(result.ok, result.ok ? "" : result.error);
  return result.data;
};

test("voce di archivio: valida, senza segni di partita; errori leggibili", () => {
  const data = parsed("adversary", { ...guard, hpMarked: 4, id: "x" });
  assert.equal("hpMarked" in data, false);
  assert.equal("id" in data, false);
  const counters = parsed("environment", { ...dock, counters: [{ ...dock.counters[0], value: 1 }] }).counters;
  assert.equal("value" in counters[0], false);
  for (const bad of [{ ...guard, name: " " }, { ...guard, rank: 5 }, { ...guard, role: "drago" }, { ...guard, hpMax: 0 }]) {
    assert.equal(parseArchiveInput("adversary", bad).ok, false);
  }
  assert.equal(parseArchiveInput("boh" as "adversary", guard).ok, false);
});

test("copia in scena indipendente: modifiche e ferite non toccano la voce né l'altra copia", () => {
  const entry = parsed("adversary", guard);
  const original = structuredClone(entry);
  const first = adversaryAddFromArchive(entry, "a1");
  const second = adversaryAddFromArchive(entry, "a2");
  assert.ok(sceneActionSchema.safeParse(first).success);
  const state = run(opened(), sceneActionSchema.parse(first), sceneActionSchema.parse(second), {
    type: "damage",
    target: { adversary: "a1" },
    amount: 8,
  });
  assert.deepEqual(state.adversaries.map((a) => a.hpMarked), [2, 0]);
  assert.equal(state.adversaries[0].range, "Mischia");
  assert.equal(state.adversaries[0].features?.[0].cost, "1 Stress");
  (first as { features: { name: string }[] }).features[0].name = "Altro";
  assert.equal(entry.features[0].name, "Fischietto");
  assert.equal(state.adversaries[1].features?.[0].name, "Fischietto");
  assert.deepEqual(entry, original);
  // Il modulo rapido modifica i suoi campi senza perdere il resto della copia.
  const edited = run(state, { type: "adversary.update", id: "a1", name: "Capo", notes: "n" });
  assert.equal(edited.adversaries[0].damage, "1d8+3 fis");
});

test("soglie assenti: il Seguace cade con qualsiasi danno, gli altri segnano 1 PF", () => {
  const minion = parsed("adversary", { ...guard, role: "seguace", major: null, severe: null, hpMax: 1 });
  const plain = parsed("adversary", { ...guard, major: null, severe: null });
  const state = run(
    opened(),
    adversaryAddFromArchive(minion, "m"),
    adversaryAddFromArchive(plain, "p"),
    { type: "damage", target: { adversary: "m" }, amount: 1 },
    { type: "damage", target: { adversary: "p" }, amount: 99 },
  );
  assert.deepEqual(state.adversaries.map((a) => a.hpMarked), [1, 1]);
});

test("ambiente: attivo senza scontro, con conti propri e puliti; annullabile", () => {
  const entry = parsed("environment", dock);
  const action = environmentSetFromArchive(entry, "env1", () => "c1");
  assert.ok(sceneActionSchema.safeParse(action).success);
  const state = run(opened(), sceneActionSchema.parse(action));
  assert.equal(state.adversaries.length, 0);
  assert.equal(state.environment?.name, "Banchina di vetro");
  assert.equal(state.environment?.threats, "Marea");
  assert.deepEqual(state.counters[0], {
    id: "c1", title: "La marea sale", max: 4, value: 4, kind: "consequence", isPublic: false,
    effect: "Acqua", trigger: "ogni fallimento", advance: "di 1",
  });
  const played = run(state, { type: "counter.tick", id: "c1", delta: -3 });
  assert.equal(entry.counters[0].max, 4);
  // Rigiocare: scena nuova, conto di nuovo pieno.
  assert.equal(run(opened(), action).counters[0].value, 4);
  // Togliere l'ambiente non cancella i progressi dei conti.
  const cleared = run(played, { type: "environment.clear" });
  assert.equal(cleared.environment, null);
  assert.equal(cleared.counters[0].value, 1);
  assert.equal(run(state, { type: "undo" }).environment ?? null, null);
  // Nulla di ambiente, innesco o regola arriva al pubblico.
  const shown = JSON.stringify(publicScene(run(state, { type: "counter.update", id: "c1", isPublic: true })));
  assert.ok(!shown.includes("fallimento") && !shown.includes("Banchina") && !shown.includes("di 1"));
});

test("conti: innesco e avanzamento si inseriscono e si modificano", () => {
  const state = run(
    opened(),
    { type: "counter.add", id: "k", title: "Allarme", max: 3, kind: "progress", trigger: "rumore", advance: "di 1" },
    { type: "counter.update", id: "k", advance: "di 2" },
  );
  assert.equal(state.counters[0].trigger, "rumore");
  assert.equal(state.counters[0].advance, "di 2");
});

test("Punti Battaglia: 3 per PG più 2, correzioni scelte dal GM", () => {
  assert.equal(battlePoints(4), 14);
  assert.equal(battlePoints(3), 11);
  assert.equal(battlePoints(4, ["easier"]), 13);
  assert.equal(battlePoints(4, ["harder", "lowerRank", "noHeavy"]), 18);
  assert.equal(battlePoints(4, ["solos", "extraDamage"]), 10);
});

test("spesa per ruolo: i Seguaci a gruppi pari ai PG; senza ruolo non contati", () => {
  const costs = [["base", 2], ["bruto", 4], ["condottiero", 3], ["controparte", 1], ["orda", 2], ["sicario", 2], ["solitario", 5], ["supporto", 1], ["tiratore", 2]] as const;
  for (const [role, cost] of costs) assert.equal(spentPoints([{ role }], 4).spent, cost, role);
  assert.equal(spentPoints(Array.from({ length: 4 }, () => ({ role: "seguace" as const })), 4).spent, 1);
  assert.equal(spentPoints(Array.from({ length: 5 }, () => ({ role: "seguace" as const })), 4).spent, 2);
  assert.deepEqual(spentPoints([{}, { role: "" as const }], 4), { spent: 0, unrated: 2, suggested: ["noHeavy"] });
  assert.deepEqual(spentPoints([{ role: "solitario" }, { role: "solitario" }], 4).suggested, ["solos"]);
  assert.deepEqual(spentPoints([], 4).suggested, []);
});
