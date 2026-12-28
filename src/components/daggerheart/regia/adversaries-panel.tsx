"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { headingClass, panelClass } from "@/components/daggerheart/sheet";
import type { Adversary, SceneState } from "@/lib/daggerheart/scene";
import { DamageHelper } from "./damage-helper";
import type { Send } from "./use-scene";
import { Field, fieldClass, Stepper } from "./ui";

/** Le copie hanno lo stesso nome: si numerano per distinguerle. */
function numberedNames(adversaries: Adversary[]): Map<string, string> {
  const total = new Map<string, number>();
  adversaries.forEach((a) => total.set(a.name, (total.get(a.name) ?? 0) + 1));
  const seen = new Map<string, number>();
  return new Map(
    adversaries.map((a) => {
      const n = (seen.get(a.name) ?? 0) + 1;
      seen.set(a.name, n);
      return [a.id, (total.get(a.name) ?? 0) > 1 ? `${a.name} ${n}` : a.name];
    })
  );
}

export function AdversariesPanel({ state, disabled, send }: { state: SceneState; disabled: boolean; send: Send }) {
  const [editing, setEditing] = useState<Adversary | "new" | null>(null);
  const names = numberedNames(state.adversaries);

  /** Il valore assoluto si calcola sullo stato al momento dell'invio, così due tocchi contano due. */
  const mark = (id: string, field: "hpMarked" | "stressMarked", delta: number) =>
    send((current) => {
      const target = current.adversaries.find((a) => a.id === id);
      if (!target) return null;
      const max = field === "hpMarked" ? target.hpMax : target.stressMax;
      return { type: "adversary.update", id, [field]: Math.min(Math.max(target[field] + delta, 0), max) };
    });

  return (
    <section className={`${panelClass} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={headingClass}>Avversari</h2>
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => setEditing("new")}>
          Nuovo avversario
        </Button>
      </div>
      {editing ? (
        <AdversaryForm
          key={editing === "new" ? "new" : editing.id}
          adversary={editing === "new" ? null : editing}
          disabled={disabled}
          onCancel={() => setEditing(null)}
          onSave={(fields) => {
            if (editing === "new") send({ type: "adversary.add", id: crypto.randomUUID(), ...fields });
            else send({ type: "adversary.update", id: editing.id, ...fields });
            setEditing(null);
          }}
        />
      ) : null}
      {state.adversaries.length === 0 ? <p className="text-sm text-barber-paper/60">Nessun avversario.</p> : null}
      <ul className="grid gap-3 xl:grid-cols-2">
        {state.adversaries.map((a) => (
          <li key={a.id} className="space-y-2 rounded-lg border border-barber-gold/20 p-3">
            <div>
              <strong>{names.get(a.id)}</strong>
              <p className="text-xs text-barber-paper/60">
                Difficoltà {a.difficulty} · soglie {a.major}/{a.severe}
              </p>
            </div>
            {a.attack ? <p className="whitespace-pre-line text-sm">{a.attack}</p> : null}
            {a.notes ? <p className="whitespace-pre-line text-sm text-barber-paper/70">{a.notes}</p> : null}
            <Stepper label="PF segnati" value={a.hpMarked} max={a.hpMax} disabled={disabled} onChange={(d) => mark(a.id, "hpMarked", d)} />
            <Stepper label="Stress segnati" value={a.stressMarked} max={a.stressMax} disabled={disabled} onChange={(d) => mark(a.id, "stressMarked", d)} />
            {a.hpMarked >= a.hpMax ? <p className="text-sm font-bold text-red-300">Sconfitto</p> : null}
            <DamageHelper
              major={a.major}
              severe={a.severe}
              disabled={disabled}
              onApply={(amount) => send({ type: "damage", target: { adversary: a.id }, amount })}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={disabled} onClick={() => send({ type: "adversary.duplicate", id: a.id, newId: crypto.randomUUID() })}>
                Duplica
              </Button>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setEditing(a)}>
                Modifica
              </Button>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => send({ type: "adversary.remove", id: a.id })}>
                Rimuovi
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type AdversaryFields = Omit<Adversary, "id" | "hpMarked" | "stressMarked">;

const NUMBER_FIELDS = [
  { name: "difficulty", label: "Difficoltà", min: 0, max: 100, initial: 10 },
  { name: "major", label: "Soglia maggiore", min: 0, max: 999, initial: 5 },
  { name: "severe", label: "Soglia grave", min: 0, max: 999, initial: 10 },
  { name: "hpMax", label: "PF", min: 1, max: 100, initial: 3 },
  { name: "stressMax", label: "Stress", min: 0, max: 100, initial: 2 },
] as const;

function AdversaryForm({
  adversary,
  disabled,
  onSave,
  onCancel,
}: {
  adversary: Adversary | null;
  disabled: boolean;
  onSave: (fields: AdversaryFields) => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="space-y-2 rounded-lg border border-amber-500/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const num = (name: string) => Number(data.get(name));
        onSave({
          name: String(data.get("name")).trim(),
          difficulty: num("difficulty"),
          major: num("major"),
          severe: num("severe"),
          hpMax: num("hpMax"),
          stressMax: num("stressMax"),
          attack: String(data.get("attack")),
          notes: String(data.get("notes")),
        });
      }}
    >
      <Field label="Nome">
        <input name="name" required maxLength={120} defaultValue={adversary?.name} className={fieldClass} />
      </Field>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {NUMBER_FIELDS.map((f) => (
          <Field key={f.name} label={f.label}>
            <input name={f.name} type="number" required min={f.min} max={f.max} defaultValue={adversary?.[f.name] ?? f.initial} className={fieldClass} />
          </Field>
        ))}
      </div>
      <Field label="Attacco e danno">
        <textarea name="attack" rows={2} maxLength={2000} defaultValue={adversary?.attack} className={fieldClass} />
      </Field>
      <Field label="Note">
        <textarea name="notes" rows={2} maxLength={2000} defaultValue={adversary?.notes} className={fieldClass} />
      </Field>
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={disabled}>
          Salva
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onCancel}>
          Lascia stare
        </Button>
      </div>
    </form>
  );
}
