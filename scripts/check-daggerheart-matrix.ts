/**
 * Controllo a matrice del motore Daggerheart sul catalogo locale (escluso da Git).
 *
 * Uso: npx tsx scripts/check-daggerheart-matrix.ts [cartella] [--no-pdf]
 *
 * Per ogni classe, sottoclasse e livello 1–10 compone da sé scelte legali (anche multiclasse dal 5°, compagno,
 * forme), verifica che `derive()` non segnali problemi e che i valori siano plausibili, prova ogni carta, arma e
 * armatura, controlla gli effetti descritti dai dati e alcuni casi da rifiutare. Non contiene testi di gioco.
 */
import { readCatalogDir } from "./import-daggerheart-catalog";
import { usedEntries } from "../src/lib/daggerheart/access";
import { findEntry, TRAITS, type DhCatalog, type DhEntry, type DhEntryKind, type DhEntryOf } from "../src/lib/daggerheart/catalog";
import {
  ADVANCEMENT_COST,
  ADVANCEMENT_LIMITS,
  dhChoicesSchema,
  EXPERIENCE_LEVELS,
  MAX_LEVEL,
  tierOfLevel,
  type Advancement,
  type AdvancementType,
  type BoxTier,
  type DhChoices,
  type LevelUp,
} from "../src/lib/daggerheart/choices";
import { bonusCardSlots, cardAccess, companionSince, companionSlots, derive, type Derived } from "../src/lib/daggerheart/derive";
import { cardDemand } from "../src/lib/daggerheart/cards";
import { renderDaggerheartSheet } from "../src/lib/pdf/daggerheart-sheet";

type Card = DhEntryOf<"domain_card">;

const PRIORITIES: Record<string, AdvancementType[]> = {
  sottoclasse: ["subclass", "proficiency", "traits", "hp", "stress", "experiences", "card", "evasion"],
  risorse: ["hp", "stress", "evasion", "card", "experiences", "traits", "subclass", "proficiency"],
  carte: ["card", "experiences", "proficiency", "evasion", "traits", "subclass", "hp", "stress"],
  multiclasse: ["multiclass", "subclass", "traits", "hp", "card", "stress", "experiences", "evasion", "proficiency"],
};
const CARD_BOX_MAX: Record<BoxTier, number> = { 2: 4, 3: 7, 4: MAX_LEVEL };

type Plan = {
  classSlug: string;
  subclassSlug: string;
  level: number;
  strategy: keyof typeof PRIORITIES;
  seed: number;
  multi?: { classSlug: string; domain: string; subclassSlug: string };
  /** Livello di cella in cui prendere il multiclasse (predefinito: il primo possibile). */
  multiAt?: number;
  swap?: boolean;
  wanted?: string;
  preferDomain?: string;
  weapon?: string;
  armor?: string | null;
};

let catalog: DhCatalog;
const all = <K extends DhEntryKind>(kind: K) => catalog.entries.filter((e): e is DhEntryOf<K> => e.kind === kind);
const pickAt = <T>(list: T[], index: number): T => list[index % list.length];

