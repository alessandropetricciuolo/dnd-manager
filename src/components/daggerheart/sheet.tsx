import type { DaggerheartSheet } from "@/app/campaigns/daggerheart-actions";
import { TRAITS, type DhCatalog, type DhEntry, type DhEntryKind, type DhEntryOf, type Feature, type Trait } from "@/lib/daggerheart/catalog";
import type { Derived, SheetDerived } from "@/lib/daggerheart/derive";
import { beastformLines, TRAIT_LABELS } from "@/lib/daggerheart/describe";
import { Insegna, Listino, Sezione, Tratti, Voce } from "@/components/daggerheart/kit";
import { LiveResources } from "@/components/daggerheart/live-resources";

export { TRAIT_LABELS };
export const SUBCLASS_TIER_LABELS: Record<Derived["subclassTier"], string> = {
  base: "Base",
  specialization: "Specializzazione",
  mastery: "Maestria",
};
const DASH = "—";
export const signed = (value: number | null) => (value === null ? DASH : value > 0 ? `+${value}` : String(value));

export const panelClass = "rounded-xl border border-barber-gold/25 bg-barber-dark/60 p-4";
export const headingClass = "font-serif text-base font-bold text-barber-gold";

export const traitValues = (derived: SheetDerived) =>
  TRAITS.map((trait) => ({
    label: TRAIT_LABELS[trait],
    value: signed(derived.traits[trait]),
    segnato: derived.markedTraits.includes(trait),
  }));

export function DefenceList({ derived, className }: { derived: SheetDerived; className?: string }) {
  return (
    <Listino className={className}>
      <Voce etichetta="Evasione" valore={derived.evasion ?? DASH} />
      <Voce etichetta="PF" valore={derived.hp ?? DASH} />
      <Voce etichetta="Stress" valore={derived.stress ?? DASH} />
      <Voce etichetta="Speranza" valore={derived.hope ?? DASH} />
      <Voce etichetta="Armatura" valore={derived.armorScore ?? DASH} />
      <Voce etichetta="Soglia maggiore" valore={derived.thresholds.major ?? DASH} />
      <Voce etichetta="Soglia grave" valore={derived.thresholds.severe ?? DASH} />
      <Voce etichetta="Competenza" valore={derived.proficiency ?? DASH} />
    </Listino>
  );
}

