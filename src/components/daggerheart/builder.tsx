"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { saveDaggerheartCharacter } from "@/app/campaigns/daggerheart-actions";
import { findEntry, type DhCatalog } from "@/lib/daggerheart/catalog";
import { dhChoicesSchema, type DhChoices } from "@/lib/daggerheart/choices";
import { companionSince, derive, type Issue } from "@/lib/daggerheart/derive";
import { cn } from "@/lib/utils";
import { Avviso, Insegna, Listino, Sezione, Voce } from "./kit";
import {
  ClassStep,
  entriesOf,
  EquipmentStep,
  ExperiencesStep,
  HeritageStep,
  IdentityStep,
  SummaryStep,
  TraitsStep,
} from "./builder-steps";
import { CompanionStep } from "./companion-step";
import { LevelUpStep } from "./level-up-step";
import { DefenceList, DerivedStats, traitValues } from "./sheet";

function emptyChoices(catalog: DhCatalog): DhChoices {
  const classes = entriesOf(catalog, "class");
  return {
    level: 1,
    classSlug: classes.length === 1 ? classes[0].slug : "",
    subclassSlug: "",
    ancestrySlug: "",
    communitySlug: "",
    name: "",
    pronouns: "",
    description: "",
    background: "",
    bonds: "",
    traits: { agility: 0, strength: 0, finesse: 0, instinct: 0, presence: 0, knowledge: 0 },
    primaryWeapon: "",
    secondaryWeapon: null,
    armor: "",
    experiences: ["", ""],
    cards: ["", ""],
    levelUps: [],
    vault: [],
  };
}

function stepOfIssue(issue: Issue, level: number): string {
  const { code } = issue;
  if (issue.level !== undefined) {
    if (issue.level > level) return "class";
    return issue.level === 1 ? "cards" : `level-${issue.level}`;
  }
  if (code.startsWith("companion")) return "companion";
  if (code === "name_missing") return "identity";
  if (code === "traits_invalid") return "traits";
  if (code === "ancestry_missing" || code === "community_missing") return "heritage";
  if (code.startsWith("armor") || code.startsWith("weapon")) return "equipment";
  if (code === "vault_unknown" || code === "loadout_full" || code === "card_options" || code === "card_experiences") return "summary";
  return "class";
}

