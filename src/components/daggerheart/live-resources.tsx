"use client";

import { useEffect, useRef, useState } from "react";
import { Caselle, Sezione } from "@/components/daggerheart/kit";
import { getDhMyResources } from "@/app/campaigns/daggerheart-scene-actions";

type PollResult<T> = { success: true; data: T } | { success: false; error: string };

export const SCENE_POLL_MS = 3_000;

/**
 * Rilegge `load` a intervalli fissi, solo mentre la finestra è visibile.
 * Una richiesta alla volta; in caso di errore resta l'ultimo dato valido.
 */
export function usePolledData<T>(load: () => Promise<PollResult<T>>, intervalMs = SCENE_POLL_MS): T | null {
  const [data, setData] = useState<T | null>(null);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let disposed = false;
    let inFlight = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = async () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const result = await loadRef.current();
        if (!disposed && result.success) setData(result.data);
      } catch {
        // Rete assente: resta l'ultimo dato valido.
      } finally {
        inFlight = false;
      }
    };

    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void tick();
        if (timer === null) timer = setInterval(() => void tick(), intervalMs);
      } else {
        stop();
      }
    };

    onVisibilityChange();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [intervalMs]);

  return data;
}

/** Tetto della Speranza (stesso limite delle regole di scena). */
const HOPE_SLOTS = 6;

/** Sola lettura: risorse correnti del PG nella partita in corso; assente senza uno stato. */
export function LiveResources({ characterId }: { characterId: string }) {
  const resources = usePolledData(() => getDhMyResources(characterId));
  if (!resources) return null;

  const { limits } = resources;
  const rows = [
    { label: "PF segnati", value: resources.hpMarked, max: limits.hp, tono: "neutro" as const },
    { label: "Stress segnati", value: resources.stressMarked, max: limits.stress, tono: "neutro" as const },
    { label: "Armatura segnata", value: resources.armorMarked, max: limits.armor, tono: "neutro" as const },
    { label: "Speranza", value: resources.hope, max: limits.hope ?? HOPE_SLOTS, tono: "speranza" as const },
  ];

  return (
    <Sezione titolo="In partita">
      <dl className="space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <dt className="text-sm text-barber-paper/80">{row.label}</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <Caselle label={row.label} value={row.value} max={row.max} tono={row.tono} />
              <span aria-hidden="true" className="min-w-10 text-right text-sm tabular-nums text-barber-paper/70">
                {row.value}/{row.max}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      {resources.notes.trim() ? (
        <p className="mt-3 max-w-[70ch] whitespace-pre-line text-sm text-barber-paper/85">{resources.notes}</p>
      ) : null}
    </Sezione>
  );
}
