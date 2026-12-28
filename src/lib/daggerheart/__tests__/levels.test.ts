// Livelli 1–10, multiclasse, carte aggiuntive, compagno e forme: solo dati inventati.
import assert from "node:assert/strict";
import test from "node:test";
import { usedEntries } from "../access";
import { dhEntrySchema } from "../catalog";
import { dhChoicesSchema, type DhChoices, type LevelUp } from "../choices";
import { bonusCardSlots, cardAccess, companionSlots, derive } from "../derive";
import { cardDemand } from "../cards";
import { allLevels, catalog, level1, lv2, lv3, lv4, lv5, lv6, lv7, lv8, lv9, lv10, upTo } from "./fixture";

const run = (c: DhChoices) => derive(catalog, c);
const ok = (c: DhChoices) => {
  const { derived, issues } = run(c);
  assert.deepEqual(issues, []);
  assert.ok(derived);
  assert.ok(dhChoicesSchema.safeParse(c).success, "le scelte devono rispettare lo schema");
  return derived;
};
const has = (c: DhChoices, code: string) => {
  const found = run(c).issues.map((i) => i.code);
  assert.ok(found.includes(code), `atteso ${code}, trovati: ${found.join(",") || "nessuno"}`);
};

test("ogni livello da 1 a 10 ha un percorso valido", () => {
  for (let level = 1; level <= 10; level++) assert.equal(ok(upTo(level)).level, level);
});

test("livello 8: rango 4, nuova Esperienza, segni cancellati, competenza", () => {
  const seven = ok(upTo(7));
  const eight = ok(upTo(8));
  assert.equal(seven.tier, 3);
  assert.equal(eight.tier, 4);
  assert.equal(eight.proficiency, seven.proficiency + 1);
  assert.deepEqual(eight.experiences.at(-1), { name: "Ricamare", bonus: 2 });
  assert.deepEqual(eight.markedTraits, ["agility", "strength"]);
  assert.equal(eight.subclassTier, "mastery");
  has(upTo(8, { levelUps: [...allLevels.slice(0, 6), { ...lv8, newExperience: "" }] }), "experience_missing");
  has(upTo(10, { armor: "giubba", primaryWeapon: "lama-4", levelUps: allLevels.slice(0, 8) }), "levelup_missing");
  ok(upTo(8, { primaryWeapon: "lama-4" }));
  has(upTo(7, { primaryWeapon: "lama-4" }), "weapon_tier");
});

test("dal rango 4 la carta aggiuntiva non ha tetto sotto il livello", () => {
  const pick = (fromTier: 3 | 4) =>
    upTo(9, {
      levelUps: [...allLevels.slice(0, 7), { ...lv9, advancements: [{ type: "card", slug: "rosso-9-1", fromTier }, { type: "hp" }] }],
    });
  has(pick(3), "card_level");
  ok(pick(4));
});

const multi = { type: "multiclass", classSlug: "beta", domain: "verde", subclassSlug: "beta-uno" } as const;
const lv5multi: LevelUp = { ...lv5, advancements: [multi], newCard: "verde-3-1" };
const mc = (patch: Partial<DhChoices> = {}) => upTo(5, { levelUps: [lv2, lv3, lv4, lv5multi], ...patch });

test("multiclasse: dominio, privilegi, incantatore e impugnatura", () => {
  const plain = ok(upTo(5, { levelUps: [lv2, lv3, lv4, { ...lv5, advancements: [{ type: "hp" }, { type: "stress" }] }] }));
  const d = ok(mc());
  assert.deepEqual(d.multiclass, { classSlug: "beta", subclassSlug: "beta-uno", domain: "verde" });
  // Privilegio di classe e base della sottoclasse; il privilegio della Speranza no; PF, Stress ed Evasione base invariati.
  assert.equal(d.stress, plain.stress - 1 + 2);
  assert.equal(d.evasion, plain.evasion);
  assert.deepEqual(d.spellcastTraits, ["presence"]);
  assert.equal(d.subclassTier, "base");
  // La classe beta ignora l'impugnatura; la magia diventa impugnabile.
  ok(mc({ primaryWeapon: "maglio", secondaryWeapon: "targa" }));
  ok(mc({ primaryWeapon: "bacchetta" }));
});

