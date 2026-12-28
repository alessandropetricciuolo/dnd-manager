import { z } from "zod";
import { traitSchema } from "./catalog";

export const MAX_LEVEL = 5;

const slug = z.string().max(100);
const short = z.string().max(100);
const long = z.string().max(4000);
const tierBox = z.union([z.literal(2), z.literal(3)]);
/** Casella di un rango diverso da quello del passaggio (al livello 5 si può pescare dal rango 2). */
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
  armor: slug,
  experiences: z.tuple([short, short]),
  cards: z.tuple([slug, slug]),
  /** Quale Esperienza iniziale riceve il bonus di un privilegio. */
  bonusExperience: z.union([z.literal(0), z.literal(1)]).optional(),
  /** Vantaggi scelti per le carte che li richiedono: slug della carta → id delle opzioni. */
  cardOptions: z.record(slug, z.array(slug).max(10)).optional(),
  levelUps: z.array(levelUpSchema).max(MAX_LEVEL - 1),
  vault: z.array(slug).max(20),
});
export type DhChoices = z.infer<typeof dhChoicesSchema>;

export type AdvancementType = Advancement["type"];

/** Scelte consumate da un avanzamento (ogni passaggio di livello ne ha 2). */
export const ADVANCEMENT_COST: Record<AdvancementType, number> = {
  traits: 1, hp: 1, stress: 1, experiences: 1, card: 1, evasion: 1, subclass: 1, proficiency: 2,
};

/** Quante volte si può prendere ogni avanzamento per rango. La competenza ha due caselle da spuntare insieme. */
export const ADVANCEMENT_LIMITS: Record<2 | 3, Record<AdvancementType, number>> = {
  2: { traits: 3, hp: 2, stress: 2, experiences: 1, card: 1, evasion: 1, subclass: 0, proficiency: 0 },
  3: { traits: 3, hp: 2, stress: 2, experiences: 1, card: 1, evasion: 1, subclass: 1, proficiency: 1 },
};
