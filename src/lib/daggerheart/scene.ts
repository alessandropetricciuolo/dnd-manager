/** Regole pure della Regia Daggerheart: nessun accesso a rete o database, nessuna casualità. */
import { z } from "zod";
import {
  envTypeSchema,
  featuresSchema,
  lineSchema,
  rankSchema,
  roleSchema,
  type AdversaryRole,
  type EnvironmentType,
  type Feature,
} from "./templates";

export type Outcome = "critical" | "success_hope" | "success_fear" | "failure_hope" | "failure_fear";

export type Counter = {
  id: string;
  title: string;
  max: number;
  /** Scende da `max` verso 0. */
  value: number;
  kind: "progress" | "consequence";
  isPublic: boolean;
  effect: string;
  trigger?: string;
  /** Regola di avanzamento. */
  advance?: string;
};

export type Adversary = {
  id: string;
  name: string;
  difficulty: number;
  /** `null`: nessuna soglia. */
  major: number | null;
  severe: number | null;
  hpMax: number;
  hpMarked: number;
  stressMax: number;
  stressMarked: number;
  attack: string;
  notes: string;
  rank?: number;
  role?: AdversaryRole | "";
  range?: string;
  damage?: string;
  experiences?: string;
  motives?: string;
  features?: Feature[];
};

/** Copia in scena di un ambiente; i suoi conti vivono con gli altri. */
export type Environment = {
  id: string;
  name: string;
  rank?: number;
  envType?: EnvironmentType | "";
  difficulty: number | null;
  impulses: string;
  threats: string;
  adversaries: string;
  features: Feature[];
  notes: string;
};

export type PcState = { hpMarked: number; stressMarked: number; armorMarked: number; hope: number; notes: string };

export type SceneState = {
  opened: boolean;
  fear: number;
  showFear: boolean;
  present: string[];
  pcs: Record<string, PcState>;
  counters: Counter[];
  adversaries: Adversary[];
  environment?: Environment | null;
  history: Omit<SceneState, "history">[];
};

export type PcLimits = Record<
  string,
  {
    hp: number;
    stress: number;
    armor: number;
    major: number;
    severe: number;
    hope?: number;
    /** Scheda trascritta senza soglie: il danno non si calcola. */
    noThresholds?: boolean;
    /** Valori non compilati sulla scheda: il massimo mostrato è quello di regola. */
    unknown?: string[];
  }
>;

/** Ciò che una campagna Long riporta dalle partite precedenti. */
export type SceneCarry = { fear?: number; pcs: Record<string, PcState> };

const MAX_FEAR = 12;
const MAX_HOPE = 6;
const STARTING_HOPE = 2;
const MAX_HISTORY = 20;

/** Quanto scendono i conti e quanta Paura arriva, per ogni esito. */
const OUTCOMES: Record<Outcome, { progress: number; consequence: number; fear: number }> = {
  critical: { progress: 3, consequence: 0, fear: 0 },
  success_hope: { progress: 2, consequence: 0, fear: 0 },
  success_fear: { progress: 1, consequence: 1, fear: 1 },
  failure_hope: { progress: 0, consequence: 2, fear: 0 },
  failure_fear: { progress: 0, consequence: 3, fear: 1 },
};

// --- Azioni -----------------------------------------------------------------

/** Gli id diventano chiavi di `pcs`: escluse quelle riservate di Object. */
const id = z
  .string()
  .min(1)
  .max(100)
  .refine((v) => !(v in Object.prototype), "Id non valido.");
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const delta = int(-100, 100);
const title = z.string().trim().min(1).max(120);
const text = z.string().max(2000);
const outcome = z.enum(["critical", "success_hope", "success_fear", "failure_hope", "failure_fear"]);

const counterFields = {
  title,
  max: int(1, 100),
  kind: z.enum(["progress", "consequence"]),
  isPublic: z.boolean(),
  effect: text,
  trigger: lineSchema.optional(),
  advance: lineSchema.optional(),
};
const adversaryFields = {
  name: title,
  difficulty: int(0, 100),
  major: int(0, 999).nullable(),
  severe: int(0, 999).nullable(),
  hpMax: int(1, 100),
  stressMax: int(0, 100),
  attack: text,
  notes: text,
  rank: rankSchema.optional(),
  role: roleSchema.optional(),
  range: lineSchema.optional(),
  damage: lineSchema.optional(),
  experiences: lineSchema.optional(),
  motives: lineSchema.optional(),
  features: featuresSchema.optional(),
};

