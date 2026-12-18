"use client";

import { useState, useEffect, useMemo } from "react";
import { Calendar, Dices, Flag, MessageCircle, Images, Headphones, LayoutGrid, Swords } from "lucide-react";
import { GmScreenMapRegia } from "./gm-screen-map-regia";
import { SecretWhispersSheet } from "./secret-whispers-sheet";
import { RegiaSheet } from "./regia-sheet";
import { GmAudioForgeSheet } from "./gm-audio-forge-sheet";
import { GmRemoteIntegration } from "./gm-remote-integration";
import { Button } from "@/components/ui/button";
import { type CampaignSessionOption } from "@/app/campaigns/gm-actions";
import { EndSessionWizard } from "@/components/sessions/end-session-wizard";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatSessionInRome } from "@/lib/session-datetime";
import { it } from "date-fns/locale";
import { useGmAudioForge } from "@/lib/gm-audio-forge/use-gm-audio-forge";
import { getLegacyPreset } from "./screen-grid/gm-presets";
import dynamic from "next/dynamic";
import { GmScreenView } from "./gm-screen-view";

const GmTacticalScreen = dynamic(() => import("./screen-tactical/gm-tactical-screen").then((m) => m.GmTacticalScreen));
const GmScreenBoard = dynamic(() => import("./screen-grid/gm-screen-board").then((m) => m.GmScreenBoard));
import {GmScreenLongStateProvider,useGmScreenLongState} from "./gm-screen-long-state";
import {computeSessionXpAwards} from "@/lib/gm/session-xp";
import { cn } from "@/lib/utils";

type GmScreenLegacyLayoutV2Props = {
  campaignId: string;
  campaignType?: "oneshot" | "quest" | "long" | "torneo" | null;
  currentUserId: string;
  initialSessionId?: string | null;
  autoOpenDebrief?: boolean;
};

function formatSessionLabel(session: CampaignSessionOption): string {
  const dateStr = formatSessionInRome(session.scheduled_at, "d MMM yyyy", { locale: it });
  return session.title?.trim() ? `${session.title} — ${dateStr}` : dateStr;
}

export function GmScreenLegacyLayoutV2(props: GmScreenLegacyLayoutV2Props) {
  return <GmScreenLongStateProvider campaignId={props.campaignId} initialSessionId={props.initialSessionId} redistributeCombatXpByLevel><LegacyWorkspace {...props}/></GmScreenLongStateProvider>;
}

