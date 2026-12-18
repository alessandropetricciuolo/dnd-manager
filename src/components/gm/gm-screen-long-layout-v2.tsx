"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Calendar, Dices, Flag, Headphones, Images, LayoutGrid, MessageCircle, ScrollText, Swords, Users } from "lucide-react";
import { GmScreenMapRegia } from "./gm-screen-map-regia";
import { SecretWhispersSheet } from "./secret-whispers-sheet";
import { RegiaSheet } from "./regia-sheet";
import { GmAudioForgeSheet } from "./gm-audio-forge-sheet";
import { GmRemoteIntegration } from "./gm-remote-integration";
import { GmScreenLongStateProvider, useGmScreenLongState } from "./gm-screen-long-state";
import { EndSessionWizard } from "@/components/sessions/end-session-wizard";
import type { GmWorkspaceMode } from "./screen-grid/types";
import dynamic from "next/dynamic";
import { GmScreenView } from "./gm-screen-view";

const GmTacticalScreen = dynamic(() => import("./screen-tactical/gm-tactical-screen").then((m) => m.GmTacticalScreen));
const GmScreenBoard = dynamic(() => import("./screen-grid/gm-screen-board").then((m) => m.GmScreenBoard));
import { computeSessionXpAwards } from "./player-session-tracker";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createGmNote } from "@/app/campaigns/gm-actions";
import { useGmAudioForge } from "@/lib/gm-audio-forge/use-gm-audio-forge";

type GmScreenLongLayoutProps = {
  campaignId: string;
  currentUserId: string;
  initialSessionId?: string | null;
  autoOpenDebrief?: boolean;
};