export const sceneActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("open"), present: z.array(id).max(30) }),
  z.object({ type: z.literal("setPresent"), present: z.array(id).max(30) }),
  z.object({ type: z.literal("fear"), delta }),
  z.object({ type: z.literal("showFear"), value: z.boolean() }),
  z.object({
    type: z.literal("counter.add"),
    id,
    ...counterFields,
    isPublic: z.boolean().optional(),
    effect: text.optional(),
  }),
  z.object({ type: z.literal("counter.update"), ...z.object(counterFields).partial().shape, id }),
  z.object({ type: z.literal("counter.remove"), id }),
  z.object({ type: z.literal("counter.tick"), id, delta }),
  z.object({ type: z.literal("outcome"), outcome, counterIds: z.array(id).max(100) }),
  z.object({ type: z.literal("adversary.add"), id, ...adversaryFields }),
  z.object({ type: z.literal("adversary.duplicate"), id, newId: id }),
  z.object({
    type: z.literal("adversary.update"),
    ...z.object(adversaryFields).partial().shape,
    id,
    hpMarked: int(0, 100).optional(),
    stressMarked: int(0, 100).optional(),
  }),
  z.object({ type: z.literal("adversary.remove"), id }),
  z.object({
    type: z.literal("environment.set"),
    id,
    name: title,
    rank: rankSchema.optional(),
    envType: envTypeSchema.optional(),
    difficulty: int(0, 100).nullable(),
    impulses: text,
    threats: text,
    adversaries: text,
    features: featuresSchema,
    counters: z.array(z.object({ id, ...counterFields, isPublic: z.boolean().optional(), effect: text.optional() })).max(10),
    notes: text,
  }),
  z.object({ type: z.literal("environment.clear") }),
  z.object({
    type: z.literal("pc"),
    characterId: id,
    field: z.enum(["hpMarked", "stressMarked", "armorMarked", "hope"]),
    delta,
  }),
  z.object({ type: z.literal("pc.notes"), characterId: id, notes: text }),
  z.object({
    type: z.literal("damage"),
    target: z.union([z.object({ pc: id }).strict(), z.object({ adversary: id }).strict()]),
    amount: int(-999, 999),
    useArmor: z.boolean().optional(),
  }),
  z.object({ type: z.literal("undo") }),
]);

export type SceneAction = z.infer<typeof sceneActionSchema>;

// --- Regole -----------------------------------------------------------------

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

export const freshPc = (): PcState => ({ hpMarked: 0, stressMarked: 0, armorMarked: 0, hope: STARTING_HOPE, notes: "" });

export function emptyScene(): SceneState {
  return { opened: false, fear: 0, showFear: true, present: [], pcs: {}, counters: [], adversaries: [], history: [] };
}

export function damageToHp(amount: number, major: number, severe: number): 0 | 1 | 2 | 3 {
  if (amount <= 0) return 0;
  if (amount < major) return 1;
  return amount < severe ? 2 : 3;
}

/** PF che un avversario segna per un danno. Senza soglie un Seguace cade, gli altri segnano 1 PF. */
export function adversaryHp(
  amount: number,
  { major, severe, role, hpMax }: Pick<Adversary, "major" | "severe" | "role" | "hpMax">,
): number {
  if (amount <= 0) return 0;
  if (role === "seguace") return hpMax;
  if (severe !== null && amount >= severe) return 3;
  return major !== null && amount >= major ? 2 : 1;
}

/**
 * Riporta i segni dei PG entro i massimi attuali. Un PG senza limiti (eliminato) resta com'è.
 * Se non c'è nulla da correggere restituisce lo stesso oggetto.
 */
export function clampScene(state: SceneState, limits: PcLimits): SceneState {
  let changed = false;
  const pcs = Object.fromEntries(
    Object.entries(state.pcs).map(([key, pc]) => {
      if (!Object.hasOwn(limits, key)) return [key, pc];
      const max = limits[key];
      const next = {
        ...pc,
        hpMarked: clamp(pc.hpMarked, max.hp),
        stressMarked: clamp(pc.stressMarked, max.stress),
        armorMarked: clamp(pc.armorMarked, max.armor),
      };
      if (
        next.hpMarked === pc.hpMarked &&
        next.stressMarked === pc.stressMarked &&
        next.armorMarked === pc.armorMarked
      )
        return [key, pc];
      changed = true;
      return [key, next];
    }),
  );
  return changed ? { ...state, pcs } : state;
}

