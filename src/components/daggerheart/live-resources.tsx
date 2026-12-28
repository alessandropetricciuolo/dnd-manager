"use client";

import { useEffect, useRef, useState } from "react";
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

const boxClass = "rounded-lg border border-barber-gold/20 px-2 py-1.5 text-center";

/** Sola lettura: risorse correnti del PG nella partita in corso; assente senza uno stato. */
export function LiveResources({ characterId }: { characterId: string }) {
  const resources = usePolledData(() => getDhMyResources(characterId));
  if (!resources) return null;

  const { limits } = resources;
  const boxes: { label: string; value: string }[] = [
    { label: "PF segnati", value: `${resources.hpMarked} / ${limits.hp}` },
    { label: "Stress segnati", value: `${resources.stressMarked} / ${limits.stress}` },
    { label: "Armatura segnata", value: `${resources.armorMarked} / ${limits.armor}` },
    { label: "Speranza", value: String(resources.hope) },
  ];

  return (
    <section className="rounded-xl border border-barber-gold/25 bg-barber-dark/60 p-4">
      <h2 className="font-serif text-base font-bold text-barber-gold">In partita</h2>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {boxes.map((box) => (
          <div key={box.label} className={boxClass}>
            <dt className="text-[11px] uppercase tracking-wide text-barber-paper/60">{box.label}</dt>
            <dd className="text-lg font-bold text-barber-paper">{box.value}</dd>
          </div>
        ))}
      </dl>
      {resources.notes.trim() ? (
        <p className="mt-2 whitespace-pre-line text-sm text-barber-paper/85">{resources.notes}</p>
      ) : null}
    </section>
  );
}
