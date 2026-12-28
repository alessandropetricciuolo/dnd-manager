// Solo dati inventati.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDhCharacterRow, buildDhManualRow, parseDhSnapshot, readDhSheet, usedEntries } from "../access";
import { cardDemand } from "../cards";
import { checkManual, diffManual, dhManualSchema, emptyManual, manualView, type DhManual } from "../manual";
import { catalog, level1 } from "./fixture";

/** Trascrizione minima: solo ciò che è obbligatorio. */
const bare = (patch: Partial<DhManual> = {}): DhManual => ({
  ...emptyManual(),
  name: "Nila di Prova",
  classSlug: "alfa",
  level: 8,
  ...patch,
});

/** Scheda completa e coerente col catalogo inventato. */
const full = (patch: Partial<DhManual> = {}): DhManual =>
  bare({
    subclassSlug: "alfa-uno",
    subclassTier: "specialization",
    ancestrySlug: "gente",
    communitySlug: "borgo",
    traits: { agility: 2, strength: 3, finesse: 0, instinct: 1, presence: -1, knowledge: 0 },
    evasion: 11,
    hp: 7,
    stress: 8,
    armorScore: 4,
    major: 15,
    severe: 24,
    proficiency: 4,
    current: { hpMarked: 2, stressMarked: 0, armorMarked: null, hope: 5 },
    armor: "giubba",
    weapons: [
      { slot: "primary", slug: "lama", name: "Arma lama", trait: "strength", range: "vicino", damage: "4d8+2", burden: 1 },
    ],
    experiences: [{ name: "Contare sassi", bonus: 3 }, { name: "Fischiare", bonus: 0 }],
    cards: [{ slug: "rosso-8-1", place: "loadout" }, { slug: "blu-1-1", place: "vault" }],
    gold: { handfuls: 3, bags: 0, chests: null },
    ...patch,
  });

const errorsOf = (manual: DhManual) => checkManual(catalog, manual).errors;
const warningsOf = (manual: DhManual) => checkManual(catalog, manual).warnings.join(" | ");

test("bastano nome, classe e livello: il resto resta mancante, mai zero", () => {
  const check = checkManual(catalog, bare());
  assert.deepEqual(check.errors, []);
  for (const label of ["Evasione", "PF", "Soglia Grave", "Sottoclasse", "Carte dominio", "Oro"]) {
    assert.ok(check.missing.includes(label), label);
  }
  const { derived, choices } = manualView(catalog, bare());
  assert.equal(derived.level, 8);
  assert.equal(derived.tier, 4);
  assert.deepEqual(
    [derived.evasion, derived.hp, derived.stress, derived.armorScore, derived.proficiency, derived.hope],
    [null, null, null, null, null, null],
  );
  assert.deepEqual(derived.thresholds, { major: null, severe: null });
  assert.equal(derived.traits.agility, null);
  assert.equal(derived.subclassTier, null);
  assert.equal(choices.armor, "");
});

test("zero è un valore, non un dato mancante", () => {
  const manual = bare({ evasion: 0, armorScore: 0, armor: null, gold: { handfuls: 0, bags: null, chests: null } });
  const { missing } = checkManual(catalog, manual);
  for (const label of ["Evasione", "Armatura", "Armatura indossata", "Oro"]) assert.ok(!missing.includes(label), label);
  assert.equal(manualView(catalog, manual).derived.evasion, 0);
  assert.equal(manualView(catalog, manual).derived.armorScore, 0);
});