/** Paura risultante e valori dei conti scelti, prima di confermare un esito. */
export function previewOutcome(
  state: SceneState,
  result: Outcome,
  counterIds: string[],
): { fear: number; counters: { id: string; title: string; from: number; to: number }[] } {
  const rule = OUTCOMES[result];
  return {
    fear: clamp(state.fear + rule.fear, MAX_FEAR),
    counters: state.counters
      .filter((c) => counterIds.includes(c.id))
      .map((c) => ({ id: c.id, title: c.title, from: c.value, to: clamp(c.value - rule[c.kind], c.max) })),
  };
}

/** L'unica vista per proiezione e giocatori: nulla dei conti privati. */
export function publicScene(state: SceneState): { fear: number | null; counters: { title: string; value: number }[] } {
  return {
    fear: state.showFear ? state.fear : null,
    counters: state.counters.filter((c) => c.isPublic).map((c) => ({ title: c.title, value: c.value })),
  };
}

const clampAdversary = (a: Adversary): Adversary => ({
  ...a,
  hpMarked: clamp(a.hpMarked, a.hpMax),
  stressMarked: clamp(a.stressMarked, a.stressMax),
});

function withPc(state: SceneState, characterId: string, limits: PcLimits, change: (pc: PcState, max: PcLimits[string]) => PcState) {
  if (!Object.hasOwn(state.pcs, characterId) || !Object.hasOwn(limits, characterId)) return state;
  return { ...state, pcs: { ...state.pcs, [characterId]: change(state.pcs[characterId], limits[characterId]) } };
}

const withAdversary = (state: SceneState, adversaryId: string, change: (a: Adversary) => Adversary): SceneState => ({
  ...state,
  adversaries: state.adversaries.map((a) => (a.id === adversaryId ? clampAdversary(change(a)) : a)),
});

const withCounter = (state: SceneState, counterId: string, change: (c: Counter) => Counter): SceneState => ({
  ...state,
  counters: state.counters.map((c) => {
    if (c.id !== counterId) return c;
    const next = change(c);
    return { ...next, value: clamp(next.value, next.max) };
  }),
});

type NewCounter = Omit<Counter, "value" | "isPublic" | "effect"> & { isPublic?: boolean; effect?: string };

/** Un conto nasce sempre pieno e privato. */
const newCounter = ({ isPublic = false, effect = "", ...fields }: NewCounter): Counter => ({
  ...fields,
  value: fields.max,
  isPublic,
  effect,
});