function build(plan: Plan): DhChoices {
  const klass = findEntry(catalog, "class", plan.classSlug)!;
  const { seed } = plan;
  const ancestry = pickAt(all("ancestry"), seed);
  const choices: DhChoices = {
    level: 1,
    classSlug: plan.classSlug,
    subclassSlug: plan.subclassSlug,
    ancestrySlug: ancestry.slug,
    communitySlug: pickAt(all("community"), seed).slug,
    name: `Prova ${seed}`,
    pronouns: "",
    description: "",
    background: "",
    bonds: "",
    traits: { ...klass.data.suggestedTraits },
    primaryWeapon: "",
    secondaryWeapon: null,
    armor: null,
    experiences: ["Prima", "Seconda"],
    cards: ["", ""],
    levelUps: [],
    vault: [],
    cardOptions: {},
    cardExperiences: {},
  };
  if (ancestry.data.features.some((f) => f.experienceBonus)) choices.bonusExperience = (seed % 2) as 0 | 1;

  const owned: string[] = [];
  const take = (level: number, maxLevel: number, ceiling = MAX_LEVEL): string => {
    const access = cardAccess(catalog, choices, level);
    const candidates = all("domain_card").filter((c) => {
      const a = access.find((x) => x.domain === c.data.domain);
      return a && !owned.includes(c.slug) && c.data.level <= Math.min(maxLevel, a.maxLevel, ceiling);
    });
    const score = (c: Card) => (c.slug === plan.wanted ? 1000 : 0) + (c.data.domain === plan.preferDomain ? 100 : 0);
    const best = Math.max(...candidates.map(score));
    const pool = candidates.filter((c) => score(c) === best).sort((a, b) => b.data.level - a.data.level);
    const card = pool[(seed + owned.length) % Math.min(pool.length, 6)];
    if (!card) throw new Error(`Nessuna carta disponibile al livello ${level}`);
    owned.push(card.slug);
    const { permanentChoice, experienceBoost } = card.data;
    if (permanentChoice)
      choices.cardOptions![card.slug] = permanentChoice.options.slice(0, permanentChoice.pick).map((o) => o.id);
    if (experienceBoost)
      choices.cardExperiences![card.slug] = Array.from({ length: pickAt(experienceBoost, seed).count }, (_, i) => i);
    return card.slug;
  };
  const bonusCards: string[] = [];
  const takeBonus = () =>
    bonusCardSlots(catalog, choices).forEach((slot, i) => {
      if (!bonusCards[i] && slot.level <= choices.level) bonusCards[i] = take(slot.level, slot.level);
      choices.bonusCards = bonusCards;
    });

  choices.cards = [take(1, 1), take(1, 1)];
  takeBonus();

  const used: Record<string, number> = {};
  const boxes = { subclass: new Set<BoxTier>(), multiclass: new Set<BoxTier>() };
  let marked = new Set<string>();
  let experiences = 2;

  for (let level = 2; level <= plan.level; level++) {
    if (level === 5 || level === 8) marked = new Set();
    choices.level = level;
    const tier = tierOfLevel(level) as BoxTier;
    const up: LevelUp = { level, fromTier: tier, advancements: [], newCard: "" };
    if (EXPERIENCE_LEVELS.includes(level)) up.newExperience = `Nuova ${++experiences}`;
    choices.levelUps.push(up);

    let cost = 0;
    const skipped = new Set<AdvancementType>();
    while (cost < 2) {
      let done = false;
      for (const type of PRIORITIES[plan.strategy]) {
        if (skipped.has(type) || ADVANCEMENT_COST[type] > 2 - cost) continue;
        if (type === "multiclass" && (!plan.multi || boxes.multiclass.size || level < (plan.multiAt ?? 5))) continue;
        const free = ([tier, 3, 2] as BoxTier[]).find(
          (t) =>
            t <= tier &&
            (used[`${t}:${type}`] ?? 0) < ADVANCEMENT_LIMITS[t][type] &&
            !(type === "multiclass" && boxes.subclass.has(t)) &&
            !(type === "subclass" && boxes.multiclass.has(t)),
        );
        if (!free) continue;
        const unmarked = TRAITS.filter((t) => !marked.has(t));
        let advancement: Advancement;
        if (type === "traits") {
          if (unmarked.length < 2) continue;
          const a = pickAt(unmarked, seed + level);
          const b = pickAt(unmarked.filter((t) => t !== a), seed);
          marked.add(a).add(b);
          advancement = { type, traits: [a, b], fromTier: free };
        } else if (type === "experiences") {
          advancement = { type, indexes: [0, experiences - 1], fromTier: free };
        } else if (type === "card") {
          advancement = { type, slug: take(level, Math.min(level, CARD_BOX_MAX[free])), fromTier: free };
        } else if (type === "multiclass") {
          advancement = { type, ...plan.multi!, fromTier: free };
          boxes.multiclass.add(free);
        } else {
          if (type === "subclass") boxes.subclass.add(free);
          advancement = { type, fromTier: free };
        }
        used[`${free}:${type}`] = (used[`${free}:${type}`] ?? 0) + 1;
        cost += ADVANCEMENT_COST[type];
        up.advancements.push(advancement);
        // Una sola volta per livello, così le scelte restano varie.
        skipped.add(type);
        done = true;
        break;
      }
      if (!done) throw new Error(`Nessun avanzamento disponibile al livello ${level}`);
    }

    takeBonus();
    up.newCard = take(level, level);

    if (plan.swap && level === 6) {
      const out = owned.find((slug) => slug !== plan.wanted && slug !== up.newCard)!;
      const outLevel = findEntry(catalog, "domain_card", out)!.data.level;
      up.swap = { out, in: take(level, level, outLevel) };
      owned.splice(owned.indexOf(out), 1);
    }
  }
  choices.level = plan.level;

  // Equipaggiamento: si ruota fra tutto ciò che il personaggio può usare.
  const tier = tierOfLevel(plan.level);
  const { derived } = derive(catalog, choices);
  const spellcaster = !!derived?.spellcastTraits?.length;
  const usable = all("weapon").filter(
    (w) => w.data.tier <= tier && (spellcaster || (w.data.damageType === "physical" && w.data.trait !== "spellcast")),
  );
  const primaries = usable.filter((w) => w.data.slot === "primary");
  const primary = usable.find((w) => w.slug === plan.weapon && w.data.slot === "primary") ?? pickAt(primaries, seed * 7);
  choices.primaryWeapon = primary.slug;
  const second = derived?.multiclass && findEntry(catalog, "class", derived.multiclass.classSlug);
  const free = primary.data.burden === 1 || klass.data.ignoresBurden || (second && second.data.ignoresBurden);
  const secondaries = usable.filter((w) => w.data.slot === "secondary");
  if (usable.some((w) => w.slug === plan.weapon && w.data.slot === "secondary")) {
    choices.secondaryWeapon = plan.weapon!;
    if (!free) choices.primaryWeapon = primaries.find((w) => w.data.burden === 1)!.slug;
  } else if (free) choices.secondaryWeapon = pickAt([null, ...secondaries.map((w) => w.slug)], seed * 3);
  const armors = all("armor").filter((a) => a.data.tier <= tier).map((a) => a.slug);
  choices.armor = plan.armor !== undefined ? plan.armor : pickAt([null, ...armors], seed * 5);

  if (companionSince(catalog, choices) !== undefined) {
    const companion = all("companion")[0];
    const since = companionSince(catalog, choices)!;
    const count: Record<string, number> = {};
    choices.companion = {
      name: "Compagno di prova",
      attack: "",
      experiences: ["Uno", "Due"],
      newExperiences: EXPERIENCE_LEVELS.filter((l) => l > since && l <= plan.level).map((l) => `Livello ${l}`),
      picks: companionSlots(catalog, choices).map((level, i) => {
        const options = companion.data.options.filter((o) => (count[o.id] ?? 0) < o.max);
        const option = pickAt(options, seed + i);
        count[option.id] = (count[option.id] ?? 0) + 1;
        return { level, option: option.id, experience: i % 2, attack: (seed + i) % 2 ? "range" : "die" };
      }),
    };
  }

  // Oltre le cinque carte si va in riserva, tenendo in dotazione quelle che si vogliono provare.
  const keep = (slug: string) => {
    const card = findEntry(catalog, "domain_card", slug)!;
    return slug === plan.wanted ? 2 : card.data.domain === plan.preferDomain ? 1 : 0;
  };
  const counted = owned.filter((slug) => {
    const { alwaysVault, alwaysLoadout } = findEntry(catalog, "domain_card", slug)!.data;
    return !alwaysVault && !alwaysLoadout;
  });
  choices.vault = counted.sort((a, b) => keep(b) - keep(a)).slice(5);
  return choices;
}

