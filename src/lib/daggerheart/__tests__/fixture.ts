// Catalogo e personaggi interamente inventati: non provengono da alcun manuale.
import { dhEntrySchema, type DhCatalog } from "../catalog";
import type { DhChoices, LevelUp } from "../choices";

const card = (domain: string, level: number, n: number, extra: object = {}) => ({
  kind: "domain_card",
  slug: `${domain}-${level}-${n}`,
  name: `Carta ${domain} ${level}.${n}`,
  page: 1,
  data: { domain, level, cardType: "prova", recallCost: 1, text: "Testo finto.", ...extra },
});

const weapon = (slug: string, data: object) => ({
  kind: "weapon",
  slug,
  name: `Arma ${slug}`,
  page: 1,
  data: {
    tier: 1, slot: "primary", trait: "strength", range: "vicino", die: "d8",
    bonus: 2, damageType: "physical", burden: 1, ...data,
  },
});

const klass = (slug: string, domains: [string, string], ignoresBurden: boolean, extra: object = {}) => ({
  kind: "class",
  slug,
  name: `Classe ${slug}`,
  page: 1,
  data: {
    domains, evasion: 10, hp: 5, stress: 6, ignoresBurden,
    hopeFeature: { name: "Spinta finta", text: "Testo finto." },
    features: [],
    suggestedTraits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: -1, knowledge: 0 },
    items: ["Corda finta"],
    backgroundQuestions: ["Domanda finta?"],
    bonds: ["Legame finto?"],
    ...extra,
  },
});

const subclass = (slug: string, classSlug: string, extra: object = {}) => ({
  kind: "subclass",
  slug,
  name: `Sottoclasse ${slug}`,
  page: 1,
  data: {
    classSlug,
    base: [{ name: "Base finta", text: "x", modifiers: [{ target: "stress", value: 1 }] }],
    specialization: [{ name: "Spec finta", text: "x", modifiers: [{ target: "thresholds", value: "proficiency" }] }],
    mastery: [{ name: "Maestria finta", text: "x", modifiers: [{ target: "evasion", value: 9 }] }],
    ...extra,
  },
});

const raw: unknown[] = [
  klass("alfa", ["rosso", "blu"], false, {
    features: [{ name: "Colpo finto", text: "x", modifiers: [{ target: "physicalDamage", value: "level" }] }],
  }),
  klass("beta", ["verde", "giallo"], true),
  subclass("alfa-uno", "alfa"),
  subclass("beta-uno", "beta", { spellcastTrait: "presence" }),
  { kind: "ancestry", slug: "gente", name: "Gente Finta", page: 1,
    data: { features: [{ name: "Pelle finta", text: "x", modifiers: [{ target: "hp", value: 1 }] }] } },
  { kind: "ancestry", slug: "ferraglia", name: "Ferraglia Finta", page: 1,
    data: { features: [
      { name: "Ingranaggio", text: "x", experienceBonus: 1 },
      { name: "Lamiera", text: "x", modifiers: [{ target: "hp", value: 1 }] },
    ] } },
  { kind: "community", slug: "borgo", name: "Borgo Finto", page: 1,
    data: { features: [{ name: "Vicinato", text: "x" }] } },
  ...["rosso", "blu", "verde"].flatMap((d) => [1, 2, 3, 4, 5].flatMap((l) => [1, 2].map((n) => card(d, l, n)))),
  card("rosso", 1, 3, { modifiers: [{ target: "evasion", value: 1 }] }),
  card("rosso", 1, 4, { modifiers: [{ target: "evasion", value: "half:agility" }] }),
  card("rosso", 5, 3, {
    alwaysVault: true,
    permanentChoice: {
      pick: 2,
      options: [
        { id: "pf", label: "Casella finta A", modifiers: [{ target: "hp", value: 1 }] },
        { id: "stress", label: "Casella finta B", modifiers: [{ target: "stress", value: 1 }] },
        { id: "soglie", label: "Margine finto", modifiers: [{ target: "thresholds", value: 2 }] },
      ],
    },
  }),
  weapon("lama", {}),
  weapon("spadone", { burden: 2, feature: { name: "Spinta", text: "x", modifiers: [{ target: "severeThreshold", value: 3 }] } }),
  weapon("lama-2", { tier: 2 }),
  weapon("maglio", { burden: 2, die: "d10", bonus: 0 }),
  weapon("bacchetta", { damageType: "magic", bonus: -1 }),
  weapon("targa", { slot: "secondary", die: "d4", bonus: 0,
    feature: { name: "Riparo", text: "x", modifiers: [{ target: "armorScore", value: 1 }] } }),
  { kind: "armor", slug: "giubba", name: "Giubba Finta", page: 1, data: { tier: 1, major: 6, severe: 13, score: 3 } },
  { kind: "armor", slug: "piastre", name: "Piastre Finte", page: 1,
    data: { tier: 3, major: 11, severe: 27, score: 12,
      feature: { name: "Peso", text: "x", modifiers: [{ target: "trait:agility", value: -1 }] } } },
];

export const catalog: DhCatalog = { version: "test", entries: raw.map((e) => dhEntrySchema.parse(e)) };

export const level1 = (patch: Partial<DhChoices> = {}): DhChoices => ({
  level: 1,
  classSlug: "alfa",
  subclassSlug: "alfa-uno",
  ancestrySlug: "gente",
  communitySlug: "borgo",
  name: "Zeno di Prova",
  pronouns: "loro",
  description: "",
  background: "",
  bonds: "",
  traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: -1, knowledge: 0 },
  primaryWeapon: "lama",
  secondaryWeapon: "targa",
  armor: "giubba",
  experiences: ["Contare sassi", "Fischiare"],
  cards: ["rosso-1-1", "blu-1-1"],
  levelUps: [],
  vault: [],
  ...patch,
});

export const lv2: LevelUp = {
  level: 2, fromTier: 2, newExperience: "Saltare fossi",
  advancements: [{ type: "traits", traits: ["agility", "strength"] }, { type: "hp" }],
  newCard: "rosso-2-1",
};
export const lv3: LevelUp = {
  level: 3, fromTier: 2,
  advancements: [{ type: "stress" }, { type: "experiences", indexes: [0, 2] }],
  newCard: "blu-3-1",
};
export const lv4: LevelUp = {
  level: 4, fromTier: 2,
  advancements: [{ type: "evasion" }, { type: "traits", traits: ["finesse", "instinct"] }],
  newCard: "rosso-4-1",
};
export const lv5: LevelUp = {
  level: 5, fromTier: 3, newExperience: "Cantare",
  advancements: [{ type: "traits", traits: ["agility", "strength"] }, { type: "subclass" }],
  newCard: "blu-5-1",
};

export const level5 = (patch: Partial<DhChoices> = {}): DhChoices =>
  level1({ level: 5, levelUps: [lv2, lv3, lv4, lv5], vault: ["blu-1-1"], ...patch });
