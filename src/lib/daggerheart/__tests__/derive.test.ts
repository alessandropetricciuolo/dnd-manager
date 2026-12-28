import assert from "node:assert/strict";
import test from "node:test";
import { dhEntrySchema } from "../catalog";
import { ADVANCEMENT_LIMITS, dhChoicesSchema, type DhChoices, type LevelUp } from "../choices";
import { cardDemand } from "../cards";
import { derive } from "../derive";
import { catalog, level1, level5, lv2, lv3, lv4, lv5 } from "./fixture";

const run = (c: DhChoices) => derive(catalog, c);
const codes = (c: DhChoices) => run(c).issues.map((i) => i.code);
const ok = (c: DhChoices) => {
  const { derived, issues } = run(c);
  assert.deepEqual(issues, []);
  assert.ok(derived);
  return derived;
};
const has = (c: DhChoices, code: string) =>
  assert.ok(codes(c).includes(code), `atteso ${code}, trovati: ${codes(c).join(",") || "nessuno"}`);

test("PG livello 1: valori base", () => {
  assert.ok(dhChoicesSchema.safeParse(level1()).success);
  const d = ok(level1());
  assert.equal(d.tier, 1);
  assert.equal(d.proficiency, 1);
  assert.equal(d.evasion, 10);
  assert.equal(d.hp, 6);
  assert.equal(d.stress, 7);
  assert.equal(d.hope, 2);
  assert.equal(d.armorScore, 4);
  assert.deepEqual(d.thresholds, { major: 7, severe: 14 });
  assert.deepEqual(d.experiences, [{ name: "Contare sassi", bonus: 2 }, { name: "Fischiare", bonus: 2 }]);
  assert.equal(d.subclassTier, "base");
  assert.deepEqual(d.weapons.map((w) => w.damage), ["1d8+3", "1d4+1"]);
  assert.deepEqual(d.loadout, ["rosso-1-1", "blu-1-1"]);
  assert.deepEqual(d.vault, []);
});

test("livello 2: competenza 2, soglie +1, esperienza", () => {
  const d = ok(level1({ level: 2, levelUps: [lv2] }));
  assert.equal(d.tier, 2);
  assert.equal(d.proficiency, 2);
  assert.deepEqual(d.thresholds, { major: 8, severe: 15 });
  assert.deepEqual(d.experiences[2], { name: "Saltare fossi", bonus: 2 });
  assert.equal(d.hp, 7);
  assert.equal(d.traits.agility, 2);
  assert.deepEqual(d.markedTraits, ["agility", "strength"]);
  assert.equal(d.weapons[0].damage, "2d8+4");
});

test("livello 5: rango 3, competenza 3 (+avanzamenti), segni cancellati", () => {
  const d = ok(level5());
  assert.equal(d.tier, 3);
  assert.equal(d.proficiency, 3);
  assert.equal(d.subclassTier, "specialization");
  assert.deepEqual(d.markedTraits, ["agility", "strength"]);
  assert.equal(d.traits.agility, 3);
  assert.equal(d.traits.strength, 4);
  assert.equal(d.traits.finesse, 1);
  assert.equal(d.evasion, 11);
  assert.equal(d.stress, 8);
  // base armatura + livello + specializzazione (competenza)
  assert.deepEqual(d.thresholds, { major: 14, severe: 21 });
  assert.deepEqual(d.experiences.map((e) => e.bonus), [3, 2, 3, 2]);
  assert.equal(d.loadout.length, 5);
  assert.deepEqual(d.vault, ["blu-1-1"]);

  const boosted = ok(level5({
    levelUps: [lv2, lv3, lv4, { ...lv5, advancements: [{ type: "proficiency" }] }],
  }));
  assert.equal(boosted.proficiency, 4);
  assert.deepEqual(boosted.markedTraits, []);
  assert.equal(boosted.weapons[0].damage, "4d8+7");
});

test("tratti non validi", () => {
  has(level1({ traits: { agility: 2, strength: 2, finesse: 0, instinct: 0, presence: -1, knowledge: 0 } }), "traits_invalid");
});