test("valori impossibili rifiutati", () => {
  const impossible: Partial<Record<keyof DhManual, unknown>>[] = [
    { level: 0 }, { level: 11 }, { evasion: -1 }, { hp: 0 }, { hp: 13 }, { stress: 13 }, { armorScore: 13 },
    { proficiency: 7 }, { gold: { handfuls: 10, bags: null, chests: null } },
    { current: { hpMarked: -1, stressMarked: null, armorMarked: null, hope: null } },
  ];
  for (const patch of impossible) {
    assert.equal(dhManualSchema.safeParse({ ...full(), ...patch }).success, false, JSON.stringify(patch));
  }
  assert.match(errorsOf(full({ name: "  " })).join(), /nome/);
  assert.match(errorsOf(full({ classSlug: "" })).join(), /classe/);
  assert.match(errorsOf(full({ classSlug: "inesistente" })).join(), /catalogo/);
  assert.match(errorsOf(full({ cards: [{ slug: "nulla", place: "loadout" }] })).join(), /catalogo/);
  assert.match(errorsOf(full({ major: 20, severe: 10 })).join(), /Grave/);
  assert.match(errorsOf(full({ current: { hpMarked: 8, stressMarked: null, armorMarked: null, hope: null } })).join(), /PF/);
  assert.match(errorsOf(full({ current: { hpMarked: null, stressMarked: null, armorMarked: null, hope: 7 } })).join(), /Speranza/);
  assert.match(
    errorsOf(full({ cards: [{ slug: "blu-1-1", place: "loadout" }, { slug: "blu-1-1", place: "vault" }] })).join(),
    /due volte/,
  );
  assert.match(errorsOf(full({ multiclass: { classSlug: "alfa", subclassSlug: "alfa-uno", domain: "rosso" } })).join(), /classe diversa/);
});

test("scheda coerente: nessun avviso", () => {
  const check = checkManual(catalog, full());
  assert.deepEqual(check.errors, []);
  assert.deepEqual(check.warnings, []);
});

test("incoerenze col catalogo: avvisi, non blocchi", () => {
  const cases: [Partial<DhManual>, RegExp][] = [
    [{ subclassSlug: "beta-uno" }, /sottoclasse/i],
    [{ level: 2, cards: [{ slug: "rosso-8-1", place: "loadout" }], subclassTier: "base", proficiency: 2 }, /livello troppo alto/],
    [{ cards: [{ slug: "verde-1-1", place: "loadout" }] }, /dominio/],
    [{ cards: [1, 2, 3].flatMap((l) => [1, 2].map((n) => ({ slug: `rosso-${l}-${n}`, place: "loadout" as const }))) }, /dotazione/],
    [{ cards: [{ slug: "rosso-5-3", place: "loadout" }] }, /riserva/],
    [{ hp: 4 }, /PF/],
    [{ stress: 5 }, /Stress/],
    [{ evasion: 9 }, /Evasione/],
    [{ armorScore: 2 }, /Armatura/],
    [{ major: 10 }, /Soglia/],
    [{ proficiency: 3 }, /Competenza/],
    [{ level: 4, subclassTier: "specialization" }, /Specializzazione/],
    [{ level: 1, armor: "piastre", cards: [], subclassTier: "base", proficiency: 1, major: 90, severe: 99, armorScore: 12 }, /rango/],
    [{ weapons: [{ slot: "primary", slug: "bacchetta", name: "Arma bacchetta", trait: "strength", range: "vicino", damage: "4d8", burden: 1 }] }, /Incantatore/],
    [{ experiences: [{ name: "Una", bonus: 2 }] }, /Esperienze/],
    [{ multiclass: { classSlug: "beta", subclassSlug: "alfa-uno", domain: "rosso" } }, /multiclasse/i],
    [{ companion: { name: "Fido", attack: "", evasion: 10, stress: 3, damage: "d6", range: "Mischia", experiences: [] } }, /compagno/i],
  ];
  for (const [patch, pattern] of cases) {
    const manual = full(patch);
    assert.deepEqual(errorsOf(manual), [], JSON.stringify(patch));
    assert.match(warningsOf(manual), pattern, JSON.stringify(patch));
  }
});

test("multiclasse, forme e compagno arrivano alla scheda", () => {
  const multi = full({ multiclass: { classSlug: "beta", subclassSlug: "beta-uno", domain: "verde" }, cards: [{ slug: "verde-4-1", place: "loadout" }] });
  assert.deepEqual(checkManual(catalog, multi).warnings, []);
  const view = manualView(catalog, multi);
  assert.deepEqual(view.derived.multiclass, { classSlug: "beta", subclassSlug: "beta-uno", domain: "verde" });
  assert.deepEqual(view.derived.spellcastTraits, ["presence"]);
  assert.ok(manualView(catalog, bare({ classSlug: "delta" })).derived.beastforms?.includes("topo"));
  const pet = manualView(catalog, full({
    subclassSlug: "alfa-compagno",
    companion: { name: "Fido", attack: "Morso", evasion: 12, stress: null, damage: "4d6", range: "Mischia", experiences: [{ name: "Fiutare", bonus: 2 }] },
  })).derived.companion;
  assert.equal(pet?.evasion, 12);
  assert.equal(pet?.stress, null);
});

