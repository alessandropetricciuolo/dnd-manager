"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { saveLongCampaignCharacterSheet, type CampaignCharacterRow } from "@/app/campaigns/character-actions";
import { CLASS_OPTIONS } from "@/lib/character-build-catalog";
import { deriveCharacterSheetRules } from "@/lib/character-rules-calc";
import type { CharacterSheetV1 } from "@/lib/character-sheet";
import type { GmDefinedFeatureInput } from "@/lib/character-sheet-mutations";
import {
  applyClassDefaultSavingThrows, buildLongSheetSubmission, createInitialLongEditorState,
  parseOptionalFiniteNumber, LONG_SHEET_LIST_KEYS, type LongSheetListDrafts,
} from "@/lib/long-sheet-editor-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CharacterDraftFields } from "./character-draft-fields";

export function LongCharacterSheetEditor({ character, open, onOpenChange }: {
  character: CampaignCharacterRow; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [initial] = useState(() => createInitialLongEditorState(character));
  const [sheet, setSheet] = useState<CharacterSheetV1>(initial.sheet);
  const [name, setName] = useState(initial.name);
  const [classLabel, setClassLabel] = useState(initial.classLabel);
  const [classSubclass, setClassSubclass] = useState(initial.classSubclass);
  const [level, setLevel] = useState(initial.level);
  const [armorClass, setArmorClass] = useState(initial.armorClass);
  const [hpMax, setHpMax] = useState(initial.hpMax);
  const [background, setBackground] = useState(initial.background);
  const [trackedFeatures, setTrackedFeatures] = useState<GmDefinedFeatureInput[]>(initial.trackedFeatures);
  const [saving, startSaving] = useTransition();

  useEffect(() => {
    if (!open) return;
    const next = createInitialLongEditorState(character);
    setSheet(next.sheet);
    setName(next.name);
    setClassLabel(next.classLabel);
    setClassSubclass(next.classSubclass);
    setLevel(next.level);
    setArmorClass(next.armorClass);
    setHpMax(next.hpMax);
    setBackground(next.background);
    setTrackedFeatures(next.trackedFeatures);
  }, [character, open]);

  const parsedLevelNum = Math.max(1, Math.min(20, Math.trunc(parseOptionalFiniteNumber(level) ?? 1)));

  function recompute(next: CharacterSheetV1, cls = classLabel, sub = classSubclass, lvl = parsedLevelNum) {
    return next.source === "recovered" ? next : deriveCharacterSheetRules(next, {
      characterClass: cls || null, classSubclass: sub || null, level: lvl,
    });
  }
  function update<K extends keyof CharacterSheetV1>(key: K, value: CharacterSheetV1[K] | undefined) {
    setSheet((current) => {
      const next = { ...current };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return recompute(next);
    });
  }
  function onClassChange(nextClass: string) {
    setClassLabel(nextClass);
    setSheet((current) => current.source === "recovered" ? current :
      applyClassDefaultSavingThrows({ ...current, classLabel: nextClass }, nextClass, parsedLevelNum));
  }
  function onSubclassChange(nextSub: string) {
    setClassSubclass(nextSub);
    setSheet((current) => recompute({ ...current, classSubclass: nextSub }, classLabel, nextSub));
  }
  function onLevelChange(raw: string) {
    setLevel(raw);
    const value = parseOptionalFiniteNumber(raw);
    if (value !== undefined && value >= 1 && value <= 20) {
      setSheet((current) => recompute(current, classLabel, classSubclass, Math.trunc(value)));
    }
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const listDrafts = Object.fromEntries(LONG_SHEET_LIST_KEYS.map((key) => [key, (sheet[key] ?? []).join("\n")])) as LongSheetListDrafts;
    const built = buildLongSheetSubmission({
      expectedUpdatedAt: character.updated_at, sheet, name, classLabel, classSubclass, level,
      armorClass, hpMax, background, listDrafts, trackedFeatures,
    });
    if (!built.ok) {
      toast.error(built.error);
      return;
    }
    startSaving(async () => {
      const result = await saveLongCampaignCharacterSheet(character.id, character.campaign_id, built.payload);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Scheda salvata e calcoli D&D 5e aggiornati.");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-5xl overflow-y-auto border-barber-gold/40 bg-barber-dark text-barber-paper">
        <DialogHeader>
          <DialogTitle className="font-cinzel text-xl text-gold-relief">Scheda cartacea Long · {character.name}</DialogTitle>
          <DialogDescription className="text-barber-paper/70">
            I calcoli D&D 5e si aggiornano dalle caratteristiche. Bonus extra e personalizzazioni permettono di correggere i valori del cartaceo.
          </DialogDescription>
        </DialogHeader>
        {sheet.source === "recovered" && sheet.level != null && character.level != null && sheet.level !== character.level ? (
          <div role="note" className="border-l-2 border-amber-400 px-3 py-2 text-sm text-amber-100">
            Il PDF recuperato indica livello {sheet.level}, mentre il registro campagna indica {character.level}. Il salvataggio conserva entrambi i valori finché non sono verificati.
          </div>
        ) : null}
        <form onSubmit={submit} className="space-y-6">
          {/* 1. IDENTITÀ E VALORI COMBATTIMENTO */}
          <section className="space-y-3">
            <h3 className="border-b border-barber-gold/20 pb-2 font-cinzel text-base text-barber-gold">
              1. Identità, Classe e Difese (Solo GM/Admin)
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label>Nome personaggio</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} disabled={saving} className="border-barber-gold/30 bg-barber-dark/80 text-barber-paper" />
              </div>
              <div className="space-y-1.5">
                <Label>Classe D&D 5e</Label>
                <select
                  value={CLASS_OPTIONS.some((c) => c.label === classLabel) ? classLabel : "__custom__"}
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") onClassChange(e.target.value);
                  }}
                  disabled={saving}
                  className="h-10 w-full rounded-md border border-barber-gold/30 bg-barber-dark px-3 text-sm text-barber-paper"
                >
                  <option value="__custom__">{classLabel ? `${classLabel} (personalizzata)` : "— Scegli classe —"}</option>
                  {CLASS_OPTIONS.map((c) => (
                    <option key={c.slug} value={c.label}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Sottoclasse</Label>
                <Input value={classSubclass} onChange={(e) => onSubclassChange(e.target.value)} placeholder="Es. Cavaliere Mistico, Dominio Vita…" disabled={saving} className="border-barber-gold/30 bg-barber-dark/80 text-barber-paper" />
              </div>
              <div className="space-y-1.5">
                <Label>{sheet.source === "recovered" ? "Livello registro campagna" : "Livello (1–20)"}</Label>
                <Input type="number" min={1} max={20} value={level} onChange={(e) => onLevelChange(e.target.value)} disabled={saving} className="border-barber-gold/30 bg-barber-dark/80 text-barber-paper" />
              </div>

              {[
                ["Razza", sheet.raceLabel ?? "", (v: string) => update("raceLabel", v || undefined)],
                ["Sottorazza", sheet.subraceLabel ?? "", (v: string) => update("subraceLabel", v || undefined)],
                ["Background", sheet.backgroundLabel ?? "", (v: string) => update("backgroundLabel", v || undefined)],
                ["Allineamento", sheet.alignment ?? "", (v: string) => update("alignment", v || null)],
                ["Classe Armatura (CA)", armorClass, setArmorClass],
                ["PF Massimi", hpMax, setHpMax],
                ["Età", sheet.age ?? "", (v: string) => update("age", v || null)],
                ["Altezza", sheet.height ?? "", (v: string) => update("height", v || null)],
                ["Peso", sheet.weight ?? "", (v: string) => update("weight", v || null)],
                ["Sesso", sheet.sex ?? "", (v: string) => update("sex", v || null)],
              ].map(([label, value, setter]) => (
                <div key={String(label)} className="space-y-1.5">
                  <Label className="text-xs">{String(label)}</Label>
                  <Input value={String(value)} onChange={(e) => (setter as (v: string) => void)(e.target.value)} disabled={saving} className="border-barber-gold/30 bg-barber-dark/80 text-barber-paper" />
                </div>
              ))}
            </div>

          </section>

          <CharacterDraftFields
            sheet={{ ...sheet, classLabel, classSubclass, ...(sheet.source !== "recovered" ? { level: parsedLevelNum } : {}) }}
            onChange={setSheet} disabled={saving} trackedFeatures={trackedFeatures}
            onTrackedFeaturesChange={setTrackedFeatures}
          />
          <label className="block space-y-1.5">
            <span className="font-cinzel text-barber-gold">Storia / Background narrativo</span>
            <Textarea value={background} onChange={(e) => setBackground(e.target.value)} disabled={saving}
              rows={4} className="border-barber-gold/30 bg-barber-dark/80 text-barber-paper" />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Annulla</Button>
            <Button type="submit" disabled={saving} className="bg-barber-red text-barber-paper hover:bg-barber-red/90">
              {saving ? "Salvataggio…" : "Salva scheda Long"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