const failures: string[] = [];
const fail = (where: string, message: string) => failures.push(`${where}: ${message}`);
const covered = new Set<string>();
let builds = 0;

/** Valori plausibili, coerenti con livello e scelte. */
function sane(where: string, choices: DhChoices, derived: Derived) {
  const check = (ok: boolean, what: string) => ok || fail(where, what);
  const tier = tierOfLevel(choices.level);
  const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  check(derived.level === choices.level && derived.tier === tier, "livello o rango");
  for (const t of TRAITS) check(within(derived.traits[t], -3, 9), `tratto ${t} = ${derived.traits[t]}`);
  check(within(derived.evasion, 1, 30), `evasione ${derived.evasion}`);
  check(within(derived.hp, 1, 12), `punti ferita ${derived.hp}`);
  check(within(derived.stress, 1, 12), `stress ${derived.stress}`);
  check(within(derived.armorScore, 0, 12), `punteggio armatura ${derived.armorScore}`);
  check(within(derived.thresholds.major, 1, 60), `soglia maggiore ${derived.thresholds.major}`);
  check(within(derived.thresholds.severe, derived.thresholds.major + 1, 90), `soglia grave ${derived.thresholds.severe}`);
  check(within(derived.proficiency, tier, 6), `competenza ${derived.proficiency}`);
  check(derived.experiences.length === 2 + EXPERIENCE_LEVELS.filter((l) => l <= choices.level).length, "numero di Esperienze");
  check(derived.experiences.every((e) => e.name && within(e.bonus, 2, 12)), "bonus delle Esperienze");
  check(derived.weapons.length === (choices.secondaryWeapon ? 2 : 1), "numero di armi");
  for (const w of derived.weapons) check(new RegExp(`^${derived.proficiency}d\\d+([+-]\\d+)?$`).test(w.damage), `danni ${w.damage}`);
  const counted = derived.loadout.filter((s) => !findEntry(catalog, "domain_card", s)?.data.alwaysLoadout);
  check(counted.length <= 5, "dotazione oltre il limite");
  const cards = [...derived.loadout, ...derived.vault];
  check(new Set(cards).size === cards.length, "carte ripetute");
  const extra = choices.levelUps.flatMap((u) => u.advancements).filter((a) => a.type === "card").length;
  check(cards.length === 1 + choices.level + extra + bonusCardSlots(catalog, choices).length, `numero di carte ${cards.length}`);
  if (derived.companion) {
    check(derived.companion.damage.startsWith(`${derived.proficiency}d`), "danni del compagno");
    check(within(derived.companion.evasion, 1, 30) && within(derived.companion.stress, 1, 12), "valori del compagno");
  }
  check((derived.beastforms ?? []).every((s) => findEntry(catalog, "beastform", s)!.data.tier <= tier), "forme oltre il rango");
}

