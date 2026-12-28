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
  klass("beta", ["verde", "giallo"], true, {
    hopeFeature: { name: "Spinta beta", text: "x", modifiers: [{ target: "evasion", value: 7 }] },
    features: [{ name: "Tempra beta", text: "x", modifiers: [{ target: "stress", value: 1 }] }],
  }),
  klass("delta", ["giallo", "verde"], false, {
    features: [{ name: "Mutazione finta", text: "x", grantsBeastform: true }],
  }),
  subclass("delta-uno", "delta", { spellcastTrait: "instinct" }),
  subclass("alfa-sapiente", "alfa", {
    spellcastTrait: "knowledge",
    base: [{ name: "Studio finto", text: "x", extraCards: 1 }],
    specialization: [{ name: "Studio finto 2", text: "x", extraCards: 1 }],
    mastery: [{ name: "Studio finto 3", text: "x", extraCards: 1 }],
  }),
  subclass("alfa-compagno", "alfa", {
    spellcastTrait: "agility",
    base: [{ name: "Branco finto", text: "x", grantsCompanion: true }],
    specialization: [{ name: "Addestro finto", text: "x", companionOptions: 1 }],
    mastery: [{ name: "Addestro finto 2", text: "x", companionOptions: 2 }],
  }),
  {
    kind: "companion", slug: "compagno", name: "Compagno Finto", page: 1,
    data: {
      evasion: 10, stress: 3, damageDie: "d6", range: "Mischia", ranges: ["Mischia", "Vicino", "Lontano"],
      features: [{ name: "Regola finta", text: "x" }],
      experienceExamples: ["Annusare"],
      options: [
        { id: "arguto", name: "Arguto", text: "x", max: 3, effect: "experience", amount: 1 },
        { id: "feroce", name: "Feroce", text: "x", max: 3, effect: "attack" },
        { id: "tenace", name: "Tenace", text: "x", max: 3, effect: "stress", amount: 1 },
        { id: "attento", name: "Attento", text: "x", max: 3, effect: "evasion", amount: 2 },
        { id: "lume", name: "Lume", text: "x", max: 1, effect: "hope", amount: 1 },
        { id: "conforto", name: "Conforto finto", text: "x", max: 1 },
      ],
    },
  },
  {
    kind: "beastform", slug: "topo", name: "Forma Topo", page: 1,
    data: {
      tier: 1, examples: "topo", trait: "agility", traitBonus: 1, evasionBonus: 2,
      attack: { trait: "agility", range: "Mischia", die: "d4", bonus: 0 },
      advantages: ["sgattaiolare"], features: [{ name: "Fragile finta", text: "x" }],
    },
  },
  {
    kind: "beastform", slug: "mitica", name: "Forma Mitica", page: 1,
    data: {
      tier: 4, examples: "potenziata",
      upgrade: { baseTiers: [1, 2], damageBonus: 9, traitBonus: 2, evasionBonus: 3, dieSteps: 1 },
      advantages: [], features: [],
    },
  },
  {
    kind: "beastform", slug: "ibrida", name: "Forma Ibrida", page: 1,
    data: {
      tier: 3, examples: "chimera", trait: "strength", traitBonus: 2, evasionBonus: 3,
      attack: { trait: "strength", range: "Mischia", die: "d10", bonus: 8 },
      hybrid: { baseTiers: [1, 2], forms: 2, advantages: 4, features: 2, stress: 1 },
      advantages: [], features: [],
    },
  },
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
  ...["rosso", "blu", "verde", "giallo"].flatMap((d) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((l) => [1, 2].map((n) => card(d, l, n)))),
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
  weapon("lama-4", { tier: 4, die: "d20" }),
  weapon("telaio", { damageType: "magic", trait: "spellcast", bonus: 0 }),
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

export const lv6: LevelUp = {
  level: 6, fromTier: 3,
  advancements: [{ type: "hp" }, { type: "stress" }],
  newCard: "rosso-6-1",
};
export const lv7: LevelUp = {
  level: 7, fromTier: 3,
  advancements: [{ type: "traits", traits: ["finesse", "instinct"] }, { type: "evasion" }],
  newCard: "blu-7-1",
};
export const lv8: LevelUp = {
  level: 8, fromTier: 4, newExperience: "Ricamare",
  advancements: [{ type: "traits", traits: ["agility", "strength"] }, { type: "subclass" }],
  newCard: "rosso-8-1",
};
export const lv9: LevelUp = {
  level: 9, fromTier: 4,
  advancements: [{ type: "proficiency" }],
  newCard: "blu-9-1",
};
export const lv10: LevelUp = {
  level: 10, fromTier: 4,
  advancements: [{ type: "hp" }, { type: "stress" }],
  newCard: "rosso-10-1",
};
export const allLevels = [lv2, lv3, lv4, lv5, lv6, lv7, lv8, lv9, lv10];
/** Livello `level` con le scelte fino a lì; le carte oltre le cinque vanno in riserva. */
export const upTo = (level: number, patch: Partial<DhChoices> = {}): DhChoices => {
  const levelUps = patch.levelUps ?? allLevels.filter((l) => l.level <= level);
  const extra = levelUps.flatMap((l) => l.advancements.flatMap((a) => (a.type === "card" ? [a.slug] : [])));
  const owned = [...(patch.cards ?? level1().cards), ...levelUps.map((l) => l.newCard), ...extra, ...(patch.bonusCards ?? [])];
  return level1({ level, levelUps, vault: owned.slice(5), ...patch });
};