test("avanzamenti: costo totale, tratti distinti e non segnati", () => {
  const at2 = (advancements: LevelUp["advancements"]) => level1({ level: 2, levelUps: [{ ...lv2, advancements }] });
  has(at2([{ type: "hp" }]), "advancement_cost");
  has(at2([{ type: "hp" }, { type: "hp" }, { type: "stress" }]), "advancement_cost");
  has(at2([{ type: "traits", traits: ["agility", "agility"] }, { type: "hp" }]), "traits_advancement");
  has(at2([{ type: "traits", traits: ["agility", "strength"] }, { type: "traits", traits: ["agility", "finesse"] }]), "traits_marked");
  has(at2([{ type: "experiences", indexes: [1, 1] }, { type: "hp" }]), "experiences_advancement");
  has(at2([{ type: "experiences", indexes: [0, 3] }, { type: "hp" }]), "experiences_advancement");
  has(at2([{ type: "subclass" }, { type: "hp" }]), "advancement_unavailable");
  has(at2([{ type: "proficiency" }]), "advancement_unavailable");
});

test("limite caselle", () => {
  assert.deepEqual(ADVANCEMENT_LIMITS[2], { traits: 3, hp: 2, stress: 2, experiences: 1, card: 1, evasion: 1, subclass: 0, proficiency: 0, multiclass: 0 });
  assert.deepEqual(ADVANCEMENT_LIMITS[3], { traits: 3, hp: 2, stress: 2, experiences: 1, card: 1, evasion: 1, subclass: 1, proficiency: 1, multiclass: 1 });
  assert.deepEqual(ADVANCEMENT_LIMITS[4], ADVANCEMENT_LIMITS[3]);
  const three = level5({
    levelUps: [
      { ...lv2, advancements: [{ type: "hp" }, { type: "hp" }] },
      { ...lv3, advancements: [{ type: "hp" }, { type: "stress" }] },
      lv4, lv5,
    ],
  });
  has(three, "advancement_limit");
  assert.equal(run(three).issues.find((i) => i.code === "advancement_limit")?.level, 3);
  has(level1({ level: 2, levelUps: [{ ...lv2, fromTier: 3 }] }), "tier_unavailable");
});

test("al livello 5 si pesca anche dalle caselle del rango 2, anche una sola", () => {
  const full2: LevelUp[] = [
    { ...lv2, advancements: [{ type: "hp" }, { type: "hp" }] },
    lv3,
    { ...lv4, advancements: [{ type: "stress" }, { type: "evasion" }] },
  ];
  has(level5({ levelUps: [...full2, { ...lv5, fromTier: 2, advancements: [{ type: "hp" }, { type: "traits", traits: ["agility", "strength"] }] }] }), "advancement_limit");
  ok(level5({ levelUps: [...full2, { ...lv5, advancements: [{ type: "hp" }, { type: "stress" }] }] }));
  ok(level5({
    levelUps: [lv2, lv3, lv4, { ...lv5, advancements: [{ type: "hp", fromTier: 2 }, { type: "subclass" }] }],
  }));
});

test("carta di livello troppo alto o doppia", () => {
  has(level1({ cards: ["rosso-2-1", "blu-1-1"] }), "card_level");
  has(level1({ cards: ["rosso-1-1", "rosso-1-1"] }), "card_duplicate");
  has(level1({ cards: ["verde-1-1", "blu-1-1"] }), "card_domain");
  has(level1({ cards: ["ignota", "blu-1-1"] }), "card_missing");
  has(level1({ level: 2, levelUps: [{ ...lv2, newCard: "rosso-3-1" }] }), "card_level");
  has(level1({ level: 2, levelUps: [{ ...lv2, newCard: "rosso-1-1" }] }), "card_duplicate");
});

test("avanzamento carta: dal rango 2 massimo livello 4", () => {
  const pick = (slug: string, fromTier: 2 | 3) =>
    level5({
      levelUps: [lv2, lv3, lv4, { ...lv5, advancements: [{ type: "card", slug, fromTier }, { type: "hp" }] }],
      vault: ["blu-1-1", "rosso-1-1"],
    });
  has(pick("rosso-5-1", 2), "card_level");
  ok(pick("rosso-5-1", 3));
});

test("scambio carta: solo verso un livello pari o inferiore", () => {
  const swapped = ok(level1({ level: 2, levelUps: [{ ...lv2, swap: { out: "blu-1-1", in: "blu-1-2" } }] }));
  assert.deepEqual(swapped.loadout, ["rosso-1-1", "blu-1-2", "rosso-2-1"]);
  has(level1({ level: 2, levelUps: [{ ...lv2, swap: { out: "blu-1-1", in: "blu-2-1" } }] }), "swap_level");
  has(level1({ level: 2, levelUps: [{ ...lv2, swap: { out: "blu-3-1", in: "blu-1-2" } }] }), "swap_missing");
});

test("sei carte richiedono riserva", () => {
  has(level5({ vault: [] }), "loadout_full");
  has(level5({ vault: ["verde-1-1"] }), "vault_unknown");
});

