/** Campi di avversari e ambienti, comuni all'archivio del GM e alle copie in scena. */
import { z } from "zod";

export const ADVERSARY_ROLES = {
  base: { label: "Base", cost: 2 },
  bruto: { label: "Bruto", cost: 4 },
  condottiero: { label: "Condottiero", cost: 3 },
  controparte: { label: "Controparte", cost: 1 },
  orda: { label: "Orda", cost: 2 },
  /** Il costo vale per un gruppo di Seguaci grande quanto il gruppo dei PG. */
  seguace: { label: "Seguace", cost: 1 },
  sicario: { label: "Sicario", cost: 2 },
  solitario: { label: "Solitario", cost: 5 },
  supporto: { label: "Supporto", cost: 1 },
  tiratore: { label: "Tiratore", cost: 2 },
} as const;
export type AdversaryRole = keyof typeof ADVERSARY_ROLES;

export const ENVIRONMENT_TYPES = {
  esplorazione: "Esplorazione",
  sociale: "Contesto sociale",
  attraversamento: "Attraversamento",
  evento: "Evento",
} as const;
export type EnvironmentType = keyof typeof ENVIRONMENT_TYPES;

export const FEATURE_TYPES = { passive: "Passiva", action: "Azione", reaction: "Reazione" } as const;
export type FeatureType = keyof typeof FEATURE_TYPES;

const keys = <K extends string>(object: Record<K, unknown>) => Object.keys(object) as [K, ...K[]];

export const rankSchema = z.number().int().min(1).max(4);
export const roleSchema = z.enum([...keys(ADVERSARY_ROLES), ""]);
export const envTypeSchema = z.enum([...keys(ENVIRONMENT_TYPES), ""]);
/** Testo breve: portata, danno, costo, innesco. */
export const lineSchema = z.string().trim().max(300);
export const textSchema = z.string().max(2000);
export const nameSchema = z.string().trim().min(1).max(120);

export const featureSchema = z.object({
  name: nameSchema,
  type: z.enum(keys(FEATURE_TYPES)),
  cost: lineSchema,
  trigger: lineSchema,
  text: z.string().max(1000),
});
export type Feature = z.infer<typeof featureSchema>;
export const featuresSchema = z.array(featureSchema).max(12);
