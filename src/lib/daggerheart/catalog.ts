import { z } from "zod";

export const TRAITS = ["agility", "strength", "finesse", "instinct", "presence", "knowledge"] as const;
export const traitSchema = z.enum(TRAITS);
export type Trait = z.infer<typeof traitSchema>;

export const DICE = ["d4", "d6", "d8", "d10", "d12", "d20"] as const;
const die = z.enum(DICE);

const text = z.string().min(1);
const int = z.number().int();

/**
 * «trait:<tratto>»: il valore finale del tratto; «half:<tratto>»: la sua metà per eccesso.
 * Un tratto negativo non diventa mai un malus.
 */
const modifierValue = z.union([
  int,
  z.enum(["level", "proficiency", ...TRAITS.map((t) => `trait:${t}` as const), ...TRAITS.map((t) => `half:${t}` as const)]),
]);

export const modifierSchema = z
  .object({
    target: z.enum([
      "evasion", "hp", "stress", "armorScore", "thresholds", "severeThreshold", "physicalDamage",
      /** Danni dell'arma che ha il privilegio; su carte e altri privilegi, di tutte le armi. */
      "weaponDamage",
      "trait:agility", "trait:strength", "trait:finesse", "trait:instinct", "trait:presence", "trait:knowledge",
    ]),
    value: modifierValue,
    /** Seconda possibilità: vale la maggiore fra le due. */
    or: modifierValue.optional(),
    /** Solo con, o solo senza, un'armatura indossata. */
    when: z.enum(["armored", "unarmored"]).optional(),
    /** Solo per `weaponDamage`: limita il bonus alle armi di quella portata. */
    range: text.optional(),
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
    /** Carte dominio aggiuntive concesse quando si ottiene il privilegio (di livello pari o inferiore). */
    extraCards: int.positive().optional(),
    /** Il privilegio dà un compagno (voce di tipo `companion`). */
    grantsCompanion: z.boolean().optional(),
    /** Scelte di addestramento del compagno in più, al livello in cui si ottiene il privilegio. */
    companionOptions: int.positive().optional(),
    /** Il privilegio permette le forme bestiali (voci di tipo `beastform`). */
    grantsBeastform: z.boolean().optional(),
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
    /** La carta resta sempre in dotazione e non conta per il limite. */
    alwaysLoadout: z.boolean().optional(),
    /** I `modifiers` valgono solo con almeno tante carte di questo dominio in dotazione (questa compresa). */
    requiresDomainCards: int.positive().optional(),
    /** Valori base usati senza armatura, con la carta in dotazione. */
    unarmored: z
      .object({
        /** Punteggio di Armatura: `score` più il valore del tratto. */
        score: int.min(0),
        trait: traitSchema,
        /** Soglie base per rango, dall'1 al 4 (il livello si somma come per le armature). */
        thresholds: z.array(z.object({ major: int.positive(), severe: int.positive() }).strict()).length(4),
      })
      .strict()
      .optional(),
    /** Bonus permanente alle Esperienze, da scegliere: una fra le combinazioni. Vale anche dalla riserva. */
    experienceBoost: z.array(z.object({ count: int.positive(), bonus: int.positive() }).strict()).min(1).optional(),
  })
  .strict();

const tier = int.min(1).max(4);

const weaponData = z
  .object({
    tier,
    slot: z.enum(["primary", "secondary"]),
    /** `spellcast`: si usa il tratto da Incantatore del personaggio. */
    trait: z.union([traitSchema, z.literal("spellcast")]),
    range: text,
    die,
    bonus: int,
    damageType: z.enum(["physical", "magic"]),
    burden: z.union([z.literal(1), z.literal(2)]),
    feature: featureSchema.optional(),
  })
  .strict();

const armorData = z
  .object({ tier, major: int.positive(), severe: int.positive(), score: int.min(0), feature: featureSchema.optional() })
  .strict();

const companionData = z
  .object({
    evasion: int.positive(),
    stress: int.positive(),
    damageDie: die,
    range: text,
    /** Portate in ordine crescente, per l'addestramento che le aumenta. */
    ranges: z.array(text).min(1),
    features,
    experienceExamples: z.array(text),
    options: z.array(
      z
        .object({
          id: text,
          name: text,
          text,
          /** Caselle: quante volte si può scegliere. */
          max: int.positive(),
          /** Effetto calcolato; assente per le opzioni solo descrittive. */
          effect: z.enum(["evasion", "stress", "experience", "attack", "hope"]).optional(),
          amount: int.positive().optional(),
        })
        .strict(),
    ),
  })
  .strict();

const beastformData = z
  .object({
    tier,
    examples: text,
    trait: traitSchema.optional(),
    traitBonus: int.optional(),
    evasionBonus: int.optional(),
    attack: z.object({ trait: traitSchema, range: text, die, bonus: int }).strict().optional(),
    advantages: z.array(text),
    features,
    /** Forma che potenzia una forma di rango inferiore. */
    upgrade: z
      .object({
        baseTiers: z.array(tier).min(1),
        damageBonus: int,
        traitBonus: int,
        evasionBonus: int,
        dieSteps: int.positive().optional(),
      })
      .strict()
      .optional(),
    /** Forma ibrida: privilegi e vantaggi presi da altre forme. */
    hybrid: z
      .object({ baseTiers: z.array(tier).min(1), forms: int.positive(), advantages: int.positive(), features: int.positive(), stress: int.min(0) })
      .strict()
      .optional(),
  })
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
  entry("companion", companionData),
  entry("beastform", beastformData),
]);

export type DhEntry = z.infer<typeof entryUnion>;
export type DhEntryKind = DhEntry["kind"];
export type DhEntryOf<K extends DhEntryKind> = Extract<DhEntry, { kind: K }>;
export const dhEntrySchema: z.ZodType<DhEntry> = entryUnion;
export type DhCatalog = { version: string; entries: DhEntry[] };

export function findEntry<K extends DhEntryKind>(catalog: DhCatalog, kind: K, slug: string): DhEntryOf<K> | undefined {
  return catalog.entries.find((e): e is DhEntryOf<K> => e.kind === kind && e.slug === slug);
}
