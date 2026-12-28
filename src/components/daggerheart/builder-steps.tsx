"use client";

import { findEntry, TRAITS, type DhCatalog, type DhEntryKind, type DhEntryOf, type Feature } from "@/lib/daggerheart/catalog";
import { MAX_LEVEL, tierOfLevel, type DhChoices } from "@/lib/daggerheart/choices";
import { bonusCardSlots, cardAccess, derive, type Derived } from "@/lib/daggerheart/derive";
import { signed, TRAIT_LABELS } from "./sheet";

export type StepProps = {
  catalog: DhCatalog;
  choices: DhChoices;
  update: (patch: Partial<DhChoices>) => void;
};

export function entriesOf<K extends DhEntryKind>(catalog: DhCatalog, kind: K): DhEntryOf<K>[] {
  return catalog.entries
    .filter((e): e is DhEntryOf<K> => e.kind === kind)
    .sort((a, b) => a.name.localeCompare(b.name, "it"));
}

/** Carte dei domini accessibili a un livello (anche da multiclasse), fino a `cap`. */
export function accessibleCards(catalog: DhCatalog, choices: DhChoices, level: number, cap = level) {
  const access = cardAccess(catalog, choices, level);
  return entriesOf(catalog, "domain_card")
    .filter((c) => access.some((a) => a.domain === c.data.domain && c.data.level <= Math.min(cap, a.maxLevel)))
    .sort((a, b) => a.data.level - b.data.level);
}

type Option = { value: string; label: string; disabled?: boolean };

export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder = "Scegli…",
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const known = options.some((o) => o.value === value);
  return (
    <label className="block min-w-0 text-sm text-barber-paper/85">
      <span className="mb-1 block">{label}</span>
      <select
        className="dh-campo w-full min-w-0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {!known && value ? <option value={value}>Scelta non più valida</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FeatureList({ features }: { features: (Feature | undefined)[] }) {
  return (
    <ul className="max-w-[70ch] space-y-1 text-sm text-barber-paper/75">
      {features.map((f) => (f ? <li key={f.name}><strong>{f.name}.</strong> {f.text}</li> : null))}
    </ul>
  );
}

export function CardSelect({
  catalog,
  label,
  value,
  cards,
  taken = [],
  onChange,
}: {
  catalog: DhCatalog;
  label: string;
  value: string;
  cards: DhEntryOf<"domain_card">[];
  taken?: string[];
  onChange: (slug: string) => void;
}) {
  const selected = findEntry(catalog, "domain_card", value);
  return (
    <div className="space-y-1">
      <SelectField
        label={label}
        value={value}
        onChange={onChange}
        options={cards.map((c) => ({
          value: c.slug,
          label: `${c.name} (${c.data.domain} ${c.data.level})`,
          disabled: c.slug !== value && taken.includes(c.slug),
        }))}
      />
      {selected ? (
        <p className="whitespace-pre-line text-sm text-barber-paper/70">
          Richiamo {selected.data.recallCost}. {selected.data.text}
        </p>
      ) : null}
    </div>
  );
}

/** Carte aggiuntive che un privilegio concede a questo livello. */
export function BonusCards({ catalog, choices, update, level, taken }: StepProps & { level: number; taken: string[] }) {
  const slots = bonusCardSlots(catalog, choices);
  const picked = slots.map((_, i) => choices.bonusCards?.[i] ?? "");
  return (
    <>
      {slots.map((slot, i) =>
        slot.level === level ? (
          <CardSelect
            key={i}
            catalog={catalog}
            label={`Carta aggiuntiva: ${slot.source}`}
            value={picked[i]}
            cards={accessibleCards(catalog, choices, level)}
            taken={[...taken, ...picked]}
            onChange={(slug) => update({ bonusCards: picked.map((card, n) => (n === i ? slug : card)) })}
          />
        ) : null,
      )}
    </>
  );
}

const names = (list: { slug: string; name: string }[]) => list.map((e) => ({ value: e.slug, label: e.name }));

