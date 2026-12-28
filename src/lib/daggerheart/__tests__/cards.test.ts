// Solo dati inventati (vedi fixture).
import assert from "node:assert/strict";
import test from "node:test";
import type { DhSheetData } from "../access";
import { cardReport, removedCards, stockRows, type PrintCharacter } from "../cards";
import type { DhChoices } from "../choices";
import { derive } from "../derive";
import { checkManual, emptyManual, manualView, type DhManual } from "../manual";
import { catalog, level1, lv2, lv3, lv4, lv5, upTo } from "./fixture";

function guided(id: string, choices: DhChoices): PrintCharacter {
  const { derived, issues } = derive(catalog, choices);
  assert.deepEqual(issues, []);
  assert.ok(derived);
  return { id, name: choices.name, sheet: { mode: "guided", guided: choices, choices, derived } };
}

function manual(id: string, patch: Partial<DhManual>): PrintCharacter {
  const value: DhManual = { ...emptyManual(), name: id, classSlug: "alfa", ...patch };
  const sheet: DhSheetData = { mode: "manual", manual: value, ...manualView(catalog, value) };
  return { id, name: value.name, sheet };
}

const zeno = () => guided("z", level1());
const ada = () => guided("a", level1({ name: "Ada di Prova", cards: ["rosso-1-1", "rosso-1-2"] }));
const row = (report: ReturnType<typeof cardReport>, key: string) => {
  const found = report.rows.find((r) => r.key === key);
  assert.ok(found, `manca ${key}`);
  return found;
};

test("una copia per carta: la seconda richiesta risulta mancante, i proprietari sono elencati", () => {
  const report = cardReport(catalog, [zeno(), ada()], {});
  const shared = row(report, "domain_card:rosso-1-1");
  assert.equal(shared.owned, 1);
  assert.equal(shared.missing, 1);
  assert.deepEqual(shared.holders.map((h) => h.name), ["Zeno di Prova", "Ada di Prova"]);
  assert.equal(row(report, "domain_card:blu-1-1").missing, 0);
});

test("le copie possedute inserite dal GM coprono la richiesta", () => {
  const report = cardReport(catalog, [zeno(), ada()], { "domain_card:rosso-1-1": 2, "ancestry:gente": 0 });
  assert.equal(row(report, "domain_card:rosso-1-1").missing, 0);
  assert.deepEqual(row(report, "domain_card:rosso-1-1").alternatives, []);
  assert.equal(row(report, "ancestry:gente").missing, 2);
});

test("contano solo i personaggi selezionati", () => {
  const report = cardReport(catalog, [zeno()], {});
  assert.equal(row(report, "domain_card:rosso-1-1").missing, 0);
  assert.equal(report.rows.some((r) => r.key === "domain_card:rosso-1-2"), false);
});

test("sottoclasse: una carta fisica per grado, mazzo e posizione distinti", () => {
  const five = guided("c", upTo(5));
  const report = cardReport(catalog, [five], {});
  assert.equal(row(report, "subclass:alfa-uno:base").holders.length, 1);
  assert.match(row(report, "subclass:alfa-uno:specialization").name, /Specializzazione/);
  assert.equal(report.rows.some((r) => r.key === "subclass:alfa-uno:mastery"), false);
  assert.equal(row(report, "subclass:alfa-uno:base").deck, "Sottoclasse");
  assert.equal(row(report, "domain_card:rosso-1-1").deck, "Dominio Rosso");
  const places = report.people[0].cards.map((c) => c.place);
  assert.ok(places.includes("loadout"));
  assert.ok(places.includes("vault"));
});