test("riga salvata: valori trascritti, riaperti identici, senza ricostruire i livelli", () => {
  const input = full({ name: "  Nila di Prova  " });
  const built = buildDhManualRow(catalog, input);
  assert.ok(built.ok);
  const { rules_snapshot: snapshot, ...columns } = built.row;
  assert.deepEqual(columns, {
    name: "Nila di Prova",
    level: 8,
    character_class: "Classe alfa",
    class_subclass: "Sottoclasse alfa-uno",
    hit_points: 7,
  });
  assert.equal(snapshot.system, "daggerheart");
  assert.equal(snapshot.mode, "manual");
  const stored = JSON.parse(JSON.stringify(snapshot));
  assert.equal(parseDhSnapshot(stored), null, "non è una scheda guidata");
  const read = readDhSheet(catalog, stored);
  assert.ok(read && read.mode === "manual");
  assert.deepEqual(read.manual, { ...input, name: "Nila di Prova" });
  assert.equal(read.derived.thresholds.severe, 24);
  assert.deepEqual(read.derived.vault, ["blu-1-1"]);
  assert.equal(buildDhManualRow(catalog, bare()).ok, true);
  assert.equal(buildDhManualRow(catalog, bare({ name: "" })).ok, false);
  assert.equal(buildDhManualRow(catalog, { level: 3 }).ok, false);
  assert.equal(buildDhManualRow(null, input).ok, false);
});

test("la scheda guidata si legge come prima", () => {
  const built = buildDhCharacterRow(catalog, level1());
  assert.ok(built.ok);
  const read = readDhSheet(catalog, JSON.parse(JSON.stringify(built.row.rules_snapshot)));
  assert.ok(read && read.mode === "guided");
  assert.deepEqual(read.guided, level1());
  assert.equal(readDhSheet(catalog, { system: "daggerheart", schema: 1, mode: "manual", manual: {} }), null);
  assert.equal(readDhSheet(catalog, { system: "altro" }), null);
});

test("voci di catalogo e carte fisiche anche per la scheda manuale", () => {
  const manual = full({
    weapons: [
      ...full().weapons,
      { slot: "secondary", slug: "", name: "Pugnale della nonna", trait: null, range: "", damage: "", burden: null },
    ],
  });
  const { choices, derived } = manualView(catalog, manual);
  assert.deepEqual(
    usedEntries(catalog, choices, derived)?.map((e) => e.slug),
    ["alfa", "alfa-uno", "gente", "borgo", "giubba", "lama", "rosso-8-1", "blu-1-1"],
  );
  assert.deepEqual(
    cardDemand([{ characterName: "Nila", choices, derived }], catalog).map((c) => c.slug),
    ["gente", "borgo", "alfa-uno", "alfa-uno", "rosso-8-1", "blu-1-1"],
  );
});

test("confronto prima e dopo: solo i campi cambiati, mancante distinto da zero", () => {
  assert.deepEqual(diffManual(catalog, full(), full()), []);
  const changes = diffManual(
    catalog,
    full(),
    full({
      level: 9,
      hp: null,
      gold: { handfuls: 3, bags: 0, chests: 0 },
      cards: [{ slug: "rosso-8-1", place: "vault" }, { slug: "blu-1-1", place: "vault" }],
    }),
  );
  assert.deepEqual(changes.map((c) => c.label), ["Livello", "PF", "Carte dominio", "Oro: forzieri"]);
  assert.deepEqual(changes[0], { label: "Livello", before: "8", after: "9" });
  assert.deepEqual(changes[1], { label: "PF", before: "7", after: "non compilato" });
  assert.match(changes[2].after, /Carta rosso 8\.1 \(riserva\)/);
  assert.deepEqual(changes[3], { label: "Oro: forzieri", before: "non compilato", after: "0" });
});
