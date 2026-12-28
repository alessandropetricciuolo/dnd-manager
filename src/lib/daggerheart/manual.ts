/**
 * Scheda Daggerheart trascritta a mano (campagne Long): i valori finali del foglio cartaceo, senza ricostruire
 * le scelte di livello. `null` o stringa vuota = dato mancante, distinto dallo zero.
 */
import { z } from "zod";
import { findEntry, TRAITS, traitSchema, type DhCatalog, type DhEntryKind, type DhEntryOf } from "./catalog";
import { MAX_LEVEL, tierOfLevel } from "./choices";
import type { SheetChoices, SheetDerived } from "./derive";
import { TRAIT_LABELS } from "./describe";

const slug = z.string().max(100);
const short = z.string().max(100);
const long = z.string().max(4000);
const num = (min: number, max: number) => z.number().int().min(min).max(max).nullable();

export const SUBCLASS_TIERS = ["base", "specialization", "mastery"] as const;

const weaponSchema = z.object({
  slot: z.enum(["primary", "secondary"]),
  /** Voce di catalogo, o stringa vuota per un'arma scritta a mano. */
  slug,
  name: short,
  trait: traitSchema.nullable(),
  range: short,
  damage: short,
  burden: z.union([z.literal(1), z.literal(2)]).nullable(),
});
export type ManualWeapon = z.infer<typeof weaponSchema>;

const experienceSchema = z.object({ name: short, bonus: num(-9, 30) });

export const dhManualSchema = z.object({
  name: short,
  pronouns: short,
  description: long,
  background: long,
  bonds: long,
  level: z.number().int().min(1).max(MAX_LEVEL),
  classSlug: slug,
  subclassSlug: slug,
  subclassTier: z.enum(SUBCLASS_TIERS).nullable(),
  ancestrySlug: slug,
  communitySlug: slug,
  traits: z.object({
    agility: num(-9, 20),
    strength: num(-9, 20),
    finesse: num(-9, 20),
    instinct: num(-9, 20),
    presence: num(-9, 20),
    knowledge: num(-9, 20),
  }),
  markedTraits: z.array(traitSchema).max(6),
  evasion: num(0, 99),
  hp: num(1, 12),
  stress: num(1, 12),
  armorScore: num(0, 12),
  major: num(0, 999),
  severe: num(0, 999),
  proficiency: num(1, 6),
  /** Caselle segnate e Speranza sul foglio: valgono in Regia finché il personaggio non ha ancora giocato. */
  current: z.object({ hpMarked: num(0, 12), stressMarked: num(0, 12), armorMarked: num(0, 12), hope: num(0, 7) }),
  /** Slug di catalogo; `null` = senza armatura; stringa vuota = non compilata (o scritta in `armorName`). */
  armor: slug.nullable(),
  armorName: short,
  weapons: z.array(weaponSchema).max(6),
  experiences: z.array(experienceSchema).max(12),
  /** `removed`: carta uscita dal mazzo del personaggio, non conta e non si consegna. */
  cards: z.array(z.object({ slug: slug.min(1), place: z.enum(["loadout", "vault", "removed"]) })).max(40),
  multiclass: z.object({ classSlug: slug, subclassSlug: slug, domain: slug }).nullable(),
  companion: z
    .object({
      name: short,
      attack: short,
      evasion: num(0, 99),
      stress: num(1, 12),
      damage: short,
      range: short,
      experiences: z.array(experienceSchema).max(12),
    })
    .nullable(),
  gold: z.object({ handfuls: num(0, 9), bags: num(0, 9), chests: num(0, 1) }),
  /** Avanzamenti che il GM conosce: testo libero, mai ricostruiti. */
  advancements: long,
  /** Correzioni e appunti del GM. */
  notes: long,
});
export type DhManual = z.infer<typeof dhManualSchema>;

export function emptyManual(): DhManual {
  return {
    name: "", pronouns: "", description: "", background: "", bonds: "",
    level: 1, classSlug: "", subclassSlug: "", subclassTier: null, ancestrySlug: "", communitySlug: "",
    traits: { agility: null, strength: null, finesse: null, instinct: null, presence: null, knowledge: null },
    markedTraits: [],
    evasion: null, hp: null, stress: null, armorScore: null, major: null, severe: null, proficiency: null,
    current: { hpMarked: null, stressMarked: null, armorMarked: null, hope: null },
    armor: "", armorName: "", weapons: [], experiences: [], cards: [], multiclass: null, companion: null,
    gold: { handfuls: null, bags: null, chests: null },
    advancements: "", notes: "",
  };
}

