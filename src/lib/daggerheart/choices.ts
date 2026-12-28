import { z } from "zod";
import { traitSchema } from "./catalog";

export const MAX_LEVEL = 10;

export type Tier = 1 | 2 | 3 | 4;
/** Rango delle caselle di avanzamento (il rango 1 non ne ha). */
export type BoxTier = 2 | 3 | 4;
export const tierOfLevel = (level: number): Tier => (level >= 8 ? 4 : level >= 5 ? 3 : level >= 2 ? 2 : 1);
/** Livelli che danno una nuova Esperienza. */
export const EXPERIENCE_LEVELS = [2, 5, 8];

const slug = z.string().max(100);
const short = z.string().max(100);
const long = z.string().max(4000);
const tierBox = z.union([z.literal(2), z.literal(3), z.literal(4)]);
/** Casella di un rango diverso da quello del passaggio (si può pescare dai ranghi precedenti). */
const box = { fromTier: tierBox.optional() };

const advancementSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("traits"), traits: z.tuple([traitSchema, traitSchema]), ...box }),
  z.object({ type: z.literal("hp"), ...box }),
  z.object({ type: z.literal("stress"), ...box }),
  z.object({ type: z.literal("experiences"), indexes: z.tuple([z.number().int().min(0), z.number().int().min(0)]), ...box }),
  z.object({ type: z.literal("card"), slug, ...box }),
  z.object({ type: z.literal("evasion"), ...box }),
  z.object({ type: z.literal("subclass"), ...box }),
  z.object({ type: z.literal("proficiency"), ...box }),
  z.object({ type: z.literal("multiclass"), classSlug: slug, domain: slug, subclassSlug: slug, ...box }),
]);
export type Advancement = z.infer<typeof advancementSchema>;

const levelUpSchema = z.object({
  level: z.number().int().min(2).max(MAX_LEVEL),
  fromTier: tierBox,
  newExperience: short.optional(),
  advancements: z.array(advancementSchema).max(2),
  newCard: slug,
  swap: z.object({ out: slug, in: slug }).optional(),
});
export type LevelUp = z.infer<typeof levelUpSchema>;

const companionSchema = z.object({
  name: short,
  /** Come attacca (testo libero). */
  attack: short,
  experiences: z.tuple([short, short]),
  /** Una per ogni nuova Esperienza del personaggio ottenuta insieme al compagno. */
  newExperiences: z.array(short).max(3).optional(),
  picks: z
    .array(
      z.object({
        level: z.number().int().min(2).max(MAX_LEVEL),
        option: slug,
        /** Indice dell'Esperienza del compagno potenziata. */
        experience: z.number().int().min(0).optional(),
        /** Cosa aumentare nell'attacco. */
        attack: z.enum(["die", "range"]).optional(),
      }),
    )
    .max(20),
});
export type CompanionChoice = z.infer<typeof companionSchema>;

// Solo forma e limiti: la completezza la controlla derive(), così una bozza resta valutabile.
export const dhChoicesSchema = z.object({
  level: z.number().int().min(1).max(MAX_LEVEL),
  classSlug: slug,
  subclassSlug: slug,
  ancestrySlug: slug,
  communitySlug: slug,
  name: short,
  pronouns: short,
  description: long,
  background: long,
  bonds: long,
  traits: z.object({
    agility: z.number().int(),
    strength: z.number().int(),
    finesse: z.number().int(),
    instinct: z.number().int(),
    presence: z.number().int(),
    knowledge: z.number().int(),
  }),
  primaryWeapon: slug,
  secondaryWeapon: slug.nullable(),
  /** `null`: senza armatura; stringa vuota: non ancora scelta. */
  armor: slug.nullable(),
  experiences: z.tuple([short, short]),
  cards: z.tuple([slug, slug]),
  /** Quale Esperienza iniziale riceve il bonus di un privilegio. */
  bonusExperience: z.union([z.literal(0), z.literal(1)]).optional(),
  /** Vantaggi scelti per le carte che li richiedono: slug della carta → id delle opzioni. */
  cardOptions: z.record(slug, z.array(slug).max(10)).optional(),
  /** Esperienze potenziate dalle carte che lo richiedono: slug della carta → posizioni delle Esperienze. */
  cardExperiences: z.record(slug, z.array(z.number().int().min(0)).max(10)).optional(),
  levelUps: z.array(levelUpSchema).max(MAX_LEVEL - 1),
  /** Carte aggiuntive concesse dai privilegi, nell'ordine di `bonusCardSlots`. */
  bonusCards: z.array(slug).max(5).optional(),
  companion: companionSchema.optional(),
  vault: z.array(slug).max(30),
});
export type DhChoices = z.infer<typeof dhChoicesSchema>;

export type AdvancementType = Advancement["type"];

/** Scelte consumate da un avanzamento (ogni passaggio di livello ne ha 2). */
export const ADVANCEMENT_COST: Record<AdvancementType, number> = {
  traits: 1, hp: 1, stress: 1, experiences: 1, card: 1, evasion: 1, subclass: 1, proficiency: 2, multiclass: 2,
};

const UPPER_LIMITS: Record<AdvancementType, number> = {
  traits: 3, hp: 2, stress: 2, experiences: 1, card: 1, evasion: 1, subclass: 1, proficiency: 1, multiclass: 1,
};

/**
 * Quante volte si può prendere ogni avanzamento per rango. Competenza e multiclasse hanno due caselle da
 * spuntare insieme. Nello stesso rango sottoclasse e multiclasse si escludono, e il multiclasse è uno solo.
 */
export const ADVANCEMENT_LIMITS: Record<BoxTier, Record<AdvancementType, number>> = {
  2: { ...UPPER_LIMITS, subclass: 0, proficiency: 0, multiclass: 0 },
  3: UPPER_LIMITS,
  4: UPPER_LIMITS,
};