function reduce(
  state: SceneState,
  action: Exclude<SceneAction, { type: "undo" }>,
  limits: PcLimits,
  carry?: SceneCarry,
): SceneState {
  const starting = (key: string) => (carry && Object.hasOwn(carry.pcs, key) ? { ...carry.pcs[key] } : freshPc());
  switch (action.type) {
    case "open": {
      if (state.opened) return state;
      const present = Array.from(new Set(action.present));
      const pcs = Object.fromEntries(present.map((key) => [key, starting(key)]));
      const fear = clamp(carry?.fear ?? present.length, MAX_FEAR);
      return clampScene({ ...state, opened: true, present, pcs, fear }, limits);
    }
    case "setPresent": {
      // Correzione dei presenti: la Paura resta, e chi esce conserva i segni per un eventuale rientro.
      if (!state.opened) return state;
      const present = Array.from(new Set(action.present));
      if (present.length === state.present.length && present.every((key) => state.present.includes(key))) return state;
      const added = present.filter((key) => !Object.hasOwn(state.pcs, key));
      const pcs = { ...state.pcs, ...Object.fromEntries(added.map((key) => [key, starting(key)])) };
      return clampScene({ ...state, present, pcs }, limits);
    }
    case "fear":
      return { ...state, fear: clamp(state.fear + action.delta, MAX_FEAR) };
    case "showFear":
      return { ...state, showFear: action.value };
    case "counter.add": {
      if (state.counters.some((c) => c.id === action.id)) return state;
      const { type: _type, ...fields } = action;
      return { ...state, counters: [...state.counters, newCounter(fields)] };
    }
    case "counter.update": {
      const { type: _type, id, ...patch } = action;
      return withCounter(state, id, (c) => ({ ...c, ...patch }));
    }
    case "counter.remove":
      return { ...state, counters: state.counters.filter((c) => c.id !== action.id) };
    case "counter.tick":
      return withCounter(state, action.id, (c) => ({ ...c, value: c.value + action.delta }));
    case "outcome": {
      const preview = previewOutcome(state, action.outcome, action.counterIds);
      const next = new Map(preview.counters.map((c) => [c.id, c.to]));
      return {
        ...state,
        fear: preview.fear,
        counters: state.counters.map((c) => ({ ...c, value: next.get(c.id) ?? c.value })),
      };
    }
    case "adversary.add": {
      if (state.adversaries.some((a) => a.id === action.id)) return state;
      const { type: _type, ...fields } = action;
      return { ...state, adversaries: [...state.adversaries, { ...fields, hpMarked: 0, stressMarked: 0 }] };
    }
    case "adversary.duplicate": {
      const source = state.adversaries.find((a) => a.id === action.id);
      if (!source || state.adversaries.some((a) => a.id === action.newId)) return state;
      const copy = { ...source, id: action.newId, hpMarked: 0, stressMarked: 0 };
      return { ...state, adversaries: [...state.adversaries, copy] };
    }
    case "adversary.update": {
      const { type: _type, id, ...patch } = action;
      return withAdversary(state, id, (a) => ({ ...a, ...patch }));
    }
    case "adversary.remove":
      return { ...state, adversaries: state.adversaries.filter((a) => a.id !== action.id) };
    case "environment.set": {
      const { type: _type, counters, ...environment } = action;
      const added = counters.filter((c) => !state.counters.some((old) => old.id === c.id)).map(newCounter);
      return { ...state, environment, counters: [...state.counters, ...added] };
    }
    case "environment.clear":
      // I conti restano: hanno progressi propri e si tolgono uno per uno.
      return state.environment ? { ...state, environment: null } : state;
    case "pc":
      return withPc(state, action.characterId, limits, (pc, max) => {
        const value = pc[action.field] + action.delta;
        if (action.field === "hope") return { ...pc, hope: clamp(value, max.hope ?? MAX_HOPE) };
        if (action.field === "hpMarked") return { ...pc, hpMarked: clamp(value, max.hp) };
        if (action.field === "armorMarked") return { ...pc, armorMarked: clamp(value, max.armor) };
        // Stress forzato oltre il massimo: si segnano le caselle libere e un solo PF.
        const hpMarked = value > max.stress ? clamp(pc.hpMarked + 1, max.hp) : pc.hpMarked;
        return { ...pc, stressMarked: clamp(value, max.stress), hpMarked };
      });
    case "pc.notes":
      return withPc(state, action.characterId, limits, (pc) => ({ ...pc, notes: action.notes }));
    case "damage": {
      const { target, amount } = action;
      if ("adversary" in target)
        return withAdversary(state, target.adversary, (a) => ({
          ...a,
          hpMarked: a.hpMarked + adversaryHp(amount, a),
        }));
      return withPc(state, target.pc, limits, (pc, max) => {
        if (max.noThresholds) return pc;
        let hp: number = damageToHp(amount, max.major, max.severe);
        const armored = Boolean(action.useArmor) && hp > 0 && pc.armorMarked < max.armor;
        if (armored) hp -= 1;
        return { ...pc, hpMarked: clamp(pc.hpMarked + hp, max.hp), armorMarked: pc.armorMarked + (armored ? 1 : 0) };
      });
    }
  }
}

/**
 * Applica un'azione senza toccare lo stato ricevuto. Se l'azione non cambia nulla
 * (e i segni sono già entro i limiti) restituisce lo stesso oggetto.
 */
export function applySceneAction(
  state: SceneState,
  action: SceneAction,
  limits: PcLimits,
  carry?: SceneCarry,
): SceneState {
  const base = clampScene(state, limits);
  const { history, ...before } = base;

  if (action.type === "undo") {
    const previous = history.at(-1);
    return previous ? clampScene({ ...previous, history: history.slice(0, -1) }, limits) : base;
  }

  const next = reduce(base, action, limits, carry);
  const { history: _history, ...after } = next;
  if (JSON.stringify(after) === JSON.stringify(before)) return base;
  return { ...next, history: [...history, before].slice(-MAX_HISTORY) };
}
