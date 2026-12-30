"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "nextjs-toploader/app";
import { ChevronDown, Download, ExternalLink, FileText, Sparkles, User } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageSourceField } from "@/components/ui/image-source-field";
import { NameGeneratorField } from "@/components/name-generator/name-generator-field";
import { createCharacter, updateCharacter, type CampaignCharacterRow } from "@/app/campaigns/character-actions";
import { createCharacterEditState } from "@/lib/character-editor-state";
import { CharacterCreateBuildFields, type CharacterCreateBuild } from "./character-build-form-fields";
import { CharacterDraftFields } from "./character-draft-fields";
import { CharacterTextGenChat } from "./character-text-gen-chat";
import { SheetBuildChoicesPanel } from "@/components/sheet-generator/sheet-build-choices-panel";
import { generateSheetAction, previewBuildChoicesAction, type GenerateSheetResult } from "@/lib/actions/generator-actions";
import { backgroundBySlug, raceBySlug } from "@/lib/character-build-catalog";
import { createCharacterSheetV1, type CharacterSheetV1 } from "@/lib/character-sheet";
import type { GmDefinedFeatureInput } from "@/lib/character-sheet-mutations";
import type { CharacterAiStoryDraft } from "@/lib/ai/character-text-generator";
import type { BuildChoicesPreview, CharacterBuildOverrides } from "@/lib/sheet-generator/build-choices-types";
import { deriveCharacterSheetRules } from "@/lib/character-rules-calc";
import { applyClassDefaultSavingThrows } from "@/lib/long-sheet-editor-model";
import { ALL_SKILL_KEYS } from "@/lib/sheet-generator/skill-rules";
import { ALL_CHARACTER_SKILLS } from "@/lib/character-rules-calc";
import type { SkillKey } from "@/lib/sheet-generator/types";
import { buildCompiledSheetPdfRequestBody } from "@/lib/sheet-generator/sheet-pdf-payload";

const EMPTY_BUILD: CharacterCreateBuild = {
  raceSlug: "", subraceSlug: "", classLabel: "", classSubclass: "", backgroundSlug: "",
};
const EMPTY_SHEET = (): CharacterSheetV1 => ({ version: 1, source: "manual", level: 1 });
const FIELD_CLASS = "border-barber-gold/30 bg-barber-dark/80 text-barber-paper";
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;