export function ClassStep({ catalog, choices, update }: StepProps) {
  const subclass = findEntry(catalog, "subclass", choices.subclassSlug);
  const extra =
    choices.levelUps.some((up) => up.level > choices.level) || !!choices.companion?.picks.some((p) => p.level > choices.level);
  return (
    <div className="space-y-3">
      <SelectField
        label="Livello finale"
        value={String(choices.level)}
        onChange={(v) => v && update({ level: Number(v) })}
        options={Array.from({ length: MAX_LEVEL }, (_, i) => ({ value: String(i + 1), label: `Livello ${i + 1}` }))}
      />
      {extra ? (
        <button type="button" className="dh-btn" onClick={() =>
            update({
              levelUps: choices.levelUps.filter((u) => u.level <= choices.level),
              ...(choices.companion
                ? { companion: { ...choices.companion, picks: choices.companion.picks.filter((p) => p.level <= choices.level) } }
                : {}),
            })
          }
        >
          Scarta le scelte dei livelli superiori
        </button>
      ) : null}
      <SelectField label="Classe" value={choices.classSlug} options={names(entriesOf(catalog, "class"))} onChange={(classSlug) => update({ classSlug })} />
      <SelectField
        label="Sottoclasse"
        value={choices.subclassSlug}
        options={names(entriesOf(catalog, "subclass").filter((s) => s.data.classSlug === choices.classSlug))}
        onChange={(subclassSlug) => update({ subclassSlug })}
      />
      {subclass ? <FeatureList features={subclass.data.base} /> : null}
    </div>
  );
}

export function HeritageStep({ catalog, choices, update }: StepProps) {
  return (
    <div className="space-y-3">
      <SelectField label="Origine" value={choices.ancestrySlug} options={names(entriesOf(catalog, "ancestry"))} onChange={(ancestrySlug) => update({ ancestrySlug })} />
      <FeatureList features={findEntry(catalog, "ancestry", choices.ancestrySlug)?.data.features ?? []} />
      <SelectField label="Comunità" value={choices.communitySlug} options={names(entriesOf(catalog, "community"))} onChange={(communitySlug) => update({ communitySlug })} />
      <FeatureList features={findEntry(catalog, "community", choices.communitySlug)?.data.features ?? []} />
    </div>
  );
}

export function IdentityStep({ catalog, choices, update, onPortrait }: StepProps & { onPortrait: (file: File | null) => void }) {
  const klass = findEntry(catalog, "class", choices.classSlug);
  const area = (field: "description" | "background" | "bonds", label: string, questions: string[] = []) => (
    <div className="space-y-1">
      <label className="block text-sm text-barber-paper/85" htmlFor={`dh-${field}`}>{label}</label>
      {questions.length ? (
        <ul className="list-inside list-disc text-sm text-barber-paper/60">
          {questions.map((q) => <li key={q}>{q}</li>)}
        </ul>
      ) : null}
      <textarea className="dh-campo w-full" id={`dh-${field}`} maxLength={4000} rows={4} value={choices[field]} onChange={(e) => update({ [field]: e.target.value })} />
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label className="block text-sm text-barber-paper/85" htmlFor="dh-name">Nome</label>
        <input className="dh-campo w-full" id="dh-name" maxLength={100} value={choices.name} onChange={(e) => update({ name: e.target.value })} />
      </div>
      <div className="space-y-1">
        <label className="block text-sm text-barber-paper/85" htmlFor="dh-pronouns">Pronomi</label>
        <input className="dh-campo w-full" id="dh-pronouns" maxLength={100} value={choices.pronouns} onChange={(e) => update({ pronouns: e.target.value })} />
      </div>
      <div className="space-y-1">
        <label className="block text-sm text-barber-paper/85" htmlFor="dh-image">Ritratto (facoltativo, non salvato nella bozza)</label>
        <input className="dh-campo w-full" id="dh-image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => onPortrait(e.target.files?.[0] ?? null)} />
      </div>
      {area("description", "Descrizione")}
      {area("background", "Background", klass?.data.backgroundQuestions)}
      {area("bonds", "Legami", klass?.data.bonds)}
    </div>
  );
}

export function TraitsStep({ catalog, choices, update }: StepProps) {
  const klass = findEntry(catalog, "class", choices.classSlug);
  return (
    <div className="space-y-3">
      <p className="text-sm text-barber-paper/70">Assegna i valori −1, 0, 0, +1, +1, +2.</p>
      <button type="button" className="dh-btn" disabled={!klass} onClick={() => klass && update({ traits: { ...klass.data.suggestedTraits } })}>
        Proponi
      </button>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {TRAITS.map((trait) => (
          <SelectField
            key={trait}
            label={TRAIT_LABELS[trait]}
            value={String(choices.traits[trait])}
            options={[-1, 0, 1, 2].map((v) => ({ value: String(v), label: signed(v) }))}
            onChange={(v) => v && update({ traits: { ...choices.traits, [trait]: Number(v) } })}
          />
        ))}
      </div>
    </div>
  );
}

/** Valore del menu per «senza armatura»: nelle scelte è `null`. */
const NO_ARMOR = "__nessuna";

