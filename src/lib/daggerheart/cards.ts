// Carte fisiche del gruppo (CAM-06, PG-01): richieste, copie possedute, mancanze e alternative valide.
// Regole pure: nessuna scelta viene mai sostituita.
import { z } from "zod";
import type { DhSheetData } from "./access";
import { findEntry, type DhCatalog } from "./catalog";
import type { DhChoices } from "./choices";
import { derive, type SheetChoices, type SheetDerived } from "./derive";
import { SUBCLASS_TIERS } from "./manual";

export type PrintCharacter = { id: string; name: string; sheet: DhSheetData };

/** Dove sta la carta per chi la tiene; `character` = origine, comunità e sottoclasse. */
export type CardPlace = "character" | "loadout" | "vault";
export type CardHolder = { id: string; name: string; place: CardPlace };
export type CardDemandRow = {
  /** Identifica la carta fisica: `tipo:slug`, con il grado per le sottoclassi. */
  key: string;
  slug: string;
  name: string;
  /** Mazzo della scatola in cui cercarla. */
  deck: string;
  owners: string[];
  holders: CardHolder[];
};

export type AlternativeCard = { slug: string; name: string; domain: string; level: number };
export type CardReportRow = CardDemandRow & {
  owned: number;
  missing: number;
  /** Solo per le carte dominio che mancano: un elenco per ogni personaggio che le richiede. */
  alternatives: { holderId: string; holderName: string; cards: AlternativeCard[] }[];
};
export type CardReport = {
  rows: CardReportRow[];
  people: {
    id: string;
    name: string;
    cards: { key: string; name: string; deck: string; place: CardPlace; missing: number }[];
    /** Nomi delle carte uscite dal mazzo del personaggio: non si consegnano. */
    removed: string[];
  }[];
};

const MAX_ALTERNATIVES = 4;
/** Problemi di una carta appena presa: scelte ancora da fare, non motivi per escluderla. */
const PENDING_CHOICES = ["card_options", "card_experiences"];
const TIER_LABELS = { base: "Base", specialization: "Specializzazione", mastery: "Maestria" } as const;

const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

type Wanted = Omit<CardDemandRow, "owners" | "holders"> & { place: CardPlace };

/** Carte fisiche di un personaggio. Le voci assenti dal catalogo si saltano. */
function cardsOf(catalog: DhCatalog, choices: SheetChoices, derived: SheetDerived): Wanted[] {
  const out: Wanted[] = [];
  const heritage = (kind: "ancestry" | "community", slug: string, deck: string) => {
    const entry = findEntry(catalog, kind, slug);
    if (entry) out.push({ key: `${kind}:${slug}`, slug, name: entry.name, deck, place: "character" });
  };
  const subclass = (slug: string, upTo: NonNullable<SheetDerived["subclassTier"]>) => {
    const entry = findEntry(catalog, "subclass", slug);
    if (!entry) return;
    for (const tier of SUBCLASS_TIERS.slice(0, SUBCLASS_TIERS.indexOf(upTo) + 1)) {
      out.push({
        key: `subclass:${slug}:${tier}`, slug, name: `${entry.name} (${TIER_LABELS[tier]})`,
        deck: "Sottoclasse", place: "character",
      });
    }
  };
  heritage("ancestry", choices.ancestrySlug, "Origine");
  heritage("community", choices.communitySlug, "Comunità");
  subclass(choices.subclassSlug, derived.subclassTier ?? "base");
  if (derived.multiclass) subclass(derived.multiclass.subclassSlug, "base");
  for (const place of ["loadout", "vault"] as const) {
    for (const slug of derived[place]) {
      const card = findEntry(catalog, "domain_card", slug);
      if (card) out.push({ key: `domain_card:${slug}`, slug, name: card.name, deck: `Dominio ${capital(card.data.domain)}`, place });
    }
  }
  return out;
}

/** Carte fisiche richieste dai personaggi passati, con chi le tiene e dove. */
export function cardDemand(
  list: { id?: string; characterName: string; choices: SheetChoices; derived: SheetDerived }[],
  catalog: DhCatalog
): CardDemandRow[] {
  const demand = new Map<string, CardDemandRow>();
  for (const { id, characterName, choices, derived } of list) {
    for (const { place, ...card } of cardsOf(catalog, choices, derived)) {
      const row = demand.get(card.key) ?? { ...card, owners: [], holders: [] };
      row.owners.push(characterName);
      row.holders.push({ id: id ?? characterName, name: characterName, place });
      demand.set(card.key, row);
    }
  }
  return Array.from(demand.values());
}

/** Carte dominio non più possedute: scambiate salendo di livello, o segnate «rimosse» sulla scheda trascritta. */
export function removedCards({ sheet }: PrintCharacter): string[] {
  const owned = new Set([...sheet.derived.loadout, ...sheet.derived.vault]);
  const gone =
    sheet.mode === "manual"
      ? sheet.manual.cards.filter((c) => c.place === "removed").map((c) => c.slug)
      : sheet.guided.levelUps.flatMap((u) => (u.level <= sheet.guided.level && u.swap ? [u.swap.out] : []));
  return Array.from(new Set(gone)).filter((slug) => !owned.has(slug));
}

