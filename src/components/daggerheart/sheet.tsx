import type { DaggerheartSheet } from "@/app/campaigns/daggerheart-actions";
import { Button } from "@/components/ui/button";
import { TRAITS, type DhCatalog, type DhEntry, type DhEntryKind, type DhEntryOf, type Feature, type Trait } from "@/lib/daggerheart/catalog";
import type { Derived } from "@/lib/daggerheart/derive";
import { LiveResources } from "@/components/daggerheart/live-resources";

export const TRAIT_LABELS: Record<Trait, string> = {
  agility: "Agilità",
  strength: "Forza",
  finesse: "Astuzia",
  instinct: "Istinto",
  presence: "Presenza",
  knowledge: "Conoscenza",
};
export const SUBCLASS_TIER_LABELS: Record<Derived["subclassTier"], string> = {
  base: "Base",
  specialization: "Specializzazione",
  mastery: "Maestria",
};
export const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

export const panelClass = "rounded-xl border border-barber-gold/25 bg-barber-dark/60 p-4";
export const headingClass = "font-serif text-base font-bold text-barber-gold";

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-barber-gold/20 px-2 py-1.5 text-center">
      <dt className="text-[11px] uppercase tracking-wide text-barber-paper/60">{label}</dt>
      <dd className="text-lg font-bold text-barber-paper">{value}</dd>
    </div>
  );
}

/** Valori calcolati: usati sia dall'anteprima della creazione sia dalla scheda. */
export function DerivedStats({ derived }: { derived: Derived }) {
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {TRAITS.map((trait) => (
          <Stat
            key={trait}
            label={TRAIT_LABELS[trait]}
            value={`${signed(derived.traits[trait])}${derived.markedTraits.includes(trait) ? " •" : ""}`}
          />
        ))}
      </dl>
      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        <Stat label="Evasione" value={derived.evasion} />
        <Stat label="PF" value={derived.hp} />
        <Stat label="Stress" value={derived.stress} />
        <Stat label="Speranza" value={derived.hope} />
        <Stat label="Armatura" value={derived.armorScore} />
        <Stat label="Soglia maggiore" value={derived.thresholds.major} />
        <Stat label="Soglia grave" value={derived.thresholds.severe} />
        <Stat label="Competenza" value={derived.proficiency} />
      </dl>
    </div>
  );
}

function Features({ items }: { items: (Feature | undefined)[] }) {
  return (
    <ul className="mt-2 space-y-2 text-sm">
      {items.flatMap((feature) =>
        feature ? (
          <li key={feature.name}>
            <strong className="text-barber-paper">{feature.name}.</strong>{" "}
            <span className="whitespace-pre-line text-barber-paper/80">{feature.text}</span>
          </li>
        ) : (
          []
        )
      )}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={panelClass}>
      <h2 className={headingClass}>{title}</h2>
      {children}
    </section>
  );
}

export function DaggerheartSheetView({ sheet }: { sheet: DaggerheartSheet }) {
  const { choices, derived } = sheet;
  const catalog: DhCatalog = { version: "", entries: sheet.entries };
  const find = <K extends DhEntryKind>(kind: K, slug: string | null) =>
    catalog.entries.find((e: DhEntry): e is DhEntryOf<K> => e.kind === kind && e.slug === slug);

  const klass = find("class", choices.classSlug);
  const subclass = find("subclass", choices.subclassSlug);
  const ancestry = find("ancestry", choices.ancestrySlug);
  const community = find("community", choices.communitySlug);
  const armor = find("armor", choices.armor);

  const cardList = (slugs: string[]) => (
    <ul className="mt-2 space-y-3 text-sm">
      {slugs.map((slug) => {
        const card = find("domain_card", slug);
        return card ? (
          <li key={slug}>
            <p className="font-semibold text-barber-paper">
              {card.name}{" "}
              <span className="font-normal text-barber-paper/60">
                · {card.data.domain} · livello {card.data.level} · richiamo {card.data.recallCost}
              </span>
            </p>
            <p className="whitespace-pre-line text-barber-paper/80">{card.data.text}</p>
          </li>
        ) : null;
      })}
      {slugs.length === 0 ? <li className="text-barber-paper/60">Nessuna carta.</li> : null}
    </ul>
  );

  return (
    <article className="space-y-4 break-words">
      <header className="flex flex-wrap items-start gap-3">
        {sheet.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={sheet.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
        ) : null}
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-2xl font-bold text-barber-gold">{choices.name}</h1>
          <p className="text-sm text-barber-paper/75">
            {[
              choices.pronouns,
              `Livello ${derived.level}`,
              klass?.name,
              subclass ? `${subclass.name} (${SUBCLASS_TIER_LABELS[derived.subclassTier]})` : null,
              ancestry?.name,
              community?.name,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <a href={`/api/daggerheart-sheet?characterId=${encodeURIComponent(sheet.id)}`} target="_blank" rel="noopener noreferrer">
            Scarica PDF
          </a>
        </Button>
      </header>

      <DerivedStats derived={derived} />

      <LiveResources characterId={sheet.id} />

      <Section title="Armi e armatura">
        <ul className="mt-2 space-y-2 text-sm text-barber-paper/85">
          {derived.weapons.map((weapon) => {
            const feature = find("weapon", weapon.slug)?.data.feature;
            return (
              <li key={weapon.slug}>
                <strong>{weapon.name}</strong> · {TRAIT_LABELS[weapon.trait]} · {weapon.range} · danni {weapon.damage} ·{" "}
                {weapon.burden === 2 ? "due mani" : "una mano"}
                {feature ? <p className="text-barber-paper/70">{feature.name}. {feature.text}</p> : null}
              </li>
            );
          })}
          {armor ? (
            <li>
              <strong>{armor.name}</strong> · armatura {derived.armorScore}
              {armor.data.feature ? <p className="text-barber-paper/70">{armor.data.feature.name}. {armor.data.feature.text}</p> : null}
            </li>
          ) : null}
        </ul>
      </Section>

      <Section title="Esperienze">
        <ul className="mt-2 text-sm text-barber-paper/85">
          {derived.experiences.map((experience, index) => (
            <li key={index}>{experience.name} {signed(experience.bonus)}</li>
          ))}
        </ul>
      </Section>

      <Section title="Privilegi di classe">
        <Features items={[klass?.data.hopeFeature, ...(klass?.data.features ?? [])]} />
      </Section>
      <Section title="Privilegi di sottoclasse">
        <Features
          items={[
            ...(subclass?.data.base ?? []),
            ...(derived.subclassTier !== "base" ? (subclass?.data.specialization ?? []) : []),
            ...(derived.subclassTier === "mastery" ? (subclass?.data.mastery ?? []) : []),
          ]}
        />
      </Section>
      <Section title="Origine e comunità">
        <Features items={[...(ancestry?.data.features ?? []), ...(community?.data.features ?? [])]} />
      </Section>

      <Section title="Carte in dotazione">{cardList(derived.loadout)}</Section>
      {derived.vault.length > 0 ? <Section title="Carte in riserva">{cardList(derived.vault)}</Section> : null}

      {klass?.data.items.length ? (
        <Section title="Oggetti">
          <ul className="mt-2 list-inside list-disc text-sm text-barber-paper/85">
            {klass.data.items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </Section>
      ) : null}

      {[
        ["Descrizione", choices.description],
        ["Background", choices.background],
        ["Legami", choices.bonds],
      ].map(([title, text]) =>
        text ? (
          <Section key={title} title={title}>
            <p className="mt-2 whitespace-pre-line text-sm text-barber-paper/85">{text}</p>
          </Section>
        ) : null
      )}
    </article>
  );
}
