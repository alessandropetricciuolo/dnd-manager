"use client";

/**
 * Trascrizione della scheda cartacea (campagne Long): valori finali, senza ricostruire i livelli.
 * Un campo vuoto resta «non compilato», diverso da zero.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { saveDaggerheartManualCharacter } from "@/app/campaigns/daggerheart-actions";
import { findEntry, TRAITS, type DhCatalog, type DhEntryKind, type DhEntryOf } from "@/lib/daggerheart/catalog";
import { MAX_LEVEL, tierOfLevel } from "@/lib/daggerheart/choices";
import { TRAIT_LABELS } from "@/lib/daggerheart/describe";
import {
  checkManual,
  dhManualSchema,
  diffManual,
  emptyManual,
  SUBCLASS_TIERS,
  type DhManual,
  type ManualWeapon,
} from "@/lib/daggerheart/manual";
import { Avviso, Insegna, Sezione } from "./kit";
import { SUBCLASS_TIER_LABELS } from "./sheet";

const entriesOf = <K extends DhEntryKind>(catalog: DhCatalog, kind: K) =>
  catalog.entries
    .filter((e): e is DhEntryOf<K> => e.kind === kind)
    .sort((a, b) => a.name.localeCompare(b.name, "it"));

const grid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0 text-sm">
      <span className="mb-1 block text-barber-paper/70">{label}</span>
      {children}
    </label>
  );
}

function Testo({ label, value, onChange, max = 100 }: { label: string; value: string; onChange: (v: string) => void; max?: number }) {
  return (
    <Campo label={label}>
      <input className="dh-campo w-full" value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
    </Campo>
  );
}

/** Vuoto = `null` (non compilato). */
function Numero({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <Campo label={label}>
      <input
        type="number"
        inputMode="numeric"
        step={1}
        className="dh-campo w-full"
        value={value ?? ""}
        onChange={(e) => {
          const next = e.target.value === "" ? null : Math.trunc(Number(e.target.value));
          onChange(next === null || Number.isNaN(next) ? null : next);
        }}
      />
    </Campo>
  );
}

function Scelta({
  label,
  value,
  onChange,
  options,
  empty = "Non compilato",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  empty?: string;
}) {
  return (
    <Campo label={label}>
      <select className="dh-campo w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{empty}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Campo>
  );
}

function Area({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Campo label={label}>
      <textarea className="dh-campo w-full" rows={3} maxLength={4000} value={value} onChange={(e) => onChange(e.target.value)} />
    </Campo>
  );
}

function Rimuovi({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="dh-btn dh-btn-quieto" aria-label={label} onClick={onClick}>
      Togli
    </button>
  );
}

type Experience = DhManual["experiences"][number];

function Esperienze({ list, onChange }: { list: Experience[]; onChange: (list: Experience[]) => void }) {
  const set = (i: number, patch: Partial<Experience>) => onChange(list.map((e, n) => (n === i ? { ...e, ...patch } : e)));
  return (
    <div className="space-y-2">
      {list.map((experience, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-[1_1_12rem]">
            <Testo label={`Esperienza ${i + 1}`} value={experience.name} onChange={(name) => set(i, { name })} />
          </div>
          <div className="w-24">
            <Numero label="Bonus" value={experience.bonus} onChange={(bonus) => set(i, { bonus })} />
          </div>
          <Rimuovi label={`Togli l'Esperienza ${i + 1}`} onClick={() => onChange(list.filter((_, n) => n !== i))} />
        </div>
      ))}
      <button type="button" className="dh-btn" onClick={() => onChange([...list, { name: "", bonus: null }])}>
        Aggiungi Esperienza
      </button>
    </div>
  );
}