let renderPdf = true;

async function run(where: string, choices: DhChoices): Promise<Derived | null> {
  builds++;
  if (!dhChoicesSchema.safeParse(choices).success) fail(where, "le scelte non rispettano lo schema");
  const { derived, issues } = derive(catalog, choices);
  if (!derived || issues.length) {
    fail(where, `problemi: ${issues.map((i) => `${i.code}${i.level ? `@${i.level}` : ""}`).join(", ") || "nessun risultato"}`);
    return null;
  }
  sane(where, choices, derived);
  const entries = usedEntries(catalog, choices, derived);
  if (!entries) fail(where, "voci di catalogo mancanti per la scheda");
  else if (renderPdf) {
    try {
      await renderDaggerheartSheet({ choices, derived, entries });
    } catch (error) {
      fail(where, `PDF: ${(error as Error).message}`);
    }
  }
  cardDemand([{ characterName: choices.name, choices, derived }], catalog);
  for (const e of (entries ?? []) as DhEntry[]) covered.add(`${e.kind}/${e.slug}`);
  return derived;
}

async function attempt(where: string, plan: Plan): Promise<{ choices: DhChoices; derived: Derived } | null> {
  try {
    const choices = build(plan);
    const derived = await run(where, choices);
    return derived ? { choices, derived } : null;
  } catch (error) {
    fail(where, `composizione fallita: ${(error as Error).message}`);
    return null;
  }
}

