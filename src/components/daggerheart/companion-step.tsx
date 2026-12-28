"use client";

import type { DhEntryOf } from "@/lib/daggerheart/catalog";
import { EXPERIENCE_LEVELS, type CompanionChoice } from "@/lib/daggerheart/choices";
import { companionSince, companionSlots } from "@/lib/daggerheart/derive";
import { entriesOf, SelectField, type StepProps } from "./builder-steps";

const EMPTY: CompanionChoice = { name: "", attack: "", experiences: ["", ""], picks: [] };

/** Nome, Esperienze e addestramento del compagno: un'opzione per ogni posto. */
export function CompanionStep({ catalog, choices, update }: StepProps) {
  const rules: DhEntryOf<"companion"> | undefined = entriesOf(catalog, "companion")[0];
  const since = companionSince(catalog, choices);
  if (!rules || since === undefined) return null;

  const companion = choices.companion ?? EMPTY;
  const save = (patch: Partial<CompanionChoice>) => update({ companion: { ...companion, ...patch } });

  const newLevels = EXPERIENCE_LEVELS.filter((l) => l > since && l <= choices.level);
  const newNames = newLevels.map((_, i) => companion.newExperiences?.[i] ?? "");
  const experienceNames = [...companion.experiences, ...newNames];

  // Ogni posto riceve la scelta salvata per il suo livello, nell'ordine.
  const left = [...companion.picks];
  const rows = companionSlots(catalog, choices).map((level) => {
    const index = left.findIndex((p) => p.level === level);
    return index < 0 ? { level, option: "" } : left.splice(index, 1)[0];
  });
  const setPick = (row: number, pick: CompanionChoice["picks"][number]) =>
    save({ picks: rows.map((r, i) => (i === row ? pick : r)).filter((p) => p.option) });

  const field = (id: string, label: string, value: string, onChange: (v: string) => void) => (
    <div key={id} className="space-y-1">
      <label className="block text-sm text-barber-paper/85" htmlFor={id}>{label}</label>
      <input className="dh-campo w-full" id={id} maxLength={100} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );

  return (
    <div className="space-y-3">
      {field("dh-pet-name", "Nome del compagno", companion.name, (name) => save({ name }))}
      {field("dh-pet-attack", "Come attacca", companion.attack, (attack) => save({ attack }))}
      {rules.data.experienceExamples.length ? (
        <p className="text-sm text-barber-paper/60">Esempi di Esperienze: {rules.data.experienceExamples.join(", ")}.</p>
      ) : null}
      {[0, 1].map((n) =>
        field(`dh-pet-exp-${n}`, `Esperienza del compagno ${n + 1} (+2)`, companion.experiences[n], (v) =>
          save({ experiences: n === 0 ? [v, companion.experiences[1]] : [companion.experiences[0], v] }),
        ),
      )}
      {newLevels.map((level, n) =>
        field(`dh-pet-new-${level}`, `Nuova Esperienza del compagno, livello ${level} (+2)`, newNames[n], (v) =>
          save({ newExperiences: newNames.map((name, i) => (i === n ? v : name)) }),
        ),
      )}

      {rows.map((pick, row) => {
        const option = rules.data.options.find((o) => o.id === pick.option);
        return (
          <div key={row} className="space-y-2 border-l-2 border-brass-base/40 pl-3">
            <SelectField
              label={`Addestramento, livello ${pick.level}`}
              value={pick.option}
              options={rules.data.options.map((o) => {
                const free = o.max - rows.filter((r, i) => i !== row && r.option === o.id).length;
                return { value: o.id, label: `${o.name} (${Math.max(0, free)} libere)`, disabled: free <= 0 };
              })}
              onChange={(id) => setPick(row, { level: pick.level, option: id })}
            />
            {option ? <p className="max-w-[70ch] text-sm text-barber-paper/70">{option.text}</p> : null}
            {option?.effect === "experience" ? (
              <SelectField
                label="Esperienza potenziata"
                value={String(pick.experience ?? "")}
                options={experienceNames.map((name, i) => ({ value: String(i), label: name || `Esperienza ${i + 1}` }))}
                onChange={(v) => setPick(row, { ...pick, experience: v === "" ? undefined : Number(v) })}
              />
            ) : null}
            {option?.effect === "attack" ? (
              <SelectField
                label="Cosa aumenta"
                value={pick.attack ?? ""}
                options={[{ value: "die", label: "Dado di danno" }, { value: "range", label: "Portata" }]}
                onChange={(v) => setPick(row, { ...pick, attack: v === "die" || v === "range" ? v : undefined })}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
