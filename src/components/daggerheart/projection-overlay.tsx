"use client";

import { getDhPublicScene } from "@/app/campaigns/daggerheart-scene-actions";
import { Caselle, Cifra, Insegna } from "@/components/daggerheart/kit";
import { usePolledData } from "@/components/daggerheart/live-resources";

/** Paura (se mostrata) e conti pubblici, sopra le immagini proiettate. Sola lettura. */
export function DaggerheartProjectionOverlay({ campaignId, sessionId }: { campaignId: string; sessionId: string }) {
  const scene = usePolledData(() => getDhPublicScene(campaignId, sessionId));
  if (!scene) return null;
  if (scene.fear === null && scene.counters.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed left-3 top-3 z-50 max-w-[min(28rem,calc(100vw-1.5rem))] bg-black text-[#f5f2eb]"
      aria-live="polite"
    >
      <Insegna>
        {scene.fear !== null ? (
          <div className="space-y-2">
            <p className="flex items-center gap-4">
              <span className="font-serif text-3xl font-bold text-[#e05353]">Paura</span>{" "}
              <Cifra className="text-[length:clamp(4.5rem,7vw,7rem)] tabular-nums">{scene.fear}</Cifra>
            </p>
            <Caselle label="Paura" value={scene.fear} max={12} tono="paura" grandezza="grande" />
          </div>
        ) : null}
        {scene.counters.length > 0 ? (
          <ul className={scene.fear !== null ? "mt-3 divide-y divide-[#c89d49]/35 border-t border-[#c89d49]/35" : "divide-y divide-[#c89d49]/35"}>
            {scene.counters.map((counter, index) => (
              <li key={`${index}-${counter.title}`} className="flex items-center justify-between gap-6 py-1">
                <span className="min-w-0 break-words text-2xl font-semibold">{counter.title}</span>
                <Cifra className="text-5xl tabular-nums text-[#f1d899]">{counter.value}</Cifra>
              </li>
            ))}
          </ul>
        ) : null}
      </Insegna>
    </div>
  );
}