function LongWorkspace({
  campaignId,
  currentUserId,
  autoOpenDebrief,
}: {
  campaignId: string;
  currentUserId: string;
  autoOpenDebrief?: boolean;
}) {
  const {
    sessions,
    loadingSessions,
    selectedSessionId,
    isSessionReady,
    setSelectedSessionId,
    signups,
    sessionCharacters,
    sessionCharactersMissingSheet,
    attendance,
    initiativeState,
    initiativeRemoteHandlers,
    remoteCombatCommand,
    handleRemoteCombatCommandRequest,
    handleRemoteCombatCommandConfirm,
    confirmRemoteCombatCommandOnPc,
    onRemoteSessionContextChange,
    xpState,
    elapsedHours,
    calendarBaseDate,
    calendarConfig,
    refreshSessions,
    refreshCharacters,
    draftMessage,
    setDraftPaused,
    clearSelectedSessionState,
    selectedSessionLabel,
    hasActiveSession,
    hasUnsavedLocalState,
  } = useGmScreenLongState();

  const [debriefOpen, setDebriefOpen] = useState(Boolean(selectedSessionId && autoOpenDebrief));
  const [resumeSavedDraft, setResumeSavedDraft] = useState(Boolean(autoOpenDebrief));
  useEffect(() => { setDraftPaused(debriefOpen); return () => setDraftPaused(false); }, [debriefOpen,setDraftPaused]);
  const [whispersOpen, setWhispersOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [audioForgeOpen, setAudioForgeOpen] = useState(false);
  const [spotifyEmbedPlaylistId, setSpotifyEmbedPlaylistId] = useState<string | null>(null);
  const audioForge = useGmAudioForge(campaignId);
  const [workspaceMode, setWorkspaceMode] = useState<GmWorkspaceMode>("session");
  const [screenView, setScreenView] = useState<"tactical" | "grid1" | "grid2">("tactical");
  const [quickNoteOpen, setQuickNoteOpen] = useState(false);
  const [quickNoteLoading, setQuickNoteLoading] = useState(false);
  const [quickNoteTitle, setQuickNoteTitle] = useState("");
  const [quickNoteContent, setQuickNoteContent] = useState("");
  const [dismissedRemoteCommandRequestId, setDismissedRemoteCommandRequestId] = useState<string | null>(null);
  const [remoteProposalSelection, setRemoteProposalSelection] = useState<{ proposalId: string; operationIds: string[] }>({ proposalId: "", operationIds: [] });
  const remoteCombatCommandHandlers = useMemo(() => ({ request: handleRemoteCombatCommandRequest, confirm: handleRemoteCombatCommandConfirm }), [handleRemoteCombatCommandConfirm, handleRemoteCombatCommandRequest]);
  useEffect(() => {
    if (remoteCombatCommand?.proposalId && remoteProposalSelection.proposalId !== remoteCombatCommand.proposalId) {
      setRemoteProposalSelection({ proposalId: remoteCombatCommand.proposalId, operationIds: remoteCombatCommand.proposal?.operations.map((operation) => operation.id) ?? [] });
    }
  }, [remoteCombatCommand?.proposalId, remoteCombatCommand?.proposal?.operations, remoteProposalSelection.proposalId]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`gm_screen_view_${campaignId}`);
      if (saved === "grid" || saved === "grid1") {
        setScreenView("grid1");
      } else if (saved === "grid2") {
        setScreenView("grid2");
      } else if (saved === "tactical") {
        setScreenView("tactical");
      }
    } catch {}
  }, [campaignId]);

  const handleScreenViewChange = (view: "tactical" | "grid1" | "grid2") => {
    setScreenView(view);
    try {
      localStorage.setItem(`gm_screen_view_${campaignId}`, view);
    } catch {}
  };

  useEffect(() => {
    if (autoOpenDebrief && selectedSessionId) {
      setDebriefOpen(true);
    }
  }, [autoOpenDebrief, selectedSessionId]);

  useEffect(() => {
    if (!hasActiveSession) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasActiveSession, hasUnsavedLocalState]);

  const xpAwards = useMemo(
    () =>
      computeSessionXpAwards({
        characters: sessionCharacters,
        attendance,
        xpState,
        initiativeEntries: initiativeState.entries,
        redistributeCombatXpByLevel: true,
      }),
    [attendance, initiativeState.entries, sessionCharacters, xpState]
  );

  async function handleQuickClosureNoteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (quickNoteLoading) return;
    const title = quickNoteTitle.trim();
    if (!title) {
      toast.error("Il titolo della nota è obbligatorio.");
      return;
    }

    const formData = new FormData();
    formData.set("title", title);
    formData.set("content", quickNoteContent.trim());
    formData.set("session_id", selectedSessionId ?? "");

    setQuickNoteLoading(true);
    try {
      const result = await createGmNote(campaignId, formData);
      if (!result.success) {
        toast.error(result.error ?? "Errore creazione nota.");
        return;
      }
      toast.success("Nota creata.");
      setQuickNoteOpen(false);
      setQuickNoteTitle("");
      setQuickNoteContent("");
    } finally {
      setQuickNoteLoading(false);
    }
  }

  function openMissionProjection() {
    const features = "width=1920,height=1080,menubar=no,toolbar=no,location=no,status=no";
    window.open(
      `/campaigns/${campaignId}/gm-only/missioni/proiezione`,
      "MissionProjectionWindow",
      features
    );
  }

  const sheetOpeners = useMemo(
    () => ({
      openMapsSheet: () => {
        /* MapRegia owns its sheet; rail button remains the primary opener.
           Panels call the same via a custom event so we don't fork MapRegia. */
        window.dispatchEvent(new CustomEvent("gm-screen-open-maps"));
      },
      openFowSheet: () => {
        window.dispatchEvent(new CustomEvent("gm-screen-open-fow"));
      },
      openGallerySheet: () => setGalleryOpen(true),
      openWhispersSheet: () => setWhispersOpen(true),
      openAudioSheet: () => setAudioForgeOpen(true),
    }),
    []
  );

  const closureToolbar = workspaceMode === "closure" ? (
    <Dialog open={quickNoteOpen} onOpenChange={setQuickNoteOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 border-amber-600/35 px-2 text-[10px] text-amber-100 hover:bg-amber-600/15"
        >
          Nuova nota
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg border-amber-600/30 bg-zinc-900 text-zinc-100">
        <DialogHeader>
          <DialogTitle className="text-amber-300">Nuova nota rapida</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleQuickClosureNoteSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="closure-quick-note-title">Titolo</Label>
            <Input
              id="closure-quick-note-title"
              value={quickNoteTitle}
              onChange={(e) => setQuickNoteTitle(e.target.value)}
              placeholder="Es. Debito con la gilda"
              className="border-amber-600/30 bg-zinc-800 text-zinc-100"
              disabled={quickNoteLoading}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="closure-quick-note-content">Contenuto</Label>
            <Textarea
              id="closure-quick-note-content"
              value={quickNoteContent}
              onChange={(e) => setQuickNoteContent(e.target.value)}
              placeholder="Scrivi la nota..."
              rows={7}
              className="min-h-[140px] border-amber-600/30 bg-zinc-800 text-zinc-100"
              disabled={quickNoteLoading}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-amber-600/40 text-zinc-300"
              onClick={() => setQuickNoteOpen(false)}
              disabled={quickNoteLoading}
            >
              Annulla
            </Button>
            <Button
              type="submit"
              className="bg-amber-600 text-zinc-950 hover:bg-amber-500"
              disabled={quickNoteLoading}
            >
              {quickNoteLoading ? "Creazione..." : "Crea nota"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  ) : null;

  return (
    <div className="gm-screen-v2-dense flex h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100">
      <div className="flex w-8 shrink-0 flex-col items-center gap-0.5 border-r border-amber-600/20 bg-zinc-900/90 py-1.5">
        <GmScreenMapRegia campaignId={campaignId} />

        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-amber-400 hover:bg-amber-600/20 hover:text-amber-200"
          onClick={() => setGalleryOpen(true)}
          title="Regia Immagini"
          aria-label="Apri Regia Immagini"
        >
          <Images className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-amber-400 hover:bg-amber-600/20 hover:text-amber-200"
          onClick={() => setWhispersOpen(true)}
          title="Sussurri Segreti"
          aria-label="Apri Sussurri Segreti"
        >
          <MessageCircle className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-amber-400 hover:bg-amber-600/20 hover:text-amber-200"
          onClick={() => setAudioForgeOpen(true)}
          title="Audio"
          aria-label="Apri Audio"
        >
          <Headphones className="h-3.5 w-3.5" />
        </Button>
        <GmRemoteIntegration
          campaignId={campaignId}
          forge={audioForge}
          initiativeState={initiativeState}
          initiativeHandlers={initiativeRemoteHandlers}
          initiativeSessionId={selectedSessionId}
          initiativeSessionTitle={selectedSessionLabel ?? null}
          combatCommandSnapshot={remoteCombatCommand}
          combatCommandHandlers={remoteCombatCommandHandlers}
          onRemoteSessionContextChange={onRemoteSessionContextChange}
        />
        {remoteCombatCommand && remoteCombatCommand.requestId !== dismissedRemoteCommandRequestId ? (
          <section className="fixed bottom-4 right-4 z-[120] w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-amber-500/60 bg-zinc-950 p-4 text-zinc-100 shadow-2xl" aria-live="polite">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Comando vocale · {remoteCombatCommand.status === "awaiting" ? "in analisi" : remoteCombatCommand.status === "proposal" ? "da rivedere" : remoteCombatCommand.status === "applied" ? "applicato" : "rifiutato"}</p>
                <p className="mt-2 text-sm">{remoteCombatCommand.rawInput}</p>
              </div>
              <button type="button" className="min-h-11 min-w-11 rounded border border-zinc-700 text-lg" aria-label="Chiudi proposta vocale" onClick={() => setDismissedRemoteCommandRequestId(remoteCombatCommand.requestId)}>×</button>
            </div>
            {remoteCombatCommand.message && <p className="mt-2 text-sm text-zinc-300">{remoteCombatCommand.message}</p>}
            {remoteCombatCommand.proposal && <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-sm">
              {remoteCombatCommand.proposal.operations.map((operation) => {
                const selected = remoteProposalSelection.proposalId === remoteCombatCommand.proposalId && remoteProposalSelection.operationIds.includes(operation.id);
                const recipientNames = "targetIds" in operation
                  ? operation.targetIds?.map((id) => initiativeState.entries.find((entry) => entry.id === id)?.name).filter(Boolean).join(", ")
                  : "";
                const description = operation.kind === "damage"
                  ? `${operation.targetName} subisce ${operation.amount} danni${operation.sourceLabel ? ` · fonte: ${operation.sourceLabel}` : ""}`
                  : operation.kind === "heal"
                    ? `${operation.targetName} recupera ${operation.amount} PF`
                    : operation.kind === "set_exact_hp"
                      ? `${operation.targetName} passa a ${operation.exactHp} PF`
                      : operation.kind === "add_effect"
                        ? `${operation.label} → ${operation.targetName}${operation.spellName ? ` · incantesimo: ${operation.spellName}` : ""}${operation.sourceName ? ` · fonte: ${operation.sourceName}` : ""}`
                        : operation.kind === "remove_effect"
                          ? `Rimuovi effetto da ${operation.targetName}`
                          : operation.kind === "start_concentration"
                            ? `${operation.casterName} inizia concentrazione${operation.spellName ? ` su ${operation.spellName}` : ""}${recipientNames ? ` · bersagli: ${recipientNames}` : ""}`
                            : `${operation.casterName} interrompe la concentrazione`;
                return <li key={operation.id}>
                  <button type="button" role="checkbox" aria-checked={selected} className="flex min-h-11 w-full items-center gap-2 rounded bg-zinc-900 px-2 text-left" onClick={() => setRemoteProposalSelection((current) => ({ proposalId: remoteCombatCommand.proposalId!, operationIds: selected ? current.operationIds.filter((id) => id !== operation.id) : [...current.operationIds, operation.id] }))}>
                    <span aria-hidden="true" className={`inline-flex h-5 w-5 items-center justify-center rounded border ${selected ? "border-amber-400 bg-amber-400 text-zinc-950" : "border-zinc-500"}`}>{selected ? "✓" : ""}</span>
                    <span>{description}</span>
                  </button>
                </li>;
              })}
            </ul>}
            {!!remoteCombatCommand.proposal?.unresolvedTargets.length && <p className="mt-3 text-sm text-rose-300">Bersagli da precisare: {remoteCombatCommand.proposal.unresolvedTargets.map((target) => target.query).join(", ")}. Correggi il testo sul telefono e richiedi una nuova analisi.</p>}
            {!!remoteCombatCommand.proposal?.missingData.length && <p className="mt-2 text-sm text-rose-300">{remoteCombatCommand.proposal.missingData.map((missing) => missing.message).join(" ")}</p>}
            {remoteCombatCommand.status === "proposal" && <Button type="button" className="mt-4 min-h-11 w-full" disabled={!remoteCombatCommand.proposal || !remoteProposalSelection.operationIds.length || !!remoteCombatCommand.proposal.unresolvedTargets.length || !!remoteCombatCommand.proposal.missingData.length} onClick={() => confirmRemoteCombatCommandOnPc(remoteProposalSelection.operationIds)}>Conferma e applica al combattimento</Button>}
            {remoteCombatCommand.status === "applied" && remoteCombatCommand.receipt && <p className="mt-3 text-sm font-semibold text-emerald-300">Ricevuta · {new Date(remoteCombatCommand.receipt.appliedAt).toLocaleTimeString()}</p>}
          </section>
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-amber-400 hover:bg-amber-600/20 hover:text-amber-200"
          onClick={openMissionProjection}
          title="Proiezione Missioni"
          aria-label="Apri Proiezione Missioni"
        >
          <ScrollText className="h-3.5 w-3.5" />
        </Button>
      </div>

      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-brass-base/20 bg-gradient-to-r from-[#140e09] via-[#1a120c] to-[#120d09] px-3 py-1.5 shadow-md">
          <div className="flex flex-wrap items-center gap-2">
            {/* Crest & Title */}
            <div className="flex items-center gap-2 pr-2 border-r border-brass-base/25">
              <div className="relative flex h-6 w-6 items-center justify-center rounded border border-brass-light/50 bg-gradient-to-br from-amber-600/30 to-amber-950/80 shadow-[0_0_8px_rgba(217,119,6,0.3)]">
                <Dices className="h-3.5 w-3.5 text-brass-light" />
              </div>
              <h1 className="font-cinzel text-xs font-bold uppercase tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-brass-light via-amber-200 to-amber-400">
                GM Screen 2.0
              </h1>
            </div>

            {/* View Switcher: Tactical vs Griglia 1 vs Griglia 2 */}
            <div className="inline-flex items-center rounded border border-brass-base/30 bg-[#0e0906] p-0.5 shadow-inner">
              <button
                type="button"
                onClick={() => handleScreenViewChange("tactical")}
                className={cn(
                  "flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-cinzel font-semibold transition-all",
                  screenView === "tactical"
                    ? "bg-gradient-to-r from-amber-700/90 to-amber-800/90 text-parchment-100 shadow-sm border border-brass-light/40"
                    : "text-parchment-400 hover:text-parchment-100 hover:bg-brass-base/10"
                )}
                title="Plancia Tattica da Combattimento"
              >
                <Swords className="h-3 w-3 text-amber-300" />
                <span>Plancia Tattica</span>
              </button>
              <button
                type="button"
                onClick={() => handleScreenViewChange("grid1")}
                className={cn(
                  "flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-cinzel font-semibold transition-all",
                  screenView === "grid1"
                    ? "bg-gradient-to-r from-amber-700/90 to-amber-800/90 text-parchment-100 shadow-sm border border-brass-light/40"
                    : "text-parchment-400 hover:text-parchment-100 hover:bg-brass-base/10"
                )}
                title="Griglia Modulare 1 Personalizzabile"
              >
                <LayoutGrid className="h-3 w-3 text-amber-300" />
                <span>Griglia 1</span>
              </button>
              <button
                type="button"
                onClick={() => handleScreenViewChange("grid2")}
                className={cn(
                  "flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-cinzel font-semibold transition-all",
                  screenView === "grid2"
                    ? "bg-gradient-to-r from-amber-700/90 to-amber-800/90 text-parchment-100 shadow-sm border border-brass-light/40"
                    : "text-parchment-400 hover:text-parchment-100 hover:bg-brass-base/10"
                )}
                title="Griglia Modulare 2 Personalizzabile"
              >
                <LayoutGrid className="h-3 w-3 text-amber-300" />
                <span>Griglia 2</span>
              </button>
            </div>

            {/* Session Selector */}
            <Select
              value={selectedSessionId ?? "none"}
              onValueChange={(value) => setSelectedSessionId(value === "none" ? null : value)}
              disabled={loadingSessions}
            >
              <SelectTrigger className="h-6 max-w-[14rem] border-brass-base/30 bg-zinc-900 px-2 text-[10px] text-zinc-100">
                <SelectValue placeholder="Sessione" />
              </SelectTrigger>
              <SelectContent className="border-amber-600/20 bg-zinc-900">
                <SelectItem value="none" className="text-[11px] text-zinc-300 focus:bg-amber-600/20 focus:text-zinc-100">
                  Nessuna sessione
                </SelectItem>
                {sessions.map((session) => (
                  <SelectItem
                    key={session.id}
                    value={session.id}
                    className="text-[11px] text-zinc-300 focus:bg-amber-600/20 focus:text-zinc-100"
                  >
                    {session.title?.trim() || new Date(session.scheduled_at).toLocaleDateString("it-IT")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Badge variant="outline" className="h-5 border-amber-500/30 bg-transparent px-1.5 text-[9px] text-amber-100">
              <Users className="mr-0.5 h-2.5 w-2.5" />
              {sessionCharacters.length} PG
            </Badge>

            <Badge variant="outline" className="h-5 border-zinc-700 bg-transparent px-1.5 text-[9px] text-zinc-300">
              {signups.length} iscritti
            </Badge>

            {(screenView === "grid1" || screenView === "grid2") && (
              <div className="inline-flex items-center rounded border border-amber-600/30 bg-zinc-900 p-px">
                <Button
                  type="button"
                  size="sm"
                  variant={workspaceMode === "session" ? "secondary" : "ghost"}
                  className={cn(
                    "h-5 px-1.5 text-[9px]",
                    workspaceMode === "session"
                      ? "bg-amber-600/20 text-amber-100 hover:bg-amber-600/25"
                      : "text-zinc-300 hover:text-zinc-100"
                  )}
                  onClick={() => setWorkspaceMode("session")}
                >
                  Sessione
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={workspaceMode === "closure" ? "secondary" : "ghost"}
                  className={cn(
                    "h-5 px-1.5 text-[9px]",
                    workspaceMode === "closure"
                      ? "bg-amber-600/20 text-amber-100 hover:bg-amber-600/25"
                      : "text-zinc-300 hover:text-zinc-100"
                  )}
                  onClick={() => setWorkspaceMode("closure")}
                >
                  Chiusura
                </Button>
              </div>
            )}

            {hasUnsavedLocalState ? (
              <Badge variant="outline" className="h-5 border-cyan-500/30 bg-transparent px-1.5 text-[9px] text-cyan-100">
                Locale
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 border-amber-600/40 px-1.5 text-[10px] text-amber-100 hover:bg-amber-600/15"
              onClick={clearSelectedSessionState}
              disabled={!selectedSessionId}
              title="Azzera stato locale di questa sessione"
            >
              Azzera
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-6 bg-amber-600 px-2 text-[10px] text-zinc-950 hover:bg-amber-500"
              onClick={() => {
                setResumeSavedDraft(false);
                setDebriefOpen(true);
              }}
              disabled={!isSessionReady}
            >
              <Flag className="mr-1 h-3 w-3" />
              Chiudi
            </Button>
          </div>
        </div>

        {sessionCharactersMissingSheet.length > 0 && (
          <div className="border-b border-amber-600/15 bg-amber-600/10 px-2 py-0.5 text-[10px] text-amber-100">
            Iscritti senza PG:{" "}
            {sessionCharactersMissingSheet.map((signup) => signup.player_name).join(", ")}.
          </div>
        )}

        <p className="px-2 text-xs text-muted-foreground" role="status">{draftMessage}</p>

        {selectedSessionId && (
          <EndSessionWizard
            open={debriefOpen}
            onOpenChange={setDebriefOpen}
            sessionId={selectedSessionId}
            campaignId={campaignId}
            campaignType="long"
            resumeSavedDraft={resumeSavedDraft}
            sessionLabel={selectedSessionLabel}
            initialAttendance={attendance}
            initialXpGained={xpAwards.basePerPlayer}
            initialElapsedHours={elapsedHours}
            initialCalendarBaseDate={calendarBaseDate}
            initialCalendarConfig={calendarConfig}
            perPlayerXpAwards={xpAwards.awards}
            economyManagedInGmScreen
            onSuccess={async () => {
              clearSelectedSessionState();
              await refreshSessions();
              await refreshCharacters();
            }}
          />
        )}

        <div className="relative min-h-0 flex-1 overflow-hidden p-1">
          <GmScreenView active={screenView === "tactical"}>
            <GmTacticalScreen
              audioForge={audioForge}
              onOpenAudio={() => setAudioForgeOpen(true)}
              campaignId={campaignId}
              currentUserId={currentUserId}
              campaignType="long"
              selectedSessionId={selectedSessionId}
            />
          </GmScreenView>
          <GmScreenView active={screenView === "grid1"}>
            <GmScreenBoard
              campaignId={campaignId}
              currentUserId={currentUserId}
              campaignType="long"
              selectedSessionId={selectedSessionId}
              mode={workspaceMode}
              onModeChange={setWorkspaceMode}
              sheetOpeners={sheetOpeners}
              toolbarExtra={closureToolbar}
              slotId="grid1"
            />
          </GmScreenView>
          <GmScreenView active={screenView === "grid2"}>
            <GmScreenBoard
              campaignId={campaignId}
              currentUserId={currentUserId}
              campaignType="long"
              selectedSessionId={selectedSessionId}
              mode={workspaceMode}
              onModeChange={setWorkspaceMode}
              sheetOpeners={sheetOpeners}
              toolbarExtra={closureToolbar}
              slotId="grid2"
            />
          </GmScreenView>
        </div>

        <SecretWhispersSheet
          open={whispersOpen}
          sessions={sessions}
          sessionId={selectedSessionId}
          attendance={attendance}
          onOpenChange={setWhispersOpen}
          campaignId={campaignId}
          currentUserId={currentUserId}
        />
        <RegiaSheet sessionId={selectedSessionId ?? null} open={galleryOpen} onOpenChange={setGalleryOpen} campaignId={campaignId} campaignType="long" />
        <GmAudioForgeSheet
          open={audioForgeOpen}
          onOpenChange={setAudioForgeOpen}
          forge={audioForge}
          spotifyEmbedPlaylistId={spotifyEmbedPlaylistId}
          onSpotifyEmbedPlaylistIdChange={setSpotifyEmbedPlaylistId}
        />
      </main>
    </div>
  );
}

export function GmScreenLongLayoutV2({
  campaignId,
  currentUserId,
  initialSessionId,
  autoOpenDebrief,
}: GmScreenLongLayoutProps) {
  return (
    <GmScreenLongStateProvider campaignId={campaignId} initialSessionId={initialSessionId} redistributeCombatXpByLevel>
      <LongWorkspace campaignId={campaignId} currentUserId={currentUserId} autoOpenDebrief={autoOpenDebrief} />
    </GmScreenLongStateProvider>
  );
}
