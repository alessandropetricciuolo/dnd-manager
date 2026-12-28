// Regole pure di accesso e di salvataggio dei PG Daggerheart.
import type { DhCatalog, DhEntry, DhEntryKind } from "./catalog";
import { dhChoicesSchema, type DhChoices } from "./choices";
import { derive, type Derived, type SheetChoices, type SheetDerived } from "./derive";
import { checkManual, dhManualSchema, manualView, type DhManual } from "./manual";

export type DhSnapshot = {
  system: "daggerheart";
  schema: 1;
  catalogVersion: string;
  choices: DhChoices;
  derived: Derived;
};

export type DhManualSnapshot = {
  system: "daggerheart";
  schema: 1;
  mode: "manual";
  catalogVersion: string;
  manual: DhManual;
};

/** Una scheda salvata, pronta da mostrare: guidata (ricalcolata) o trascritta (così com'è). */
export type DhSheetData = { choices: SheetChoices; derived: SheetDerived } & (
  | { mode: "guided"; guided: DhChoices }
  | { mode: "manual"; manual: DhManual }
);

export const DH_CATALOG_MISSING_ERROR =
  "Il catalogo Daggerheart non è stato importato: non è possibile creare o aprire personaggi.";
export const DH_CATALOG_INCOMPLETE_ERROR =
  "Il catalogo Daggerheart è incompleto: mancano voci usate da questo personaggio.";
export const DH_INVALID_SHEET_ERROR = "La scheda Daggerheart salvata non è leggibile.";

export function canReadDhCharacter(
  viewer: { userId: string; isGmOrAdmin: boolean },
  row: { assigned_to: string | null }
): boolean {
  return viewer.isGmOrAdmin || (!!viewer.userId && row.assigned_to === viewer.userId);
}

/** Il database garantisce che questo formato esista solo sulle campagne Daggerheart, e viceversa. */
export function isDaggerheartSnapshot(snapshot: unknown): boolean {
  return !!snapshot && typeof snapshot === "object" && (snapshot as { system?: unknown }).system === "daggerheart";
}

export function parseDhSnapshot(snapshot: unknown): DhSnapshot | null {
  if (!isDaggerheartSnapshot(snapshot)) return null;
  const value = snapshot as DhSnapshot;
  const choices = dhChoicesSchema.safeParse(value.choices);
  if (value.schema !== 1 || !choices.success || !value.derived) return null;
  return { ...value, choices: choices.data };
}

/** Colonne di `campaign_characters` ricalcolate dal server: i valori inviati dal client non contano. */
export function buildDhCharacterRow(catalog: DhCatalog | null, input: unknown) {
  if (!catalog) return { ok: false as const, error: DH_CATALOG_MISSING_ERROR };
  const parsed = dhChoicesSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Scelte del personaggio non valide." };
  const choices = { ...parsed.data, name: parsed.data.name.trim() };
  const { derived, issues } = derive(catalog, choices);
  if (!derived || issues.length > 0) {
    const messages = issues.map((i) => (i.level ? `Livello ${i.level}: ${i.message}` : i.message));
    return { ok: false as const, error: messages.join(" ") || DH_CATALOG_INCOMPLETE_ERROR };
  }
  const snapshot: DhSnapshot = {
    system: "daggerheart", schema: 1, catalogVersion: catalog.version, choices, derived,
  };
  const nameOf = (kind: DhEntryKind, slug: string) =>
    catalog.entries.find((e) => e.kind === kind && e.slug === slug)?.name ?? null;
  return {
    ok: true as const,
    row: {
      name: choices.name,
      level: derived.level,
      character_class: nameOf("class", choices.classSlug),
      class_subclass: nameOf("subclass", choices.subclassSlug),
      hit_points: derived.hp,
      rules_snapshot: snapshot,
    },
  };
}