/** Ogni effetto descritto dai dati di una carta: confronto fra carta attiva e carta spenta o assente. */
async function checkEffects(card: Card, classSlug: string, subclassSlug: string, seed: number) {
  const { data, slug } = card;
  const where = `effetto ${slug}`;
  const plan: Plan = {
    classSlug, subclassSlug, level: MAX_LEVEL, strategy: "risorse", seed, wanted: slug, preferDomain: data.domain, armor: null,
  };
  const armor = all("armor").find((a) => !a.data.feature)!.slug;
  for (const worn of [null, armor]) {
    const made = await attempt(where, { ...plan, armor: worn });
    if (!made) return;
    const { choices, derived } = made;
    if (![...derived.loadout, ...derived.vault].includes(slug)) return fail(where, "carta non presa");
    if (data.alwaysLoadout) {
      if (!derive(catalog, { ...choices, vault: [...choices.vault, slug] }).derived?.loadout.includes(slug)) fail(where, "finita in riserva");
    }
    if (data.experienceBoost) {
      const without = derive(catalog, { ...choices, cardExperiences: {} });
      if (!without.issues.some((i) => i.code === "card_experiences")) fail(where, "scelta mancante non segnalata");
      for (const v of data.experienceBoost) {
        const got = derive(catalog, { ...choices, cardExperiences: { [slug]: Array.from({ length: v.count }, (_, i) => i) } }).derived!;
        const gain = got.experiences.reduce((s, e, i) => s + e.bonus - without.derived!.experiences[i].bonus, 0);
        if (gain !== v.count * v.bonus) fail(where, `bonus Esperienze ${gain}`);
      }
    }
    if (!data.modifiers && !data.unarmored) continue;
    if (!derived.loadout.includes(slug)) return fail(where, "carta non in dotazione");
    const off = derive(catalog, { ...choices, vault: [...choices.vault, slug] }).derived!;
    if (data.unarmored && worn === null) {
      const row = data.unarmored.thresholds[derived.tier - 1];
      if (derived.thresholds.major - off.thresholds.major !== row.major) fail(where, "soglie senza armatura");
      if (derived.armorScore < Math.min(12, data.unarmored.score + derived.traits[data.unarmored.trait])) fail(where, "punteggio senza armatura");
    }
    if (data.unarmored && worn !== null && derived.thresholds.major !== off.thresholds.major) fail(where, "attiva anche con armatura");
    for (const m of data.modifiers ?? []) {
      const applies = !m.when || m.when === (worn === null ? "unarmored" : "armored");
      const amount = (v: typeof m.value) => {
        if (typeof v === "number") return v;
        if (v === "level") return derived.level;
        if (v === "proficiency") return derived.proficiency;
        const [kind, t] = v.split(":") as ["trait" | "half", (typeof TRAITS)[number]];
        return Math.max(0, kind === "half" ? Math.ceil(derived.traits[t] / 2) : derived.traits[t]);
      };
      const want = applies ? Math.max(amount(m.value), m.or === undefined ? -Infinity : amount(m.or)) : 0;
      const flat = (d: string) => Number(/([+-]\d+)$/.exec(d)?.[1] ?? 0);
      let got: number | undefined;
      if (m.target === "evasion") got = derived.evasion - off.evasion;
      else if (m.target === "severeThreshold") got = derived.thresholds.severe - off.thresholds.severe;
      else if (m.target === "thresholds") got = derived.thresholds.major - off.thresholds.major;
      // Ai tetti di scheda il guadagno può risultare tagliato.
      else if (m.target === "armorScore") got = derived.armorScore === 12 ? want : derived.armorScore - off.armorScore;
      else if (m.target === "hp") got = derived.hp === 12 ? want : derived.hp - off.hp;
      else if (m.target === "stress") got = derived.stress === 12 ? want : derived.stress - off.stress;
      else if (m.target.startsWith("trait:")) {
        const t = m.target.slice(6) as (typeof TRAITS)[number];
        got = derived.traits[t] - off.traits[t];
      } else if (m.target === "weaponDamage") {
        for (const [i, w] of derived.weapons.entries()) {
          const expected = m.range && m.range !== w.range ? 0 : want;
          if (flat(w.damage) - flat(off.weapons[i].damage) !== expected) fail(where, `danni di ${w.slug}: ${w.damage}`);
        }
      }
      if (got !== undefined && got !== want) fail(where, `${m.target}: atteso ${want}, trovato ${got}`);
    }
  }
}

