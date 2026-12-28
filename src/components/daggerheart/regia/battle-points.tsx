"use client";

import { useState } from "react";
import { Listino, Sezione, Voce } from "@/components/daggerheart/kit";
import { BATTLE_ADJUSTMENTS, battlePoints, spentPoints, type BattleAdjustment } from "@/lib/daggerheart/archive";
import type { SceneState } from "@/lib/daggerheart/scene";
import { checkClass } from "./ui";

/** Stima per preparare lo scontro: le correzioni le sceglie il GM. */
export function BattlePoints({ state }: { state: SceneState }) {
  const [chosen, setChosen] = useState<BattleAdjustment[]>([]);
  const pcs = state.present.length;
  const budget = battlePoints(pcs, chosen);
  const { spent, unrated, suggested } = spentPoints(state.adversaries, pcs);

  return (
    <Sezione titolo="Punti Battaglia" className="space-y-3">
      <Listino>
        <Voce etichetta={`Disponibili (${pcs} PG × 3 + 2${chosen.length ? ", corretti" : ""})`} valore={budget} />
        <Voce etichetta="Spesi dagli avversari in scena" valore={spent} />
        <Voce etichetta="Restano" valore={budget - spent} />
      </Listino>
      {unrated > 0 ? <p className="text-sm text-[#ada28d]">Avversari senza ruolo, non contati: {unrated}.</p> : null}
      <fieldset>
        <legend className="text-xs text-[#ada28d]">Correzioni</legend>
        {(Object.keys(BATTLE_ADJUSTMENTS) as BattleAdjustment[]).map((key) => {
          const { points, label } = BATTLE_ADJUSTMENTS[key];
          return (
            <label key={key} className="flex min-h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className={checkClass}
                checked={chosen.includes(key)}
                onChange={(e) => setChosen((list) => (e.target.checked ? [...list, key] : list.filter((k) => k !== key)))}
              />
              <span>
                {points > 0 ? `+${points}` : points} · {label}
                {suggested.includes(key) ? <span className="text-[#f1d899]"> (dalla composizione attuale)</span> : null}
              </span>
            </label>
          );
        })}
      </fieldset>
    </Sezione>
  );
}