test("le carte in riserva non danno modificatori", () => {
  assert.equal(ok(level1({ cards: ["rosso-1-3", "blu-1-1"] })).evasion, 11);
  assert.equal(ok(level1({ cards: ["rosso-1-3", "blu-1-1"], vault: ["rosso-1-3"] })).evasion, 10);
});

test("armi: rango, posto, impugnatura e magia", () => {
  has(level1({ primaryWeapon: "lama-2" }), "weapon_tier");
  has(level1({ primaryWeapon: "targa", secondaryWeapon: null }), "weapon_slot");
  has(level1({ primaryWeapon: "maglio" }), "weapon_burden");
  has(level1({ primaryWeapon: "bacchetta" }), "weapon_magic");
  ok(level1({ primaryWeapon: "maglio", secondaryWeapon: null }));
  const beta = level1({
    classSlug: "beta", subclassSlug: "beta-uno", cards: ["verde-1-1", "verde-1-2"],
    primaryWeapon: "maglio",
  });
  assert.equal(ok(beta).weapons[0].damage, "1d10");
  assert.equal(ok({ ...beta, primaryWeapon: "bacchetta" }).weapons[0].damage, "1d8-1");
  has(level1({ armor: "piastre" }), "armor_tier");
});

test("punteggio armatura mai oltre 12", () => {
  const d = ok(level5({ armor: "piastre" }));
  assert.equal(d.armorScore, 12);
  assert.equal(d.traits.agility, 2);
});

test("cambio classe/sottoclasse: issues sui soli dati dipendenti", () => {
  const changed = run(level1({ classSlug: "beta" }));
  assert.deepEqual([...new Set(changed.issues.map((i) => i.code))].sort(), ["card_domain", "subclass_invalid"]);
  assert.ok(changed.derived);
  assert.deepEqual(changed.derived.traits, level1().traits);

  // Livello ridotto: i livelli validi restano, quelli in eccesso sono segnalati.
  const lowered = run(level5({ level: 3 }));
  assert.ok(lowered.derived);
  assert.equal(lowered.derived.level, 3);
  assert.equal(lowered.derived.experiences.length, 3);
  assert.deepEqual(lowered.issues.map((i) => [i.code, i.level]), [["levelup_extra", 4], ["levelup_extra", 5]]);
});

test("dati mancanti: issues, mai valori inventati", () => {
  has(level1({ level: 2 }), "levelup_missing");
  has(level1({ level: 2, levelUps: [{ ...lv2, newExperience: " " }] }), "experience_missing");
  has(level1({ level: 2, levelUps: [{ ...lv2, newCard: "" }] }), "card_missing");
  has(level1({ name: "  " }), "name_missing");
  has(level1({ experiences: ["", "Fischiare"] }), "experience_missing");
  has(level1({ ancestrySlug: "nessuna" }), "ancestry_missing");
  has(level1({ communitySlug: "" }), "community_missing");
  has(level1({ armor: "" }), "armor_missing");
  has(level1({ primaryWeapon: "" }), "weapon_missing");
  assert.equal(run(level1({ classSlug: "" })).derived, null);
  assert.equal(derive({ version: "vuoto", entries: [] }, level1()).derived, null);
});

test("livelli 0 e 11 rifiutati", () => {
  for (const level of [0, 11]) {
    assert.equal(dhChoicesSchema.safeParse(level1({ level })).success, false);
    const r = run(level1({ level }));
    assert.equal(r.derived, null);
    assert.deepEqual(r.issues.map((i) => i.code), ["level_unsupported"]);
  }
});

test("modificatori value level/proficiency", () => {
  // level: danno fisico della classe; proficiency: soglie della specializzazione
  assert.equal(ok(level1()).weapons[0].damage, "1d8+3");
  assert.equal(ok(level5()).weapons[0].damage, "3d8+7");
  assert.equal(ok(level5()).thresholds.major, 6 + 5 + 3);
});

test("schema del catalogo: chiavi sconosciute e bersagli errati rifiutati", () => {
  const entry = catalog.entries.find((e) => e.kind === "ancestry")!;
  assert.equal(dhEntrySchema.safeParse({ ...entry, data: { features: [], extra: 1 } }).success, false);
  assert.equal(
    dhEntrySchema.safeParse({ ...entry, data: { features: [{ name: "a", text: "b", modifiers: [{ target: "fortuna", value: 1 }] }] } }).success,
    false
  );
});