/** Caselle e Speranza annotate sulla scheda: solo quelle compilate. */
export function manualStart(manual: DhManual): Partial<Record<keyof DhManual["current"], number>> {
  return Object.fromEntries(Object.entries(manual.current).filter(([, value]) => value !== null));
}

const MAX_LOADOUT = 5;
const BASE_HOPE_SLOTS = 6;

function parts(catalog: DhCatalog, manual: DhManual) {
  const klass = findEntry(catalog, "class", manual.classSlug);
  const subclass = findEntry(catalog, "subclass", manual.subclassSlug);
  const multi = manual.multiclass;
  const secondClass = multi ? findEntry(catalog, "class", multi.classSlug) : undefined;
  const secondSubclass = multi ? findEntry(catalog, "subclass", multi.subclassSlug) : undefined;
  const armor = manual.armor ? findEntry(catalog, "armor", manual.armor) : undefined;
  const ancestry = findEntry(catalog, "ancestry", manual.ancestrySlug);
  const community = findEntry(catalog, "community", manual.communitySlug);
  const validMulti =
    multi && secondClass && secondSubclass && multi.domain && secondClass.slug !== manual.classSlug ? multi : undefined;
  const spellcastTraits = Array.from(
    new Set(
      [subclass, validMulti ? secondSubclass : undefined].flatMap((s) =>
        s?.data.spellcastTrait ? [s.data.spellcastTrait] : [],
      ),
    ),
  );
  const tiers = subclass ? SUBCLASS_TIERS.slice(0, SUBCLASS_TIERS.indexOf(manual.subclassTier ?? "base") + 1) : [];
  const features = [
    ...(klass ? [klass.data.hopeFeature, ...klass.data.features] : []),
    ...tiers.flatMap((t) => subclass!.data[t]),
    ...(validMulti ? [...secondClass!.data.features, ...secondSubclass!.data.base] : []),
  ];
  return { klass, subclass, secondClass, secondSubclass, validMulti, armor, ancestry, community, spellcastTraits, features };
}

/** I valori da mostrare in scheda, PDF, elenco carte e Regia: esattamente quelli trascritti. */
export function manualView(catalog: DhCatalog, manual: DhManual): { choices: SheetChoices; derived: SheetDerived } {
  const { validMulti, spellcastTraits, features } = parts(catalog, manual);
  const tier = tierOfLevel(manual.level);
  const beastforms = features.some((f) => f.grantsBeastform)
    ? catalog.entries
        .filter((e): e is DhEntryOf<"beastform"> => e.kind === "beastform" && e.data.tier <= tier)
        .sort((a, b) => a.data.tier - b.data.tier || a.name.localeCompare(b.name, "it"))
        .map((e) => e.slug)
    : [];
  const inPlace = (place: "loadout" | "vault") => manual.cards.filter((c) => c.place === place).map((c) => c.slug);
  const pet = manual.companion;
  const { name, pronouns, description, background, bonds, classSlug, subclassSlug, ancestrySlug, communitySlug, armor } =
    manual;
  return {
    choices: { name, pronouns, description, background, bonds, classSlug, subclassSlug, ancestrySlug, communitySlug, armor },
    derived: {
      level: manual.level,
      tier,
      traits: manual.traits,
      markedTraits: manual.markedTraits,
      evasion: manual.evasion,
      hp: manual.hp,
      stress: manual.stress,
      hope: manual.current.hope,
      armorScore: manual.armorScore,
      thresholds: { major: manual.major, severe: manual.severe },
      proficiency: manual.proficiency,
      experiences: manual.experiences,
      subclassTier: manual.subclassTier,
      weapons: manual.weapons.map(({ slot: _slot, ...weapon }) => weapon),
      loadout: inPlace("loadout"),
      vault: inPlace("vault"),
      spellcastTraits,
      ...(validMulti ? { multiclass: validMulti } : {}),
      ...(pet ? { companion: { ...pet, options: [] } } : {}),
      // Un addestramento del compagno può aggiungere una casella di Speranza.
      ...(pet ? { hopeMax: BASE_HOPE_SLOTS + 1 } : {}),
      beastforms,
    },
  };
}

export type ManualCheck = {
  /** Valori impossibili: impediscono il salvataggio. */
  errors: string[];
  /** Campi non compilati. */
  missing: string[];
  /** Incoerenze col catalogo: da controllare sul foglio, non bloccano. */
  warnings: string[];
};

