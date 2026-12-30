import { useEffect, useState } from "react";
import type { CompendiumSpell } from "../lib/character-spells";

export function useClassSpells(classLabel: string | null, enabled: boolean, getHeaders?: () => Promise<Record<string, string>>) {
  const [result, setResult] = useState<{ label: string; spells: CompendiumSpell[] }>();
  useEffect(() => {
    if (!enabled || !classLabel) return;
    const controller = new AbortController();
    const load = async () => {
      const headers = await getHeaders?.();
      const base = getHeaders ? (process.env.EXPO_PUBLIC_WEB_APP_URL || "https://barberanddragons.com").replace(/\/$/, "") : "";
      const response = await fetch(`${base}/api/mobile/compendium/spells?class=${encodeURIComponent(classLabel)}`, {
        headers,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("class_spells_unavailable");
      const data = await response.json();
      if (!controller.signal.aborted) setResult({ label: classLabel, spells: Array.isArray(data.spells) ? data.spells : [] });
    };
    void load().catch(() => {
      if (!controller.signal.aborted) setResult({ label: classLabel, spells: [] });
    });
    return () => controller.abort();
  }, [enabled, classLabel, getHeaders]);
  return result?.label === classLabel ? result.spells : undefined;
}
