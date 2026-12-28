import { Listino, Sezione, Voce } from "@/components/daggerheart/kit";
import type { Environment } from "@/lib/daggerheart/scene";
import { ENVIRONMENT_TYPES } from "@/lib/daggerheart/templates";
import { FeatureList } from "./feature-list";
import type { Send } from "./use-scene";

/** Ambiente attivo: si usa anche senza avversari. I suoi conti stanno con gli altri. */
export function EnvironmentPanel({ environment, disabled, send }: { environment?: Environment | null; disabled: boolean; send: Send }) {
  const e = environment;
  const texts = e
    ? ([
        ["Impulsi", e.impulses],
        ["Minacce", e.threats],
        ["Possibili avversari", e.adversaries],
        ["Note", e.notes],
      ] as const)
    : [];
  return (
    <Sezione
      titolo="Ambiente"
      className="space-y-3"
      azione={
        e ? (
          <button type="button" className="dh-btn dh-btn-quieto" disabled={disabled} onClick={() => send({ type: "environment.clear" })}>
            Togli dalla scena
          </button>
        ) : null
      }
    >
      {!e ? (
        <p className="text-sm text-[#ada28d]">Nessun ambiente attivo: sceglilo dall&apos;archivio.</p>
      ) : (
        <div className="space-y-3 break-words">
          <div>
            <h3 className="font-serif text-lg font-bold">{e.name}</h3>
            <p className="text-xs text-[#ada28d]">{[e.envType && ENVIRONMENT_TYPES[e.envType], e.rank && `rango ${e.rank}`].filter(Boolean).join(" · ")}</p>
          </div>
          <Listino>
            <Voce etichetta="Difficoltà" valore={e.difficulty ?? "speciale"} />
          </Listino>
          {texts.map(([label, value]) =>
            value ? (
              <p key={label} className="whitespace-pre-line text-sm">
                <span className="text-[#ada28d]">{label}: </span>
                {value}
              </p>
            ) : null
          )}
          <FeatureList features={e.features} />
        </div>
      )}
    </Sezione>
  );
}
