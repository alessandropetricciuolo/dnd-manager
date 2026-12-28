"use client";

import { useState } from "react";
import type { DhScenePartyMember } from "@/app/campaigns/daggerheart-scene-actions";
import { Sezione } from "@/components/daggerheart/kit";
import { checkClass } from "./ui";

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
    <Sezione titolo={title} className="space-y-3">
      {party.length === 0 ? (
        <p className="text-sm text-[#cdc5b4]">La campagna non ha ancora personaggi Daggerheart.</p>
      ) : (
        <ul className="divide-y divide-[#c89d49]/20">
          {party.map((p) => (
            <li key={p.id}>
              <label className="flex min-h-11 items-center gap-3 py-1">
                <input
                  type="checkbox"
                  className={checkClass}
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
      <p className="text-sm text-[#cdc5b4]">{hint(present.length)}</p>
      <div className="flex gap-2">
        <button type="button" className="dh-btn dh-btn-primario" disabled={disabled || present.length === 0} onClick={() => onConfirm(present)}>
          {confirmLabel}
        </button>
        {onCancel ? (
          <button type="button" className="dh-btn dh-btn-quieto" onClick={onCancel}>
            Lascia stare
          </button>
        ) : null}
      </div>
    </Sezione>
  );
}
