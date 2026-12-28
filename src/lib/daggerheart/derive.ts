import { DICE, findEntry, TRAITS, type DhCatalog, type DhEntryOf, type Feature, type Modifier, type Trait } from "./catalog";
import {
  ADVANCEMENT_COST,
  ADVANCEMENT_LIMITS,
  EXPERIENCE_LEVELS,
  MAX_LEVEL,
  tierOfLevel,
  type Advancement,
  type DhChoices,
  type Tier,
} from "./choices";

export type Issue = { code: string; message: string; level?: number };

export type Derived = {
  level: number;
  tier: Tier;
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
  // Campi assenti nelle schede salvate prima del livello 10: sempre controllare prima di usarli.
  spellcastTraits?: Trait[];
  multiclass?: { classSlug: string; subclassSlug: string; domain: string };
  companion?: {
    name: string;
    attack: string;
    evasion: number;
    stress: number;
    damage: string;
    range: string;
    experiences: { name: string; bonus: number }[];
    options: string[];
  };
  /** Solo se supera il tetto normale della Speranza. */
  hopeMax?: number;
  /** Forme bestiali disponibili (slug). */
  beastforms?: string[];
};

/**
 * I valori che scheda, PDF, elenco carte e Regia mostrano. Per le schede calcolate (`Derived`) ci sono tutti;
 * in quelle trascritte a mano `null` significa «non compilato».
 */
export type SheetDerived = Omit<
  Derived,
  | "traits" | "evasion" | "hp" | "stress" | "hope" | "armorScore" | "thresholds" | "proficiency"
  | "experiences" | "subclassTier" | "weapons" | "companion"
> & {
  traits: Record<Trait, number | null>;
  evasion: number | null;
  hp: number | null;
  stress: number | null;
  hope: number | null;
  armorScore: number | null;
  thresholds: { major: number | null; severe: number | null };
  proficiency: number | null;
  experiences: { name: string; bonus: number | null }[];
  subclassTier: Derived["subclassTier"] | null;
  weapons: { slug: string; name: string; trait: Trait | null; range: string; damage: string; burden: 1 | 2 | null }[];
  companion?: {
    name: string;
    attack: string;
    evasion: number | null;
    stress: number | null;
    damage: string;
    range: string;
    experiences: { name: string; bonus: number | null }[];
    options: string[];
  };
};

/** Identità e voci di catalogo scelte, comuni alle schede guidate e a quelle trascritte. */
export type SheetChoices = Pick<
  DhChoices,
  "name" | "pronouns" | "description" | "background" | "bonds" | "classSlug" | "subclassSlug" | "ancestrySlug" | "communitySlug" | "armor"
>;

const INITIAL_TRAITS = [-1, 0, 0, 1, 1, 2].join();
const MAX_LOADOUT = 5;
const MAX_ARMOR_SCORE = 12;
/** Caselle disponibili sulla scheda. */
const MAX_HP = 12;
const MAX_STRESS = 12;
const BASE_HOPE_SLOTS = 6;
/** Livello massimo della carta presa con l'avanzamento, secondo il rango della casella. */
const CARD_BOX_MAX_LEVEL = { 2: 4, 3: 7, 4: MAX_LEVEL } as const;

type Multiclass = Extract<Advancement, { type: "multiclass" }>;
/** Privilegio e livello a cui il personaggio lo ottiene. */
type Acquired = { feature: Feature; level: number };

/** Gli avanzamenti che cambiano privilegi e domini, con il livello in cui si prendono. */
function milestones(choices: DhChoices) {
  const taken = choices.levelUps
    .filter((u) => u.level <= choices.level)
    .sort((a, b) => a.level - b.level)
    .flatMap((u) => u.advancements.map((advancement) => ({ level: u.level, advancement })));
  const found = taken.find((t) => t.advancement.type === "multiclass" && t.level >= 5);
  return {
    subclassLevels: taken.filter((t) => t.advancement.type === "subclass").map((t) => t.level),
    multiclass: found ? { level: found.level, ...(found.advancement as Multiclass) } : undefined,
  };
}

