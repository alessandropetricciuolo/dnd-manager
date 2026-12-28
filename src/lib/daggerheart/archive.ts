/** Archivio del GM: voci senza stato di partita, copie indipendenti in scena e stima dei Punti Battaglia. */
import { z } from "zod";
import type { SceneAction } from "./scene";
import {
  ADVERSARY_ROLES,
  envTypeSchema,
  featuresSchema,
  lineSchema,
  nameSchema,
  rankSchema,
  roleSchema,
  textSchema,
  type AdversaryRole,
} from "./templates";

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const line = lineSchema.default("");
const text = textSchema.default("");

export const adversaryTemplateSchema = z.object({
  name: nameSchema,
  rank: rankSchema,
  role: roleSchema.default(""),
  difficulty: int(0, 100),
  /** `null`: nessuna soglia. */
  major: int(0, 999).nullable(),
  severe: int(0, 999).nullable(),
  hpMax: int(1, 100),
  stressMax: int(0, 100),
  attack: text,
  range: line,
  damage: line,
  experiences: line,
  motives: line,
  features: featuresSchema.default([]),
  notes: text,
});

const counterTemplateSchema = z.object({
  title: nameSchema,
  max: int(1, 100),
  kind: z.enum(["progress", "consequence"]),
  trigger: line,
  advance: line,
  effect: text,
});

export const environmentTemplateSchema = z.object({
  name: nameSchema,
  rank: rankSchema,
  envType: envTypeSchema.default(""),
  /** `null`: difficoltà speciale, descritta nelle note o nelle capacità. */
  difficulty: int(0, 100).nullable(),
  impulses: text,
  threats: text,
  adversaries: text,
  features: featuresSchema.default([]),
  counters: z.array(counterTemplateSchema).max(10).default([]),
  notes: text,
});

export type AdversaryTemplate = z.infer<typeof adversaryTemplateSchema>;
export type EnvironmentTemplate = z.infer<typeof environmentTemplateSchema>;
export type CounterTemplate = z.infer<typeof counterTemplateSchema>;
export type ArchiveKind = "adversary" | "environment";
export type ArchiveData = { adversary: AdversaryTemplate; environment: EnvironmentTemplate };
export type ArchiveEntry = { [K in ArchiveKind]: { id: string; kind: K; data: ArchiveData[K] } }[ArchiveKind];

const SCHEMAS = { adversary: adversaryTemplateSchema, environment: environmentTemplateSchema };

export function parseArchiveInput<K extends ArchiveKind>(
  kind: K,
  input: unknown,
): { ok: true; data: ArchiveData[K] } | { ok: false; error: string } {
  if (!Object.hasOwn(SCHEMAS, kind)) return { ok: false, error: "Tipo di voce non valido." };
  const parsed = SCHEMAS[kind].safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data as ArchiveData[K] };
  const fields = Array.from(new Set(parsed.error.issues.map((i) => i.path.join(" › "))));
  return { ok: false, error: `Valori non validi in: ${fields.join(", ")}.` };
}

export function adversaryAddFromArchive(template: AdversaryTemplate, id: string): SceneAction {
  return { type: "adversary.add", id, ...structuredClone(template) };
}

export function environmentSetFromArchive(template: EnvironmentTemplate, id: string, newId: () => string): SceneAction {
  const { counters, ...fields } = structuredClone(template);
  return { type: "environment.set", id, ...fields, counters: counters.map((c) => ({ id: newId(), ...c })) };
}

// --- Punti Battaglia --------------------------------------------------------

export const BATTLE_ADJUSTMENTS = {
  easier: { points: -1, label: "Scontro più facile o più breve" },
  solos: { points: -2, label: "Due o più Solitari" },
  extraDamage: { points: -2, label: "+1d4 o +2 ai danni di tutti gli avversari" },
  lowerRank: { points: 1, label: "Un avversario di rango inferiore" },
  noHeavy: { points: 1, label: "Nessun Bruto, Orda, Condottiero o Solitario" },
  harder: { points: 2, label: "Scontro più pericoloso o più lungo" },
} as const;
export type BattleAdjustment = keyof typeof BATTLE_ADJUSTMENTS;

export function battlePoints(pcs: number, adjustments: BattleAdjustment[] = []): number {
  return adjustments.reduce((total, key) => total + BATTLE_ADJUSTMENTS[key].points, 3 * pcs + 2);
}

const HEAVY: AdversaryRole[] = ["bruto", "orda", "condottiero", "solitario"];

/** Punti spesi dagli avversari e correzioni che la composizione fa venire in mente: decide il GM. */
export function spentPoints(
  adversaries: { role?: AdversaryRole | "" }[],
  pcs: number,
): { spent: number; unrated: number; suggested: BattleAdjustment[] } {
  const roles = adversaries.flatMap((a) => (a.role ? [a.role] : []));
  const minions = roles.filter((role) => role === "seguace").length;
  const spent =
    roles.reduce((sum, role) => sum + (role === "seguace" ? 0 : ADVERSARY_ROLES[role].cost), 0) +
    Math.ceil(minions / Math.max(pcs, 1)) * ADVERSARY_ROLES.seguace.cost;
  const suggested: BattleAdjustment[] = [];
  if (roles.filter((role) => role === "solitario").length >= 2) suggested.push("solos");
  if (adversaries.length > 0 && !roles.some((role) => HEAVY.includes(role))) suggested.push("noHeavy");
  return { spent, unrated: adversaries.length - roles.length, suggested };
}