test("multiclasse: carte del nuovo dominio fino a metà livello per eccesso", () => {
  has(mc({ levelUps: [lv2, lv3, lv4, { ...lv5multi, newCard: "verde-4-1" }] }), "card_level");
  has(mc({ levelUps: [lv2, lv3, lv4, { ...lv5multi, newCard: "giallo-1-1" }] }), "card_domain");
  assert.deepEqual(cardAccess(catalog, mc(), 5), [
    { domain: "rosso", maxLevel: 5 }, { domain: "blu", maxLevel: 5 }, { domain: "verde", maxLevel: 3 },
  ]);
  // Prima del multiclasse il dominio nuovo non è accessibile.
  assert.equal(cardAccess(catalog, mc(), 4).length, 2);
  has(mc({ levelUps: [lv2, lv3, { ...lv4, newCard: "verde-1-1" }, lv5multi] }), "card_domain");
});

test("multiclasse: scelte non valide", () => {
  const at = (patch: object) => mc({ levelUps: [lv2, lv3, lv4, { ...lv5multi, advancements: [{ ...multi, ...patch }] }] });
  has(at({ classSlug: "alfa" }), "multiclass_class");
  has(at({ domain: "rosso" }), "multiclass_domain");
  has(at({ subclassSlug: "alfa-uno" }), "multiclass_subclass");
  has(upTo(4, { levelUps: [lv2, lv3, { ...lv4, advancements: [multi] }] }), "advancement_unavailable");
  // Vale due scelte.
  has(mc({ levelUps: [lv2, lv3, lv4, { ...lv5multi, advancements: [multi, { type: "hp" }] }] }), "advancement_cost");
});

test("multiclasse: una sola volta ed esclude la sottoclasse dello stesso rango", () => {
  const again = upTo(8, { levelUps: [lv2, lv3, lv4, lv5multi, lv6, lv7, { ...lv8, advancements: [multi] }] });
  has(again, "multiclass_twice");
  has(upTo(6, { levelUps: [lv2, lv3, lv4, lv5multi, { ...lv6, advancements: [{ type: "subclass" }, { type: "hp" }] }] }), "multiclass_subclass_box");
  has(upTo(6, { levelUps: [lv2, lv3, lv4, lv5, { ...lv6, advancements: [multi] }] }), "multiclass_subclass_box");
  // Sottoclasse nel rango 4: al massimo la specializzazione, mai la maestria.
  const d = ok(upTo(8, { levelUps: [lv2, lv3, lv4, lv5multi, lv6, lv7, lv8] }));
  assert.equal(d.subclassTier, "specialization");
});

test("tratto da Incantatore, anche per armi che usano quel tratto", () => {
  assert.deepEqual(ok(level1()).spellcastTraits, []);
  const c = level1({ subclassSlug: "alfa-sapiente", bonusCards: ["rosso-1-2"], primaryWeapon: "telaio" });
  const d = ok(c);
  assert.deepEqual(d.spellcastTraits, ["knowledge"]);
  assert.equal(d.weapons[0].trait, "knowledge");
  has(level1({ primaryWeapon: "telaio" }), "weapon_magic");
});

test("carte aggiuntive dei privilegi", () => {
  const sap = { subclassSlug: "alfa-sapiente" };
  has(level1(sap), "card_missing");
  has(level1({ ...sap, bonusCards: ["rosso-2-1"] }), "card_level");
  has(level1({ ...sap, bonusCards: ["rosso-1-1"] }), "card_duplicate");
  assert.equal(ok(level1({ ...sap, bonusCards: ["rosso-1-2"] })).loadout.length, 3);
  assert.deepEqual(bonusCardSlots(catalog, upTo(8, sap)).map((s) => s.level), [1, 5, 8]);
  ok(upTo(8, { ...sap, bonusCards: ["rosso-1-2", "blu-5-2", "rosso-8-2"] }));
});

const pet: NonNullable<DhChoices["companion"]> = {
  name: "Briciola", attack: "Morso", experiences: ["Fiutare", "Scavare"], newExperiences: ["Saltare"], picks: [{ level: 2, option: "attento" }],
};
const beast = { subclassSlug: "alfa-compagno" };

