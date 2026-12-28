"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { saveDaggerheartCharacter } from "@/app/campaigns/daggerheart-actions";
import { Button } from "@/components/ui/button";
import type { DhCatalog } from "@/lib/daggerheart/catalog";
import { dhChoicesSchema, type DhChoices } from "@/lib/daggerheart/choices";
import { derive, type Issue } from "@/lib/daggerheart/derive";
import { cn } from "@/lib/utils";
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
import { LevelUpStep } from "./level-up-step";
import { DerivedStats, headingClass, panelClass } from "./sheet";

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
  if (code === "name_missing") return "identity";
  if (code === "traits_invalid") return "traits";
  if (code === "ancestry_missing" || code === "community_missing") return "heritage";
  if (code.startsWith("armor") || code.startsWith("weapon")) return "equipment";
  if (code === "vault_unknown" || code === "loadout_full" || code === "card_options") return "summary";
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

  return (
    <div className="space-y-4">
      {restored ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-barber-gold/40 bg-barber-gold/10 px-3 py-2 text-sm text-barber-paper">
          <span>Bozza ripristinata da questo dispositivo.</span>
          <Button type="button" variant="ghost" size="sm" onClick={discard}>Scarta bozza</Button>
        </div>
      ) : null}

      <nav aria-label="Passi della creazione" className="flex flex-wrap gap-1.5">
        {steps.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-current={s.id === step.id ? "step" : undefined}
            onClick={() => setStepId(s.id)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs",
              s.id === step.id ? "border-barber-gold bg-barber-gold/20 text-barber-gold" : "border-barber-gold/25 text-barber-paper/70"
            )}
          >
            {i + 1}. {s.title}
            {issuesOf(s.id).length > 0 ? <span className="ml-1 text-amber-400" aria-label="da completare">●</span> : null}
          </button>
        ))}
      </nav>

      {derived ? (
        <details className={panelClass} open={step.id === "summary" || undefined}>
          <summary className="cursor-pointer text-sm text-barber-paper">
            Anteprima: Evasione {derived.evasion} · PF {derived.hp} · Stress {derived.stress} · Soglie {derived.thresholds.major}/
            {derived.thresholds.severe}
          </summary>
          <div className="mt-3">
            <DerivedStats derived={derived} />
          </div>
        </details>
      ) : null}

      <section className={cn(panelClass, "space-y-3 break-words")}>
        <h2 className={headingClass}>{step.title}</h2>
        {shown.length > 0 ? (
          <ul role="status" className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            {shown.map((issue, i) => (
              <li key={i}>{issue.level ? `Livello ${issue.level}: ` : ""}{issue.message}</li>
            ))}
          </ul>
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
        {step.id === "summary" ? <SummaryStep {...props} derived={derived} /> : null}
      </section>

      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="outline" disabled={index === 0} onClick={() => setStepId(steps[index - 1].id)}>
          Indietro
        </Button>
        {step.id === "summary" ? (
          <Button type="button" disabled={saving || !derived || issues.length > 0} onClick={save}>
            {saving ? "Salvataggio…" : "Conferma e salva"}
          </Button>
        ) : (
          <Button type="button" onClick={() => setStepId(steps[index + 1].id)}>Avanti</Button>
        )}
      </div>
    </div>
  );
}
