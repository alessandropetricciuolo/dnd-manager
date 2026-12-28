"use client";

import { useState } from "react";
import { Caselle, Cifra, Insegna, Sezione } from "@/components/daggerheart/kit";
import { previewOutcome, type Outcome, type SceneState } from "@/lib/daggerheart/scene";
import { checkClass } from "./ui";
import type { Send } from "./use-scene";

const OUTCOME_LABELS: Record<Outcome, string> = {
  critical: "Critico",
  success_hope: "Successo con Speranza",
  success_fear: "Successo con Paura",
  failure_hope: "Fallimento con Speranza",
  failure_fear: "Fallimento con Paura",
};

const OUTCOME_ROWS: { label: string; hope: Outcome; fear: Outcome }[] = [
  { label: "Successo", hope: "success_hope", fear: "success_fear" },
  { label: "Fallimento", hope: "failure_hope", fear: "failure_fear" },
];

export function FearPanel({ state, disabled, send }: { state: SceneState; disabled: boolean; send: Send }) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const counterIds = selected.filter((id) => state.counters.some((c) => c.id === id));
  const preview = outcome ? previewOutcome(state, outcome, counterIds) : null;

  const outcomeButton = (key: Outcome, text: string, className: string) => (
    <button
      type="button"
      className={`dh-btn ${className}`}
      aria-label={OUTCOME_LABELS[key]}
      aria-pressed={outcome === key}
      disabled={disabled}
      onClick={() => setOutcome(outcome === key ? null : key)}
    >
      {text}
    </button>
  );

  return (
    <div className="min-w-0 space-y-4">
      <Insegna>
        <div className="flex flex-col items-center gap-3 text-center">
          <h2 className="font-serif text-xl font-bold text-[#f1d899]">Paura</h2>
          <div className="flex items-center justify-center gap-4">
            <button type="button" className="dh-btn h-14 w-16" disabled={disabled || state.fear <= 0} onClick={() => send({ type: "fear", delta: -1 })} aria-label="Togli una Paura">
              <Cifra className="text-3xl">−1</Cifra>
            </button>
            <Cifra className="min-w-[5rem] text-7xl tabular-nums">{state.fear}</Cifra>
            <button type="button" className="dh-btn h-14 w-16" disabled={disabled || state.fear >= 12} onClick={() => send({ type: "fear", delta: 1 })} aria-label="Aggiungi una Paura">
              <Cifra className="text-3xl">+1</Cifra>
            </button>
          </div>
          <div className="flex max-w-[12rem] justify-center sm:max-w-full">
            <Caselle label="Paura" value={state.fear} max={12} tono="paura" grandezza="grande" />
          </div>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className={checkClass} checked={state.showFear} disabled={disabled} onChange={(e) => send({ type: "showFear", value: e.target.checked })} />
            Mostra la Paura ai giocatori
          </label>
        </div>
      </Insegna>

      <Sezione titolo="Esito di un'azione">
        <table className="w-full table-fixed border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <td className="w-24" />
              <th scope="col" className="pb-1 font-semibold text-[#c89d49]">con Speranza</th>
              <th scope="col" className="pb-1 font-semibold text-[#e05353]">con Paura</th>
            </tr>
          </thead>
          <tbody>
            {OUTCOME_ROWS.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="text-left font-semibold text-[#cdc5b4]">{row.label}</th>
                <td>{outcomeButton(row.hope, "Speranza", "h-14 w-full")}</td>
                <td>{outcomeButton(row.fear, "Paura", "h-14 w-full")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-1">{outcomeButton("critical", OUTCOME_LABELS.critical, "w-full")}</div>
        {outcome && preview ? (
          <div className="mt-3 space-y-3 border-t border-[#c89d49]/35 pt-3 text-sm">
            {state.counters.length ? (
              <fieldset className="space-y-1">
                <legend className="text-xs text-[#ada28d]">Conti a cui applicarlo</legend>
                {state.counters.map((c) => (
                  <label key={c.id} className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      className={checkClass}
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
            <ul role="status" className="text-base">
              <li>
                Paura: {state.fear} → {preview.fear}
              </li>
              {preview.counters.map((c) => (
                <li key={c.id}>
                  {c.title}: {c.from} → {c.to}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="dh-btn dh-btn-primario"
                disabled={disabled}
                onClick={() => {
                  send({ type: "outcome", outcome, counterIds });
                  setOutcome(null);
                }}
              >
                Conferma esito
              </button>
              <button type="button" className="dh-btn dh-btn-quieto" onClick={() => setOutcome(null)}>
                Lascia stare
              </button>
            </div>
          </div>
        ) : null}
      </Sezione>
    </div>
  );
}