export function checkManual(catalog: DhCatalog, manual: DhManual): ManualCheck {
  const errors: string[] = [];
  const missing: string[] = [];
  const warnings: string[] = [];
  const warn = (message: string) => warnings.push(message);
  const lack = (label: string, absent: boolean) => absent && missing.push(label);
  const known = (kind: DhEntryKind, value: string | null | undefined, label: string) => {
    if (value && !catalog.entries.some((e) => e.kind === kind && e.slug === value))
      errors.push(`${label}: la voce scelta non è nel catalogo.`);
  };

  if (!manual.name.trim()) errors.push("Scrivi il nome del personaggio.");
  if (!manual.classSlug) errors.push("Scegli la classe.");
  known("class", manual.classSlug, "Classe");
  known("subclass", manual.subclassSlug, "Sottoclasse");
  known("ancestry", manual.ancestrySlug, "Origine");
  known("community", manual.communitySlug, "Comunità");
  known("armor", manual.armor, "Armatura");
  for (const weapon of manual.weapons) known("weapon", weapon.slug, "Arma");
  for (const card of manual.cards) known("domain_card", card.slug, "Carta dominio");
  known("class", manual.multiclass?.classSlug, "Multiclasse");
  known("subclass", manual.multiclass?.subclassSlug, "Multiclasse");
  if (manual.multiclass && manual.multiclass.classSlug === manual.classSlug)
    errors.push("Il multiclasse richiede una classe diversa dalla principale.");
  if (new Set(manual.cards.map((c) => c.slug)).size !== manual.cards.length)
    errors.push("La stessa carta dominio compare due volte.");

  const { current, major, severe, level } = manual;
  if (major !== null && severe !== null && severe < major)
    errors.push("La soglia Grave non può essere inferiore alla Maggiore.");
  const over = (marked: number | null, max: number | null, label: string) => {
    if (marked !== null && max !== null && marked > max) errors.push(`${label}: segnate più caselle del massimo.`);
  };
  over(current.hpMarked, manual.hp, "PF");
  over(current.stressMarked, manual.stress, "Stress");
  over(current.armorMarked, manual.armorScore, "Armatura");
  if (current.hope !== null && current.hope > BASE_HOPE_SLOTS + (manual.companion ? 1 : 0))
    errors.push(`Speranza: al massimo ${BASE_HOPE_SLOTS + (manual.companion ? 1 : 0)}.`);

  lack("Sottoclasse", !manual.subclassSlug);
  lack("Grado della sottoclasse", !manual.subclassTier);
  lack("Origine", !manual.ancestrySlug);
  lack("Comunità", !manual.communitySlug);
  const traits = TRAITS.filter((t) => manual.traits[t] === null);
  lack(`Tratti: ${traits.map((t) => TRAIT_LABELS[t]).join(", ")}`, traits.length > 0);
  lack("Evasione", manual.evasion === null);
  lack("PF", manual.hp === null);
  lack("Stress", manual.stress === null);
  lack("Speranza", current.hope === null);
  lack("Armatura", manual.armorScore === null);
  lack("Soglia Maggiore", major === null);
  lack("Soglia Grave", severe === null);
  lack("Competenza", manual.proficiency === null);
  lack("Armatura indossata", manual.armor === "" && !manual.armorName.trim());
  lack("Armi", manual.weapons.length === 0);
  lack("Esperienze", manual.experiences.length === 0);
  lack("Carte dominio", manual.cards.length === 0);
  lack("Oro", Object.values(manual.gold).every((v) => v === null));

  const { klass, subclass, secondClass, secondSubclass, armor, spellcastTraits, features } = parts(catalog, manual);
  const tier = tierOfLevel(level);

  if (subclass && subclass.data.classSlug !== manual.classSlug)
    warn(`${subclass.name}: la sottoclasse non è della classe scelta.`);
  if (manual.subclassTier === "specialization" && level < 5) warn("Specializzazione prima del livello 5.");
  if (manual.subclassTier === "mastery" && level < 8) warn("Maestria prima del livello 8.");

  const multi = manual.multiclass;
  if (multi) {
    if (level < 5) warn("Multiclasse prima del livello 5.");
    if (!secondClass || !secondSubclass || !multi.domain) warn("Multiclasse incompleta: indica classe, sottoclasse e dominio.");
    else {
      const own: string[] = klass?.data.domains ?? [];
      const second: string[] = secondClass.data.domains;
      if (!second.includes(multi.domain) || own.includes(multi.domain))
        warn("Multiclasse: il dominio dev'essere della seconda classe e nuovo per il personaggio.");
      if (secondSubclass.data.classSlug !== secondClass.slug)
        warn("Multiclasse: la sottoclasse non è della seconda classe.");
    }
  }

  const access = new Map<string, number>((klass?.data.domains ?? []).map((d) => [d as string, level]));
  if (multi?.domain && !access.has(multi.domain)) access.set(multi.domain, Math.ceil(level / 2));
  const counted: string[] = [];
  for (const { slug: cardSlug, place } of manual.cards) {
    const card = findEntry(catalog, "domain_card", cardSlug);
    if (!card || place === "removed") continue;
    const max = access.get(card.data.domain);
    if (klass && max === undefined) warn(`${card.name}: il dominio non appartiene alla classe.`);
    else if (card.data.level > (max ?? level)) warn(`${card.name}: livello troppo alto per il personaggio.`);
    if (card.data.alwaysVault && place === "loadout") warn(`${card.name}: la carta resta sempre in riserva.`);
    if (card.data.alwaysLoadout && place === "vault") warn(`${card.name}: la carta resta sempre in dotazione.`);
    if (place === "loadout" && !card.data.alwaysLoadout) counted.push(cardSlug);
  }
  if (counted.length > MAX_LOADOUT) warn(`Carte in dotazione: ${counted.length}, la dotazione ne ha al massimo ${MAX_LOADOUT}.`);

  if (klass) {
    if (manual.hp !== null && manual.hp < klass.data.hp) warn(`PF inferiori a quelli di partenza della classe (${klass.data.hp}).`);
    if (manual.stress !== null && manual.stress < klass.data.stress)
      warn(`Stress inferiore a quello di partenza della classe (${klass.data.stress}).`);
  }

  const weapons = manual.weapons.flatMap((w) => {
    const entry = w.slug ? findEntry(catalog, "weapon", w.slug) : undefined;
    return entry ? [{ ...entry, slot: w.slot }] : [];
  });
  if (klass) {
    // Evasione minima: quella di classe più le penalità di armatura e armi.
    const penalty = [...features, armor?.data.feature, ...weapons.map((w) => w.data.feature)]
      .flatMap((f) => f?.modifiers ?? [])
      .reduce((sum, m) => (m.target === "evasion" && typeof m.value === "number" && m.value < 0 ? sum + m.value : sum), 0);
    if (manual.evasion !== null && manual.evasion < klass.data.evasion + penalty)
      warn(`Evasione inferiore a quella attesa per la classe (${klass.data.evasion + penalty}).`);
  }
  if (armor) {
    if (armor.data.tier > tier) warn(`${armor.name}: armatura di rango superiore a quello del personaggio.`);
    if (manual.armorScore !== null && manual.armorScore < armor.data.score)
      warn(`Armatura inferiore al punteggio di ${armor.name} (${armor.data.score}).`);
    if (major !== null && major < armor.data.major + level)
      warn(`Soglia Maggiore inferiore a quella di ${armor.name} al livello ${level} (${armor.data.major + level}).`);
    if (severe !== null && severe < armor.data.severe + level)
      warn(`Soglia Grave inferiore a quella di ${armor.name} al livello ${level} (${armor.data.severe + level}).`);
  }
  if (manual.proficiency !== null && manual.proficiency < tier)
    warn(`Competenza inferiore a quella del rango ${tier}.`);

  const ignoresBurden = klass?.data.ignoresBurden || (multi && secondClass?.data.ignoresBurden);
  const hasSecondary = manual.weapons.some((w) => w.slot === "secondary");
  for (const weapon of weapons) {
    if (weapon.data.tier > tier) warn(`${weapon.name}: arma di rango superiore a quello del personaggio.`);
    if (weapon.data.slot !== weapon.slot) warn(`${weapon.name}: non va in quella posizione.`);
    if ((weapon.data.damageType === "magic" || weapon.data.trait === "spellcast") && !spellcastTraits.length)
      warn(`${weapon.name}: le armi magiche richiedono un tratto da Incantatore.`);
    if (weapon.slot === "primary" && weapon.data.burden === 2 && hasSecondary && !ignoresBurden)
      warn(`${weapon.name}: un'arma a due mani esclude l'arma secondaria.`);
  }

  if (manual.experiences.length === 1) warn("Le Esperienze iniziali sono due: ne è trascritta una sola.");
  if (manual.experiences.some((e) => !e.name.trim())) warn("Un'Esperienza non ha il nome.");

  const grants = features.some((f) => f.grantsCompanion);
  if (manual.companion && !grants) warn("Il compagno non è previsto dalle sottoclassi indicate.");
  if (!manual.companion && grants) warn("La sottoclasse prevede un compagno, non trascritto.");

  return { errors, missing, warnings };
}

