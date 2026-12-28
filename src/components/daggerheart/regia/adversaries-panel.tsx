"use client";

import { useState } from "react";
import { Contatore, Sezione } from "@/components/daggerheart/kit";
import type { Adversary, SceneState } from "@/lib/daggerheart/scene";
import { DamageHelper } from "./damage-helper";
import type { Send } from "./use-scene";
import { Field, fieldClass } from "./ui";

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
    <Sezione
      titolo="Avversari"
      className="space-y-3"
      azione={
        <button type="button" className="dh-btn" disabled={disabled} onClick={() => setEditing("new")}>
          Nuovo avversario
        </button>
      }
    >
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
      {state.adversaries.length === 0 ? <p className="text-sm text-[#ada28d]">Nessun avversario.</p> : null}
      <ul className="grid md:grid-cols-2">
        {state.adversaries.map((a) => (
          <li key={a.id} className="min-w-0 space-y-3 break-words border-b border-[#c89d49]/35 py-4 md:px-4 md:odd:pl-0 md:even:border-l md:even:pr-0">
            <div>
              <h3 className="font-serif text-lg font-bold">{names.get(a.id)}</h3>
              <p className="text-xs text-[#ada28d]">
                Difficoltà {a.difficulty} · soglie {a.major}/{a.severe}
              </p>
            </div>
            {a.attack ? <p className="whitespace-pre-line text-sm">{a.attack}</p> : null}
            {a.notes ? <p className="whitespace-pre-line text-sm text-[#cdc5b4]">{a.notes}</p> : null}
            <Contatore label="PF segnati" value={a.hpMarked} max={a.hpMax} disabled={disabled} onMeno={() => mark(a.id, "hpMarked", -1)} onPiu={() => mark(a.id, "hpMarked", 1)} />
            <Contatore label="Stress segnati" value={a.stressMarked} max={a.stressMax} disabled={disabled} onMeno={() => mark(a.id, "stressMarked", -1)} onPiu={() => mark(a.id, "stressMarked", 1)} />
            {a.hpMarked >= a.hpMax ? <p className="text-sm font-bold text-[#e05353]">Sconfitto</p> : null}
            <DamageHelper
              major={a.major}
              severe={a.severe}
              disabled={disabled}
              onApply={(amount) => send({ type: "damage", target: { adversary: a.id }, amount })}
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="dh-btn" disabled={disabled} onClick={() => send({ type: "adversary.duplicate", id: a.id, newId: crypto.randomUUID() })}>
                Duplica
              </button>
              <button type="button" className="dh-btn dh-btn-quieto" disabled={disabled} onClick={() => setEditing(a)}>
                Modifica
              </button>
              <button type="button" className="dh-btn dh-btn-quieto" disabled={disabled} onClick={() => send({ type: "adversary.remove", id: a.id })}>
                Rimuovi
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Sezione>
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
      className="space-y-3 border-l-[3px] border-[#c89d49] bg-[#1c1815] p-3"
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
        <button type="submit" className="dh-btn dh-btn-primario" disabled={disabled}>
          Salva
        </button>
        <button type="button" className="dh-btn dh-btn-quieto" onClick={onCancel}>
          Lascia stare
        </button>
      </div>
    </form>
  );
}
