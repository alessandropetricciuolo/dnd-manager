import { findEntry, TRAITS, type DhCatalog, type DhEntryOf, type Feature, type Modifier, type Trait } from "./catalog";
import { ADVANCEMENT_COST, ADVANCEMENT_LIMITS, MAX_LEVEL, type DhChoices } from "./choices";

export type Issue = { code: string; message: string; level?: number };

export type Derived = {
  level: number;
  tier: 1 | 2 | 3;
  traits: Record<Trait, number>;
  markedTraits: Trait[];
  evasion: number;
  hp: number;
  stress: number;
  hope: 2;
  armorScore: number;
  thresholds: { major: number; severe: number };
  proficiency: number;
  experiences: { name: string; bonus: number }[];
  subclassTier: "base" | "specialization" | "mastery";
  weapons: { slug: string; name: string; trait: Trait; range: string; damage: string; burden: 1 | 2 }[];
  loadout: string[];
  vault: string[];
};

const INITIAL_TRAITS = [-1, 0, 0, 1, 1, 2].join();
const MAX_LOADOUT = 5;
const MAX_ARMOR_SCORE = 12;
/** Livello massimo della carta presa con l'avanzamento, secondo il rango della casella. */
const CARD_BOX_MAX_LEVEL = { 2: 4, 3: 7 } as const;

const tierOf = (level: number): 1 | 2 | 3 => (level >= 5 ? 3 : level >= 2 ? 2 : 1);

