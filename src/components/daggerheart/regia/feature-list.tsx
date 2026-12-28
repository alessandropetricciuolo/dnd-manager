import { FEATURE_TYPES, type Feature } from "@/lib/daggerheart/templates";

/** Capacità di una copia in scena: nome, tipo, costo, innesco e testo. */
export function FeatureList({ features }: { features?: Feature[] }) {
  if (!features?.length) return null;
  return (
    <ul className="space-y-2 text-sm">
      {features.map((f, i) => (
        <li key={i}>
          <strong>{f.name}</strong>
          <span className="text-[#ada28d]">
            {" · "}
            {[FEATURE_TYPES[f.type], f.cost && `costo: ${f.cost}`, f.trigger && `innesco: ${f.trigger}`].filter(Boolean).join(" · ")}
          </span>
          {f.text ? <p className="whitespace-pre-line text-[#cdc5b4]">{f.text}</p> : null}
        </li>
      ))}
    </ul>
  );
}