/** Armi con bonus ai danni proprio: valore atteso sulla sola arma. */
async function checkWeapon(weapon: DhEntryOf<"weapon">, classSlug: string, subclassSlug: string, seed: number) {
  const where = `arma ${weapon.slug}`;
  const level = weapon.data.tier === 1 ? 1 : weapon.data.tier === 2 ? 2 : weapon.data.tier === 3 ? 5 : 8;
  const made = await attempt(where, { classSlug, subclassSlug, level, strategy: "risorse", seed, weapon: weapon.slug });
  if (!made) return;
  const got = made.derived.weapons.find((w) => w.slug === weapon.slug);
  if (!got) return fail(where, "arma non equipaggiata");
  if (!weapon.data.feature?.modifiers?.some((m) => m.target === "weaponDamage")) return;
  const plain: DhCatalog = {
    ...catalog,
    entries: catalog.entries.map((e) =>
      e.kind === "weapon" && e.slug === weapon.slug ? { ...e, data: { ...e.data, feature: undefined } } : e,
    ),
  };
  if (derive(plain, made.choices).derived!.weapons.find((w) => w.slug === weapon.slug)!.damage === got.damage) {
    const { traits } = made.derived;
    const zero = weapon.data.feature.modifiers.every((m) => typeof m.value === "string" && m.value.startsWith("trait:") && traits[m.value.slice(6) as (typeof TRAITS)[number]] <= 0);
    if (!zero) fail(where, `bonus ai danni non calcolato: ${got.damage}`);
  }
}

/** Scelte che il motore deve rifiutare. */
async function negatives(classSlug: string, subclassSlug: string, seed: number) {
  const made = await attempt("negativi: base", { classSlug, subclassSlug, level: 4, strategy: "risorse", seed, armor: null });
  if (!made) return;
  const { choices } = made;
  const expect = (label: string, patch: Partial<DhChoices>, code: string) => {
    const { issues } = derive(catalog, { ...choices, ...patch });
    if (!issues.some((i) => i.code === code)) fail(`negativo ${classSlug} ${label}`, `atteso ${code}`);
  };
  const domains: string[] = findEntry(catalog, "class", classSlug)!.data.domains;
  const high = all("domain_card").find((c) => c.data.domain === domains[0] && c.data.level === 10)!;
  const foreign = all("domain_card").find((c) => !domains.includes(c.data.domain) && c.data.level === 1)!;
  const lv = (up: Partial<LevelUp>) => choices.levelUps.map((u) => (u.level === 4 ? { ...u, ...up } : u));
  expect("livello 0", { level: 0 }, "level_unsupported");
  expect("livello 11", { level: 11 }, "level_unsupported");
  expect("carta sopra il livello", { levelUps: lv({ newCard: high.slug }) }, "card_level");
  expect("carta iniziale sopra il livello", { cards: [high.slug, choices.cards[1]] }, "card_level");
  expect("dominio estraneo", { cards: [foreign.slug, choices.cards[1]] }, "card_domain");
  expect("armatura sopra il rango", { armor: all("armor").find((a) => a.data.tier === 4)!.slug }, "armor_tier");
  expect("armatura non scelta", { armor: "" }, "armor_missing");
  expect("arma sopra il rango", { primaryWeapon: all("weapon").find((w) => w.data.tier === 4 && w.data.slot === "primary")!.slug }, "weapon_tier");
  expect("livello non compilato", { levelUps: choices.levelUps.slice(0, 1) }, "levelup_missing");
  const other = all("class").find((c) => c.slug !== classSlug && !c.data.domains.some((d) => domains.includes(d)))!;
  expect(
    "multiclasse prima del 5°",
    { levelUps: lv({ advancements: [{ type: "multiclass", classSlug: other.slug, domain: other.data.domains[0], subclassSlug: all("subclass").find((s) => s.data.classSlug === other.slug)!.slug }] }) },
    "advancement_unavailable",
  );
}