/** Carte possedute (dotazione e riserva) e avanzamenti, ripercorrendo i livelli in ordine. */
function progress(catalog: DhCatalog, choices: DhChoices, add: (code: string, message: string, level?: number) => void) {
  const klass = findEntry(catalog, "class", choices.classSlug);
  const cards: string[] = [];
  const traits = { ...choices.traits };
  const marked = new Set<Trait>();
  const experiences = choices.experiences.map((name) => ({ name: name.trim(), bonus: 2 }));
  const used: Record<string, number> = {};
  const gained = { hp: 0, stress: 0, evasion: 0, proficiency: 0, subclass: 0 };

  const usableCard = (slug: string, maxLevel: number, level: number) => {
    if (!slug) return add("card_missing", "Scegli una carta dominio.", level);
    const card = findEntry(catalog, "domain_card", slug);
    if (!card) return add("card_missing", "Una carta dominio scelta non è nel catalogo.", level);
    if (!klass?.data.domains.includes(card.data.domain))
      add("card_domain", `${card.name}: il dominio non appartiene alla classe.`, level);
    if (card.data.level > maxLevel) add("card_level", `${card.name}: livello troppo alto.`, level);
  };
  const takeCard = (slug: string, maxLevel: number, level: number) => {
    usableCard(slug, maxLevel, level);
    if (!slug) return;
    if (cards.includes(slug)) return add("card_duplicate", "La stessa carta è stata scelta due volte.", level);
    cards.push(slug);
  };

  if (experiences.some((e) => !e.name)) add("experience_missing", "Scrivi le due Esperienze iniziali.", 1);
  for (const slug of choices.cards) takeCard(slug, 1, 1);

  for (let level = 2; level <= choices.level; level++) {
    if (level === 5) marked.clear();
    const matches = choices.levelUps.filter((l) => l.level === level);
    const up = matches[0];
    if (!up) {
      add("levelup_missing", `Completa le scelte del livello ${level}.`, level);
      continue;
    }
    if (matches.length > 1) add("levelup_duplicate", `Il livello ${level} compare due volte.`, level);

    if (level === 2 || level === 5) {
      const name = up.newExperience?.trim() ?? "";
      if (!name) add("experience_missing", "Scrivi la nuova Esperienza.", level);
      experiences.push({ name, bonus: 2 });
    }

    const cost = up.advancements.reduce((sum, a) => sum + ADVANCEMENT_COST[a.type], 0);
    if (cost !== 2) add("advancement_cost", "Ogni livello richiede due scelte di avanzamento.", level);

    for (const advancement of up.advancements) {
      const boxTier = advancement.fromTier ?? up.fromTier;
      if (boxTier > tierOf(level)) {
        add("tier_unavailable", "Le caselle di quel rango non sono ancora disponibili.", level);
        continue;
      }
      const key = `${boxTier}:${advancement.type}`;
      used[key] = (used[key] ?? 0) + 1;
      const limit = ADVANCEMENT_LIMITS[boxTier][advancement.type];
      if (limit === 0) {
        add("advancement_unavailable", "Avanzamento non disponibile in questo rango.", level);
        continue;
      }
      if (used[key] > limit) add("advancement_limit", "Le caselle di questo avanzamento sono esaurite.", level);

      switch (advancement.type) {
        case "traits": {
          const [a, b] = advancement.traits;
          if (a === b) add("traits_advancement", "Scegli due tratti diversi.", level);
          if (marked.has(a) || marked.has(b)) add("traits_marked", "Un tratto scelto è già segnato.", level);
          for (const trait of new Set(advancement.traits)) {
            traits[trait] += 1;
            marked.add(trait);
          }
          break;
        }
        case "experiences": {
          const [a, b] = advancement.indexes;
          if (a === b || !experiences[a] || !experiences[b]) {
            add("experiences_advancement", "Scegli due Esperienze diverse fra quelle possedute.", level);
          } else {
            experiences[a].bonus += 1;
            experiences[b].bonus += 1;
          }
          break;
        }
        case "card":
          takeCard(advancement.slug, Math.min(level, CARD_BOX_MAX_LEVEL[boxTier]), level);
          break;
        default:
          gained[advancement.type] += 1;
      }
    }

    takeCard(up.newCard, level, level);

    if (up.swap) {
      const index = cards.indexOf(up.swap.out);
      const out = findEntry(catalog, "domain_card", up.swap.out);
      if (index < 0 || !out) add("swap_missing", "La carta da scambiare non è fra quelle possedute.", level);
      else if (cards.includes(up.swap.in)) add("card_duplicate", "La carta ricevuta nello scambio è già posseduta.", level);
      else {
        usableCard(up.swap.in, level, level);
        const received = findEntry(catalog, "domain_card", up.swap.in);
        if (received && received.data.level > out.data.level)
          add("swap_level", "Nello scambio la carta ricevuta non può essere di livello superiore.", level);
        if (received) cards[index] = up.swap.in;
      }
    }
  }

  for (const up of choices.levelUps) {
    if (up.level > choices.level) add("levelup_extra", `Le scelte del livello ${up.level} superano il livello.`, up.level);
  }

  return { cards, traits, marked, experiences, gained };
}