/** Le stesse scelte con una carta al posto di un'altra: serve solo a controllarne la validità. */
function replaceCard(choices: DhChoices, from: string, to: string): DhChoices {
  const swap = (slug: string) => (slug === from ? to : slug);
  return {
    ...choices,
    cards: [swap(choices.cards[0]), swap(choices.cards[1])],
    bonusCards: choices.bonusCards?.map(swap),
    vault: choices.vault.map(swap),
    levelUps: choices.levelUps.map((up) => ({
      ...up,
      newCard: swap(up.newCard),
      advancements: up.advancements.map((a) => (a.type === "card" ? { ...a, slug: swap(a.slug) } : a)),
      ...(up.swap ? { swap: { out: swap(up.swap.out), in: swap(up.swap.in) } } : {}),
    })),
  };
}

/** Carte che il personaggio potrebbe avere al posto di `slug`, fra quelle accettate da `available`. */
function alternativesFor(
  catalog: DhCatalog,
  { sheet }: PrintCharacter,
  slug: string,
  available: (key: string) => boolean
): AlternativeCard[] {
  const original = findEntry(catalog, "domain_card", slug);
  if (!original) return [];
  const { derived, choices } = sheet;
  const owned = new Set([...derived.loadout, ...derived.vault]);

  // Domini del personaggio con il livello massimo delle carte.
  const access = new Map<string, number>(
    (findEntry(catalog, "class", choices.classSlug)?.data.domains ?? []).map((d) => [d as string, derived.level])
  );
  const multi = derived.multiclass;
  if (multi && !access.has(multi.domain)) access.set(multi.domain, Math.ceil(derived.level / 2));

  let valid: (candidate: string) => boolean;
  if (sheet.mode === "guided") {
    // Le regole di livello, casella e scambio le controlla il motore, rifacendo le scelte con l'altra carta.
    const problems = (value: DhChoices) =>
      derive(catalog, value).issues.filter((i) => !PENDING_CHOICES.includes(i.code)).map((i) => `${i.level}|${i.message}`);
    const before = new Set(problems(sheet.guided));
    valid = (candidate) => problems(replaceCard(sheet.guided, slug, candidate)).every((p) => before.has(p));
  } else {
    // Della scheda trascritta non si conoscono le scelte: mai un livello superiore a quello della carta sostituita.
    const removed = new Set(sheet.manual.cards.filter((c) => c.place === "removed").map((c) => c.slug));
    valid = (candidate) => !removed.has(candidate) && findEntry(catalog, "domain_card", candidate)!.data.level <= original.data.level;
  }

  return catalog.entries
    .flatMap((e) => (e.kind === "domain_card" ? [e] : []))
    .filter(
      (card) =>
        !owned.has(card.slug) &&
        card.data.level <= (access.get(card.data.domain) ?? 0) &&
        available(`domain_card:${card.slug}`)
    )
    .sort(
      (a, b) =>
        Number(b.data.domain === original.data.domain) - Number(a.data.domain === original.data.domain) ||
        b.data.level - a.data.level ||
        a.name.localeCompare(b.name, "it")
    )
    .filter((card) => valid(card.slug))
    .slice(0, MAX_ALTERNATIVES)
    .map((card) => ({ slug: card.slug, name: card.name, domain: card.data.domain, level: card.data.level }));
}

/** Distinta dei soli personaggi passati (i presenti). `owned`: copie per carta, 1 se non indicate. */
export function cardReport(catalog: DhCatalog, characters: PrintCharacter[], owned: Record<string, number>): CardReport {
  const demand = cardDemand(
    characters.map(({ id, name, sheet }) => ({ id, characterName: name, choices: sheet.choices, derived: sheet.derived })),
    catalog
  );
  const copies = (key: string) => owned[key] ?? 1;
  const requested = new Map(demand.map((row) => [row.key, row.holders.length]));
  const free = (key: string) => copies(key) - (requested.get(key) ?? 0) >= 1;

  const rows: CardReportRow[] = demand
    .map((row) => {
      const missing = Math.max(0, row.holders.length - copies(row.key));
      const alternatives =
        missing > 0 && row.key.startsWith("domain_card:")
          ? row.holders.map((holder) => ({
              holderId: holder.id,
              holderName: holder.name,
              cards: alternativesFor(catalog, characters.find((c) => c.id === holder.id)!, row.slug, free),
            }))
          : [];
      return { ...row, owned: copies(row.key), missing, alternatives };
    })
    .sort((a, b) => a.deck.localeCompare(b.deck, "it") || a.name.localeCompare(b.name, "it"));

  return {
    rows,
    people: characters.map((character) => ({
      id: character.id,
      name: character.name,
      cards: cardsOf(catalog, character.sheet.choices, character.sheet.derived).map(({ key, name, deck, place }) => ({
        key, name, deck, place, missing: rows.find((r) => r.key === key)?.missing ?? 0,
      })),
      removed: removedCards(character).map((slug) => findEntry(catalog, "domain_card", slug)?.name ?? slug),
    })),
  };
}

const stockSchema = z.array(z.object({ key: z.string().max(200), owned: z.number().int().min(0).max(99) })).max(500);

/** Righe da salvare, o `null` se una quantità non è valida o la carta non è nel catalogo. */
export function stockRows(catalog: DhCatalog, input: unknown): { card_key: string; owned: number }[] | null {
  const parsed = stockSchema.safeParse(input);
  if (!parsed.success) return null;
  const known = new Set(
    catalog.entries.flatMap((e) => {
      if (e.kind === "subclass") return SUBCLASS_TIERS.map((tier) => `subclass:${e.slug}:${tier}`);
      return e.kind === "ancestry" || e.kind === "community" || e.kind === "domain_card" ? [`${e.kind}:${e.slug}`] : [];
    })
  );
  if (parsed.data.some(({ key }) => !known.has(key))) return null;
  return parsed.data.map(({ key, owned }) => ({ card_key: key, owned }));
}