async function main() {
  const args = process.argv.slice(2);
  renderPdf = !args.includes("--no-pdf");
  const entries = await readCatalogDir(args.find((a) => !a.startsWith("--")) ?? "daggerheart-data");
  catalog = { version: "matrice", entries };

  const classes = all("class").sort((a, b) => a.slug.localeCompare(b.slug));
  const subclassesOf = (slug: string) => all("subclass").filter((s) => s.data.classSlug === slug);
  if (classes.length !== 9) fail("catalogo", `classi: ${classes.length}`);
  const rows: string[] = [];
  let seed = 0;

  for (const klass of classes) {
    const subclasses = subclassesOf(klass.slug);
    if (subclasses.length !== 2) fail(klass.slug, `sottoclassi: ${subclasses.length}`);
    for (const subclass of subclasses) {
      const before = { builds, failures: failures.length };
      const base = { classSlug: klass.slug, subclassSlug: subclass.slug };
      for (let level = 1; level <= MAX_LEVEL; level++) {
        for (const strategy of ["sottoclasse", "risorse", "carte"] as const) {
          seed++;
          await attempt(`${subclass.slug} L${level} ${strategy}`, { ...base, level, strategy, seed, swap: strategy === "carte" });
        }
      }
      // Multiclasse: ogni altra classe e ogni dominio nuovo, al 5° e all'8° come primo livello utile.
      for (const second of classes.filter((c) => c.slug !== klass.slug)) {
        const domains = second.data.domains.filter((d) => !(klass.data.domains as string[]).includes(d));
        for (const domain of domains) {
          for (let level = 5; level <= MAX_LEVEL; level++) {
            seed++;
            const made = await attempt(`${subclass.slug} L${level} +${second.slug}/${domain}`, {
              ...base, level, strategy: "multiclasse", seed, multiAt: level >= 8 && seed % 2 ? 8 : 5,
              multi: { classSlug: second.slug, domain, subclassSlug: pickAt(subclassesOf(second.slug), seed).slug },
            });
            if (made && !made.derived.multiclass) fail(`${subclass.slug} L${level} +${second.slug}`, "multiclasse assente");
          }
        }
      }
      rows.push(`${klass.slug.padEnd(12)} ${subclass.slug.padEnd(32)} ${String(builds - before.builds).padStart(4)} prove, ${failures.length - before.failures} errori`);
    }
    seed++;
    await negatives(klass.slug, subclasses[0].slug, seed);
  }

  // Ogni carta, al suo livello, per la prima classe che ha il dominio.
  for (const card of all("domain_card")) {
    const klass = classes.find((c) => (c.data.domains as string[]).includes(card.data.domain));
    if (!klass) {
      fail(card.slug, "dominio senza classe");
      continue;
    }
    seed++;
    const subclassSlug = pickAt(subclassesOf(klass.slug), seed).slug;
    await attempt(`carta ${card.slug}`, {
      classSlug: klass.slug, subclassSlug, level: card.data.level, strategy: "risorse", seed, wanted: card.slug,
    });
    const { modifiers, unarmored, experienceBoost, alwaysLoadout } = card.data;
    if (modifiers || unarmored || experienceBoost || alwaysLoadout) await checkEffects(card, klass.slug, subclassSlug, seed);
  }
  // Ogni arma, con una sottoclasse da Incantatore così vale anche per quelle magiche.
  const caster = all("subclass").find((s) => s.data.spellcastTrait)!;
  for (const weapon of all("weapon")) await checkWeapon(weapon, caster.data.classSlug, caster.slug, ++seed);
  for (const armor of all("armor")) {
    const level = [1, 2, 5, 8][armor.data.tier - 1];
    await attempt(`armatura ${armor.slug}`, { classSlug: caster.data.classSlug, subclassSlug: caster.slug, level, strategy: "risorse", seed: ++seed, armor: armor.slug });
  }

  console.log(rows.join("\n"));
  console.log(`\nProve: ${builds} · errori: ${failures.length}${renderPdf ? " · PDF generato per ogni prova riuscita" : ""}`);
  const kinds: DhEntryKind[] = ["class", "subclass", "ancestry", "community", "domain_card", "weapon", "armor", "beastform", "companion"];
  for (const kind of kinds) {
    const missing = all(kind).filter((e) => !covered.has(`${kind}/${e.slug}`));
    console.log(`Copertura ${kind}: ${all(kind).length - missing.length}/${all(kind).length}${missing.length ? ` (mancano: ${missing.map((e) => e.slug).join(", ")})` : ""}`);
    if (missing.length) fail("copertura", kind);
  }
  if (failures.length) {
    console.log(`\n${failures.slice(0, 60).join("\n")}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