export function EquipmentStep({ catalog, choices, update }: StepProps) {
  const tier = tierOfLevel(choices.level);
  const spellcaster = !!derive(catalog, choices).derived?.spellcastTraits?.length;
  const weapons = (slot: "primary" | "secondary", current: string | null) =>
    entriesOf(catalog, "weapon")
      .filter((w) => w.slug === current || (w.data.slot === slot && w.data.tier <= tier && (spellcaster || (w.data.damageType === "physical" && w.data.trait !== "spellcast"))))
      .sort((a, b) => a.data.tier - b.data.tier)
      .map((w) => ({
        value: w.slug,
        label: `${w.name} · R${w.data.tier} · ${w.data.die}${w.data.bonus ? signed(w.data.bonus) : ""} · ${w.data.burden === 2 ? "due mani" : "una mano"}`,
      }));
  return (
    <div className="space-y-3">
      <SelectField label="Arma primaria" value={choices.primaryWeapon} options={weapons("primary", choices.primaryWeapon)} onChange={(primaryWeapon) => update({ primaryWeapon })} />
      <FeatureList features={[findEntry(catalog, "weapon", choices.primaryWeapon)?.data.feature]} />
      <SelectField
        label="Arma secondaria"
        placeholder="Nessuna"
        value={choices.secondaryWeapon ?? ""}
        options={weapons("secondary", choices.secondaryWeapon)}
        onChange={(v) => update({ secondaryWeapon: v || null })}
      />
      <FeatureList features={[findEntry(catalog, "weapon", choices.secondaryWeapon ?? "")?.data.feature]} />
      <SelectField
        label="Armatura"
        value={choices.armor ?? NO_ARMOR}
        options={[
          { value: NO_ARMOR, label: "Nessuna armatura" },
          ...entriesOf(catalog, "armor")
            .filter((a) => a.slug === choices.armor || a.data.tier <= tier)
            .sort((a, b) => a.data.tier - b.data.tier)
            .map((a) => ({ value: a.slug, label: `${a.name} · R${a.data.tier} · soglie ${a.data.major}/${a.data.severe} · armatura ${a.data.score}` })),
        ]}
        onChange={(armor) => update({ armor: armor === NO_ARMOR ? null : armor })}
      />
      <FeatureList features={[findEntry(catalog, "armor", choices.armor ?? "")?.data.feature]} />
    </div>
  );
}

export function ExperiencesStep({ catalog, choices, update }: StepProps) {
  const cards = accessibleCards(catalog, choices, 1);
  const pair = (value: [string, string], index: number, next: string): [string, string] =>
    index === 0 ? [next, value[1]] : [value[0], next];
  const bonusFeature = findEntry(catalog, "ancestry", choices.ancestrySlug)?.data.features.find((f) => f.experienceBonus);
  return (
    <div className="space-y-3">
      {[0, 1].map((i) => (
        <div key={i} className="space-y-1">
          <label className="block text-sm text-barber-paper/85" htmlFor={`dh-exp-${i}`}>Esperienza {i + 1} (+2)</label>
          <input className="dh-campo w-full" id={`dh-exp-${i}`} maxLength={100} value={choices.experiences[i]} onChange={(e) => update({ experiences: pair(choices.experiences, i, e.target.value) })} />
        </div>
      ))}
      {bonusFeature ? (
        <SelectField
          label={`${bonusFeature.name}: Esperienza con +${bonusFeature.experienceBonus}`}
          value={String(choices.bonusExperience ?? "")}
          options={[0, 1].map((i) => ({ value: String(i), label: choices.experiences[i] || `Esperienza ${i + 1}` }))}
          onChange={(v) => update({ bonusExperience: v === "0" ? 0 : v === "1" ? 1 : undefined })}
        />
      ) : null}
      {[0, 1].map((i) => (
        <CardSelect
          key={i}
          catalog={catalog}
          label={`Carta dominio ${i + 1}`}
          value={choices.cards[i]}
          cards={cards}
          taken={choices.cards}
          onChange={(slug) => update({ cards: pair(choices.cards, i, slug) })}
        />
      ))}
      <BonusCards catalog={catalog} choices={choices} update={update} level={1} taken={choices.cards} />
    </div>
  );
}