test("compagno: valori base ed effetti delle scelte", () => {
  const one = ok(level1({ ...beast, companion: { ...pet, newExperiences: undefined, picks: [] } }));
  assert.deepEqual(one.companion, {
    name: "Briciola", attack: "Morso", evasion: 10, stress: 3, damage: "1d6", range: "Mischia",
    experiences: [{ name: "Fiutare", bonus: 2 }, { name: "Scavare", bonus: 2 }], options: [],
  });
  assert.equal(one.hopeMax, undefined);
  has(level1(beast), "companion_missing");

  const two = ok(upTo(2, { ...beast, companion: pet }));
  assert.equal(two.companion?.evasion, 12);
  assert.equal(two.companion?.damage, "2d6");
  assert.equal(two.companion?.experiences.length, 3);
  assert.equal(two.stress, ok(upTo(2)).stress - 1); // alfa-compagno non ha il +1 Stress di alfa-uno

  const five = ok(upTo(5, {
    ...beast,
    companion: {
      ...pet, newExperiences: ["Saltare", "Nuotare"],
      picks: [
        { level: 2, option: "feroce", attack: "die" },
        { level: 3, option: "feroce", attack: "range" },
        { level: 4, option: "arguto", experience: 2 },
        { level: 5, option: "tenace" },
        { level: 5, option: "lume" },
      ],
    },
  }));
  assert.equal(five.companion?.damage, "3d8");
  assert.equal(five.companion?.range, "Vicino");
  assert.equal(five.companion?.stress, 4);
  assert.deepEqual(five.companion?.experiences.map((e) => e.bonus), [2, 2, 3, 2]);
  assert.deepEqual(five.companion?.options, ["Feroce", "Feroce", "Arguto", "Tenace", "Lume"]);
  assert.equal(five.hopeMax, 7);
});

test("compagno: posti, limiti e dettagli mancanti", () => {
  assert.deepEqual(companionSlots(catalog, upTo(5, beast)), [2, 3, 4, 5, 5]);
  assert.deepEqual(companionSlots(catalog, upTo(8, beast)), [2, 3, 4, 5, 5, 6, 7, 8, 8, 8]);
  assert.deepEqual(companionSlots(catalog, upTo(5)), []);
  const at2 = (patch: object) => upTo(2, { ...beast, companion: { ...pet, ...patch } });
  has(at2({ picks: [] }), "companion_picks");
  has(at2({ picks: [{ level: 2, option: "ignota" }] }), "companion_option");
  has(at2({ picks: [{ level: 2, option: "feroce" }] }), "companion_option");
  has(at2({ picks: [{ level: 2, option: "arguto", experience: 9 }] }), "companion_option");
  has(at2({ newExperiences: [] }), "companion_experience");
  has(at2({ name: " " }), "companion_missing");
  has(
    upTo(3, { ...beast, companion: { ...pet, picks: [{ level: 2, option: "conforto" }, { level: 3, option: "conforto" }] } }),
    "companion_limit",
  );
});

const druid = { classSlug: "delta", subclassSlug: "delta-uno", cards: ["giallo-1-1", "verde-1-1"] as [string, string] };

test("forme bestiali: solo fino al proprio rango", () => {
  assert.deepEqual(ok(level1(druid)).beastforms, ["topo"]);
  assert.deepEqual(ok(level1()).beastforms, []);
  const up = [2, 3, 4, 5].map((level): LevelUp => ({
    level, fromTier: level >= 5 ? 3 : 2, newExperience: level === 2 || level === 5 ? `E${level}` : undefined,
    advancements: level === 2 || level === 4 ? [{ type: "hp" }, { type: "stress" }] : [{ type: "evasion", fromTier: level === 5 ? 3 : 2 }, { type: "experiences", indexes: [0, 1] }],
    newCard: `giallo-${level}-1`,
  }));
  up[3].advancements = [{ type: "hp" }, { type: "stress" }];
  up[1].advancements = [{ type: "evasion" }, { type: "experiences", indexes: [0, 1] }];
  assert.deepEqual(ok(upTo(5, { ...druid, levelUps: up })).beastforms, ["topo", "ibrida"]);
});

test("scheda: voci usate e carte del gruppo comprendono multiclasse, compagno e forme", () => {
  const keys = (c: DhChoices) => usedEntries(catalog, c, ok(c))!.map((e) => `${e.kind}:${e.slug}`);
  assert.ok(keys(mc()).includes("class:beta"));
  assert.ok(keys(mc()).includes("subclass:beta-uno"));
  assert.ok(keys(level1(druid)).includes("beastform:topo"));
  assert.ok(keys(level1({ ...beast, companion: { ...pet, newExperiences: undefined, picks: [] } })).includes("companion:compagno"));
  const demand = cardDemand([{ characterName: "Z", choices: mc(), derived: ok(mc()) }], catalog);
  assert.ok(demand.some((d) => d.slug === "beta-uno"));
});

test("schema del catalogo: nuovi tipi e chiavi sconosciute", () => {
  for (const kind of ["companion", "beastform"]) {
    const entry = catalog.entries.find((e) => e.kind === kind)!;
    assert.equal(dhEntrySchema.safeParse({ ...entry, data: { ...entry.data, extra: 1 } }).success, false, kind);
  }
});

test("scelte salvate prima di questo lavoro restano valide", () => {
  const old = JSON.parse(JSON.stringify(upTo(5)));
  assert.deepEqual(dhChoicesSchema.parse(old), old);
  assert.ok(lv6 && lv7 && lv10);
});