export function derive(catalog: DhCatalog, choices: DhChoices): { derived: Derived | null; issues: Issue[] } {
  const issues: Issue[] = [];
  const add = (code: string, message: string, level?: number) => {
    issues.push(level === undefined ? { code, message } : { code, message, level });
  };

  const { level } = choices;
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
    add("level_unsupported", `Sono disponibili solo i livelli da 1 a ${MAX_LEVEL}.`);
    return { derived: null, issues };
  }
  const tier = tierOf(level);

  if (!choices.name.trim()) add("name_missing", "Scrivi il nome del personaggio.");

  if (TRAITS.map((t) => choices.traits[t]).sort((a, b) => a - b).join() !== INITIAL_TRAITS)
    add("traits_invalid", "Assegna ai tratti i valori −1, 0, 0, +1, +1, +2.");

  const klass = findEntry(catalog, "class", choices.classSlug);
  if (!klass) add("class_missing", "Scegli una classe presente nel catalogo.");

  let subclass = findEntry(catalog, "subclass", choices.subclassSlug);
  if (!subclass || subclass.data.classSlug !== choices.classSlug) {
    add("subclass_invalid", "Scegli una sottoclasse della classe selezionata.");
    subclass = undefined;
  }

  const ancestry = findEntry(catalog, "ancestry", choices.ancestrySlug);
  if (!ancestry) add("ancestry_missing", "Scegli un'origine.");
  const community = findEntry(catalog, "community", choices.communitySlug);
  if (!community) add("community_missing", "Scegli una comunità.");

  const armor = findEntry(catalog, "armor", choices.armor);
  if (!armor) add("armor_missing", "Scegli un'armatura.");
  else if (armor.data.tier > tier) add("armor_tier", `${armor.name}: rango superiore a quello del personaggio.`);

  const equip = (slug: string, slot: "primary" | "secondary"): DhEntryOf<"weapon"> | undefined => {
    const weapon = findEntry(catalog, "weapon", slug);
    if (!weapon) {
      add("weapon_missing", "Scegli un'arma presente nel catalogo.");
      return;
    }
    if (weapon.data.slot !== slot) add("weapon_slot", `${weapon.name}: non va in quella posizione.`);
    if (weapon.data.tier > tier) add("weapon_tier", `${weapon.name}: rango superiore a quello del personaggio.`);
    if (weapon.data.damageType === "magic" && !subclass?.data.spellcastTrait)
      add("weapon_magic", `${weapon.name}: le armi magiche richiedono un tratto da Incantatore.`);
    return weapon;
  };
  const primary = equip(choices.primaryWeapon, "primary");
  const secondary = choices.secondaryWeapon ? equip(choices.secondaryWeapon, "secondary") : undefined;
  if (primary?.data.burden === 2 && choices.secondaryWeapon && !klass?.data.ignoresBurden)
    add("weapon_burden", "Un'arma a due mani esclude l'arma secondaria.");

  const { cards, traits, marked, experiences, gained } = progress(catalog, choices, add);

  const cardData = (slug: string) => findEntry(catalog, "domain_card", slug)?.data;
  const inVault = (slug: string) => choices.vault.includes(slug) || !!cardData(slug)?.alwaysVault;
  const vault = cards.filter(inVault);
  const loadout = cards.filter((slug) => !inVault(slug));

  const permanent: Modifier[] = cards.flatMap((slug) => {
    const card = findEntry(catalog, "domain_card", slug);
    const choice = card?.data.permanentChoice;
    if (!card || !choice) return [];
    const picked = choices.cardOptions?.[slug] ?? [];
    const valid = choice.options.filter((o) => picked.includes(o.id)).slice(0, choice.pick);
    if (picked.length !== choice.pick || valid.length !== choice.pick)
      add("card_options", `${card.name}: scegli ${choice.pick} vantaggi permanenti.`);
    return valid.flatMap((o) => o.modifiers);
  });
  if (choices.vault.some((slug) => !cards.includes(slug)))
    add("vault_unknown", "In riserva c'è una carta che il personaggio non possiede.");
  if (loadout.length > MAX_LOADOUT)
    add("loadout_full", `La dotazione ha al massimo ${MAX_LOADOUT} carte: sposta le altre in riserva.`);

  if (!klass) return { derived: null, issues };

  const subclassTier = gained.subclass >= 2 ? "mastery" : gained.subclass === 1 ? "specialization" : "base";
  const proficiency = 1 + (level >= 2 ? 1 : 0) + (level >= 5 ? 1 : 0) + gained.proficiency;

  const sources: (Feature | undefined)[] = [
    klass.data.hopeFeature,
    ...klass.data.features,
    ...(subclass?.data.base ?? []),
    ...(subclassTier !== "base" ? (subclass?.data.specialization ?? []) : []),
    ...(subclassTier === "mastery" ? (subclass?.data.mastery ?? []) : []),
    ...(ancestry?.data.features ?? []),
    ...(community?.data.features ?? []),
    armor?.data.feature,
    primary?.data.feature,
    secondary?.data.feature,
  ];
  const experienceBonus = (ancestry?.data.features ?? []).reduce((sum, f) => sum + (f.experienceBonus ?? 0), 0);
  if (experienceBonus > 0) {
    const chosen = choices.bonusExperience === undefined ? undefined : experiences[choices.bonusExperience];
    if (chosen) chosen.bonus += experienceBonus;
    else add("experience_bonus_missing", "Scegli quale Esperienza iniziale riceve il bonus dell'origine.", 1);
  }

  const modifiers: Modifier[] = [
    ...sources.flatMap((f) => f?.modifiers ?? []),
    ...loadout.flatMap((slug) => cardData(slug)?.modifiers ?? []),
    ...permanent,
  ];
  const amount = (value: Modifier["value"]) => {
    if (typeof value === "number") return value;
    if (value === "level") return level;
    if (value === "proficiency") return proficiency;
    // Metà di un tratto, per eccesso; un tratto negativo non diventa un malus.
    return Math.max(0, Math.ceil(traits[value.slice("half:".length) as Trait] / 2));
  };
  const bonus = (target: Modifier["target"]) =>
    modifiers
      .filter((m) => m.target === target)
      .reduce((sum, m) => sum + amount(m.value), 0);

  for (const trait of TRAITS) traits[trait] += bonus(`trait:${trait}`);

  const weapons = [primary, secondary].flatMap((weapon) => {
    if (!weapon) return [];
    const { data } = weapon;
    const flat = data.bonus + (data.damageType === "physical" ? bonus("physicalDamage") : 0);
    const sign = flat > 0 ? `+${flat}` : flat < 0 ? `${flat}` : "";
    return [{
      slug: weapon.slug, name: weapon.name, trait: data.trait, range: data.range,
      damage: `${proficiency}${data.die}${sign}`, burden: data.burden,
    }];
  });

  const threshold = level + bonus("thresholds");

  return {
    derived: {
      level,
      tier,
      traits,
      markedTraits: TRAITS.filter((t) => marked.has(t)),
      evasion: klass.data.evasion + gained.evasion + bonus("evasion"),
      hp: klass.data.hp + gained.hp + bonus("hp"),
      stress: klass.data.stress + gained.stress + bonus("stress"),
      hope: 2,
      armorScore: Math.min(MAX_ARMOR_SCORE, (armor?.data.score ?? 0) + bonus("armorScore")),
      // Senza armatura (bozza): soglia Maggiore pari al livello, Grave al doppio.
      thresholds: {
        major: (armor?.data.major ?? 0) + threshold,
        severe: (armor?.data.severe ?? level) + threshold + bonus("severeThreshold"),
      },
      proficiency,
      experiences,
      subclassTier,
      weapons,
      loadout,
      vault,
    },
    issues,
  };
}

/** Carte fisiche richieste dal gruppo: origine, comunità, sottoclasse e carte dominio (dotazione e riserva). */
export function cardDemand(
  list: { characterName: string; choices: DhChoices; derived: Derived }[],
  catalog: DhCatalog
): { slug: string; name: string; owners: string[] }[] {
  const demand = new Map<string, { slug: string; name: string; owners: string[] }>();
  for (const { characterName, choices, derived } of list) {
    const wanted = [
      ["ancestry", choices.ancestrySlug],
      ["community", choices.communitySlug],
      ["subclass", choices.subclassSlug],
      ...[...derived.loadout, ...derived.vault].map((slug) => ["domain_card", slug] as const),
    ] as const;
    for (const [kind, slug] of wanted) {
      const entry = findEntry(catalog, kind, slug);
      if (!entry) continue;
      const key = `${kind}:${slug}`;
      const row = demand.get(key) ?? { slug, name: entry.name, owners: [] };
      row.owners.push(characterName);
      demand.set(key, row);
    }
  }
  return Array.from(demand.values());
}