function Section({ title, summary, children, initialOpen = false, sectionId }: {
  title: string; summary?: string; children: React.ReactNode; initialOpen?: boolean; sectionId: string;
}) {
  return (
    <details id={sectionId} open={initialOpen || undefined} className="group rounded-xl border border-barber-gold/25 bg-barber-dark/50">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-barber-gold/[0.04] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-serif text-base font-semibold text-barber-paper">{title}</span>
          {summary && <span className="block truncate text-xs text-barber-paper/60">{summary}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-barber-gold/70 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-barber-gold/15 px-4 pb-4 pt-4">{children}</div>
    </details>
  );
}

function openSection(id: string) {
  const section = document.getElementById(id) as HTMLDetailsElement | null;
  if (!section) return;
  section.open = true;
  section.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

type Props = {
  campaignId: string;
  initialOpen?: boolean;
  campaignType?: "long" | "quest" | "oneshot" | "torneo" | null;
  isLongCampaign?: boolean;
};

export function CreateCharacterDialog({ campaignId, initialOpen = false, campaignType, isLongCampaign }: Props) {
  const [open, setOpen] = useState(initialOpen);
  useEffect(() => { if (initialOpen) setOpen(true); }, [initialOpen]);
  const isLong = campaignType === "long" || (campaignType == null && !!isLongCampaign);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="border-barber-gold/50 bg-barber-dark text-barber-gold hover:bg-barber-gold/10">
          <User className="mr-2 h-4 w-4" /> Nuovo personaggio
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[min(94dvh,1000px)] w-[calc(100%-2rem)] max-w-3xl overflow-hidden border-barber-gold/40 bg-barber-dark text-barber-paper [&>div:last-child]:flex [&>div:last-child]:min-h-0 [&>div:last-child]:flex-col [&>div:last-child]:gap-3 [&>div:last-child]:overflow-hidden [&>div:last-child]:p-0">
        {open && <CharacterEditorDialogContent campaignId={campaignId} campaignType={campaignType} isLong={isLong}
          onCancel={() => setOpen(false)} onCreated={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

export function CharacterEditorDialogContent({ campaignId, campaignType, isLong, character, onCancel, onCreated }: {
  campaignId: string; campaignType?: Props["campaignType"]; isLong: boolean; character?: CampaignCharacterRow; onCancel: () => void; onCreated: () => void;
}) {
  const router = useRouter();
  const [expectedUpdatedAt] = useState(character?.updated_at);
  const [initial] = useState(() => character ? createCharacterEditState(character, isLong) : null);
  const [build, setBuild] = useState<CharacterCreateBuild>(initial?.build ?? EMPTY_BUILD);
  const [sheet, setSheet] = useState<CharacterSheetV1>(initial?.sheet ?? EMPTY_SHEET);
  const [currentLevel, setLevel] = useState(initial?.level ?? 1);
  const level = currentLevel;
  const [currentHp, setCurrentHp] = useState(character?.hit_points == null ? "" : String(character.hit_points));
  const [coins, setCoins] = useState({ gp: character?.coins_gp ?? 0, sp: character?.coins_sp ?? 0, cp: character?.coins_cp ?? 0 });
  const [manualEdited, setManualEdited] = useState(false);
  const [bonusSkills, setBonusSkills] = useState<SkillKey[] | null>(null);
  const [trackedFeatures, setTrackedFeatures] = useState<GmDefinedFeatureInput[]>(initial?.trackedFeatures ?? []);
  const [story, setStory] = useState(character?.background ?? "");
  const [includeStory, setIncludeStory] = useState(true);
  const [storyDraft, setStoryDraft] = useState<CharacterAiStoryDraft | null>(null);
  const [storyLoading, setStoryLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [preview, setPreview] = useState<BuildChoicesPreview | null>(null);
  const [overrides, setOverrides] = useState<CharacterBuildOverrides | null>(null);
  const [choicesPending, setChoicesPending] = useState(false);
  const [generated, setGenerated] = useState<GenerateSheetResult | null>(null);
  const [generatedSheetJson, setGeneratedSheetJson] = useState("");
  const [format, setFormat] = useState<"v2" | "classic" | "draft">(character ? "draft" : "v2");
  const [pdf, setPdf] = useState<{ file: File; signature: string; url: string } | null>(null);
  const [attachment, setAttachment] = useState<"current" | "none" | "generated" | "file" | "link">(character ? "current" : "generated");
  const formRef = useRef<HTMLFormElement>(null);
  const [externalFile, setExternalFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [pdfError, setPdfError] = useState("");
  const [removeImage, setRemoveImage] = useState(false);
  const [replacedRecovered, setReplacedRecovered] = useState(false);
  const [keepCurrentPdf, setKeepCurrentPdf] = useState(false);
  const [initialPrintSignature] = useState(() => JSON.stringify({
    sheet: initial?.sheet, level: initial?.level, build: initial?.build,
    trackedFeatures: initial?.trackedFeatures, story: character?.background ?? "", currentHp: character?.hit_points == null ? "" : String(character.hit_points),
  }));
  const currentPrintSignature = JSON.stringify({ sheet, level, build, trackedFeatures, story, currentHp });
  const currentPdfStale = !!character?.sheet_url && currentPrintSignature !== initialPrintSignature;
  const canGenerate = isLong || campaignType === "quest" || campaignType === "oneshot";
  const [mode, setMode] = useState<"manual" | "auto">(character || isLong ? "manual" : "auto");
  const name = sheet.characterName ?? "";
  const signature = JSON.stringify({ sheet, trackedFeatures, bonusSkills, story: includeStory ? story : "", format, overrides, choicesPending, level, build, currentHp });
  const pdfStale = !!pdf && pdf.signature !== signature;
  const mechanicalSheetJson = (value: CharacterSheetV1) => JSON.stringify({
    ...value, characterName: undefined, alignment: undefined, age: undefined, height: undefined, weight: undefined, sex: undefined,
  });
  const hasCustomSheet = !!generated && mechanicalSheetJson(sheet) !== mechanicalSheetJson(JSON.parse(generatedSheetJson) as CharacterSheetV1);
  const isLoreBard = build.classLabel === "Bardo" && /sapienza/i.test(build.classSubclass) && level >= 3;
  const availableBonusSkills = ALL_SKILL_KEYS.filter((key) => !generated?.sheet?.skills[key]?.proficient);
  const chosenBonusSkills = bonusSkills ?? availableBonusSkills.slice(0, 3);

  function withBonusSkills(value: CharacterSheetV1): CharacterSheetV1 {
    if (!isLoreBard || !generated) return value;
    const skills = { ...value.skills };
    for (const key of chosenBonusSkills) {
      const current = skills[key];
      if (current && !current.proficient) skills[key] = { ...current, proficient: true, value: current.value + (value.proficiencyBonus ?? 2) };
    }
    return { ...value, skills };
  }

  useEffect(() => () => { if (pdf?.url) URL.revokeObjectURL(pdf.url); }, [pdf]);
  useEffect(() => {
    if (!pdf) return;
    const frame = requestAnimationFrame(() => {
      const section = document.getElementById("create-attachments") as HTMLDetailsElement | null;
      if (section) section.open = true;
      document.getElementById("create-pdf-preview")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [pdf]);

  function updateSheet(next: CharacterSheetV1) {
    setSheet(next);
    setPdfError("");
  }

  function updateMechanics(next: CharacterSheetV1) {
    setManualEdited(true);
    if (generated) setMode("manual");
    updateSheet(next);
  }

  function changeBuild(next: CharacterCreateBuild) {
    if (JSON.stringify(next) === JSON.stringify(build)) return;
    if (generated && (hasCustomSheet || choicesPending) &&
      !window.confirm("Le modifiche alla scheda richiedono una nuova generazione. Vuoi sostituirle con la nuova scheda?")) return;
    setBuild(next);
    const race = raceBySlug(next.raceSlug);
    const subrace = race?.subraces?.find((r) => r.slug === next.subraceSlug);
    const identity = {
      ...(next.raceSlug !== build.raceSlug || next.subraceSlug !== build.subraceSlug
        ? { raceLabel: race?.label || undefined, subraceLabel: subrace?.label || null } : {}),
      ...(next.classLabel !== build.classLabel ? { classLabel: next.classLabel || undefined } : {}),
      ...(next.classSubclass !== build.classSubclass ? { classSubclass: next.classSubclass || null } : {}),
      ...(next.backgroundSlug !== build.backgroundSlug ? { backgroundLabel: backgroundBySlug(next.backgroundSlug)?.label || undefined } : {}),
    };
    if (character) {
      let nextSheet: CharacterSheetV1 = { ...sheet, ...identity };
      if (next.classLabel !== build.classLabel && next.classLabel && sheet.source !== "recovered") {
        nextSheet = applyClassDefaultSavingThrows(nextSheet, next.classLabel, level);
      }
      setSheet(nextSheet);
    } else if (generated) {
      setSheet({ ...EMPTY_SHEET(), characterName: name, level: level, alignment: sheet.alignment,
        age: sheet.age, height: sheet.height, weight: sheet.weight, sex: sheet.sex, ...identity });
    } else {
      let nextSheet: CharacterSheetV1 = { ...sheet, ...identity };
      if (next.classLabel !== build.classLabel && next.classLabel) {
        nextSheet = applyClassDefaultSavingThrows(nextSheet, next.classLabel, level);
      }
      setSheet(deriveCharacterSheetRules(nextSheet, {
        characterClass: next.classLabel || null, classSubclass: next.classSubclass || null, level: level,
      }));
    }
    setGenerated(null);
    setManualEdited(false);
    setGeneratedSheetJson("");
    setPreview(null);
    setOverrides(null);
    setChoicesPending(false);
    setBonusSkills(null);
    setPdfError("");
  }

  function changeLevel(nextLevel: number) {
    const level = nextLevel;
    if (!Number.isInteger(level) || level < 1 || level > 20 || level === currentLevel) return;
    if (!character && generated && (hasCustomSheet || choicesPending) &&
      !window.confirm("Cambiare livello richiede una nuova generazione. Vuoi sostituire le modifiche alla scheda?")) return;
    setLevel(level);
    if (sheet.source === "recovered") { setPdfError(""); return; }
    if (character) {
      setSheet(deriveCharacterSheetRules({ ...sheet, level }, {
        characterClass: build.classLabel || null, classSubclass: build.classSubclass || null, level,
      }));
      setGenerated(null); setGeneratedSheetJson(""); setPreview(null); setOverrides(null); setChoicesPending(false);
      setPdfError("");
      return;
    }
    setSheet(generated ? { ...EMPTY_SHEET(), characterName: name, raceLabel: sheet.raceLabel,
      subraceLabel: sheet.subraceLabel, classLabel: sheet.classLabel, classSubclass: sheet.classSubclass,
      backgroundLabel: sheet.backgroundLabel, alignment: sheet.alignment, age: sheet.age,
      height: sheet.height, weight: sheet.weight, sex: sheet.sex, level } : { ...sheet, level });
    if (!generated) setSheet(deriveCharacterSheetRules({ ...sheet, level }, {
      characterClass: build.classLabel || null, classSubclass: build.classSubclass || null, level,
    }));
    setGenerated(null); setManualEdited(false); setGeneratedSheetJson(""); setPreview(null); setOverrides(null); setChoicesPending(false); setBonusSkills(null);
    setPdfError("");
  }

  function generatorForm() {
    const fd = new FormData();
    const fields: Record<string, string> = {
      characterName: name, raceSlug: build.raceSlug, subraceSlug: build.subraceSlug,
      classLabel: build.classLabel, classSubclass: build.classSubclass, backgroundSlug: build.backgroundSlug,
      level: String(level), alignment: sheet.alignment ?? "", age: sheet.age ?? "",
      height: sheet.height ?? "", weight: sheet.weight ?? "", sex: sheet.sex ?? "",
      characterStory: story, includeBackgroundStoryInPdf: includeStory ? "1" : "",
    };
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  }

  async function completeBuild(useCurrentChoices = false) {
    if (!name.trim() || !build.raceSlug || !build.classLabel || !build.backgroundSlug) {
      openSection("create-identity");
      toast.error("Compila nome, razza, classe e background.");
      return null;
    }
    const fd = generatorForm();
    const result = await previewBuildChoicesAction(fd);
    if (!result.success || !result.preview) {
      toast.error(result.message);
      return null;
    }
    const nextOverrides = useCurrentChoices ? overrides : result.preview.overrides;
    if (nextOverrides) fd.set("buildOverridesJson", JSON.stringify(nextOverrides));
    const built = await generateSheetAction(fd);
    if (!built.success || !built.sheet) {
      toast.error(built.message);
      return null;
    }
    const nextSheet = createCharacterSheetV1(isLong ? "manual" : "generator", built.sheet);
    setSheet(nextSheet);
    setGeneratedSheetJson(JSON.stringify(nextSheet));
    setGenerated(built);
    setManualEdited(false);
    setBonusSkills(null);
    if (isLong && !character) setTrackedFeatures([]);
    if (sheet.source === "recovered") setReplacedRecovered(true);
    if (!useCurrentChoices) {
      setPreview(result.preview);
      setOverrides(nextOverrides ?? null);
    }
    setChoicesPending(false);
    setPdfError("");
    return { result: built, sheet: nextSheet, overrides: nextOverrides ?? null };
  }

  async function runComplete(useCurrentChoices = false) {
    if (busyRef.current) return;
    const manualData = !!character || manualEdited || (!generated && (sheet.armorClass != null || sheet.hpMax != null ||
      Object.keys(sheet.abilities ?? {}).length > 0 || trackedFeatures.length > 0 ||
      (sheet.weaponRows?.length ?? 0) > 0 || (sheet.spells?.length ?? 0) > 0));
    if (((generated && (hasCustomSheet || choicesPending || bonusSkills !== null)) || manualData) &&
      !window.confirm("La nuova scheda sostituirà le statistiche e le modifiche alla scheda. Continuare?")) return;
    busyRef.current = true; setBusy(true);
    try {
      if (await completeBuild(useCurrentChoices)) {
        toast.success("Scheda pronta per la revisione.");
        requestAnimationFrame(() => {
          document.getElementById("create-draft-fields")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        });
      }
    } catch { toast.error("Errore durante il completamento della scheda."); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function generatePdf() {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setPdfError("");
    try {
      if (!name.trim()) { openSection("create-identity"); throw new Error("Inserisci il nome del personaggio."); }
      let printSheet = sheet;
      let printGenerated = generated;
      let printOverrides = overrides;
      if (canGenerate && !isLong && !generated && !character) {
        if (manualEdited && !window.confirm("Il completamento automatico sostituirà le statistiche inserite. Continuare?")) return;
        const completed = await completeBuild();
        if (!completed) return;
        printSheet = completed.sheet;
        printGenerated = completed.result;
        printOverrides = completed.overrides;
      }
      if (choicesPending) throw new Error("Applica le scelte della scheda prima di generare il PDF.");
      let response: Response;
      if ((!character || format !== "draft") && !isLong && canGenerate && printGenerated && (!generated || !hasCustomSheet) && !trackedFeatures.length) {
        const fd = generatorForm();
        if (printOverrides) fd.set("buildOverridesJson", JSON.stringify(printOverrides));
        if (format === "v2") {
          const input = Object.fromEntries([...fd.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
          response = await fetch("/api/sheet-pdf-v2", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ input, bonusSkills: build.classLabel === "Bardo" && /sapienza/i.test(build.classSubclass) && level >= 3
              ? (bonusSkills ?? ALL_SKILL_KEYS.filter((key) => !printGenerated?.sheet?.skills[key]?.proficient).slice(0, 3))
              : printOverrides?.bonusSkills ?? [] }),
          });
        } else {
          const refreshed = await generateSheetAction(fd);
          if (!refreshed.success || !refreshed.sheet || !refreshed.sheetData) throw new Error(refreshed.message);
          const original = refreshed.sheet;
          response = await fetch("/api/sheet-pdf", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildCompiledSheetPdfRequestBody({
              sheetData: refreshed.sheetData, sheet: original,
              quickManualSections: [...(refreshed.quickManualSections ?? []), ...(refreshed.artificerInfusionSections ?? [])],
              backgroundPdfSections: refreshed.backgroundPdfSections,
              includeBackgroundStoryInPdf: includeStory, characterStory: story,
            })),
          });
        }
      } else {
        response = await fetch("/api/character-draft-pdf", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ campaignId, ...(character ? { characterId: character.id,
            currentHp: currentHp.trim() === "" ? null : Number(currentHp) } : {}), sheet: withBonusSkills({
            ...printSheet, characterName: name.trim(), classSubclass: build.classSubclass.trim() || null,
          }), ...(isLong || character ? { trackedFeatures } : {}), story: includeStory ? story : "" }),
        });
      }
      if (!response.ok) {
        const error = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(error.error || "Generazione PDF non riuscita.");
      }
      const blob = await response.blob();
      const file = new File([blob], `${name.trim().replace(/[^a-zA-Z0-9À-ÿ_-]+/g, "-") || "personaggio"}.pdf`, { type: "application/pdf" });
      setPdf({ file, signature: JSON.stringify({ sheet: printSheet, trackedFeatures, bonusSkills, story: includeStory ? story : "", format, overrides: printOverrides, choicesPending: false, level, build, currentHp }), url: URL.createObjectURL(blob) });
      setAttachment("generated");
      toast.success("PDF pronto e allegato alla bozza.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Errore durante la generazione PDF.";
      setPdfError(message); toast.error(message);
    } finally { busyRef.current = false; setBusy(false); }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    const fd = new FormData(event.currentTarget);
    if (!name.trim()) { openSection("create-identity"); toast.error("Il nome è obbligatorio."); return; }
    if (!isLong && level >= 3 && !build.classSubclass.trim()) {
      openSection("create-identity"); toast.error("Dal livello 3 seleziona una sottoclasse."); return;
    }
    const image = fd.get("image");
    const hasImage = (image instanceof File && image.size > 0) || !!String(fd.get("image_url") ?? "").trim();
    if (!isLong && !character && !hasImage) { openSection("create-attachments"); toast.error("Inserisci un avatar."); return; }
    if (choicesPending && attachment === "generated") {
      openSection("create-build"); toast.error("Applica prima le scelte della scheda."); return;
    }
    if (character && attachment === "generated" && !pdf) {
      openSection("create-attachments"); toast.error("Genera il PDF prima di allegarlo."); return;
    }
    if (attachment === "generated" && pdfStale) {
      openSection("create-attachments"); toast.error("Il PDF è superato. Genera una nuova versione."); return;
    }
    if (attachment === "file" && !externalFile) {
      openSection("create-attachments"); toast.error("Seleziona un PDF."); return;
    }
    if (attachment === "current" && currentPdfStale && !keepCurrentPdf &&
      !window.confirm("Il PDF attuale potrebbe non riflettere le modifiche. Vuoi mantenerlo comunque?")) return;
    if (attachment === "link" && !externalUrl.trim()) {
      openSection("create-attachments"); toast.error("Inserisci il link al PDF."); return;
    }
    const attachedFile = attachment === "file" ? externalFile : attachment === "generated" ? pdf?.file : null;
    if ((image instanceof File ? image.size : 0) + (attachedFile?.size ?? 0) > MAX_TOTAL_BYTES) {
      openSection("create-attachments"); toast.error("Avatar e PDF non devono superare 4 MB totali."); return;
    }
    fd.set("name", name.trim()); fd.set("level", String(level));
    fd.set("race_slug", build.raceSlug); fd.set("subclass_slug", build.subraceSlug);
    fd.set("character_class", build.classLabel); fd.set("class_subclass", build.classSubclass);
    fd.set("background_slug", build.backgroundSlug); fd.set("background", story);
    fd.set("armor_class", sheet.armorClass == null ? "" : String(sheet.armorClass));
    if (!character) fd.set("hit_points", sheet.hpMax == null ? "" : String(sheet.hpMax));
    else fd.delete("hit_points");
    if (isLong || generated || character) {
      const normalizedSheet = withBonusSkills({ ...sheet, characterName: name.trim(), classSubclass: build.classSubclass.trim() || null });
      fd.set("character_sheet", JSON.stringify(normalizedSheet));
    }
    if ((isLong || character) && (trackedFeatures.length || character) &&
      (!character || JSON.stringify(trackedFeatures) !== JSON.stringify(initial?.trackedFeatures))) fd.set("tracked_features", JSON.stringify(trackedFeatures));
    if (character) {
      fd.set("expected_updated_at", expectedUpdatedAt ?? character.updated_at);
      if (replacedRecovered) fd.set("replace_recovered", "on");
      if (removeImage) fd.set("remove_image", "on");
      if (currentHp !== (character.hit_points == null ? "" : String(character.hit_points))) fd.set("hit_points_current", currentHp);
      if (isLong && (coins.gp !== (character.coins_gp ?? 0) || coins.sp !== (character.coins_sp ?? 0) || coins.cp !== (character.coins_cp ?? 0))) {
        fd.set("coins_gp", String(coins.gp)); fd.set("coins_sp", String(coins.sp)); fd.set("coins_cp", String(coins.cp));
      }
    }
    fd.delete("sheet"); fd.delete("sheet_url");
    if (attachedFile) fd.set("sheet", attachedFile);
    if (attachment === "link") fd.set("sheet_url", externalUrl.trim());
    if (attachment === "none") fd.set("remove_sheet", "on");
    busyRef.current = true; setBusy(true);
    try {
      const result = character ? await updateCharacter(character.id, campaignId, fd) : await createCharacter(campaignId, fd);
      if (!result.success) { toast.error(result.error); return; }
      toast.success(character ? "Personaggio aggiornato." : "Personaggio creato."); onCreated(); router.refresh();
    } catch { toast.error(character ? "Errore durante l’aggiornamento." : "Errore durante la creazione."); }
    finally { busyRef.current = false; setBusy(false); }
  }

  function applyStory() {
    if (!storyDraft?.characterStory?.trim()) return;
    setStory(storyDraft.characterStory.trim());
    if (!name.trim() && storyDraft.generatedName?.trim()) updateSheet({ ...sheet, characterName: storyDraft.generatedName.trim() });
    toast.success("Storia applicata.");
  }

  return (
    <>
      <DialogHeader className="shrink-0 px-5 pt-5 pr-12">
        <DialogTitle>{character ? "Modifica personaggio" : "Nuovo personaggio"}</DialogTitle>
        <DialogDescription className="text-barber-paper/70">
          {character ? "Modifica la scheda e aggiorna il PDF nella stessa finestra." : "Prepara la scheda nella stessa finestra. Potrai assegnare il personaggio dalla griglia."}
        </DialogDescription>
      </DialogHeader>
      <form ref={formRef} onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-2 [scrollbar-gutter:stable]">
          {canGenerate && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-barber-gold/25 px-3 py-2">
              <div className="flex gap-2">
                {(["manual", "auto"] as const).map((v) => <Button key={v} type="button" size="sm" variant="outline"
                  disabled={busy} aria-pressed={mode === v} onClick={() => {
                    setMode(v);
                    if (v === "auto" && preview) openSection("create-build");
                    else if (generated || isLong) document.getElementById("create-draft-fields")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                  }}
                  className={mode === v ? "border-barber-gold bg-barber-gold/20 text-barber-gold" : "border-barber-gold/30"}>
                  {v === "manual" ? "Manuale" : "Automatica"}
                </Button>)}
              </div>
              <Button type="button" size="sm" onClick={() => runComplete()} disabled={busy} className="bg-barber-red text-barber-paper">
                <Sparkles className="mr-2 h-4 w-4" /> {mode === "manual" && !isLong ? "Prepara base manuale" : "Completa automaticamente"}
              </Button>
            </div>
          )}
          <Section title="Identità e regole" summary={[name || "Nome da inserire", build.classLabel, `Livello ${level}`].filter(Boolean).join(" · ")} initialOpen sectionId="create-identity">
            <NameGeneratorField id="char-name" name="name" value={name} onChange={(v) => updateSheet({ ...sheet, characterName: v })}
              kind="character" campaignId={campaignId} label="Nome" placeholder="Es. Aelar il Saggio" required disabled={busy}
              inputClassName={FIELD_CLASS} />
            <CharacterCreateBuildFields value={build} onChange={changeBuild} disabled={busy} allowCustomClass={!!character} afterBackground={
              <div className="space-y-1.5">
                <Label htmlFor="char-level">Livello</Label>
                <Input id="char-level" name="level" type="number" min={1} max={20} value={level} disabled={busy}
                  onChange={(e) => changeLevel(Number(e.target.value))} className={FIELD_CLASS} />
              </div>
            } />
            {character && !raceBySlug(build.raceSlug) && <label className="block space-y-1 text-sm">Razza personalizzata
              <Input value={sheet.raceLabel ?? ""} disabled={busy} onChange={(e) => updateSheet({ ...sheet, raceLabel: e.target.value })} className={FIELD_CLASS} />
            </label>}
            {character && !backgroundBySlug(build.backgroundSlug) && <label className="block space-y-1 text-sm">Background personalizzato
              <Input value={sheet.backgroundLabel ?? ""} disabled={busy} onChange={(e) => updateSheet({ ...sheet, backgroundLabel: e.target.value })} className={FIELD_CLASS} />
            </label>}
            <details className="rounded-lg border border-barber-gold/20 p-3">
              <summary className="cursor-pointer text-sm text-barber-gold">Caratteristiche fisiche e allineamento</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([["alignment", "Allineamento"], ["age", "Età"], ["height", "Altezza"], ["weight", "Peso"], ["sex", "Sesso"]] as const).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`char-${key}`}>{label}</Label>
                  <Input id={`char-${key}`} name={key} value={sheet[key] ?? ""} disabled={busy}
                    onChange={(e) => updateSheet({ ...sheet, [key]: e.target.value })} className={FIELD_CLASS} />
                </div>
              ))}
            </div>
            </details>
          </Section>
          {initial?.hasRecoveredLevelMismatch && <p role="note" className="rounded border border-amber-400/50 p-3 text-sm text-amber-100">
            Il PDF recuperato indica livello {initial.recoveredPdfLevel}; il registro indica {level}. I livelli restano separati finché non sostituisci la scheda.
          </p>}
          {canGenerate && preview && (
            <Section title="Scelte della scheda" summary={generated ? "Scheda completata, scelte modificabili" : "Completa le scelte di classe e le competenze"} sectionId="create-build">
              {preview && <SheetBuildChoicesPanel key={JSON.stringify(preview)} preview={preview} level={level} disabled={busy}
                onChange={(_slots, value) => { setOverrides(value); setChoicesPending(true); }} />}
              {isLoreBard && generated && !isLong && (
                <div className="space-y-2">
                  <p className="text-sm text-barber-gold">Competenze aggiuntive del Collegio della Sapienza</p>
                  {chosenBonusSkills.map((key, index) => (
                    <label key={index} className="block space-y-1 text-xs">
                      Competenza {index + 1}
                      <select value={key} disabled={busy} className="h-9 w-full rounded border border-barber-gold/30 bg-barber-dark px-2 text-sm"
                        onChange={(e) => setBonusSkills(chosenBonusSkills.map((v, i) => i === index ? e.target.value as SkillKey : v))}>
                        {availableBonusSkills.map((option) => (
                          <option key={option} value={option} disabled={option !== key && chosenBonusSkills.includes(option)}>
                            {ALL_CHARACTER_SKILLS.find((skill) => skill.key === option)?.label ?? option}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              {choicesPending && <Button type="button" disabled={busy} onClick={() => runComplete(true)}>Applica scelte</Button>}
            </Section>
          )}
          {(character || isLong && mode === "manual" || generated) && (
            <div id="create-draft-fields">
              <CharacterDraftFields sheet={sheet} onChange={updateMechanics} disabled={busy}
                trackedFeatures={isLong || character ? trackedFeatures : undefined}
                onTrackedFeaturesChange={isLong || character ? (features) => {
                  setManualEdited(true); if (generated) setMode("manual"); setTrackedFeatures(features);
                } : undefined} />
            </div>
          )}
          {(
            <Section title="Statistiche di combattimento" summary={`CA ${sheet.armorClass ?? "—"} · PF ${sheet.hpMax ?? "—"}`} sectionId="create-combat">
              {character && <div className="space-y-1.5"><Label htmlFor="char-current-hp">PF attuali</Label>
                <Input id="char-current-hp" type="number" min={0} value={currentHp} disabled={busy} className={FIELD_CLASS}
                  onChange={(e) => setCurrentHp(e.target.value)} />
              </div>}
              {character && isLong && <div className="grid grid-cols-3 gap-3">
                {(["gp", "sp", "cp"] as const).map((key) => <label key={key} className="space-y-1 text-sm">
                  {({ gp: "Oro", sp: "Argento", cp: "Rame" })[key]}
                  <Input type="number" min={0} value={coins[key]} disabled={busy} className={FIELD_CLASS}
                    onChange={(e) => setCoins({ ...coins, [key]: Number(e.target.value) })} />
                </label>)}
              </div>}
              <div className="grid grid-cols-2 gap-3">
                {([["armorClass", "CA"], ["hpMax", "PF massimi"]] as const).map(([key, label]) => (
                  <div key={key} className="space-y-1.5"><Label htmlFor={key}>{label}</Label>
                    <Input id={key} name={key === "armorClass" ? "armor_class" : "hit_points"} type="number" min={0} value={sheet[key] ?? ""} disabled={busy} className={FIELD_CLASS}
                      onChange={(e) => updateMechanics({ ...sheet, [key]: e.target.value === "" ? undefined : Number(e.target.value) })} />
                  </div>
                ))}
              </div>
            </Section>
          )}
          <Section title="Storia" summary={story.trim() ? "Storia inserita" : "Facoltativa"} sectionId="create-story">
            <details className="rounded-lg border border-barber-gold/25 p-3">
              <summary className="cursor-pointer text-sm text-barber-gold"><Sparkles className="mr-1 inline h-4 w-4" /> Genera storia con IA</summary>
              <div className="mt-3 space-y-3">
                <CharacterTextGenChat campaignId={campaignId} characterName={name.trim() || "Nuovo personaggio"}
                  seedStory={story.trim() || null} disabled={busy} onLoadingChange={setStoryLoading}
                  onDraftChange={setStoryDraft} onResolvedName={(v) => { if (!name.trim()) updateSheet({ ...sheet, characterName: v }); }}
                  placeholder="Descrivi il personaggio…" emptyHint="Scrivi un messaggio per creare una bozza." />
                {storyDraft && <Button type="button" disabled={busy || storyLoading} onClick={applyStory}>Applica bozza</Button>}
              </div>
            </details>
            <Label htmlFor="char-background">Storia del personaggio</Label>
            <Textarea id="char-background" name="background" value={story} onChange={(e) => setStory(e.target.value)}
              disabled={busy} className={FIELD_CLASS} placeholder="Storia, tratti e note…" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeStory} disabled={busy}
              onChange={(e) => setIncludeStory(e.target.checked)} /> Includi storia nel PDF</label>
          </Section>
          <Section title="Avatar e PDF" initialOpen summary={attachment === "generated" && pdf ? pdfStale ? "PDF da aggiornare" : "PDF generato allegato" : attachment === "file" ? "File esterno" : attachment === "link" ? "Link esterno" : attachment === "current" ? (character?.sheet_url ? "PDF attuale" : "Nessun PDF attuale") : attachment === "none" ? "Nessun PDF" : "Allegato facoltativo"} sectionId="create-attachments">
            <ImageSourceField fileInputName="image" urlFieldName="image_url" label="Avatar" required={!isLong && !character}
              disabled={busy} previewUrl={removeImage ? undefined : character?.image_url} previewClassName="aspect-[200/280] w-32" />
            {character?.image_url && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={removeImage}
              onChange={(e) => setRemoveImage(e.target.checked)} /> Rimuovi immagine attuale</label>}
            <div className="space-y-2">
              <Label>Allegato PDF</Label>
              <div className="flex flex-wrap gap-2">
                {(character ? [["current", "Attuale"], ["none", "Nessun PDF"], ["generated", "Generato"], ["file", "Carica file"], ["link", "Link esterno"]] as const
                  : [["generated", "Generato"], ["file", "Carica file"], ["link", "Link esterno"]] as const).map(([v, label]) => (
                  <Button key={v} type="button" variant="outline" size="sm" disabled={busy} onClick={() => setAttachment(v)}
                    className={attachment === v ? "border-barber-gold bg-barber-gold/15 text-barber-gold" : "border-barber-gold/30"}>{label}</Button>
                ))}
              </div>
              {attachment === "current" && character?.sheet_url && <div className="space-y-2 text-sm">
                <a href={character.sheet_url} target="_blank" rel="noopener noreferrer" className="text-barber-gold underline">Apri PDF attuale</a>
                {currentPdfStale && <label className="flex items-center gap-2 text-amber-200"><input type="checkbox" checked={keepCurrentPdf}
                  onChange={(e) => setKeepCurrentPdf(e.target.checked)} /> Mantieni il PDF attuale anche se superato</label>}
              </div>}
              {attachment === "file" && <Input type="file" accept="application/pdf" disabled={busy}
                onChange={(e) => setExternalFile(e.target.files?.[0] ?? null)} className={FIELD_CLASS} />}
              {attachment === "link" && <Input type="url" value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://…" disabled={busy} className={FIELD_CLASS} />}
              {attachment === "generated" && canGenerate && !isLong && !hasCustomSheet && (!character || generated) && <label className="flex items-center gap-2 text-sm">
                Formato
                <select value={format} onChange={(e) => setFormat(e.target.value as "v2" | "classic" | "draft")} disabled={busy}
                  className="rounded border border-barber-gold/30 bg-barber-dark p-1.5">
                  {character && <option value="draft">Scheda corrente</option>}<option value="v2">V2</option><option value="classic">Classico</option>
                </select>
              </label>}
              {attachment === "generated" && (isLong || hasCustomSheet || character) && (
                <p className="text-xs text-barber-paper/70">Stampa della scheda personalizzata</p>
              )}
              {attachment === "generated" && pdf && (
                <div id="create-pdf-preview" className="flex flex-wrap items-center gap-3 text-sm text-barber-gold">
                  <FileText className="h-4 w-4" />
                  <span>{pdfStale ? "PDF superato" : "PDF allegato"}</span>
                  <a href={pdf.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline"><ExternalLink className="h-4 w-4" /> Anteprima</a>
                  <a href={pdf.url} download={pdf.file.name} className="inline-flex items-center gap-1 underline"><Download className="h-4 w-4" /> Scarica</a>
                </div>
              )}
              {pdfError && <p role="alert" className="text-sm text-red-300">{pdfError}</p>}
            </div>
          </Section>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-barber-gold/25 bg-barber-dark px-5 py-3">
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel} className="border-barber-gold/40">Annulla</Button>
          {(isLong || canGenerate) && <Button type="button" variant="outline" disabled={busy} onClick={generatePdf}
            className="border-barber-gold/40 text-barber-gold"><FileText className="mr-2 h-4 w-4" /> {pdfStale || currentPdfStale || character ? "Rigenera PDF" : "Genera PDF"}</Button>}
          <Button type="submit" disabled={busy} className="bg-barber-red text-barber-paper hover:bg-barber-red/90">
            {busy ? "Operazione in corso…" : character ? "Salva modifiche" : "Crea personaggio"}
          </Button>
        </div>
      </form>
    </>
  );
}