/** Il multiclasse, se le scelte sono coerenti col catalogo. */
function multiclassOf(catalog: DhCatalog, choices: DhChoices) {
  const { multiclass } = milestones(choices);
  if (!multiclass || multiclass.classSlug === choices.classSlug) return;
  const klass = findEntry(catalog, "class", multiclass.classSlug);
  if (!klass) return;
  const own: string[] = findEntry(catalog, "class", choices.classSlug)?.data.domains ?? [];
  const domains: string[] = klass.data.domains;
  const subclass = findEntry(catalog, "subclass", multiclass.subclassSlug);
  return {
    level: multiclass.level,
    klass,
    domain: domains.includes(multiclass.domain) && !own.includes(multiclass.domain) ? multiclass.domain : undefined,
    subclass: subclass?.data.classSlug === klass.slug ? subclass : undefined,
  };
}

/** Privilegi di classe, sottoclasse e multiclasse, in ordine di acquisizione. */
function classFeatures(catalog: DhCatalog, choices: DhChoices): Acquired[] {
  const at = (level: number) => (feature: Feature) => ({ feature, level });
  const klass = findEntry(catalog, "class", choices.classSlug);
  const found = findEntry(catalog, "subclass", choices.subclassSlug);
  const subclass = found?.data.classSlug === choices.classSlug ? found : undefined;
  const [specialization, mastery] = milestones(choices).subclassLevels;
  const multi = multiclassOf(catalog, choices);
  return [
    ...(klass ? [klass.data.hopeFeature, ...klass.data.features].map(at(1)) : []),
    ...(subclass?.data.base.map(at(1)) ?? []),
    ...(specialization ? (subclass?.data.specialization.map(at(specialization)) ?? []) : []),
    ...(mastery ? (subclass?.data.mastery.map(at(mastery)) ?? []) : []),
    // Della seconda classe: privilegi di classe (non quello della Speranza) e base della sottoclasse.
    ...(multi ? [...multi.klass.data.features, ...(multi.subclass?.data.base ?? [])].map(at(multi.level)) : []),
  ].sort((a, b) => a.level - b.level);
}

/** Domini da cui si possono prendere carte a un dato livello, con il livello massimo delle carte. */
export function cardAccess(catalog: DhCatalog, choices: DhChoices, level: number): { domain: string; maxLevel: number }[] {
  const own: string[] = findEntry(catalog, "class", choices.classSlug)?.data.domains ?? [];
  const access = own.map((domain) => ({ domain, maxLevel: level }));
  const multi = multiclassOf(catalog, choices);
  if (multi?.domain && multi.level <= level) access.push({ domain: multi.domain, maxLevel: Math.ceil(level / 2) });
  return access;
}

/** Carte aggiuntive da scegliere: una voce per ognuna, col livello in cui si ottiene. */
export function bonusCardSlots(catalog: DhCatalog, choices: DhChoices): { level: number; source: string }[] {
  return classFeatures(catalog, choices).flatMap(({ feature, level }) =>
    Array.from({ length: feature.extraCards ?? 0 }, () => ({ level, source: feature.name })),
  );
}

/** Livello da cui il personaggio ha il compagno, se ne ha uno. */
export function companionSince(catalog: DhCatalog, choices: DhChoices): number | undefined {
  return classFeatures(catalog, choices).find((a) => a.feature.grantsCompanion)?.level;
}

