"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { FileText, Sparkles, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageSourceField } from "@/components/ui/image-source-field";
import { Textarea } from "@/components/ui/textarea";
import { updateCharacter } from "@/app/campaigns/character-actions";
import { CharacterEditorDialogContent } from "./create-character-dialog";
import type { CampaignCharacterRow } from "@/app/campaigns/character-actions";
import { resolveEffectiveCharacterFields } from "@/lib/character-sheet";
import { CharacterBuildFormFields } from "@/components/characters/character-build-form-fields";
import { CharacterTextGenChat } from "@/components/characters/character-text-gen-chat";
import type { CharacterAiStoryDraft } from "@/lib/ai/character-text-generator";

const MAX_TOTAL_MB = 4;
const MAX_TOTAL_BYTES = MAX_TOTAL_MB * 1024 * 1024;

type EditCharacterDialogProps = {
  character: CampaignCharacterRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isLongCampaign?: boolean;
  isTorneoCampaign?: boolean;
  campaignType?: "long" | "quest" | "oneshot" | "torneo" | null;
};

function LegacyEditCharacterDialog({
  character,
  open,
  onOpenChange,
  isLongCampaign = false,
}: EditCharacterDialogProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [backgroundValue, setBackgroundValue] = useState(character.background ?? "");
  const [storyChatDraft, setStoryChatDraft] = useState<CharacterAiStoryDraft | null>(null);
  const [storyChatKey, setStoryChatKey] = useState(0);
  const [storyChatLoading, setStoryChatLoading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [removeSheet, setRemoveSheet] = useState(false);

  useEffect(() => {
    if (open) {
      setRemoveImage(false);
      setRemoveSheet(false);
      setBackgroundValue(character.background ?? "");
      setStoryChatDraft(null);
      setStoryChatKey((k) => k + 1);
      if (sheetInputRef.current) sheetInputRef.current.value = "";
    }
  }, [open, character.id, character.background]);

  function applyStoryChatDraft() {
    if (!storyChatDraft?.characterStory?.trim()) return;
    setBackgroundValue(storyChatDraft.characterStory.trim());
    toast.success("Storia applicata al form.");
  }

  const effective = resolveEffectiveCharacterFields(character);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isLoading) return;
    const form = e.currentTarget;
    const formData = new FormData(form);
    const name = (formData.get("name") as string | null)?.trim();
    if (!name) {
      toast.error("Il nome del personaggio è obbligatorio.");
      return;
    }
    const levelRaw = (formData.get("level") as string | null)?.trim() || "";
    if (levelRaw) {
      const nextLevel = Number.parseInt(levelRaw, 10);
      if (!/^\d+$/.test(levelRaw) || Number.isNaN(nextLevel) || nextLevel < 1 || nextLevel > 20) {
        toast.error("Livello non valido (1-20).");
        return;
      }
      if (!isLongCampaign && nextLevel < (effective.level ?? 1)) {
        toast.error("Puoi solo aumentare manualmente il livello.");
        return;
      }
      const classSubclass = (formData.get("class_subclass") as string | null)?.trim() || "";
      if (!isLongCampaign && nextLevel >= 3 && !classSubclass) {
        toast.error("Dal livello 3 in poi seleziona una sottoclasse.");
        return;
      }
    }

    const imageFile = formData.get("image") as File | null;
    const imageUrl = (formData.get("image_url") as string | null)?.trim() || null;
    const sheetFile = formData.get("sheet") as File | null;
    const hasNewImage = (imageFile && imageFile instanceof File && imageFile.size > 0) || !!imageUrl;
    const hasImage = hasNewImage || (character.image_url && !removeImage);
    if (!hasImage) {
      toast.error("Inserisci un avatar: carica un file, incolla un URL o mantieni quello attuale.");
      return;
    }

    if (removeImage) formData.set("remove_image", "on");
    if (removeSheet) formData.set("remove_sheet", "on");

    let totalBytes = 0;
    if (imageFile?.size) totalBytes += imageFile.size;
    if (sheetFile?.size) totalBytes += sheetFile.size;
    if (totalBytes > MAX_TOTAL_BYTES) {
      toast.error(`Immagine + PDF non devono superare i ${MAX_TOTAL_MB} MB totali.`);
      return;
    }

    setIsLoading(true);
    try {
      const result = await updateCharacter(character.id, character.campaign_id, formData);
      if (result.success) {
        toast.success("Personaggio aggiornato.");
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Errore durante l'aggiornamento.");
    } finally {
      setIsLoading(false);
    }
  }

  function openSheetGeneratorPreview(version: "legacy" | "v2") {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    const characterName = (fd.get("name") as string | null)?.trim() ?? character.name;
    const raceSlug = (fd.get("race_slug") as string | null)?.trim() ?? character.race_slug ?? "";
    const subraceSlug = (fd.get("subclass_slug") as string | null)?.trim() ?? character.subclass_slug ?? "";
    const classLabel =
      (fd.get("character_class") as string | null)?.trim() ?? character.character_class?.trim() ?? "";
    const classSubclass =
      (fd.get("class_subclass") as string | null)?.trim() ?? character.class_subclass?.trim() ?? "";
    const backgroundSlug =
      (fd.get("background_slug") as string | null)?.trim() ?? character.background_slug ?? "";
    const levelRaw = (fd.get("level") as string | null)?.trim() ?? String(character.level ?? 1);
    const characterStory =
      (fd.get("background") as string | null)?.trim() || backgroundValue.trim() || character.background?.trim() || "";

    if (!characterName || !raceSlug || !classLabel || !backgroundSlug) {
      toast.error("Per generare la scheda compila almeno nome, razza, classe e background.");
      return;
    }

    const params = new URLSearchParams({
      characterName,
      raceSlug,
      classLabel,
      backgroundSlug,
      level: levelRaw || "1",
      campaignId: character.campaign_id,
      characterId: character.id,
      returnTo: `/campaigns/${character.campaign_id}?tab=pg&openEditCharacter=${character.id}`,
    });
    if (subraceSlug) params.set("subraceSlug", subraceSlug);
    if (classSubclass) params.set("classSubclass", classSubclass);
    if (characterStory) params.set("characterStory", characterStory);

    const snapshot = character.rules_snapshot as Record<string, unknown> | null;
    const sheetObj = (snapshot?.character_sheet ?? null) as Record<string, unknown> | null;
    if (sheetObj) {
      if (typeof sheetObj.alignment === "string" && sheetObj.alignment) params.set("alignment", sheetObj.alignment);
      if (typeof sheetObj.age === "string" && sheetObj.age) params.set("age", sheetObj.age);
      if (typeof sheetObj.height === "string" && sheetObj.height) params.set("height", sheetObj.height);
      if (typeof sheetObj.weight === "string" && sheetObj.weight) params.set("weight", sheetObj.weight);
      if (typeof sheetObj.sex === "string" && sheetObj.sex) params.set("sex", sheetObj.sex);
    }

    onOpenChange(false);
    const generatorPath = version === "v2" ? "/generator-v2" : "/generator";
    router.push(`${generatorPath}?${params.toString()}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-2xl border-barber-gold/40 bg-barber-dark text-barber-paper">
        <DialogHeader>
          <DialogTitle>Modifica personaggio</DialogTitle>
          <DialogDescription className="text-barber-paper/70">
            Modifica nome, classe, statistiche di combattimento, avatar, scheda PDF e background. L&apos;assegnazione al giocatore si gestisce dalla card.
          </DialogDescription>
        </DialogHeader>
        <form
          ref={formRef}
          key={`${character.id}-${character.updated_at}-${character.race_slug ?? ""}-${character.level}`}
          onSubmit={handleSubmit}
          className="relative min-w-0 space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="edit-char-name">
              <User className="mr-1.5 inline h-4 w-4" />
              Nome
            </Label>
            <Input
              id="edit-char-name"
              name="name"
              required
              defaultValue={character.name}
              placeholder="Es. Aelar il Saggio"
              className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
              disabled={isLoading}
            />
          </div>

          <CharacterBuildFormFields
            disabled={isLoading}
            initialRaceSlug={character.race_slug}
            initialSubclassSlug={character.subclass_slug}
            initialClassSubclass={effective.classSubclass}
            initialBackgroundSlug={character.background_slug}
            initialClassLabel={effective.characterClass}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="edit-char-level">Livello</Label>
              <Input
                id="edit-char-level"
                name="level"
                type="number"
                min={1}
                max={20}
                defaultValue={effective.level ?? 1}
                className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
                disabled={isLoading}
              />
              <p className="text-[11px] text-barber-paper/60">
                {isLongCampaign
                  ? "Correzione libera del livello (1–20)."
                  : "Aumento manuale: dal livello 3 richiede una sottoclasse."}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-char-ac">CA</Label>
              <Input
                id="edit-char-ac"
                name="armor_class"
                type="number"
                min={0}
                defaultValue={effective.armorClass ?? ""}
                placeholder="Es. 15"
                className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
                disabled={isLoading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-char-hp">PF</Label>
              <Input
                id="edit-char-hp"
                name="hit_points"
                type="number"
                min={0}
                defaultValue={effective.hitPoints ?? ""}
                placeholder="Es. 24"
                className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
                disabled={isLoading}
              />
            </div>
          </div>

          {isLongCampaign && (
            <div className="space-y-2 rounded-lg border border-barber-gold/25 bg-barber-dark/50 p-3">
              <p className="text-xs font-medium text-barber-gold">Ricchezza (campagna lunga)</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="edit-char-coins-gp" className="text-[11px] text-barber-paper/80">
                    Oro
                  </Label>
                  <Input
                    id="edit-char-coins-gp"
                    name="coins_gp"
                    type="number"
                    min={0}
                    defaultValue={character.coins_gp ?? 0}
                    className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
                    disabled={isLoading}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-char-coins-sp" className="text-[11px] text-barber-paper/80">
                    Argento
                  </Label>
                  <Input
                    id="edit-char-coins-sp"
                    name="coins_sp"
                    type="number"
                    min={0}
                    defaultValue={character.coins_sp ?? 0}
                    className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
                    disabled={isLoading}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-char-coins-cp" className="text-[11px] text-barber-paper/80">
                    Rame
                  </Label>
                  <Input
                    id="edit-char-coins-cp"
                    name="coins_cp"
                    type="number"
                    min={0}
                    defaultValue={character.coins_cp ?? 0}
                    className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
                    disabled={isLoading}
                  />
                </div>
              </div>
            </div>
          )}

          <ImageSourceField
            fileInputName="image"
            urlFieldName="image_url"
            label="Avatar (immagine)"
            disabled={isLoading}
            previewClassName="aspect-[200/280] w-32"
            previewUrl={removeImage ? undefined : character.image_url ?? undefined}
          />
          {character.image_url && (
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="edit-char-remove-image"
                checked={removeImage}
                onChange={(e) => setRemoveImage(e.target.checked)}
                className="h-4 w-4 rounded border-barber-gold/40 bg-barber-dark text-barber-gold"
                disabled={isLoading}
              />
              <Label htmlFor="edit-char-remove-image" className="text-barber-paper/70">
                Rimuovi immagine attuale
              </Label>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="edit-char-sheet">
              <FileText className="mr-1.5 inline h-4 w-4" />
              Scheda tecnica (PDF)
            </Label>
            <Input
              id="edit-char-sheet"
              name="sheet"
              type="file"
              accept="application/pdf"
              className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper file:mr-2 file:rounded file:border-0 file:bg-barber-red file:px-3 file:py-1 file:text-barber-paper"
              disabled={isLoading}
              ref={sheetInputRef}
            />
            <p className="text-xs text-barber-paper/60">
              Oppure inserisci un link alla scheda PDF. Lascia vuoto per mantenere l&apos;attuale.
            </p>
            <Input
              id="edit-char-sheet-url"
              name="sheet_url"
              type="url"
              placeholder="https://..."
              defaultValue=""
              className="bg-barber-dark/80 border-barber-gold/30 text-barber-paper placeholder:text-barber-paper/40"
              disabled={isLoading}
            />
            {character.sheet_url && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="edit-char-remove-sheet"
                  name="remove_sheet"
                  checked={removeSheet}
                  onChange={(e) => setRemoveSheet(e.target.checked)}
                  className="h-4 w-4 rounded border-barber-gold/40 bg-barber-dark text-barber-gold"
                  disabled={isLoading}
                />
                <Label htmlFor="edit-char-remove-sheet" className="text-barber-paper/70">
                  Rimuovi scheda PDF attuale
                </Label>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <Label htmlFor="edit-char-background">Background / Storia</Label>
            <details className="rounded-lg border border-barber-gold/30 bg-barber-dark/50 p-3">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-barber-gold [&::-webkit-details-marker]:hidden">
                <Sparkles className="h-4 w-4 shrink-0" />
                Genera o affina storia con IA
              </summary>
              <div className="mt-3 space-y-3">
                <p className="text-xs text-barber-paper/60">
                  La chat usa la storia attuale come base se presente. L&apos;IA modifica solo il testo narrativo.
                </p>
                <CharacterTextGenChat
                  key={`edit-story-chat-${storyChatKey}-${character.id}`}
                  campaignId={character.campaign_id}
                  characterName={character.name}
                  seedStory={backgroundValue.trim() || null}
                  disabled={isLoading}
                  onLoadingChange={setStoryChatLoading}
                  onDraftChange={setStoryChatDraft}
                  placeholder="Es: aggiungi un legame con la gilda dei ladri e un trauma d'infanzia…"
                  emptyHint="Primo messaggio = nuova bozza o modifica della storia esistente. I successivi la affinano."
                />
                {storyChatDraft ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-barber-gold/40 text-barber-gold"
                    disabled={isLoading || storyChatLoading}
                    onClick={applyStoryChatDraft}
                  >
                    Applica bozza chat al form
                  </Button>
                ) : null}
              </div>
            </details>
            <Textarea
              id="edit-char-background"
              name="background"
              value={backgroundValue}
              onChange={(e) => setBackgroundValue(e.target.value)}
              placeholder="Storia del personaggio, tratti, note..."
              className="min-h-[120px] resize-y bg-barber-dark/80 border-barber-gold/30 text-barber-paper"
              disabled={isLoading}
            />
          </div>

          <DialogFooter className="gap-2 sm:flex-wrap sm:space-x-0">
            {!isLongCampaign ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openSheetGeneratorPreview("legacy")}
                  disabled={isLoading}
                  className="h-auto min-h-10 whitespace-normal border-barber-gold/40 text-barber-gold hover:bg-barber-gold/10"
                >
                  <FileText className="mr-1.5 h-4 w-4" />
                  Genera scheda classica
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openSheetGeneratorPreview("v2")}
                  disabled={isLoading}
                  className="h-auto min-h-10 whitespace-normal border-barber-gold/40 text-barber-gold hover:bg-barber-gold/10"
                >
                  <Sparkles className="mr-1.5 h-4 w-4" />
                  Genera scheda V2 (in prova)
                </Button>
              </>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
              className="border-barber-gold/40 text-barber-paper/80"
            >
              Annulla
            </Button>
            <Button
              type="submit"
              disabled={isLoading}
              className="bg-barber-red text-barber-paper hover:bg-barber-red/90"
            >
              {isLoading ? "Salvataggio..." : "Salva"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Torneo retains its restricted editor. Other formats share the creation editor. */
export function EditCharacterDialog(props: EditCharacterDialogProps) {
  const { character, open, onOpenChange, isLongCampaign, isTorneoCampaign, campaignType } = props;
  if (isTorneoCampaign || campaignType === "torneo") return <LegacyEditCharacterDialog {...props} />;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(94dvh,1000px)] w-[calc(100%-2rem)] max-w-3xl overflow-hidden border-barber-gold/40 bg-barber-dark text-barber-paper [&>div:last-child]:flex [&>div:last-child]:min-h-0 [&>div:last-child]:flex-col [&>div:last-child]:gap-3 [&>div:last-child]:overflow-hidden [&>div:last-child]:p-0">
        {open && <CharacterEditorDialogContent key={character.id} campaignId={character.campaign_id}
          campaignType={campaignType ?? (isLongCampaign ? "long" : null)} isLong={Boolean(isLongCampaign)}
          character={character} onCancel={() => onOpenChange(false)} onCreated={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