test("alternative valide: dominio della classe, livello ammesso, non già posseduta, con una copia libera", () => {
  const report = cardReport(catalog, [zeno(), ada()], {});
  const [first, second] = row(report, "domain_card:rosso-1-1").alternatives;
  assert.equal(first.holderId, "z");
  const slugs = first.cards.map((c) => c.slug);
  assert.ok(slugs.length > 0);
  assert.equal(slugs[0].startsWith("rosso-"), true, "prima lo stesso dominio");
  for (const slug of slugs) assert.match(slug, /^(rosso|blu)-1-/);
  assert.ok(!slugs.includes("blu-1-1"), "già sua");
  assert.ok(!slugs.includes("rosso-1-2"), "l'unica copia è di Ada");
  assert.ok(second.cards.every((c) => c.slug !== "rosso-1-2"));
});

test("alternative: rispettano le scelte di livello e non sostituiscono nulla", () => {
  // La carta di livello 2 si può cambiare solo con una di livello 1 o 2.
  const a = guided("a", upTo(2));
  const b = guided("b", upTo(2, { name: "Ada di Prova" }));
  const before = JSON.stringify([a, b]);
  const report = cardReport(catalog, [a, b], {});
  const cards = row(report, "domain_card:rosso-2-1").alternatives[0].cards;
  assert.ok(cards.length > 0);
  assert.ok(cards.every((c) => c.level <= 2));
  assert.equal(JSON.stringify([a, b]), before);
});

test("scheda trascritta: conta dotazione e riserva, le rimosse no; alternative di livello non superiore", () => {
  const nila = manual("Nila", {
    level: 5,
    subclassSlug: "alfa-uno",
    cards: [
      { slug: "rosso-2-1", place: "loadout" },
      { slug: "blu-1-1", place: "vault" },
      { slug: "rosso-3-1", place: "removed" },
    ],
  });
  const other = manual("Orso", { level: 5, cards: [{ slug: "rosso-2-1", place: "loadout" }] });
  const report = cardReport(catalog, [nila, other], {});
  assert.equal(report.rows.some((r) => r.key === "domain_card:rosso-3-1"), false);
  assert.deepEqual(report.people[0].removed, ["Carta rosso 3.1"]);
  assert.equal(row(report, "domain_card:blu-1-1").holders[0].place, "vault");
  const cards = row(report, "domain_card:rosso-2-1").alternatives[0].cards;
  assert.ok(cards.length > 0);
  assert.ok(cards.every((c) => c.level <= 2 && /^(rosso|blu)-/.test(c.slug)));
  assert.ok(!cards.some((c) => c.slug === "blu-1-1"));
});

test("scheda guidata: la carta scambiata a un passaggio di livello risulta rimossa", () => {
  const swapped = guided("s", upTo(5, { levelUps: [lv2, lv3, lv4, { ...lv5, swap: { out: "rosso-2-1", in: "rosso-2-2" } }] }));
  assert.deepEqual(removedCards(swapped), ["rosso-2-1"]);
  assert.deepEqual(removedCards(zeno()), []);
});

test("carta rimossa trascritta: nessun avviso di livello o dotazione", () => {
  const { warnings, errors } = checkManual(catalog, {
    ...emptyManual(), name: "Nila", classSlug: "alfa", cards: [{ slug: "verde-9-1", place: "removed" }],
  });
  assert.deepEqual(errors, []);
  assert.ok(!warnings.some((w) => w.includes("Carta verde")));
});

test("stockRows: solo carte del catalogo e quantità intere da 0 a 99", () => {
  assert.deepEqual(stockRows(catalog, [{ key: "domain_card:rosso-1-1", owned: 2 }, { key: "subclass:alfa-uno:mastery", owned: 0 }]), [
    { card_key: "domain_card:rosso-1-1", owned: 2 },
    { card_key: "subclass:alfa-uno:mastery", owned: 0 },
  ]);
  for (const bad of [
    [{ key: "domain_card:inventata", owned: 1 }],
    [{ key: "weapon:lama", owned: 1 }],
    [{ key: "ancestry:gente", owned: -1 }],
    [{ key: "ancestry:gente", owned: 1.5 }],
    [{ key: "ancestry:gente", owned: 100 }],
    "no",
  ]) assert.equal(stockRows(catalog, bad), null);
});