export function DaggerheartManualForm({
  campaignId,
  catalog,
  characterId,
  initial: saved,
  baseUpdatedAt,
}: {
  campaignId: string;
  catalog: DhCatalog;
  characterId?: string;
  initial?: DhManual;
  baseUpdatedAt?: string;
}) {
  const router = useRouter();
  const [initial] = useState(() => saved ?? emptyManual());
  const [manual, setManual] = useState(initial);
  const [portrait, setPortrait] = useState<File | null>(null);
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restored, setRestored] = useState(false);
  const loaded = useRef(false);
  // La versione salvata fa parte della chiave: una bozza partita da una scheda superata non riaffiora.
  const draftKey = `dh-manual-draft:${campaignId}${characterId ? `:${characterId}:${baseUpdatedAt ?? ""}` : ""}`;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftKey);
      const draft = raw ? dhManualSchema.safeParse(JSON.parse(raw)) : null;
      if (draft?.success) {
        setManual(draft.data);
        setRestored(true);
      }
    } catch {
      // Bozza illeggibile o archivio non disponibile: si riparte dalla scheda salvata.
    }
  }, [draftKey]);

  useEffect(() => {
    // Il primo giro non scrive: la bozza salvata non è ancora stata ripristinata.
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    try {
      if (JSON.stringify(manual) === JSON.stringify(initial)) window.localStorage.removeItem(draftKey);
      else window.localStorage.setItem(draftKey, JSON.stringify(manual));
    } catch {
      // La compilazione funziona anche senza bozza.
    }
  }, [manual, draftKey, initial]);

  const update = (patch: Partial<DhManual>) => {
    setReview(false);
    setManual((current) => ({ ...current, ...patch }));
  };

  const check = useMemo(() => checkManual(catalog, manual), [catalog, manual]);
  const parsed = dhManualSchema.safeParse(manual);
  const errors = [
    ...(parsed.success ? [] : ["Ci sono numeri impossibili: controlla i campi fuori dai limiti del gioco."]),
    ...check.errors,
  ];
  const changes = useMemo(() => (characterId ? diffManual(catalog, initial, manual) : []), [catalog, characterId, initial, manual]);

  const classes = entriesOf(catalog, "class");
  const klass = findEntry(catalog, "class", manual.classSlug);
  const secondClass = manual.multiclass ? findEntry(catalog, "class", manual.multiclass.classSlug) : undefined;
  const options = (list: { slug: string; name: string }[]) => list.map((e) => ({ value: e.slug, label: e.name }));
  const subclasses = (classSlug: string) =>
    options(entriesOf(catalog, "subclass").filter((s) => s.data.classSlug === classSlug));
  const armors = entriesOf(catalog, "armor");
  const weapons = entriesOf(catalog, "weapon");
  const domains: string[] = [
    ...(klass?.data.domains ?? []),
    ...(manual.multiclass?.domain ? [manual.multiclass.domain] : []),
  ];
  const cards = entriesOf(catalog, "domain_card").sort(
    (a, b) => Number(domains.includes(b.data.domain)) - Number(domains.includes(a.data.domain)) || a.data.domain.localeCompare(b.data.domain) || a.data.level - b.data.level
  );
  const groups = Array.from(new Set(cards.map((c) => c.data.domain)));

  const setWeapon = (i: number, patch: Partial<ManualWeapon>) =>
    update({ weapons: manual.weapons.map((w, n) => (n === i ? { ...w, ...patch } : w)) });
  /** Dal catalogo si precompilano i dati dell'arma; restano tutti correggibili. */
  const pickWeapon = (i: number, slug: string) => {
    const entry = findEntry(catalog, "weapon", slug);
    if (!entry) return setWeapon(i, { slug: "" });
    const { data } = entry;
    const dice = manual.proficiency ?? tierOfLevel(manual.level);
    setWeapon(i, {
      slug,
      name: entry.name,
      trait: data.trait === "spellcast" ? null : data.trait,
      range: data.range,
      damage: `${dice}${data.die}${data.bonus > 0 ? `+${data.bonus}` : data.bonus < 0 ? data.bonus : ""}`,
      burden: data.burden,
    });
  };

  const pet = manual.companion;
  const setPet = (patch: Partial<NonNullable<DhManual["companion"]>>) => pet && update({ companion: { ...pet, ...patch } });

  const save = async () => {
    setSaving(true);
    try {
      let form: FormData | undefined;
      if (portrait) {
        form = new FormData();
        form.set("image", portrait);
      }
      const result = await saveDaggerheartManualCharacter(campaignId, { characterId, baseUpdatedAt, manual }, form);
      if (!result.success) {
        toast.error(result.error);
        setSaving(false);
        return;
      }
      try {
        window.localStorage.removeItem(draftKey);
      } catch {}
      toast.success("Personaggio salvato.");
      router.push(`/campaigns/${campaignId}/daggerheart/${result.data.id}`);
      router.refresh();
    } catch {
      toast.error("Salvataggio non riuscito. La bozza resta su questo dispositivo.");
      setSaving(false);
    }
  };

  const submit = () => {
    if (!characterId) return void save();
    if (!changes.length && !portrait) return void toast.info("Nessuna modifica da salvare.");
    setReview(true);
  };

  return (
    <div className="space-y-6 [&_input]:scroll-mb-24 [&_select]:scroll-mb-24 [&_textarea]:scroll-mb-24">
      {restored ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-[3px] border-brass-base bg-guild-oak px-3 py-2 text-sm">
          <span>Bozza ripristinata da questo dispositivo.</span>
          <button
            type="button"
            className="dh-btn dh-btn-quieto"
            onClick={() => {
              update(initial);
              setRestored(false);
            }}
          >
            Scarta bozza
          </button>
        </div>
      ) : null}

      <Insegna>
        <p className="break-words font-serif text-xl font-bold text-barber-gold">{manual.name.trim() || "Senza nome"}</p>
        <p className="text-sm text-barber-paper/70">
          {[klass?.name, `Livello ${manual.level}`, "trascritto dalla scheda cartacea"].filter(Boolean).join(" · ")}
        </p>
      </Insegna>
      <p className="max-w-[70ch] text-sm text-barber-paper/75">
        Copia i valori finali dal foglio. Lascia vuoto ciò che non c&apos;è: resta «non compilato», diverso da zero.
      </p>

      <Sezione titolo="Identità">
        <div className={grid}>
          <Testo label="Nome" value={manual.name} onChange={(name) => update({ name })} />
          <Testo label="Pronomi" value={manual.pronouns} onChange={(pronouns) => update({ pronouns })} />
          <Campo label="Ritratto (facoltativo)">
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="dh-campo w-full" onChange={(e) => setPortrait(e.target.files?.[0] ?? null)} />
          </Campo>
          <Campo label="Livello">
            <select className="dh-campo w-full" value={manual.level} onChange={(e) => update({ level: Number(e.target.value) })}>
              {Array.from({ length: MAX_LEVEL }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </Campo>
          <Scelta label="Classe" empty="Scegli la classe" value={manual.classSlug} options={options(classes)} onChange={(classSlug) => update({ classSlug })} />
          <Scelta label="Sottoclasse" value={manual.subclassSlug} options={subclasses(manual.classSlug)} onChange={(subclassSlug) => update({ subclassSlug })} />
          <Scelta
            label="Grado della sottoclasse"
            value={manual.subclassTier ?? ""}
            options={SUBCLASS_TIERS.map((t) => ({ value: t, label: SUBCLASS_TIER_LABELS[t] }))}
            onChange={(v) => update({ subclassTier: (v || null) as DhManual["subclassTier"] })}
          />
          <Scelta label="Origine" value={manual.ancestrySlug} options={options(entriesOf(catalog, "ancestry"))} onChange={(ancestrySlug) => update({ ancestrySlug })} />
          <Scelta label="Comunità" value={manual.communitySlug} options={options(entriesOf(catalog, "community"))} onChange={(communitySlug) => update({ communitySlug })} />
        </div>
      </Sezione>

      <Sezione titolo="Multiclasse">
        <label className="flex min-h-10 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={!!manual.multiclass}
            onChange={(e) => update({ multiclass: e.target.checked ? { classSlug: "", subclassSlug: "", domain: "" } : null })}
          />
          Il personaggio è multiclasse
        </label>
        {manual.multiclass ? (
          <div className={grid}>
            <Scelta
              label="Seconda classe"
              value={manual.multiclass.classSlug}
              options={options(classes.filter((c) => c.slug !== manual.classSlug))}
              onChange={(classSlug) => update({ multiclass: { classSlug, subclassSlug: "", domain: "" } })}
            />
            <Scelta
              label="Sottoclasse aggiunta"
              value={manual.multiclass.subclassSlug}
              options={subclasses(manual.multiclass.classSlug)}
              onChange={(subclassSlug) => update({ multiclass: { ...manual.multiclass!, subclassSlug } })}
            />
            <Scelta
              label="Dominio aggiunto"
              value={manual.multiclass.domain}
              options={(secondClass?.data.domains ?? []).map((d) => ({ value: d, label: d }))}
              onChange={(domain) => update({ multiclass: { ...manual.multiclass!, domain } })}
            />
          </div>
        ) : null}
      </Sezione>

      <Sezione titolo="Tratti">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {TRAITS.map((trait) => (
            <div key={trait} className="min-w-0 space-y-1">
              <Numero label={TRAIT_LABELS[trait]} value={manual.traits[trait]} onChange={(v) => update({ traits: { ...manual.traits, [trait]: v } })} />
              <label className="flex min-h-10 items-center gap-2 text-xs text-barber-paper/70">
                <input
                  type="checkbox"
                  aria-label={`${TRAIT_LABELS[trait]} segnato`}
                  checked={manual.markedTraits.includes(trait)}
                  onChange={(e) =>
                    update({
                      markedTraits: e.target.checked
                        ? [...manual.markedTraits, trait]
                        : manual.markedTraits.filter((t) => t !== trait),
                    })
                  }
                />
                segnato
              </label>
            </div>
          ))}
        </div>
      </Sezione>

      <Sezione titolo="Difesa e risorse">
        <div className={grid}>
          <Numero label="Evasione" value={manual.evasion} onChange={(evasion) => update({ evasion })} />
          <Numero label="PF (caselle)" value={manual.hp} onChange={(hp) => update({ hp })} />
          <Numero label="Stress (caselle)" value={manual.stress} onChange={(stress) => update({ stress })} />
          <Numero label="Armatura (punteggio)" value={manual.armorScore} onChange={(armorScore) => update({ armorScore })} />
          <Numero label="Soglia Maggiore" value={manual.major} onChange={(major) => update({ major })} />
          <Numero label="Soglia Grave" value={manual.severe} onChange={(severe) => update({ severe })} />
          <Numero label="Competenza" value={manual.proficiency} onChange={(proficiency) => update({ proficiency })} />
          <Numero label="Speranza attuale" value={manual.current.hope} onChange={(hope) => update({ current: { ...manual.current, hope } })} />
        </div>
        <p className="mt-3 text-sm text-barber-paper/70">
          Caselle già segnate sul foglio: la Regia le usa finché il personaggio non ha ancora giocato.
        </p>
        <div className={grid}>
          <Numero label="PF segnati" value={manual.current.hpMarked} onChange={(hpMarked) => update({ current: { ...manual.current, hpMarked } })} />
          <Numero label="Stress segnati" value={manual.current.stressMarked} onChange={(stressMarked) => update({ current: { ...manual.current, stressMarked } })} />
          <Numero label="Armatura segnata" value={manual.current.armorMarked} onChange={(armorMarked) => update({ current: { ...manual.current, armorMarked } })} />
        </div>
      </Sezione>

      <Sezione titolo="Armi e armatura">
        <div className="space-y-4">
          <div className={grid}>
            <Campo label="Armatura indossata">
              <select
                className="dh-campo w-full"
                value={manual.armor === null ? "-" : manual.armor}
                onChange={(e) => update({ armor: e.target.value === "-" ? null : e.target.value })}
              >
                <option value="">Non compilata o non in catalogo</option>
                <option value="-">Senza armatura</option>
                {armors.map((a) => <option key={a.slug} value={a.slug}>{a.name} (rango {a.data.tier})</option>)}
              </select>
            </Campo>
            {manual.armor === "" ? (
              <Testo label="Nome dell'armatura non in catalogo" value={manual.armorName} onChange={(armorName) => update({ armorName })} />
            ) : null}
          </div>
          {manual.weapons.map((weapon, i) => (
            <fieldset key={i} className="min-w-0 space-y-2 border-t border-brass-base/20 pt-3">
              <legend className="text-sm font-semibold text-barber-paper">Arma {i + 1}</legend>
              <div className={grid}>
                <Scelta
                  label="Dal catalogo"
                  empty="Scritta a mano"
                  value={weapon.slug}
                  options={weapons.map((w) => ({ value: w.slug, label: `${w.name} (rango ${w.data.tier})` }))}
                  onChange={(slug) => pickWeapon(i, slug)}
                />
                <Testo label="Nome" value={weapon.name} onChange={(name) => setWeapon(i, { name })} />
                <Campo label="Posizione">
                  <select className="dh-campo w-full" value={weapon.slot} onChange={(e) => setWeapon(i, { slot: e.target.value as ManualWeapon["slot"] })}>
                    <option value="primary">Primaria</option>
                    <option value="secondary">Secondaria</option>
                  </select>
                </Campo>
                <Scelta
                  label="Tratto"
                  value={weapon.trait ?? ""}
                  options={TRAITS.map((t) => ({ value: t, label: TRAIT_LABELS[t] }))}
                  onChange={(v) => setWeapon(i, { trait: (v || null) as ManualWeapon["trait"] })}
                />
                <Testo label="Portata" value={weapon.range} onChange={(range) => setWeapon(i, { range })} />
                <Testo label="Danni" value={weapon.damage} onChange={(damage) => setWeapon(i, { damage })} />
                <Scelta
                  label="Mani"
                  value={weapon.burden ? String(weapon.burden) : ""}
                  options={[{ value: "1", label: "Una mano" }, { value: "2", label: "Due mani" }]}
                  onChange={(v) => setWeapon(i, { burden: v === "1" ? 1 : v === "2" ? 2 : null })}
                />
              </div>
              <Rimuovi label={`Togli l'arma ${i + 1}`} onClick={() => update({ weapons: manual.weapons.filter((_, n) => n !== i) })} />
            </fieldset>
          ))}
          <button
            type="button"
            className="dh-btn"
            disabled={manual.weapons.length >= 6}
            onClick={() =>
              update({
                weapons: [
                  ...manual.weapons,
                  { slot: manual.weapons.length ? "secondary" : "primary", slug: "", name: "", trait: null, range: "", damage: "", burden: null },
                ],
              })
            }
          >
            Aggiungi arma
          </button>
        </div>
      </Sezione>

      <Sezione titolo="Esperienze">
        <Esperienze list={manual.experiences} onChange={(experiences) => update({ experiences })} />
      </Sezione>

      <Sezione titolo="Carte dominio">
        <div className="space-y-3">
          <ul className="divide-y divide-brass-base/20">
            {manual.cards.map((card, i) => {
              const entry = findEntry(catalog, "domain_card", card.slug);
              return (
                <li key={card.slug} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-[1_1_12rem] break-words">
                    {entry ? `${entry.name} · ${entry.data.domain} · livello ${entry.data.level}` : card.slug}
                  </span>
                  <select
                    className="dh-campo"
                    aria-label={`Dove si trova ${entry?.name ?? card.slug}`}
                    value={card.place}
                    onChange={(e) =>
                      update({ cards: manual.cards.map((c, n) => (n === i ? { ...c, place: e.target.value as DhManual["cards"][number]["place"] } : c)) })
                    }
                  >
                    <option value="loadout">Dotazione</option>
                    <option value="vault">Riserva</option>
                    <option value="removed">Rimossa</option>
                  </select>
                  <Rimuovi label={`Togli ${entry?.name ?? card.slug}`} onClick={() => update({ cards: manual.cards.filter((_, n) => n !== i) })} />
                </li>
              );
            })}
          </ul>
          <Campo label="Aggiungi una carta">
            <select
              className="dh-campo w-full"
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                const inLoadout = manual.cards.filter((c) => c.place === "loadout").length;
                update({ cards: [...manual.cards, { slug: e.target.value, place: inLoadout < 5 ? "loadout" : "vault" }] });
              }}
            >
              <option value="">Scegli dal catalogo</option>
              {groups.map((domain) => (
                <optgroup key={domain} label={domain}>
                  {cards
                    .filter((c) => c.data.domain === domain && !manual.cards.some((owned) => owned.slug === c.slug))
                    .map((c) => <option key={c.slug} value={c.slug}>{c.data.level} · {c.name}</option>)}
                </optgroup>
              ))}
            </select>
          </Campo>
        </div>
      </Sezione>

      <Sezione titolo="Compagno">
        <label className="flex min-h-10 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={!!pet}
            onChange={(e) =>
              update({
                companion: e.target.checked
                  ? { name: "", attack: "", evasion: null, stress: null, damage: "", range: "", experiences: [] }
                  : null,
              })
            }
          />
          Ha un compagno
        </label>
        {pet ? (
          <div className="space-y-3">
            <div className={grid}>
              <Testo label="Nome del compagno" value={pet.name} onChange={(name) => setPet({ name })} />
              <Testo label="Attacco" value={pet.attack} onChange={(attack) => setPet({ attack })} />
              <Numero label="Evasione del compagno" value={pet.evasion} onChange={(evasion) => setPet({ evasion })} />
              <Numero label="Stress del compagno" value={pet.stress} onChange={(stress) => setPet({ stress })} />
              <Testo label="Danni" value={pet.damage} onChange={(damage) => setPet({ damage })} />
              <Testo label="Portata" value={pet.range} onChange={(range) => setPet({ range })} />
            </div>
            <Esperienze list={pet.experiences} onChange={(experiences) => setPet({ experiences })} />
          </div>
        ) : null}
      </Sezione>

      <Sezione titolo="Oro">
        <div className="grid grid-cols-3 gap-3">
          <Numero label="Manciate" value={manual.gold.handfuls} onChange={(handfuls) => update({ gold: { ...manual.gold, handfuls } })} />
          <Numero label="Borse" value={manual.gold.bags} onChange={(bags) => update({ gold: { ...manual.gold, bags } })} />
          <Numero label="Forzieri" value={manual.gold.chests} onChange={(chests) => update({ gold: { ...manual.gold, chests } })} />
        </div>
      </Sezione>

      <Sezione titolo="Appunti e storia">
        <div className="space-y-3">
          <Area label="Avanzamenti noti" value={manual.advancements} onChange={(advancements) => update({ advancements })} />
          <Area label="Appunti del Master e correzioni (visibili al giocatore)" value={manual.notes} onChange={(notes) => update({ notes })} />
          <Area label="Descrizione" value={manual.description} onChange={(description) => update({ description })} />
          <Area label="Background" value={manual.background} onChange={(background) => update({ background })} />
          <Area label="Legami" value={manual.bonds} onChange={(bonds) => update({ bonds })} />
        </div>
      </Sezione>

      {errors.length > 0 ? (
        <Avviso role="alert">
          <p className="font-semibold">Da correggere prima di salvare</p>
          <ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </Avviso>
      ) : null}
      {check.warnings.length > 0 ? (
        <Avviso role="status">
          <p className="font-semibold">Da controllare sul foglio (si può salvare)</p>
          <ul>{check.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </Avviso>
      ) : null}
      {check.missing.length > 0 ? (
        <p className="max-w-[70ch] text-sm text-barber-paper/70">Non compilati: {check.missing.join(", ")}.</p>
      ) : null}

      {review ? (
        <Sezione titolo="Prima e dopo">
          <ul className="divide-y divide-brass-base/20 text-sm">
            {changes.map((change) => (
              <li key={change.label} className="grid gap-x-4 gap-y-1 break-words py-2 sm:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)]">
                <strong>{change.label}</strong>
                <span className="text-barber-paper/60"><span className="sr-only">Prima: </span>{change.before}</span>
                <span><span aria-hidden="true">→ </span><span className="sr-only">Dopo: </span>{change.after}</span>
              </li>
            ))}
            {portrait ? <li className="py-2"><strong>Ritratto</strong>: nuovo file {portrait.name}</li> : null}
          </ul>
        </Sezione>
      ) : null}

      {/* Su telefono il margine destro lascia libero il pulsante delle preferenze cookie. */}
      <div className="sticky bottom-0 z-10 flex justify-end gap-2 border-t border-brass-base/30 bg-guild-void py-2 pr-14 min-[900px]:pr-0">
        {review ? (
          <>
            <button type="button" className="dh-btn" disabled={saving} onClick={() => setReview(false)}>Torna a correggere</button>
            <button type="button" className="dh-btn dh-btn-primario" disabled={saving || errors.length > 0} onClick={save}>
              {saving ? "Salvataggio…" : "Conferma e salva"}
            </button>
          </>
        ) : (
          <button type="button" className="dh-btn dh-btn-primario" disabled={saving || errors.length > 0} onClick={submit}>
            {saving ? "Salvataggio…" : characterId ? "Rivedi le modifiche" : "Salva personaggio"}
          </button>
        )}
      </div>
    </div>
  );
}
