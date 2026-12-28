"use client";

import { useState } from "react";
import { Avviso, Caselle, Cifra, Sezione } from "@/components/daggerheart/kit";
import type { Counter, SceneState } from "@/lib/daggerheart/scene";
import type { Send } from "./use-scene";
import { checkClass, Field, fieldClass } from "./ui";

export function CountersPanel({ state, disabled, send }: { state: SceneState; disabled: boolean; send: Send }) {
  /** `null`: modulo chiuso; `"new"`: nuovo conto; altrimenti il conto in modifica. */
  const [editing, setEditing] = useState<Counter | "new" | null>(null);

  return (
    <Sezione
      titolo="Conti"
      className="min-w-0 space-y-3"
      azione={
        <button type="button" className="dh-btn" disabled={disabled} onClick={() => setEditing("new")}>
          Nuovo conto
        </button>
      }
    >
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
      {state.counters.length === 0 ? <p className="text-sm text-[#ada28d]">Nessun conto.</p> : null}
      <ul className="divide-y divide-[#c89d49]/35">
        {state.counters.map((c) => (
          <li key={c.id} className="space-y-2 break-words py-3 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <strong>{c.title}</strong>
                <p className="text-xs text-[#ada28d]">
                  {c.kind === "progress" ? "Progresso" : "Conseguenza"} · {c.isPublic ? "Pubblico" : "Privato"}
                </p>
              </div>
              {/* Oltre 14 le Caselle mostrano già il conto in cifre. */}
              {c.max <= 14 ? (
                <Cifra className="text-[1.75rem] tabular-nums">
                  {c.value}/{c.max}
                </Cifra>
              ) : null}
            </div>
            <Caselle label={c.title} value={c.value} max={c.max} tono={c.kind === "consequence" ? "paura" : "neutro"} />
            {c.trigger ? <p className="text-sm text-[#cdc5b4]">Innesco: {c.trigger}</p> : null}
            {c.advance ? <p className="text-sm text-[#cdc5b4]">Come avanza: {c.advance}</p> : null}
            {c.effect ? <p className="whitespace-pre-line text-sm text-[#cdc5b4]">{c.effect}</p> : null}
            {c.value === 0 ? <Avviso className="font-bold">A zero: decidi cosa succede.</Avviso> : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="dh-btn" disabled={disabled || c.value <= 0} onClick={() => send({ type: "counter.tick", id: c.id, delta: -1 })}>
                Avanza
              </button>
              <button type="button" className="dh-btn" disabled={disabled || c.value >= c.max} onClick={() => send({ type: "counter.tick", id: c.id, delta: 1 })}>
                Indietro
              </button>
              <button type="button" className="dh-btn dh-btn-quieto" disabled={disabled} onClick={() => send({ type: "counter.update", id: c.id, isPublic: !c.isPublic })}>
                {c.isPublic ? "Rendi privato" : "Rendi pubblico"}
              </button>
              <button type="button" className="dh-btn dh-btn-quieto" disabled={disabled} onClick={() => setEditing(c)}>
                Modifica
              </button>
              <button type="button" className="dh-btn dh-btn-quieto" disabled={disabled} onClick={() => send({ type: "counter.remove", id: c.id })}>
                Rimuovi
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Sezione>
  );
}

type CounterFields = Pick<Counter, "title" | "max" | "kind" | "isPublic" | "effect" | "trigger" | "advance">;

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
      className="space-y-3 border-l-[3px] border-[#c89d49] bg-[#1c1815] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        onSave({
          title: String(data.get("title")).trim(),
          max: Number(data.get("max")),
          kind: data.get("kind") === "consequence" ? "consequence" : "progress",
          isPublic: data.get("isPublic") === "on",
          effect: String(data.get("effect")),
          trigger: String(data.get("trigger")),
          advance: String(data.get("advance")),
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
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Innesco">
          <input name="trigger" maxLength={300} defaultValue={counter?.trigger} className={fieldClass} />
        </Field>
        <Field label="Come avanza">
          <input name="advance" maxLength={300} defaultValue={counter?.advance} className={fieldClass} />
        </Field>
      </div>
      <Field label="Effetto finale">
        <textarea name="effect" rows={2} maxLength={2000} defaultValue={counter?.effect} className={fieldClass} />
      </Field>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input name="isPublic" type="checkbox" className={checkClass} defaultChecked={counter?.isPublic ?? false} />
        Pubblico (titolo e valore visibili ai giocatori)
      </label>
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
