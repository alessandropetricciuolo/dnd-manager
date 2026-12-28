"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { headingClass, panelClass } from "@/components/daggerheart/sheet";
import type { Counter, SceneState } from "@/lib/daggerheart/scene";
import type { Send } from "./use-scene";
import { Field, fieldClass } from "./ui";

export function CountersPanel({ state, disabled, send }: { state: SceneState; disabled: boolean; send: Send }) {
  /** `null`: modulo chiuso; `"new"`: nuovo conto; altrimenti il conto in modifica. */
  const [editing, setEditing] = useState<Counter | "new" | null>(null);

  return (
    <section className={`${panelClass} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={headingClass}>Conti</h2>
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => setEditing("new")}>
          Nuovo conto
        </Button>
      </div>
      {editing ? (
        <CounterForm
          key={editing === "new" ? "new" : editing.id}
          counter={editing === "new" ? null : editing}
          disabled={disabled}
          onCancel={() => setEditing(null)}
          onSave={(fields) => {
            if (editing === "new") send({ type: "counter.add", id: crypto.randomUUID(), ...fields });
            else send({ type: "counter.update", id: editing.id, ...fields });
            setEditing(null);
          }}
        />
      ) : null}
      {state.counters.length === 0 ? <p className="text-sm text-barber-paper/60">Nessun conto.</p> : null}
      <ul className="space-y-2">
        {state.counters.map((c) => (
          <li key={c.id} className="space-y-2 rounded-lg border border-barber-gold/20 p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>{c.title}</strong>
                <p className="text-xs text-barber-paper/60">
                  {c.kind === "progress" ? "Progresso" : "Conseguenza"} · {c.isPublic ? "Pubblico" : "Privato"}
                </p>
              </div>
              <strong className="text-2xl tabular-nums">
                {c.value}/{c.max}
              </strong>
            </div>
            {c.effect ? <p className="whitespace-pre-line text-sm text-barber-paper/80">{c.effect}</p> : null}
            {c.value === 0 ? <p className="text-sm font-bold text-amber-200">A zero: decidi cosa succede.</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={disabled || c.value <= 0} onClick={() => send({ type: "counter.tick", id: c.id, delta: -1 })}>
                Avanza
              </Button>
              <Button size="sm" variant="outline" disabled={disabled || c.value >= c.max} onClick={() => send({ type: "counter.tick", id: c.id, delta: 1 })}>
                Indietro
              </Button>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => send({ type: "counter.update", id: c.id, isPublic: !c.isPublic })}>
                {c.isPublic ? "Rendi privato" : "Rendi pubblico"}
              </Button>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setEditing(c)}>
                Modifica
              </Button>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => send({ type: "counter.remove", id: c.id })}>
                Rimuovi
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type CounterFields = Pick<Counter, "title" | "max" | "kind" | "isPublic" | "effect">;

function CounterForm({
  counter,
  disabled,
  onSave,
  onCancel,
}: {
  counter: Counter | null;
  disabled: boolean;
  onSave: (fields: CounterFields) => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="space-y-2 rounded-lg border border-amber-500/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        onSave({
          title: String(data.get("title")).trim(),
          max: Number(data.get("max")),
          kind: data.get("kind") === "consequence" ? "consequence" : "progress",
          isPublic: data.get("isPublic") === "on",
          effect: String(data.get("effect")),
        });
      }}
    >
      <Field label="Titolo">
        <input name="title" required maxLength={120} defaultValue={counter?.title} className={fieldClass} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Valore iniziale">
          <input name="max" type="number" required min={1} max={100} defaultValue={counter?.max ?? 4} className={fieldClass} />
        </Field>
        <Field label="Tipo">
          <select name="kind" defaultValue={counter?.kind ?? "progress"} className={fieldClass}>
            <option value="progress">Progresso</option>
            <option value="consequence">Conseguenza</option>
          </select>
        </Field>
      </div>
      <Field label="Effetto finale">
        <textarea name="effect" rows={2} maxLength={2000} defaultValue={counter?.effect} className={fieldClass} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input name="isPublic" type="checkbox" defaultChecked={counter?.isPublic ?? false} />
        Pubblico (titolo e valore visibili ai giocatori)
      </label>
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
