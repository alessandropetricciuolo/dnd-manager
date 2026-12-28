"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { headingClass, panelClass } from "@/components/daggerheart/sheet";
import { previewOutcome, type Outcome, type SceneState } from "@/lib/daggerheart/scene";
import type { Send } from "./use-scene";

const OUTCOME_LABELS: Record<Outcome, string> = {
  critical: "Critico",
  success_hope: "Successo con Speranza",
  success_fear: "Successo con Paura",
  failure_hope: "Fallimento con Speranza",
  failure_fear: "Fallimento con Paura",
};

export function FearPanel({ state, disabled, send }: { state: SceneState; disabled: boolean; send: Send }) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const counterIds = selected.filter((id) => state.counters.some((c) => c.id === id));
  const preview = outcome ? previewOutcome(state, outcome, counterIds) : null;

  return (
    <section className={`${panelClass} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={headingClass}>Paura</h2>
        <div className="flex items-center gap-3">
          <Button variant="outline" disabled={disabled || state.fear <= 0} onClick={() => send({ type: "fear", delta: -1 })} aria-label="Togli una Paura">
            −1
          </Button>
          <strong className="min-w-[3rem] text-center text-3xl tabular-nums">{state.fear}</strong>
          <Button variant="outline" disabled={disabled || state.fear >= 12} onClick={() => send({ type: "fear", delta: 1 })} aria-label="Aggiungi una Paura">
            +1
          </Button>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={state.showFear} disabled={disabled} onChange={(e) => send({ type: "showFear", value: e.target.checked })} />
        Mostra la Paura ai giocatori
      </label>

      <h3 className="text-sm font-bold text-barber-gold">Esito di un&apos;azione</h3>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(OUTCOME_LABELS) as Outcome[]).map((key) => (
          <Button
            key={key}
            size="sm"
            variant={outcome === key ? "secondary" : "outline"}
            aria-pressed={outcome === key}
            disabled={disabled}
            onClick={() => setOutcome(outcome === key ? null : key)}
          >
            {OUTCOME_LABELS[key]}
          </Button>
        ))}
      </div>
      {outcome && preview ? (
        <div className="space-y-2 rounded-lg border border-amber-500/40 p-3 text-sm">
          {state.counters.length ? (
            <fieldset className="space-y-1">
              <legend className="text-xs text-barber-paper/60">Conti a cui applicarlo</legend>
              {state.counters.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={counterIds.includes(c.id)}
                    onChange={(e) =>
                      setSelected(e.target.checked ? [...counterIds, c.id] : counterIds.filter((id) => id !== c.id))
                    }
                  />
                  {c.title} ({c.kind === "progress" ? "progresso" : "conseguenza"})
                </label>
              ))}
            </fieldset>
          ) : null}
          <ul role="status">
            <li>
              Paura: {state.fear} → {preview.fear}
            </li>
            {preview.counters.map((c) => (
              <li key={c.id}>
                {c.title}: {c.from} → {c.to}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={disabled}
              onClick={() => {
                send({ type: "outcome", outcome, counterIds });
                setOutcome(null);
              }}
            >
              Conferma esito
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOutcome(null)}>
              Lascia stare
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