function LegacyWorkspace({
  campaignId,
  campaignType,
  currentUserId,
  initialSessionId,
  autoOpenDebrief,
}: GmScreenLegacyLayoutV2Props) {
  const shared = useGmScreenLongState();
  const {sessions,selectedSessionId,setSelectedSessionId,refreshSessions:loadSessions,setDraftPaused} = shared;
  const xp = computeSessionXpAwards({
    characters: shared.sessionCharacters,
    attendance: shared.attendance,
    xpState: shared.xpState,
    initiativeEntries: shared.initiativeState.entries,
    redistributeCombatXpByLevel: true,
  });
  const [debriefOpen, setDebriefOpen] = useState(Boolean(initialSessionId && autoOpenDebrief));
  const [resumeSavedDraft, setResumeSavedDraft] = useState(Boolean(autoOpenDebrief));
  const [whispersOpen, setWhispersOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [audioForgeOpen, setAudioForgeOpen] = useState(false);
  const [spotifyEmbedPlaylistId, setSpotifyEmbedPlaylistId] = useState<string | null>(null);
  const [screenView, setScreenView] = useState<"tactical" | "grid1" | "grid2">("tactical");
  const audioForge = useGmAudioForge(campaignId);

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

  useEffect(() => {setDraftPaused(debriefOpen); return () => setDraftPaused(false);},[debriefOpen,setDraftPaused]);

  const selectedSession = sessions.find((session) => session.id === selectedSessionId);
  const sessionLabel = selectedSession ? formatSessionLabel(selectedSession) : undefined;

  const sheetOpeners = useMemo(
    () => ({
      openMapsSheet: () => window.dispatchEvent(new CustomEvent("gm-screen-open-maps")),
      openFowSheet: () => window.dispatchEvent(new CustomEvent("gm-screen-open-fow")),
      openGallerySheet: () => setGalleryOpen(true),
      openWhispersSheet: () => setWhispersOpen(true),
      openAudioSheet: () => setAudioForgeOpen(true),
    }),
    []
  );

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
          initiativeState={shared.initiativeState}
          initiativeHandlers={shared.initiativeRemoteHandlers}
          initiativeSessionId={selectedSessionId}
          initiativeSessionTitle={sessionLabel ?? null}
        />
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

            {/* View Switcher: Tactical vs Grid */}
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

            <Select
              value={selectedSessionId ?? "none"}
              onValueChange={(value) => setSelectedSessionId(value === "none" ? null : value)}
            >
              <SelectTrigger className="h-6 max-w-[14rem] border-brass-base/30 bg-zinc-900 px-2 text-[10px] text-zinc-200">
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
                    {formatSessionLabel(session)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedSessionId && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setResumeSavedDraft(false);
                setDebriefOpen(true);
              }}
              disabled={!shared.isSessionReady}
              className="ml-auto h-6 bg-amber-600 px-2 text-[10px] text-zinc-950 hover:bg-amber-500"
            >
              <Flag className="mr-1 h-3 w-3" />
              Chiudi
            </Button>
          )}
        </div>

        {selectedSessionId && (
          <EndSessionWizard
            open={debriefOpen}
            onOpenChange={setDebriefOpen}
            sessionId={selectedSessionId}
            campaignId={campaignId}
            campaignType={campaignType}
            resumeSavedDraft={resumeSavedDraft}
            sessionLabel={sessionLabel}
            initialApprovedSignups={shared.signups}
            initialAttendance={shared.attendance}
            initialXpGained={xp.basePerPlayer}
            perPlayerXpAwards={xp.awards}
            onSuccess={loadSessions}
          />
        )}

        <div className="relative min-h-0 flex-1 overflow-hidden p-1">
          <GmScreenView active={screenView === "tactical"}>
            <GmTacticalScreen
              audioForge={audioForge}
              onOpenAudio={() => setAudioForgeOpen(true)}
              campaignId={campaignId}
              currentUserId={currentUserId}
              campaignType={campaignType}
              selectedSessionId={selectedSessionId}
            />
          </GmScreenView>
          <GmScreenView active={screenView === "grid1"}>
            <GmScreenBoard
              campaignId={campaignId}
              currentUserId={currentUserId}
              campaignType={campaignType}
              selectedSessionId={selectedSessionId}
              mode="session"
              onModeChange={() => {}}
              lockMode
              presetFactory={getLegacyPreset}
              sheetOpeners={sheetOpeners}
              slotId="grid1"
            />
          </GmScreenView>
          <GmScreenView active={screenView === "grid2"}>
            <GmScreenBoard
              campaignId={campaignId}
              currentUserId={currentUserId}
              campaignType={campaignType}
              selectedSessionId={selectedSessionId}
              mode="session"
              onModeChange={() => {}}
              lockMode
              presetFactory={getLegacyPreset}
              sheetOpeners={sheetOpeners}
              slotId="grid2"
            />
          </GmScreenView>
        </div>

        <SecretWhispersSheet
          open={whispersOpen}
          sessions={sessions}
          sessionId={selectedSessionId}
          attendance={shared.attendance}
          onOpenChange={setWhispersOpen}
          campaignId={campaignId}
          currentUserId={currentUserId}
        />
        <RegiaSheet sessionId={selectedSessionId ?? null} open={galleryOpen} onOpenChange={setGalleryOpen} campaignId={campaignId} campaignType={campaignType} />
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
