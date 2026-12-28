"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { findEntry, TRAITS, type Trait } from "@/lib/daggerheart/catalog";
import {
  ADVANCEMENT_COST,
  ADVANCEMENT_LIMITS,
  type Advancement,
  type AdvancementType,
  type LevelUp,
} from "@/lib/daggerheart/choices";
import { derive } from "@/lib/daggerheart/derive";
import { CardSelect, classCards, SelectField, tierOfLevel, type StepProps } from "./builder-steps";
import { TRAIT_LABELS } from "./sheet";

const ADVANCEMENT_LABELS: Record<AdvancementType, string> = {
  traits: "+1 a due tratti",
  hp: "+1 PF",
  stress: "+1 Stress",
  experiences: "+1 a due Esperienze",
  card: "Carta dominio aggiuntiva",
  evasion: "+1 Evasione",
  subclass: "Sottoclasse superiore",
  proficiency: "+1 Competenza (vale due scelte)",
};

export function LevelUpStep({ catalog, choices, update, level }: StepProps & { level: number }) {
  const tier = tierOfLevel(level) as 2 | 3;
  const up: LevelUp = choices.levelUps.find((u) => u.level === level) ?? { level, fromTier: tier, advancements: [], newCard: "" };
  const save = (patch: Partial<LevelUp>) =>
    update({
      levelUps: [...choices.levelUps.filter((u) => u.level !== level), { ...up, ...patch }].sort((a, b) => a.level - b.level),
    });
  const setAdvancement = (index: number, next: Advancement) =>
    save({ advancements: up.advancements.map((a, i) => (i === index ? next : a)) });

  // Carte possedute prima di questo livello.
  const before = derive(catalog, { ...choices, level: level - 1 }).derived;
  const owned = before ? [...before.loadout, ...before.vault] : [...choices.cards];
  const advancementCards = up.advancements.flatMap((a) => (a.type === "card" && a.slug ? [a.slug] : []));

  // Esperienze nello stesso ordine del calcolo: le due iniziali, poi quelle dei livelli 2 e 5.
  const experiences = [
    ...choices.experiences,
    ...[2, 5].filter((l) => l <= level).flatMap((l) => {
      const step = choices.levelUps.find((u) => u.level === l);
      return step || l === level ? [step?.newExperience ?? ""] : [];
    }),
  ];

  // Tratti già segnati (i segni si cancellano al livello 5).
  const markedBefore = (index: number) => {
    const marked = new Set<Trait>();
    for (const step of choices.levelUps) {
      if (step.level < (level >= 5 ? 5 : 2) || step.level > level) continue;
      step.advancements.forEach((a, i) => {
        if (a.type === "traits" && (step.level < level || i < index)) a.traits.forEach((t) => marked.add(t));
      });
    }
    return marked;
  };

  const remaining = (boxTier: 2 | 3, type: AdvancementType) =>
    ADVANCEMENT_LIMITS[boxTier][type] -
    choices.levelUps
      .filter((u) => u.level <= choices.level)
      .flatMap((u) => u.advancements.map((a) => `${a.fromTier ?? u.fromTier}:${a.type}`))
      .filter((key) => key === `${boxTier}:${type}`).length;

  const cost = up.advancements.reduce((sum, a) => sum + ADVANCEMENT_COST[a.type], 0);
  const boxes = ([2, 3] as const)
    .filter((boxTier) => boxTier <= tier)
    .flatMap((boxTier) =>
      (Object.keys(ADVANCEMENT_LIMITS[boxTier]) as AdvancementType[])
        .filter((type) => ADVANCEMENT_LIMITS[boxTier][type] > 0)
        .map((type) => ({
          value: `${boxTier}:${type}`,
          label: `${ADVANCEMENT_LABELS[type]}${tier === 3 ? ` · rango ${boxTier}` : ""} (${Math.max(0, remaining(boxTier, type))} libere)`,
          disabled: remaining(boxTier, type) <= 0 || ADVANCEMENT_COST[type] > 2 - cost,
        }))
    );

  const add = (value: string) => {
    if (!value) return;
    const [rank, type] = value.split(":") as [string, AdvancementType];
    const fromTier = Number(rank) as 2 | 3;
    let next: Advancement;
    if (type === "traits") {
      const marked = markedBefore(up.advancements.length);
      const [a = "agility", b = "strength"] = TRAITS.filter((t) => !marked.has(t));
      next = { type, fromTier, traits: [a, b] };
    } else if (type === "experiences") next = { type, fromTier, indexes: [0, 1] };
    else if (type === "card") next = { type, fromTier, slug: "" };
    else next = { type, fromTier };
    save({ advancements: [...up.advancements, next] });
  };

  const newCards = classCards(catalog, choices.classSlug, level);
  const nameOf = (slug: string) => findEntry(catalog, "domain_card", slug)?.name ?? "Carta non presente nel catalogo";
  const swappable = [...owned, ...advancementCards, ...(up.newCard ? [up.newCard] : [])];
  const outLevel = up.swap ? (findEntry(catalog, "domain_card", up.swap.out)?.data.level ?? level) : level;

  return (
    <div className="space-y-4">
      {level === 2 || level === 5 ? (
        <div className="space-y-1">
          <Label htmlFor={`dh-new-exp-${level}`}>Nuova Esperienza (+2)</Label>
          <Input id={`dh-new-exp-${level}`} maxLength={100} value={up.newExperience ?? ""} onChange={(e) => save({ newExperience: e.target.value })} />
        </div>
      ) : null}

      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-semibold text-barber-paper">Avanzamenti ({cost}/2)</legend>
        {up.advancements.map((advancement, index) => {
          const boxTier = advancement.fromTier ?? up.fromTier;
          const marked = markedBefore(index);
          return (
            <div key={index} className="space-y-2 rounded-lg border border-barber-gold/20 p-3">
              <div className="flex items-center justify-between gap-2 text-sm text-barber-paper">
                <span>{ADVANCEMENT_LABELS[advancement.type]} · rango {boxTier}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => save({ advancements: up.advancements.filter((_, i) => i !== index) })}>
                  Togli
                </Button>
              </div>
              {advancement.type === "traits" ? (
                <div className="grid grid-cols-2 gap-2">
                  {([0, 1] as const).map((n) => (
                    <SelectField
                      key={n}
                      label={`Tratto ${n + 1}`}
                      value={advancement.traits[n]}
                      options={TRAITS.map((t) => ({
                        value: t,
                        label: `${TRAIT_LABELS[t]}${marked.has(t) ? " (segnato)" : ""}`,
                        disabled: marked.has(t) || advancement.traits[1 - n] === t,
                      }))}
                      onChange={(v) => {
                        if (!v) return;
                        const traits: [Trait, Trait] = [...advancement.traits];
                        traits[n] = v as Trait;
                        setAdvancement(index, { ...advancement, traits });
                      }}
                    />
                  ))}
                </div>
              ) : null}
              {advancement.type === "experiences" ? (
                <div className="grid grid-cols-2 gap-2">
                  {([0, 1] as const).map((n) => (
                    <SelectField
                      key={n}
                      label={`Esperienza ${n + 1}`}
                      value={String(advancement.indexes[n])}
                      options={experiences.map((name, i) => ({
                        value: String(i),
                        label: name || `Esperienza ${i + 1}`,
                        disabled: advancement.indexes[1 - n] === i,
                      }))}
                      onChange={(v) => {
                        if (!v) return;
                        const indexes: [number, number] = [...advancement.indexes];
                        indexes[n] = Number(v);
                        setAdvancement(index, { ...advancement, indexes });
                      }}
                    />
                  ))}
                </div>
              ) : null}
              {advancement.type === "card" ? (
                <CardSelect
                  catalog={catalog}
                  label="Carta aggiuntiva"
                  value={advancement.slug}
                  cards={classCards(catalog, choices.classSlug, Math.min(level, boxTier === 2 ? 4 : 7))}
                  taken={[...owned, up.newCard]}
                  onChange={(slug) => setAdvancement(index, { ...advancement, slug })}
                />
              ) : null}
            </div>
          );
        })}
        {cost < 2 ? <SelectField label="Aggiungi avanzamento" value="" options={boxes} onChange={add} /> : null}
      </fieldset>

      <CardSelect
        catalog={catalog}
        label="Nuova carta dominio"
        value={up.newCard}
        cards={newCards}
        taken={[...owned, ...advancementCards]}
        onChange={(newCard) => save({ newCard })}
      />

      <label className="flex items-center gap-2 text-sm text-barber-paper/85">
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0"
          checked={!!up.swap}
          onChange={(e) => save({ swap: e.target.checked ? { out: "", in: "" } : undefined })}
        />
        Scambia una carta
      </label>
      {up.swap ? (
        <div className="space-y-2">
          <SelectField
            label="Carta che lasci"
            value={up.swap.out}
            options={swappable.map((slug) => ({ value: slug, label: nameOf(slug) }))}
            onChange={(out) => save({ swap: { out, in: up.swap!.in } })}
          />
          <CardSelect
            catalog={catalog}
            label="Carta che ricevi"
            value={up.swap.in}
            cards={newCards.filter((c) => c.data.level <= outLevel)}
            taken={swappable}
            onChange={(slug) => save({ swap: { out: up.swap!.out, in: slug } })}
          />
        </div>
      ) : null}
    </div>
  );
}