export function DaggerheartBuilder({
  campaignId,
  catalog,
  characterId,
  initialChoices,
}: {
  campaignId: string;
  catalog: DhCatalog;
  characterId?: string;
  initialChoices?: DhChoices;
}) {
  const router = useRouter();
  const [initial] = useState(() => initialChoices ?? emptyChoices(catalog));
  const [choices, setChoices] = useState(initial);
  const [stepId, setStepId] = useState("class");
  const [portrait, setPortrait] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [restored, setRestored] = useState(false);
  const loaded = useRef(false);
  const draftKey = `dh-draft:${campaignId}${characterId ? `:${characterId}` : ""}`;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftKey);
      const draft = raw ? dhChoicesSchema.safeParse(JSON.parse(raw)) : null;
      if (draft?.success) {
        setChoices(draft.data);
        setRestored(true);
      }
    } catch {
      // Bozza illeggibile o archivio non disponibile: si parte da zero.
    }
  }, [draftKey]);

  useEffect(() => {
    // Il primo giro non scrive: la bozza salvata non è ancora stata ripristinata.
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    try {
      if (JSON.stringify(choices) === JSON.stringify(initial)) window.localStorage.removeItem(draftKey);
      else window.localStorage.setItem(draftKey, JSON.stringify(choices));
    } catch {
      // La creazione funziona anche senza bozza.
    }
  }, [choices, draftKey, initial]);

  const update = (patch: Partial<DhChoices>) => setChoices((current) => ({ ...current, ...patch }));
  const { derived, issues } = useMemo(() => derive(catalog, choices), [catalog, choices]);

  const steps = [
    { id: "class", title: "Livello e classe" },
    { id: "heritage", title: "Origine e comunità" },
    { id: "identity", title: "Identità" },
    { id: "traits", title: "Tratti" },
    { id: "equipment", title: "Armi e armatura" },
    { id: "cards", title: "Esperienze e carte" },
    ...Array.from({ length: choices.level - 1 }, (_, i) => ({ id: `level-${i + 2}`, title: `Livello ${i + 2}` })),
    ...(companionSince(catalog, choices) !== undefined ? [{ id: "companion", title: "Compagno" }] : []),
    { id: "summary", title: "Riepilogo" },
  ];
  const index = Math.max(0, steps.findIndex((s) => s.id === stepId));
  const step = steps[index];
  const issuesOf = (id: string) => issues.filter((i) => stepOfIssue(i, choices.level) === id);
  const shown = step.id === "summary" ? issues : issuesOf(step.id);
  const props = { catalog, choices, update };

  const discard = () => {
    setChoices(initial);
    setRestored(false);
    setStepId("class");
  };

  const save = async () => {
    setSaving(true);
    try {
      let form: FormData | undefined;
      if (portrait) {
        form = new FormData();
        form.set("image", portrait);
      }
      const result = await saveDaggerheartCharacter(campaignId, { characterId, choices }, form);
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

  const incomplete = (id: string) => issuesOf(id).length > 0;

  const stepList = (
    <ol className="divide-y divide-brass-base/20">
      {steps.map((s, i) => (
        <li key={s.id}>
          <button
            type="button"
            aria-current={s.id === step.id ? "step" : undefined}
            onClick={(e) => {
              setStepId(s.id);
              e.currentTarget.closest("details")?.removeAttribute("open");
            }}
            className={cn(
              "flex min-h-10 w-full items-center gap-2 border-l-2 px-2 py-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-base",
              s.id === step.id
                ? "border-brass-base bg-guild-oak font-semibold text-barber-gold"
                : "border-transparent text-barber-paper/70 hover:text-barber-paper"
            )}
          >
            <span className="w-5 shrink-0 text-right tabular-nums">{i + 1}.</span>
            <span className="min-w-0 flex-1 break-words">{s.title}</span>
            {incomplete(s.id) ? (
              <>
                <span aria-hidden="true" className="text-amber-400">◆</span>
                <span className="sr-only"> (da completare)</span>
              </>
            ) : null}
          </button>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="space-y-4">
      {restored ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-[3px] border-brass-base bg-guild-oak px-3 py-2 text-sm text-barber-paper">
          <span>Bozza ripristinata da questo dispositivo.</span>
          <button type="button" className="dh-btn dh-btn-quieto" onClick={discard}>Scarta bozza</button>
        </div>
      ) : null}

      <div className="space-y-4 min-[900px]:grid min-[900px]:grid-cols-[13rem_minmax(0,1fr)_16rem] min-[900px]:gap-6 min-[900px]:space-y-0">
        <nav aria-label="Passi della creazione" className="min-w-0">
          <div className="space-y-2 min-[900px]:hidden">
            <p className="text-sm font-semibold text-barber-paper">
              Passo {index + 1} di {steps.length} · {step.title}
            </p>
            <div aria-hidden="true" className="flex h-2 items-center gap-1">
              {steps.map((s) => (
                <span
                  key={s.id}
                  className={cn(
                    "min-w-0 flex-1",
                    s.id === step.id ? "h-2 bg-brass-base" : incomplete(s.id) ? "h-1 bg-amber-400/70" : "h-1 bg-barber-paper/25"
                  )}
                />
              ))}
            </div>
            <details>
              <summary className="min-h-10 cursor-pointer py-2 text-sm text-barber-gold">Tutti i passi</summary>
              {stepList}
            </details>
          </div>
          <div className="hidden min-[900px]:sticky min-[900px]:top-24 min-[900px]:block">{stepList}</div>
        </nav>

        <div className="min-w-0 space-y-4 [&_input]:scroll-mb-24 [&_select]:scroll-mb-24 [&_textarea]:scroll-mb-24">
          {derived ? (
            <details className="border-y border-brass-base/30 py-2 min-[900px]:hidden" open={step.id === "summary" || undefined}>
              <summary className="cursor-pointer text-sm text-barber-paper">
                Anteprima: Evasione {derived.evasion} · PF {derived.hp} · Stress {derived.stress} · Soglie {derived.thresholds.major}/
                {derived.thresholds.severe}
              </summary>
              <div className="mt-3">
                <DerivedStats derived={derived} />
              </div>
            </details>
          ) : null}

          <Sezione titolo={step.title} className="break-words">
            <div className="space-y-4">
              {shown.length > 0 ? (
                <Avviso role="status">
                  <ul className="space-y-1">
                    {shown.map((issue, i) => (
                      <li key={i}>{issue.level ? `Livello ${issue.level}: ` : ""}{issue.message}</li>
                    ))}
                  </ul>
                </Avviso>
              ) : null}
              {step.id === "class" ? <ClassStep {...props} /> : null}
              {step.id === "heritage" ? <HeritageStep {...props} /> : null}
              {/* Sempre montato per non perdere il file scelto cambiando passo. */}
              <div hidden={step.id !== "identity"}>
                <IdentityStep {...props} onPortrait={setPortrait} />
              </div>
              {step.id === "traits" ? <TraitsStep {...props} /> : null}
              {step.id === "equipment" ? <EquipmentStep {...props} /> : null}
              {step.id === "cards" ? <ExperiencesStep {...props} /> : null}
              {step.id.startsWith("level-") ? <LevelUpStep key={step.id} {...props} level={Number(step.id.slice(6))} /> : null}
              {step.id === "companion" ? <CompanionStep {...props} /> : null}
              {step.id === "summary" ? <SummaryStep {...props} derived={derived} /> : null}
            </div>
          </Sezione>

          {/* Su telefono il margine destro lascia libero il pulsante delle preferenze cookie. */}
          <div className="sticky bottom-0 z-10 flex justify-between gap-2 border-t border-brass-base/30 bg-guild-void py-2 pr-14 min-[900px]:pr-0">
            <button type="button" className="dh-btn" disabled={index === 0} onClick={() => setStepId(steps[index - 1].id)}>
              Indietro
            </button>
            {step.id === "summary" ? (
              <button type="button" className="dh-btn dh-btn-primario flex-1 min-[900px]:flex-none" disabled={saving || !derived || issues.length > 0} onClick={save}>
                {saving ? "Salvataggio…" : "Conferma e salva"}
              </button>
            ) : (
              <button type="button" className="dh-btn dh-btn-primario flex-1 min-[900px]:flex-none" onClick={() => setStepId(steps[index + 1].id)}>Avanti</button>
            )}
          </div>
        </div>

        <aside aria-label="Anteprima" className="hidden min-w-0 min-[900px]:block">
          {/* Scorre da sola se è più alta della finestra, anche da tastiera. */}
          <div
            tabIndex={0}
            className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto overscroll-contain pb-12 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-base"
          >
            <Insegna>
              <p className="break-words font-serif text-xl font-bold text-barber-gold">{choices.name.trim() || "Senza nome"}</p>
              <p className="mb-2 text-sm text-barber-paper/70">
                {[findEntry(catalog, "class", choices.classSlug)?.name, `Livello ${choices.level}`].filter(Boolean).join(" · ")}
              </p>
              {derived ? (
                <>
                  <Listino className="border-b border-brass-base/20">
                    {traitValues(derived).map((t) => (
                      <Voce key={t.label} etichetta={t.segnato ? `${t.label} ◆ segnato` : t.label} valore={t.value} />
                    ))}
                  </Listino>
                  <DefenceList derived={derived} />
                </>
              ) : null}
            </Insegna>
          </div>
        </aside>
      </div>
    </div>
  );
}
