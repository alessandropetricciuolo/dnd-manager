// Effetti permanenti guidati dai dati: catalogo e personaggi interamente inventati.
import assert from "node:assert/strict";
import test from "node:test";
import { usedEntries } from "../access";
import { dhEntrySchema, type DhCatalog } from "../catalog";
import { dhChoicesSchema, type DhChoices } from "../choices";
import { derive } from "../derive";
import { catalog as base, level1, upTo } from "./fixture";

const card = (slug: string, data: object) => ({
  kind: "domain_card",
  slug,
  name: `Carta ${slug}`,
  page: 1,
  data: { domain: "rosso", level: 1, cardType: "prova", recallCost: 0, text: "Testo finto.", ...data },
});

const extra = [
  card("manto", {
    unarmored: { score: 2, trait: "strength", thresholds: [10, 12, 14, 16].map((major) => ({ major, severe: major * 2 })) },
  }),
  card("schiera", { requiresDomainCards: 3, modifiers: [{ target: "severeThreshold", value: 5 }] }),
  card("fuori-conto", { alwaysLoadout: true }),
  card("lezione", { alwaysVault: true, experienceBoost: [{ count: 2, bonus: 2 }, { count: 1, bonus: 3 }] }),
  card("cinghie", { modifiers: [{ target: "armorScore", value: 1, when: "armored" }] }),
  card("mira", { modifiers: [{ target: "weaponDamage", value: "trait:agility", or: "trait:strength" }] }),
  card("spinta", { modifiers: [{ target: "weaponDamage", value: 4, range: "lontano" }] }),
  {
    kind: "weapon", slug: "guanto", name: "Arma guanto", page: 1,
    data: {
      tier: 1, slot: "primary", trait: "strength", range: "vicino", die: "d8", bonus: 1, damageType: "physical", burden: 1,
      feature: { name: "Slancio", text: "x", modifiers: [{ target: "weaponDamage", value: "level" }] },
    },
  },
].map((e) => dhEntrySchema.parse(e));

const catalog: DhCatalog = { ...base, entries: [...base.entries, ...extra] };
const run = (c: DhChoices) => derive(catalog, c);
const ok = (c: DhChoices) => {
  const { derived, issues } = run(c);
  assert.deepEqual(issues, []);
  assert.ok(derived);
  assert.ok(dhChoicesSchema.safeParse(c).success);
  return derived;
};
const has = (c: DhChoices, code: string) => assert.ok(run(c).issues.some((i) => i.code === code), `atteso ${code}`);

test("senza armatura è una scelta legale; non scelta resta segnalata", () => {
  const bare = ok(level1({ armor: null, secondaryWeapon: null }));
  assert.deepEqual([bare.armorScore, bare.thresholds.major, bare.thresholds.severe], [0, 1, 2]); // soglie pari al livello e al doppio
  has(level1({ armor: "" }), "armor_missing");
  assert.ok(usedEntries(catalog, level1({ armor: null }), bare));
});

test("carta che dà valori base senza armatura", () => {
  const bare = ok(level1({ armor: null, secondaryWeapon: null, cards: ["manto", "blu-1-1"] }));
  assert.deepEqual([bare.armorScore, bare.thresholds.major, bare.thresholds.severe], [4, 11, 21]);
  // Con un'armatura o dalla riserva non vale.
  assert.equal(ok(level1({ secondaryWeapon: null, cards: ["manto", "blu-1-1"] })).armorScore, 3);
  assert.equal(ok(level1({ armor: null, secondaryWeapon: null, cards: ["manto", "blu-1-1"], vault: ["manto"] })).armorScore, 0);
});

test("modificatori solo con armatura indossata", () => {
  const cards: [string, string] = ["cinghie", "blu-1-1"];
  assert.equal(ok(level1({ cards })).armorScore, 5);
  assert.equal(ok(level1({ cards, armor: null })).armorScore, 1); // resta lo scudo
});

test("bonus legato al numero di carte del dominio in dotazione", () => {
  const two = level1({ cards: ["schiera", "rosso-1-1"] });
  const without = ok(two).thresholds.severe;
  const three = upTo(2, { cards: ["schiera", "rosso-1-1"] });
  const base2 = ok(upTo(2, { cards: ["blu-1-1", "rosso-1-1"] })).thresholds.severe;
  assert.equal(ok(three).thresholds.severe, base2 + 5);
  assert.equal(ok({ ...three, vault: ["rosso-1-1"] }).thresholds.severe, base2);
  assert.equal(without, ok(level1()).thresholds.severe);
});

test("carta fuori dal limite: non conta e non va in riserva", () => {
  const c = upTo(5, { cards: ["fuori-conto", "blu-1-1"], vault: [] });
  const full = ok({ ...c, vault: ["blu-1-1", "fuori-conto"] });
  assert.equal(full.loadout.length, 5);
  assert.ok(full.loadout.includes("fuori-conto"));
  assert.ok(!full.vault.includes("fuori-conto"));
});

test("bonus permanente alle Esperienze, da scegliere", () => {
  const c = level1({ cards: ["lezione", "blu-1-1"] });
  has(c, "card_experiences");
  has({ ...c, cardExperiences: { lezione: [7] } }, "card_experiences");
  assert.deepEqual(ok({ ...c, cardExperiences: { lezione: [0, 1] } }).experiences.map((e) => e.bonus), [4, 4]);
  const one = ok({ ...c, cardExperiences: { lezione: [1] } });
  assert.deepEqual(one.experiences.map((e) => e.bonus), [2, 5]);
  assert.deepEqual(one.vault, ["lezione"]);
});

test("bonus ai danni: da carta a tutte le armi, da arma solo a quella", () => {
  const damage = (c: DhChoices) => ok(c).weapons.map((w) => w.damage);
  // Guerriero finto: +livello ai danni fisici di tutte le armi (1).
  assert.deepEqual(damage(level1({ primaryWeapon: "guanto" })), ["1d8+3", "1d4+1"]);
  assert.deepEqual(damage(level1({ cards: ["mira", "blu-1-1"] })), ["1d8+5", "1d4+3"]);
  assert.deepEqual(damage(level1({ cards: ["spinta", "blu-1-1"] })), ["1d8+3", "1d4+1"]);
});

test("Punti Ferita e Stress si fermano alle 12 caselle", () => {
  const many = (slug: string, target: string) => card(slug, { modifiers: [{ target, value: 20 }] });
  const big = { ...catalog, entries: [...catalog.entries, ...[many("pf", "hp"), many("st", "stress")].map((e) => dhEntrySchema.parse(e))] };
  const { derived } = derive(big, level1({ cards: ["pf", "st"] }));
  assert.equal(derived?.hp, 12);
  assert.equal(derived?.stress, 12);
});
