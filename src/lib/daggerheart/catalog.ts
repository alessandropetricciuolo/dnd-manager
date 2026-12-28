import { z } from "zod";

export const TRAITS = ["agility", "strength", "finesse", "instinct", "presence", "knowledge"] as const;
export const traitSchema = z.enum(TRAITS);
export type Trait = z.infer<typeof traitSchema>;

const text = z.string().min(1);
const int = z.number().int();

/** «half:<tratto>»: metà del valore finale del tratto, arrotondata per eccesso. */
const modifierValue = z.union([
  int,
  z.enum(["level", "proficiency", ...TRAITS.map((t) => `half:${t}` as const)]),
]);

export const modifierSchema = z
  .object({
    target: z.enum([
      "evasion", "hp", "stress", "armorScore", "thresholds", "severeThreshold", "physicalDamage",
      "trait:agility", "trait:strength", "trait:finesse", "trait:instinct", "trait:presence", "trait:knowledge",
    ]),
    value: modifierValue,
  })
  .strict();
export type Modifier = z.infer<typeof modifierSchema>;

export const featureSchema = z
  .object({
    name: text,
    text,
    modifiers: z.array(modifierSchema).optional(),
    /** Bonus a una delle due Esperienze iniziali, scelta dal personaggio. */
    experienceBonus: int.positive().optional(),
  })
  .strict();
export type Feature = z.infer<typeof featureSchema>;

const features = z.array(featureSchema);

const classData = z
  .object({
    domains: z.tuple([text, text]),
    evasion: int.positive(),
    hp: int.positive(),
    stress: int.positive(),
    ignoresBurden: z.boolean(),
    hopeFeature: featureSchema,
    features,
    suggestedTraits: z
      .object({ agility: int, strength: int, finesse: int, instinct: int, presence: int, knowledge: int })
      .strict(),
    items: z.array(text),
    backgroundQuestions: z.array(text),
    bonds: z.array(text),
  })
  .strict();

const subclassData = z
  .object({
    classSlug: text,
    /** Presente solo per le sottoclassi da incantatore: serve per impugnare armi magiche. */
    spellcastTrait: traitSchema.optional(),
    base: features,
    specialization: features,
    mastery: features,
  })
  .strict();

const heritageData = z.object({ features }).strict();

const domainCardData = z
  .object({
    domain: text,
    level: int.min(1).max(10),
    cardType: text,
    recallCost: int.min(0),
    text,
    /** Effetti numerici permanenti, attivi solo con la carta in dotazione. */
    modifiers: z.array(modifierSchema).optional(),
    /** Vantaggi permanenti da scegliere quando si prende la carta: valgono anche dalla riserva. */
    permanentChoice: z
      .object({
        pick: int.positive(),
        options: z.array(z.object({ id: text, label: text, modifiers: z.array(modifierSchema).min(1) }).strict()).min(1),
      })
      .strict()
      .optional(),
    /** La carta resta sempre in riserva. */
    alwaysVault: z.boolean().optional(),
  })
  .strict();

const tier = int.min(1).max(4);

const weaponData = z
  .object({
    tier,
    slot: z.enum(["primary", "secondary"]),
    trait: traitSchema,
    range: text,
    die: z.enum(["d4", "d6", "d8", "d10", "d12"]),
    bonus: int,
    damageType: z.enum(["physical", "magic"]),
    burden: z.union([z.literal(1), z.literal(2)]),
    feature: featureSchema.optional(),
  })
  .strict();

const armorData = z
  .object({ tier, major: int.positive(), severe: int.positive(), score: int.min(0), feature: featureSchema.optional() })
  .strict();

function entry<K extends string, D extends z.ZodTypeAny>(kind: K, data: D) {
  return z.object({ kind: z.literal(kind), slug: text, name: text, page: int.positive(), data }).strict();
}

const entryUnion = z.discriminatedUnion("kind", [
  entry("class", classData),
  entry("subclass", subclassData),
  entry("ancestry", heritageData),
  entry("community", heritageData),
  entry("domain_card", domainCardData),
  entry("weapon", weaponData),
  entry("armor", armorData),
]);

export type DhEntry = z.infer<typeof entryUnion>;
export type DhEntryKind = DhEntry["kind"];
export type DhEntryOf<K extends DhEntryKind> = Extract<DhEntry, { kind: K }>;
export const dhEntrySchema: z.ZodType<DhEntry> = entryUnion;
export type DhCatalog = { version: string; entries: DhEntry[] };

export function findEntry<K extends DhEntryKind>(catalog: DhCatalog, kind: K, slug: string): DhEntryOf<K> | undefined {
  return catalog.entries.find((e): e is DhEntryOf<K> => e.kind === kind && e.slug === slug);
}
