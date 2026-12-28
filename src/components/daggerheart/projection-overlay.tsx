"use client";

import { getDhPublicScene } from "@/app/campaigns/daggerheart-scene-actions";
import { usePolledData } from "@/components/daggerheart/live-resources";

/** Paura (se mostrata) e conti pubblici, sopra le immagini proiettate. Sola lettura. */
export function DaggerheartProjectionOverlay({ campaignId, sessionId }: { campaignId: string; sessionId: string }) {
  const scene = usePolledData(() => getDhPublicScene(campaignId, sessionId));
  if (!scene) return null;
  if (scene.fear === null && scene.counters.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed left-3 top-3 z-50 max-w-[calc(100vw-1.5rem)] rounded-lg bg-black/85 px-4 py-3 text-white shadow-lg ring-2 ring-amber-300/70"
      aria-live="polite"
    >
      {scene.fear !== null ? (
        <p className="text-lg font-bold text-amber-200">
          Paura <span className="tabular-nums text-white">{scene.fear}</span>
        </p>
      ) : null}
      {scene.counters.length > 0 ? (
        <ul className="mt-1 space-y-1 text-base">
          {scene.counters.map((counter, index) => (
            <li key={`${index}-${counter.title}`} className="flex items-baseline gap-3">
              <span className="font-semibold">{counter.title}</span>
              <span className="tabular-nums text-amber-200">{counter.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
