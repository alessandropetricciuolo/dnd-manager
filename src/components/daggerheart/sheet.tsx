import type { DaggerheartSheet } from "@/app/campaigns/daggerheart-actions";
import { TRAITS, type DhCatalog, type DhEntry, type DhEntryKind, type DhEntryOf, type Feature, type Trait } from "@/lib/daggerheart/catalog";
import type { Derived } from "@/lib/daggerheart/derive";
import { Insegna, Listino, Sezione, Tratti, Voce } from "@/components/daggerheart/kit";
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

export const traitValues = (derived: Derived) =>
  TRAITS.map((trait) => ({
    label: TRAIT_LABELS[trait],
    value: signed(derived.traits[trait]),
    segnato: derived.markedTraits.includes(trait),
  }));

export function DefenceList({ derived, className }: { derived: Derived; className?: string }) {
  return (
    <Listino className={className}>
      <Voce etichetta="Evasione" valore={derived.evasion} />
      <Voce etichetta="PF" valore={derived.hp} />
      <Voce etichetta="Stress" valore={derived.stress} />
      <Voce etichetta="Speranza" valore={derived.hope} />
      <Voce etichetta="Armatura" valore={derived.armorScore} />
      <Voce etichetta="Soglia maggiore" valore={derived.thresholds.major} />
      <Voce etichetta="Soglia grave" valore={derived.thresholds.severe} />
      <Voce etichetta="Competenza" valore={derived.proficiency} />
    </Listino>
  );
}

/** Valori calcolati: usati dall'anteprima della creazione. */
export function DerivedStats({ derived }: { derived: Derived }) {
  return (
    <div className="space-y-3">
      <Tratti valori={traitValues(derived)} />
      <DefenceList derived={derived} className="sm:grid sm:grid-cols-2 sm:gap-x-8" />
    </div>
  );
}

function Features({ items }: { items: (Feature | undefined)[] }) {
  return (
    <ul className="max-w-[70ch] space-y-2 text-sm">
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
    <ul className="max-w-[70ch] divide-y divide-brass-base/20 text-sm">
      {slugs.map((slug) => {
        const card = find("domain_card", slug);
        return card ? (
          <li key={slug} className="py-2 first:pt-0 last:pb-0">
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
    <article className="space-y-6 break-words">
      <header>
        <Insegna>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            {sheet.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sheet.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-full border border-brass-base object-cover" />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-brass-base font-serif text-3xl font-bold text-barber-gold"
              >
                {choices.name.trim().charAt(0)}
              </span>
            )}
            <div className="min-w-0 flex-1 basis-40">
              <h1 className="font-serif text-[1.75rem] font-bold leading-tight text-barber-gold">{choices.name}</h1>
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
            <a
              className="dh-btn"
              href={`/api/daggerheart-sheet?characterId=${encodeURIComponent(sheet.id)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Scarica PDF
            </a>
          </div>
        </Insegna>
      </header>

      <Tratti valori={traitValues(derived)} />

      <div className="space-y-6 min-[900px]:grid min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] min-[900px]:items-start min-[900px]:gap-8 min-[900px]:space-y-0">
        <div className="min-w-0 space-y-6">
          <LiveResources characterId={sheet.id} />
          <Sezione titolo="Difesa">
            <DefenceList derived={derived} />
          </Sezione>
        </div>
        <div className="min-w-0 space-y-6">
          <Sezione titolo="Armi e armatura">
            <ul className="max-w-[70ch] space-y-2 text-sm text-barber-paper/85">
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
          </Sezione>

          <Sezione titolo="Esperienze">
            <ul className="text-sm text-barber-paper/85">
              {derived.experiences.map((experience, index) => (
                <li key={index}>{experience.name} {signed(experience.bonus)}</li>
              ))}
            </ul>
          </Sezione>

          <Sezione titolo="Privilegi di classe">
            <Features items={[klass?.data.hopeFeature, ...(klass?.data.features ?? [])]} />
          </Sezione>
          <Sezione titolo="Privilegi di sottoclasse">
            <Features
              items={[
                ...(subclass?.data.base ?? []),
                ...(derived.subclassTier !== "base" ? (subclass?.data.specialization ?? []) : []),
                ...(derived.subclassTier === "mastery" ? (subclass?.data.mastery ?? []) : []),
              ]}
            />
          </Sezione>
          <Sezione titolo="Origine e comunità">
            <Features items={[...(ancestry?.data.features ?? []), ...(community?.data.features ?? [])]} />
          </Sezione>

          <Sezione titolo="Carte in dotazione">{cardList(derived.loadout)}</Sezione>
          {derived.vault.length > 0 ? <Sezione titolo="Carte in riserva">{cardList(derived.vault)}</Sezione> : null}

          {klass?.data.items.length ? (
            <Sezione titolo="Oggetti">
              <ul className="list-inside list-disc text-sm text-barber-paper/85">
                {klass.data.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </Sezione>
          ) : null}

          {[
            ["Descrizione", choices.description],
            ["Background", choices.background],
            ["Legami", choices.bonds],
          ].map(([title, text]) =>
            text ? (
              <Sezione key={title} titolo={title!}>
                <p className="whitespace-pre-line text-sm text-barber-paper/85">{text}</p>
              </Sezione>
            ) : null
          )}
        </div>
      </div>
    </article>
  );
}