test("cardDemand segnala due proprietari", () => {
  const a = level1();
  const b = level1({ name: "Ada di Prova", cards: ["rosso-1-1", "rosso-1-2"] });
  const demand = cardDemand(
    [a, b].map((choices) => ({ characterName: choices.name, choices, derived: ok(choices) })),
    catalog
  );
  const owners = (slug: string) => demand.find((d) => d.slug === slug)?.owners;
  assert.deepEqual(owners("rosso-1-1"), ["Zeno di Prova", "Ada di Prova"]);
  assert.deepEqual(owners("blu-1-1"), ["Zeno di Prova"]);
  assert.deepEqual(owners("gente"), ["Zeno di Prova", "Ada di Prova"]);
  assert.equal(owners("alfa-uno")?.length, 2);
  assert.equal(owners("borgo")?.length, 2);
});

test("modificatore alla sola soglia grave", () => {
  const d = ok(level1({ primaryWeapon: "spadone", secondaryWeapon: null }));
  assert.deepEqual(d.thresholds, { major: 7, severe: 17 });
});

test("modificatore pari a metà tratto: arrotonda per eccesso, mai negativo, solo in dotazione", () => {
  const cards: [string, string] = ["rosso-1-4", "blu-1-1"];
  const at = (agility: number, strength: number) =>
    run(level1({ cards, traits: { agility, strength, finesse: 0, instinct: 1, presence: -1, knowledge: 0 } })).derived!;
  assert.equal(at(1, 2).evasion, 11);
  assert.equal(at(2, 1).evasion, 11);
  assert.equal(at(0, 1).evasion, 10);
  assert.equal(at(-1, 1).evasion, 10);
  assert.equal(ok(level1({ cards, vault: ["rosso-1-4"] })).evasion, 10);
  // Il tratto contato è quello finale, avanzamenti compresi (+2 → metà 1; +3 → metà 2).
  const up = level1({ level: 2, cards, levelUps: [lv2] });
  assert.equal(ok(up).evasion, 11);
  assert.equal(ok({ ...up, traits: { agility: 2, strength: 1, finesse: 0, instinct: 1, presence: -1, knowledge: 0 } }).evasion, 12);
});

test("bonus a una Esperienza iniziale scelta", () => {
  const base = level1({ ancestrySlug: "ferraglia" });
  has(base, "experience_bonus_missing");
  assert.deepEqual(ok({ ...base, bonusExperience: 1 }).experiences.map((e) => e.bonus), [2, 3]);
  // Si somma agli avanzamenti.
  assert.deepEqual(
    ok({ ...base, bonusExperience: 0, level: 3, levelUps: [lv2, lv3] }).experiences.map((e) => e.bonus),
    [4, 2, 3]
  );
  // Senza quel privilegio la scelta salvata viene ignorata.
  assert.deepEqual(ok(level1({ bonusExperience: 0 })).experiences.map((e) => e.bonus), [2, 2]);
});

test("carta con vantaggi permanenti a scelta: vale dalla riserva", () => {
  const withCard = (ids?: string[]) =>
    level5({
      levelUps: [lv2, lv3, lv4, { ...lv5, newCard: "rosso-5-3" }],
      vault: [],
      cardOptions: ids ? { "rosso-5-3": ids } : undefined,
    });
  const plain = ok(level5());

  const d = ok(withCard(["pf", "soglie"]));
  assert.deepEqual(d.vault, ["rosso-5-3"]);
  assert.equal(d.loadout.length, 5);
  assert.equal(d.hp, plain.hp + 1);
  assert.equal(d.stress, plain.stress);
  assert.deepEqual(d.thresholds, { major: plain.thresholds.major + 2, severe: plain.thresholds.severe + 2 });
  assert.equal(ok(withCard(["stress", "pf"])).stress, plain.stress + 1);

  for (const ids of [undefined, ["pf"], ["pf", "pf"], ["pf", "ignoto"], ["pf", "stress", "soglie"]]) {
    has(withCard(ids), "card_options");
  }
  // Senza la carta la scelta salvata non conta.
  assert.equal(ok(level5({ cardOptions: { "rosso-5-3": ["pf", "stress"] } })).hp, plain.hp);
});

test("scelte salvate senza i campi nuovi restano valide", () => {
  const old = JSON.parse(JSON.stringify(level1()));
  delete old.bonusExperience;
  delete old.cardOptions;
  assert.deepEqual(dhChoicesSchema.parse(old), level1());
  const full = level1({ bonusExperience: 1, cardOptions: { "rosso-5-3": ["pf", "stress"] } });
  assert.deepEqual(dhChoicesSchema.parse(full), full);
});