export type ManualChange = { label: string; before: string; after: string };

const EMPTY = "non compilato";

/** Tutti i campi in forma leggibile, per il confronto prima/dopo. */
function describe(catalog: DhCatalog, manual: DhManual): [string, string][] {
  const nameOf = (kind: DhEntryKind, value: string | null | undefined) =>
    value ? (catalog.entries.find((e) => e.kind === kind && e.slug === value)?.name ?? value) : "";
  const value = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? EMPTY : String(v));
  const experience = (e: { name: string; bonus: number | null }) =>
    `${e.name} ${e.bonus === null ? "(bonus mancante)" : e.bonus >= 0 ? `+${e.bonus}` : e.bonus}`;
  const multi = manual.multiclass;
  const pet = manual.companion;
  return [
    ["Nome", value(manual.name)],
    ["Pronomi", value(manual.pronouns)],
    ["Livello", value(manual.level)],
    ["Classe", value(nameOf("class", manual.classSlug))],
    ["Sottoclasse", value(nameOf("subclass", manual.subclassSlug))],
    ["Grado della sottoclasse", value(manual.subclassTier && { base: "Base", specialization: "Specializzazione", mastery: "Maestria" }[manual.subclassTier])],
    ["Multiclasse", value(multi && [nameOf("class", multi.classSlug), nameOf("subclass", multi.subclassSlug), multi.domain].filter(Boolean).join(", "))],
    ["Origine", value(nameOf("ancestry", manual.ancestrySlug))],
    ["Comunità", value(nameOf("community", manual.communitySlug))],
    ...TRAITS.map((t): [string, string] => [TRAIT_LABELS[t], value(manual.traits[t])]),
    ["Tratti segnati", value(TRAITS.filter((t) => manual.markedTraits.includes(t)).map((t) => TRAIT_LABELS[t]).join(", "))],
    ["Evasione", value(manual.evasion)],
    ["PF", value(manual.hp)],
    ["Stress", value(manual.stress)],
    ["Armatura", value(manual.armorScore)],
    ["Soglia Maggiore", value(manual.major)],
    ["Soglia Grave", value(manual.severe)],
    ["Competenza", value(manual.proficiency)],
    ["PF segnati", value(manual.current.hpMarked)],
    ["Stress segnati", value(manual.current.stressMarked)],
    ["Armatura segnata", value(manual.current.armorMarked)],
    ["Speranza", value(manual.current.hope)],
    ["Armatura indossata", value(manual.armor === null ? "Senza armatura" : nameOf("armor", manual.armor) || manual.armorName)],
    ["Armi", value(manual.weapons.map((w) =>
      [w.name, w.slot === "primary" ? "primaria" : "secondaria", w.trait && TRAIT_LABELS[w.trait], w.range, w.damage, w.burden && `${w.burden} mani`]
        .filter(Boolean).join(", ")).join("; "))],
    ["Esperienze", value(manual.experiences.map(experience).join("; "))],
    ["Carte dominio", value(manual.cards.map((c) => `${nameOf("domain_card", c.slug)} (${c.place === "vault" ? "riserva" : c.place === "removed" ? "rimossa" : "dotazione"})`).join("; "))],
    ["Compagno", value(pet && [pet.name, pet.attack, `Evasione ${value(pet.evasion)}`, `Stress ${value(pet.stress)}`, pet.damage, pet.range, ...pet.experiences.map(experience)].filter(Boolean).join(", "))],
    ["Oro: manciate", value(manual.gold.handfuls)],
    ["Oro: borse", value(manual.gold.bags)],
    ["Oro: forzieri", value(manual.gold.chests)],
    ["Avanzamenti noti", value(manual.advancements)],
    ["Appunti del GM", value(manual.notes)],
    ["Descrizione", value(manual.description)],
    ["Background", value(manual.background)],
    ["Legami", value(manual.bonds)],
  ];
}

export function diffManual(catalog: DhCatalog, before: DhManual, after: DhManual): ManualChange[] {
  const old = describe(catalog, before);
  return describe(catalog, after).flatMap(([label, value], i) =>
    value === old[i][1] ? [] : [{ label, before: old[i][1], after: value }],
  );
}