/** Dati che esistono solo sulla scheda trascritta: oro, avanzamenti noti, appunti del Master. */
function ManualRecord({ manual }: { manual: NonNullable<DaggerheartSheet["manual"]> }) {
  const { current, gold } = manual;
  const marks = [
    ["PF segnati", current.hpMarked],
    ["Stress segnati", current.stressMarked],
    ["Armatura segnata", current.armorMarked],
  ] as const;
  return (
    <>
      <Sezione titolo="Oro">
        <Listino>
          <Voce etichetta="Manciate" valore={gold.handfuls ?? DASH} />
          <Voce etichetta="Borse" valore={gold.bags ?? DASH} />
          <Voce etichetta="Forzieri" valore={gold.chests ?? DASH} />
        </Listino>
      </Sezione>
      {marks.some(([, value]) => value !== null) ? (
        <Sezione titolo="Segnati sulla scheda cartacea">
          <Listino>
            {marks.map(([label, value]) => <Voce key={label} etichetta={label} valore={value ?? DASH} />)}
          </Listino>
        </Sezione>
      ) : null}
      {[
        ["Avanzamenti noti", manual.advancements],
        ["Appunti del Master", manual.notes],
      ].map(([title, text]) =>
        text ? (
          <Sezione key={title} titolo={title}>
            <p className="whitespace-pre-line text-sm text-barber-paper/85">{text}</p>
          </Sezione>
        ) : null
      )}
    </>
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
  const { choices, derived, manual } = sheet;
  const catalog: DhCatalog = { version: "", entries: sheet.entries };
  const find = <K extends DhEntryKind>(kind: K, slug: string | null) =>
    catalog.entries.find((e: DhEntry): e is DhEntryOf<K> => e.kind === kind && e.slug === slug);

  const klass = find("class", choices.classSlug);
  const subclass = find("subclass", choices.subclassSlug);
  const ancestry = find("ancestry", choices.ancestrySlug);
  const community = find("community", choices.communitySlug);
  const armor = choices.armor ? find("armor", choices.armor) : undefined;
  const secondClass = derived.multiclass ? find("class", derived.multiclass.classSlug) : undefined;
  const secondSubclass = derived.multiclass ? find("subclass", derived.multiclass.subclassSlug) : undefined;
  const spellcast = (derived.spellcastTraits ?? []).map((t) => TRAIT_LABELS[t]).join(" o ");
  const companion = derived.companion;
  const companionRules = sheet.entries.find((e): e is DhEntryOf<"companion"> => e.kind === "companion");
  const forms = (derived.beastforms ?? []).flatMap((slug) => find("beastform", slug) ?? []);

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
                  subclass
                    ? `${subclass.name}${derived.subclassTier ? ` (${SUBCLASS_TIER_LABELS[derived.subclassTier]})` : ""}`
                    : null,
                  secondClass ? `multiclasse ${secondClass.name} (${secondSubclass?.name ?? ""}, ${derived.multiclass!.domain})` : null,
                  ancestry?.name,
                  community?.name,
                  spellcast ? `Incantatore: ${spellcast}` : null,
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
          {manual ? <ManualRecord manual={manual} /> : null}
        </div>
        <div className="min-w-0 space-y-6">
          <Sezione titolo="Armi e armatura">
            <ul className="max-w-[70ch] space-y-2 text-sm text-barber-paper/85">
              {derived.weapons.map((weapon, index) => {
                const feature = find("weapon", weapon.slug)?.data.feature;
                return (
                  <li key={`${weapon.slug}-${index}`}>
                    <strong>{weapon.name || "Arma senza nome"}</strong>
                    {[
                      weapon.trait ? TRAIT_LABELS[weapon.trait] : "",
                      weapon.range,
                      weapon.damage ? `danni ${weapon.damage}` : "",
                      weapon.burden === null ? "" : weapon.burden === 2 ? "due mani" : "una mano",
                    ]
                      .filter(Boolean)
                      .map((part) => ` · ${part}`)
                      .join("")}
                    {feature ? <p className="text-barber-paper/70">{feature.name}. {feature.text}</p> : null}
                  </li>
                );
              })}
              {armor ? (
                <li>
                  <strong>{armor.name}</strong> · armatura {derived.armorScore ?? DASH}
                  {armor.data.feature ? <p className="text-barber-paper/70">{armor.data.feature.name}. {armor.data.feature.text}</p> : null}
                </li>
              ) : (
                <li>
                  <strong>{choices.armor === null ? "Senza armatura" : manual?.armorName.trim() || "Armatura non compilata"}</strong> · armatura{" "}
                  {derived.armorScore ?? DASH}
                </li>
              )}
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
                ...(derived.subclassTier && derived.subclassTier !== "base" ? (subclass?.data.specialization ?? []) : []),
                ...(derived.subclassTier === "mastery" ? (subclass?.data.mastery ?? []) : []),
              ]}
            />
          </Sezione>
          {secondClass ? (
            <Sezione titolo="Privilegi della multiclasse">
              <Features items={[...secondClass.data.features, ...(secondSubclass?.data.base ?? [])]} />
            </Sezione>
          ) : null}
          {companion ? (
            <Sezione titolo={`Compagno: ${companion.name}`}>
              <div className="max-w-[70ch] space-y-2 text-sm text-barber-paper/85">
                <p>
                  Evasione {companion.evasion ?? DASH} · Stress {companion.stress ?? DASH} · {companion.attack || "Attacco"}:{" "}
                  {companion.range || DASH}, danni {companion.damage || DASH}
                </p>
                <ul>
                  {companion.experiences.map((e, i) => <li key={i}>{e.name} {signed(e.bonus)}</li>)}
                </ul>
                <Features
                  items={companion.options.map((name, i) => ({
                    name: companion.options.indexOf(name) === i ? name : `${name} (${i + 1})`,
                    text: companionRules?.data.options.find((o) => o.name === name)?.text ?? "",
                  }))}
                />
                <Features items={companionRules?.data.features ?? []} />
              </div>
            </Sezione>
          ) : null}
          {forms.length ? (
            <Sezione titolo="Forme bestiali">
              <ul className="max-w-[70ch] divide-y divide-brass-base/20 text-sm">
                {forms.map((form) => (
                  <li key={form.slug} className="space-y-1 py-2 first:pt-0 last:pb-0">
                    <p className="font-semibold text-barber-paper">
                      {form.name} <span className="font-normal text-barber-paper/60">· rango {form.data.tier} · {form.data.examples}</span>
                    </p>
                    {beastformLines(form).map((line) => <p key={line} className="text-barber-paper/80">{line}</p>)}
                    <Features items={form.data.features} />
                  </li>
                ))}
              </ul>
            </Sezione>
          ) : null}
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