/** Riga di `campaign_characters` per una scheda trascritta: nessun valore viene ricalcolato. */
export function buildDhManualRow(catalog: DhCatalog | null, input: unknown) {
  if (!catalog) return { ok: false as const, error: DH_CATALOG_MISSING_ERROR };
  const parsed = dhManualSchema.safeParse(input);
  if (!parsed.success) {
    const fields = Array.from(new Set(parsed.error.issues.map((i) => i.path.join(" › "))));
    return { ok: false as const, error: `Valori impossibili in: ${fields.join(", ")}.` };
  }
  const manual = { ...parsed.data, name: parsed.data.name.trim() };
  const { errors } = checkManual(catalog, manual);
  if (errors.length > 0) return { ok: false as const, error: errors.join(" ") };
  const snapshot: DhManualSnapshot = {
    system: "daggerheart", schema: 1, mode: "manual", catalogVersion: catalog.version, manual,
  };
  const nameOf = (kind: DhEntryKind, slug: string) =>
    catalog.entries.find((e) => e.kind === kind && e.slug === slug)?.name ?? null;
  return {
    ok: true as const,
    row: {
      name: manual.name,
      level: manual.level,
      character_class: nameOf("class", manual.classSlug),
      class_subclass: nameOf("subclass", manual.subclassSlug),
      hit_points: manual.hp,
      rules_snapshot: snapshot,
    },
  };
}

export function readDhSheet(catalog: DhCatalog, snapshot: unknown): DhSheetData | null {
  if (!isDaggerheartSnapshot(snapshot)) return null;
  const value = snapshot as { mode?: unknown; schema?: unknown; manual?: unknown };
  if (value.mode === "manual") {
    const manual = dhManualSchema.safeParse(value.manual);
    if (value.schema !== 1 || !manual.success) return null;
    return { mode: "manual", manual: manual.data, ...manualView(catalog, manual.data) };
  }
  const guided = parseDhSnapshot(snapshot);
  if (!guided) return null;
  return { mode: "guided", guided: guided.choices, choices: guided.choices, derived: currentDerived(catalog, guided) };
}

/** Valori col catalogo più recente (testi e numeri coerenti); se non basta, quelli salvati. */
export function currentDerived(catalog: DhCatalog, snapshot: DhSnapshot): Derived {
  const { derived, issues } = derive(catalog, snapshot.choices);
  return derived && issues.length === 0 ? derived : snapshot.derived;
}

/** Solo le voci del catalogo usate dal personaggio; `null` se ne manca qualcuna. */
export function usedEntries(
  catalog: DhCatalog,
  choices: SheetChoices & { primaryWeapon?: string; secondaryWeapon?: string | null },
  derived: SheetDerived
): DhEntry[] | null {
  const wanted: [DhEntryKind, string | null | undefined][] = [
    ["class", choices.classSlug],
    ["subclass", choices.subclassSlug],
    ["ancestry", choices.ancestrySlug],
    ["community", choices.communitySlug],
    ["armor", choices.armor],
    ["weapon", choices.primaryWeapon],
    ["weapon", choices.secondaryWeapon],
    ...derived.weapons.map((w): [DhEntryKind, string] => ["weapon", w.slug]),
    ["class", derived.multiclass?.classSlug ?? null],
    ["subclass", derived.multiclass?.subclassSlug ?? null],
    ...(derived.beastforms ?? []).map((slug): [DhEntryKind, string] => ["beastform", slug]),
    ["companion", derived.companion ? (catalog.entries.find((e) => e.kind === "companion")?.slug ?? "compagno") : null],
    ...[...derived.loadout, ...derived.vault].map((slug): [DhEntryKind, string] => ["domain_card", slug]),
  ];
  const entries: DhEntry[] = [];
  for (const [kind, slug] of wanted) {
    if (!slug) continue;
    const entry = catalog.entries.find((e) => e.kind === kind && e.slug === slug);
    if (!entry) return null;
    if (!entries.includes(entry)) entries.push(entry);
  }
  return entries;
}