/** Dotazione e riserva. Il riepilogo dei valori è sempre visibile sopra i passi. */
export function SummaryStep({ catalog, choices, update, derived }: StepProps & { derived: Derived | null }) {
  const owned = derived ? [...derived.loadout, ...derived.vault] : [];
  const stale = choices.vault.some((slug) => !owned.includes(slug));
  const counted = derived?.loadout.filter((slug) => !findEntry(catalog, "domain_card", slug)?.data.alwaysLoadout).length ?? 0;
  return (
    <div className="space-y-3">
      <section>
        <h3 className="dh-sezione-testa dh-sezione-titolo">Dotazione ({counted}/5) e riserva</h3>
        <ul className="divide-y divide-brass-base/20">
          {owned.map((slug) => {
            const card = findEntry(catalog, "domain_card", slug);
            const choice = card?.data.permanentChoice;
            const picked = choices.cardOptions?.[slug] ?? [];
            // Scarta gli id che il catalogo non ha più, così non occupano una scelta.
            const valid = choice?.options.map((o) => o.id).filter((id) => picked.includes(id)) ?? [];
            const fixed = Boolean(card?.data.alwaysVault || card?.data.alwaysLoadout);
            const inVault = !card?.data.alwaysLoadout && Boolean(card?.data.alwaysVault || choices.vault.includes(slug));
            const boost = card?.data.experienceBoost;
            const experiences = derived?.experiences ?? [];
            const boosted = (choices.cardExperiences?.[slug] ?? []).filter((i) => experiences[i]);
            const cardName = card?.name ?? "Carta non presente nel catalogo";
            return (
              <li key={slug} className="py-2">
                <label className="flex items-center gap-2 text-sm text-barber-paper/85">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-[#c89d49]"
                    disabled={fixed}
                    checked={inVault}
                    onChange={(e) => update({ vault: e.target.checked ? [...choices.vault, slug] : choices.vault.filter((s) => s !== slug) })}
                  />
                  <span>
                    {inVault ? `${cardName} · in riserva` : card?.data.alwaysLoadout ? `${cardName} · sempre in dotazione` : `Metti in riserva: ${cardName}`}
                  </span>
                </label>
                {boost ? (
                  <fieldset className="ml-7 mt-1 space-y-1">
                    <legend className="text-sm text-barber-paper/70">
                      Esperienze potenziate: {boost.map((v) => `${v.count} con ${signed(v.bonus)}`).join(" oppure ")}
                    </legend>
                    {experiences.map((experience, i) => (
                      <label key={i} className="flex items-center gap-2 text-sm text-barber-paper/85">
                        <input
                          type="checkbox"
                          className="h-5 w-5 shrink-0 accent-[#c89d49]"
                          checked={boosted.includes(i)}
                          disabled={!boosted.includes(i) && boosted.length >= Math.max(...boost.map((v) => v.count))}
                          onChange={(e) =>
                            update({
                              cardExperiences: {
                                ...choices.cardExperiences,
                                [slug]: e.target.checked ? [...boosted, i] : boosted.filter((n) => n !== i),
                              },
                            })
                          }
                        />
                        <span>{experience.name || `Esperienza ${i + 1}`}</span>
                      </label>
                    ))}
                  </fieldset>
                ) : null}
                {choice ? (
                  <fieldset className="ml-7 mt-1 space-y-1">
                    <legend className="text-sm text-barber-paper/70">Vantaggi permanenti ({valid.length}/{choice.pick})</legend>
                    {choice.options.map((option) => (
                      <label key={option.id} className="flex items-center gap-2 text-sm text-barber-paper/85">
                        <input
                          type="checkbox"
                          className="h-5 w-5 shrink-0 accent-[#c89d49]"
                          checked={valid.includes(option.id)}
                          disabled={!valid.includes(option.id) && valid.length >= choice.pick}
                          onChange={(e) =>
                            update({
                              cardOptions: {
                                ...choices.cardOptions,
                                [slug]: e.target.checked ? [...valid, option.id] : valid.filter((id) => id !== option.id),
                              },
                            })
                          }
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </fieldset>
                ) : null}
              </li>
            );
          })}
          {owned.length === 0 ? <li className="text-sm text-barber-paper/60">Nessuna carta scelta.</li> : null}
        </ul>
        {derived && stale ? (
          <button type="button" className="dh-btn mt-2" onClick={() => update({ vault: choices.vault.filter((s) => owned.includes(s)) })}>
            Togli dalla riserva le carte non possedute
          </button>
        ) : null}
      </section>
      {derived ? (
        <section>
          <h3 className="dh-sezione-testa dh-sezione-titolo">Armi ed Esperienze</h3>
          <ul className="text-sm text-barber-paper/85">
            {derived.weapons.map((w) => <li key={w.slug}>{w.name}: danni {w.damage}</li>)}
            {derived.experiences.map((e, i) => <li key={i}>{e.name || "Esperienza senza nome"} {signed(e.bonus)}</li>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