/** Scelte di addestramento del compagno: il livello di ciascuna. */
export function companionSlots(catalog: DhCatalog, choices: DhChoices): number[] {
  const since = companionSince(catalog, choices);
  if (since === undefined) return [];
  const slots = Array.from({ length: Math.max(0, choices.level - since) }, (_, i) => since + i + 1);
  for (const { feature, level } of classFeatures(catalog, choices))
    for (let i = 0; i < (feature.companionOptions ?? 0); i++) slots.push(level);
  return slots.sort((a, b) => a - b);
}
/** Carte possedute (dotazione e riserva) e avanzamenti, ripercorrendo i livelli in ordine. */
function progress(catalog: DhCatalog, choices: DhChoices, add: (code: string, message: string, level?: number) => void) {
  const klass = findEntry(catalog, "class", choices.classSlug);
  const cards: string[] = [];
  const traits = { ...choices.traits };
  const marked = new Set<Trait>();
  const experiences = choices.experiences.map((name) => ({ name: name.trim(), bonus: 2 }));
  const used: Record<string, number> = {};
  const gained = { hp: 0, stress: 0, evasion: 0, proficiency: 0, subclass: 0, multiclass: 0 };
  const subclassBoxes = new Set<number>();
  const multiclassBoxes = new Set<number>();
  const bonusSlots = bonusCardSlots(catalog, choices);

  const usableCard = (slug: string, maxLevel: number, level: number) => {
    if (!slug) return add("card_missing", "Scegli una carta dominio.", level);
    const card = findEntry(catalog, "domain_card", slug);
    if (!card) return add("card_missing", "Una carta dominio scelta non è nel catalogo.", level);
    const access = cardAccess(catalog, choices, level).find((a) => a.domain === card.data.domain);
    if (!access) add("card_domain", `${card.name}: il dominio non appartiene alla classe.`, level);
    if (card.data.level > Math.min(maxLevel, access?.maxLevel ?? maxLevel))
      add("card_level", `${card.name}: livello troppo alto.`, level);
  };
  const takeCard = (slug: string, maxLevel: number, level: number) => {
    usableCard(slug, maxLevel, level);
    if (!slug) return;
    if (cards.includes(slug)) return add("card_duplicate", "La stessa carta è stata scelta due volte.", level);
    cards.push(slug);
  };

  if (experiences.some((e) => !e.name)) add("experience_missing", "Scrivi le due Esperienze iniziali.", 1);
  const takeBonusCards = (level: number) =>
    bonusSlots.forEach((slot, i) => {
      if (slot.level === level) takeCard(choices.bonusCards?.[i] ?? "", level, level);
    });
  for (const slug of choices.cards) takeCard(slug, 1, 1);
  takeBonusCards(1);

  for (let level = 2; level <= choices.level; level++) {
    if (level === 5 || level === 8) marked.clear();
    const matches = choices.levelUps.filter((l) => l.level === level);
    const up = matches[0];
    if (!up) {
      add("levelup_missing", `Completa le scelte del livello ${level}.`, level);
      continue;
    }
    if (matches.length > 1) add("levelup_duplicate", `Il livello ${level} compare due volte.`, level);

    if (EXPERIENCE_LEVELS.includes(level)) {
      const name = up.newExperience?.trim() ?? "";
      if (!name) add("experience_missing", "Scrivi la nuova Esperienza.", level);
      experiences.push({ name, bonus: 2 });
    }

    const cost = up.advancements.reduce((sum, a) => sum + ADVANCEMENT_COST[a.type], 0);
    if (cost !== 2) add("advancement_cost", "Ogni livello richiede due scelte di avanzamento.", level);

    for (const advancement of up.advancements) {
      const boxTier = advancement.fromTier ?? up.fromTier;
      if (boxTier > tierOfLevel(level)) {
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
      if (
        (advancement.type === "multiclass" && subclassBoxes.has(boxTier)) ||
        (advancement.type === "subclass" && multiclassBoxes.has(boxTier))
      )
        add("multiclass_subclass_box", "Nello stesso rango sottoclasse superiore e multiclasse si escludono.", level);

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
        case "multiclass": {
          if (gained.multiclass++) add("multiclass_twice", "Si può multiclassare una sola volta.", level);
          multiclassBoxes.add(boxTier);
          const second = findEntry(catalog, "class", advancement.classSlug);
          if (!second || advancement.classSlug === choices.classSlug) {
            add("multiclass_class", "Scegli una seconda classe diversa dalla tua.", level);
            break;
          }
          if (!second.data.domains.includes(advancement.domain) || klass?.data.domains.includes(advancement.domain))
            add("multiclass_domain", "Scegli un dominio della seconda classe che non hai già.", level);
          if (findEntry(catalog, "subclass", advancement.subclassSlug)?.data.classSlug !== second.slug)
            add("multiclass_subclass", "Scegli una sottoclasse della seconda classe.", level);
          break;
        }
        case "subclass":
          subclassBoxes.add(boxTier);
          gained.subclass += 1;
          break;
        default:
          gained[advancement.type] += 1;
      }
    }

    takeBonusCards(level);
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

type AddIssue = (code: string, message: string, level?: number) => void;

/** Compagno: valori calcolati da scelte e voce di catalogo. */
function companionOf(catalog: DhCatalog, choices: DhChoices, proficiency: number, add: AddIssue) {
  const since = companionSince(catalog, choices);
  if (since === undefined) return;
  const entry = catalog.entries.find((e): e is DhEntryOf<"companion"> => e.kind === "companion");
  if (!entry) {
    add("companion_catalog", "Il compagno non è nel catalogo.");
    return;
  }
  const chosen = choices.companion;
  if (!chosen?.name.trim() || chosen.experiences.some((e) => !e.trim()))
    add("companion_missing", "Dai un nome al compagno e scrivi le sue due Esperienze.");

  const { data } = entry;
  const newNames = EXPERIENCE_LEVELS.filter((l) => l > since && l <= choices.level).map(
    (_, i) => chosen?.newExperiences?.[i]?.trim() ?? "",
  );
  if (newNames.some((name) => !name)) add("companion_experience", "Scrivi le nuove Esperienze del compagno.");
  const experiences = [...(chosen?.experiences ?? ["", ""]), ...newNames].map((name) => ({ name: name.trim(), bonus: 2 }));

  const slots = companionSlots(catalog, choices);
  const picks = chosen?.picks ?? [];
  const levels = (list: number[]) => [...list].sort((a, b) => a - b).join();
  if (levels(picks.map((p) => p.level)) !== levels(slots))
    add("companion_picks", `Scegli ${slots.length} opzioni di addestramento del compagno, una per ogni posto.`);

  let { evasion, stress } = data;
  let die = DICE.indexOf(data.damageDie);
  let range = data.ranges.indexOf(data.range);
  let hope = 0;
  const used: Record<string, number> = {};
  const options: string[] = [];
  for (const pick of picks) {
    const option = data.options.find((o) => o.id === pick.option);
    const invalid = () => add("companion_option", `Livello ${pick.level}: completa l'addestramento del compagno.`);
    if (!option) {
      invalid();
      continue;
    }
    options.push(option.name);
    used[option.id] = (used[option.id] ?? 0) + 1;
    if (used[option.id] > option.max) add("companion_limit", `${option.name}: le caselle sono esaurite.`);
    const amount = option.amount ?? 1;
    if (option.effect === "evasion") evasion += amount;
    else if (option.effect === "stress") stress += amount;
    else if (option.effect === "hope") hope += amount;
    else if (option.effect === "experience") {
      const target = pick.experience === undefined ? undefined : experiences[pick.experience];
      if (target) target.bonus += amount;
      else invalid();
    } else if (option.effect === "attack") {
      if (pick.attack === "die") die = Math.min(die + 1, DICE.indexOf("d12"));
      else if (pick.attack === "range") range = Math.min(range + 1, data.ranges.length - 1);
      else invalid();
    }
  }
  return {
    companion: {
      name: chosen?.name.trim() ?? "",
      attack: chosen?.attack.trim() ?? "",
      evasion,
      stress,
      damage: `${proficiency}${DICE[die]}`,
      range: data.ranges[range] ?? data.range,
      experiences,
      options,
    },
    hope,
  };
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
  const tier = tierOfLevel(level);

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

  const armor = choices.armor ? findEntry(catalog, "armor", choices.armor) : undefined;
  if (choices.armor !== null && !armor) add("armor_missing", "Scegli un'armatura, o nessuna.");
  else if (armor && armor.data.tier > tier) add("armor_tier", `${armor.name}: rango superiore a quello del personaggio.`);

  const multi = multiclassOf(catalog, choices);
  const spellcastTraits = Array.from(
    new Set([subclass, multi?.subclass].flatMap((s) => (s?.data.spellcastTrait ? [s.data.spellcastTrait] : []))),
  );
  const ignoresBurden = klass?.data.ignoresBurden || multi?.klass.data.ignoresBurden;

  const equip = (slug: string, slot: "primary" | "secondary"): DhEntryOf<"weapon"> | undefined => {
    const weapon = findEntry(catalog, "weapon", slug);
    if (!weapon) {
      add("weapon_missing", "Scegli un'arma presente nel catalogo.");
      return;
    }
    if (weapon.data.slot !== slot) add("weapon_slot", `${weapon.name}: non va in quella posizione.`);
    if (weapon.data.tier > tier) add("weapon_tier", `${weapon.name}: rango superiore a quello del personaggio.`);
    if ((weapon.data.damageType === "magic" || weapon.data.trait === "spellcast") && !spellcastTraits.length)
      add("weapon_magic", `${weapon.name}: le armi magiche richiedono un tratto da Incantatore.`);
    return weapon;
  };
  const primary = equip(choices.primaryWeapon, "primary");
  const secondary = choices.secondaryWeapon ? equip(choices.secondaryWeapon, "secondary") : undefined;
  if (primary?.data.burden === 2 && choices.secondaryWeapon && !ignoresBurden)
    add("weapon_burden", "Un'arma a due mani esclude l'arma secondaria.");

  const { cards, traits, marked, experiences, gained } = progress(catalog, choices, add);

  const cardData = (slug: string) => findEntry(catalog, "domain_card", slug)?.data;
  const inVault = (slug: string) => {
    const data = cardData(slug);
    return !data?.alwaysLoadout && (!!data?.alwaysVault || choices.vault.includes(slug));
  };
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
  for (const slug of cards) {
    const card = findEntry(catalog, "domain_card", slug);
    const variants = card?.data.experienceBoost;
    if (!card || !variants) continue;
    const picked = Array.from(new Set(choices.cardExperiences?.[slug] ?? [])).filter((i) => experiences[i]);
    const variant = variants.find((v) => v.count === picked.length);
    if (variant) for (const i of picked) experiences[i].bonus += variant.bonus;
    else add("card_experiences", `${card.name}: scegli le Esperienze da potenziare.`);
  }
  if (choices.vault.some((slug) => !cards.includes(slug)))
    add("vault_unknown", "In riserva c'è una carta che il personaggio non possiede.");
  if (loadout.filter((slug) => !cardData(slug)?.alwaysLoadout).length > MAX_LOADOUT)
    add("loadout_full", `La dotazione ha al massimo ${MAX_LOADOUT} carte: sposta le altre in riserva.`);

  if (!klass) return { derived: null, issues };

  const subclassTier = gained.subclass >= 2 ? "mastery" : gained.subclass === 1 ? "specialization" : "base";
  const proficiency = tier + gained.proficiency;

  const sources: (Feature | undefined)[] = [
    ...classFeatures(catalog, choices).map((a) => a.feature),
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

  const inDomain = (domain: string) => loadout.filter((slug) => cardData(slug)?.domain === domain).length;
  const cardModifiers = loadout.flatMap((slug) => {
    const data = cardData(slug);
    if (!data || (data.requiresDomainCards ?? 0) > inDomain(data.domain)) return [];
    return data.modifiers ?? [];
  });
  const worn = armor ? "armored" : "unarmored";
  const active = (list: Modifier[]) => list.filter((m) => !m.when || m.when === worn);
  // I danni dell'arma di un'arma restano su quell'arma: si sommano più sotto.
  const modifiers = active([
    ...sources.flatMap((f) =>
      f === primary?.data.feature || f === secondary?.data.feature
        ? (f?.modifiers ?? []).filter((m) => m.target !== "weaponDamage")
        : (f?.modifiers ?? []),
    ),
    ...cardModifiers,
    ...permanent,
  ]);
  const amount = (value: Modifier["value"]) => {
    if (typeof value === "number") return value;
    if (value === "level") return level;
    if (value === "proficiency") return proficiency;
    const [kind, trait] = value.split(":") as ["trait" | "half", Trait];
    return Math.max(0, kind === "half" ? Math.ceil(traits[trait] / 2) : traits[trait]);
  };
  const total = (list: Modifier[]) =>
    list.reduce((sum, m) => sum + (m.or === undefined ? amount(m.value) : Math.max(amount(m.value), amount(m.or))), 0);
  const bonus = (target: Modifier["target"]) => total(modifiers.filter((m) => m.target === target));

  for (const trait of TRAITS) traits[trait] += bonus(`trait:${trait}`);

  const weapons = [primary, secondary].flatMap((weapon) => {
    if (!weapon) return [];
    const { data } = weapon;
    const damage = [...modifiers, ...active(data.feature?.modifiers ?? [])].filter(
      (m) => m.target === "weaponDamage" && (!m.range || m.range === data.range),
    );
    const flat = data.bonus + (data.damageType === "physical" ? bonus("physicalDamage") : 0) + total(damage);
    const sign = flat > 0 ? `+${flat}` : flat < 0 ? `${flat}` : "";
    // Arma che usa il tratto da Incantatore: il migliore fra quelli posseduti.
    const trait =
      data.trait === "spellcast"
        ? ([...spellcastTraits].sort((a, b) => traits[b] - traits[a])[0] ?? "knowledge")
        : data.trait;
    return [{
      slug: weapon.slug, name: weapon.name, trait, range: data.range,
      damage: `${proficiency}${data.die}${sign}`, burden: data.burden,
    }];
  });

  const threshold = level + bonus("thresholds");
  // Senza armatura: le carte in dotazione possono dare valori base; altrimenti punteggio 0, soglie pari al livello e al doppio.
  const bare = armor ? undefined : choices.armor === null ? loadout.map((slug) => cardData(slug)?.unarmored).find(Boolean) : undefined;
  const base = armor
    ? armor.data
    : bare
      ? { score: bare.score + traits[bare.trait], ...bare.thresholds[tier - 1] }
      : { score: 0, major: 0, severe: level };
  const pet = companionOf(catalog, choices, proficiency, add);
  const beastforms = classFeatures(catalog, choices).some((a) => a.feature.grantsBeastform)
    ? catalog.entries
        .filter((e): e is DhEntryOf<"beastform"> => e.kind === "beastform" && e.data.tier <= tier)
        .sort((a, b) => a.data.tier - b.data.tier || a.name.localeCompare(b.name, "it"))
        .map((e) => e.slug)
    : [];

  return {
    derived: {
      level,
      tier,
      traits,
      markedTraits: TRAITS.filter((t) => marked.has(t)),
      evasion: klass.data.evasion + gained.evasion + bonus("evasion"),
      hp: Math.min(MAX_HP, klass.data.hp + gained.hp + bonus("hp")),
      stress: Math.min(MAX_STRESS, klass.data.stress + gained.stress + bonus("stress")),
      hope: 2,
      armorScore: Math.max(0, Math.min(MAX_ARMOR_SCORE, base.score + bonus("armorScore"))),
      thresholds: {
        major: base.major + threshold,
        severe: base.severe + threshold + bonus("severeThreshold"),
      },
      proficiency,
      experiences,
      subclassTier,
      weapons,
      loadout,
      vault,
      spellcastTraits,
      ...(multi?.domain && multi.subclass
        ? { multiclass: { classSlug: multi.klass.slug, subclassSlug: multi.subclass.slug, domain: multi.domain } }
        : {}),
      ...(pet ? { companion: pet.companion } : {}),
      ...(pet?.hope ? { hopeMax: BASE_HOPE_SLOTS + pet.hope } : {}),
      beastforms,
    },
    issues,
  };
}

/** Carte fisiche richieste dal gruppo: origine, comunità, sottoclasse e carte dominio (dotazione e riserva). */
export function cardDemand(
  list: { characterName: string; choices: SheetChoices; derived: SheetDerived }[],
  catalog: DhCatalog
): { slug: string; name: string; owners: string[] }[] {
  const demand = new Map<string, { slug: string; name: string; owners: string[] }>();
  for (const { characterName, choices, derived } of list) {
    const wanted = [
      ["ancestry", choices.ancestrySlug],
      ["community", choices.communitySlug],
      ["subclass", choices.subclassSlug],
      ["subclass", derived.multiclass?.subclassSlug ?? ""],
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
