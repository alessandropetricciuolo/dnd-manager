"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { DhScenePartyMember } from "@/app/campaigns/daggerheart-scene-actions";
import { headingClass, panelClass } from "@/components/daggerheart/sheet";

/** Conferma dei PG presenti, all'apertura della scena o per correggerli. */
export function PresenceForm({
  title,
  confirmLabel,
  hint,
  party,
  initial,
  disabled,
  onConfirm,
  onCancel,
}: {
  title: string;
  confirmLabel: string;
  hint: (count: number) => string;
  party: DhScenePartyMember[];
  initial: string[];
  disabled: boolean;
  onConfirm: (present: string[]) => void;
  onCancel?: () => void;
}) {
  const [selected, setSelected] = useState(initial);
  const present = party.filter((p) => selected.includes(p.id)).map((p) => p.id);
  return (
    <section className={`${panelClass} space-y-3`}>
      <h2 className={headingClass}>{title}</h2>
      {party.length === 0 ? (
        <p className="text-sm text-barber-paper/70">La campagna non ha ancora personaggi Daggerheart.</p>
      ) : (
        <ul className="space-y-1">
          {party.map((p) => (
            <li key={p.id}>
              <label className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={selected.includes(p.id)}
                  onChange={(e) =>
                    setSelected(e.target.checked ? [...selected, p.id] : selected.filter((id) => id !== p.id))
                  }
                />
                {p.name}
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-barber-paper/70">{hint(present.length)}</p>
      <div className="flex gap-2">
        <Button disabled={disabled || present.length === 0} onClick={() => onConfirm(present)}>
          {confirmLabel}
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Lascia stare
          </Button>
        ) : null}
      </div>
    </section>
  );
}
