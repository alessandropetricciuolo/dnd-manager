"use client";

import Link from "next/link";
import { useState } from "react";
import { GmAudioForgeSheet } from "@/components/gm/gm-audio-forge-sheet";
import { RegiaSheet } from "@/components/gm/regia-sheet";
import { EndSessionWizard } from "@/components/sessions/end-session-wizard";
import { Avviso } from "@/components/daggerheart/kit";
import { openProjectionWindow } from "@/lib/browser/projection-window";
import { useGmAudioForge } from "@/lib/gm-audio-forge/use-gm-audio-forge";
import { AdversariesPanel } from "./adversaries-panel";
import { ArchivePanel } from "./archive-panel";
import { BattlePoints } from "./battle-points";
import { CountersPanel } from "./counters-panel";
import { EnvironmentPanel } from "./environment-panel";
import { FearPanel } from "./fear-panel";
import { GroupPanel } from "./group-panel";
import { PresenceForm } from "./presence-form";
import { useDhScene } from "./use-scene";

export function DaggerheartRegia({
  campaignId,
  sessionId,
  sessionLabel,
  resumeClose,
  campaignType,
}: {
  campaignType: "oneshot" | "quest" | "long";
  campaignId: string;
  sessionId: string;
  sessionLabel: string;
  /** Da «Riprendi chiusura»: apre subito il riepilogo. */
  resumeClose: boolean;
}) {
  const { scene, error, setError, pending, send, reload } = useDhScene(campaignId, sessionId);
  const [imagesOpen, setImagesOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(resumeClose);
  const [spotifyPlaylist, setSpotifyPlaylist] = useState<string | null>(null);
  const audioForge = useGmAudioForge(campaignId);
  const campaignHref = `/campaigns/${campaignId}?tab=sessioni`;

  async function project() {
    try {
      // Stesso nome della Regia immagini: la finestra dei giocatori è una sola.
      const popup = await openProjectionWindow(
        `/campaigns/${campaignId}/gm-only/regia-immagini/proiezione?items=&session=${encodeURIComponent(sessionId)}`,
        "PlayerScreenWindow"
      );
      if (!popup) setError("Consenti i popup per aprire lo schermo dei giocatori.");
    } catch {
      setError("Impossibile aprire la proiezione. Riprova.");
    }
  }

  const state = scene?.state;
  const readOnly = scene?.readOnly ?? true;

  return (
    <div className="h-full min-h-0 overflow-auto">
      <div className="mx-auto w-full max-w-6xl space-y-6 px-3 py-4 text-[#f5f2eb]">
        <header className="space-y-2">
          <Link href={campaignHref} className="inline-block text-sm text-[#cdc5b4] underline underline-offset-2">
            Torna alla campagna
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="min-w-0 break-words font-serif text-xl font-bold text-[#f1d899] sm:text-[1.75rem]">Regia · {sessionLabel}</h1>
            <span className="text-xs text-[#ada28d]" role="status">
              {pending ? "Salvataggio…" : ""}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 border-y border-[#c89d49]/35 py-2">
            <button type="button" className="dh-btn" disabled={readOnly || pending || !state?.history.length} onClick={() => send({ type: "undo" })}>
              Annulla
            </button>
            <button type="button" className="dh-btn" onClick={() => setImagesOpen(true)}>
              Immagini
            </button>
            <button type="button" className="dh-btn" onClick={() => setAudioOpen(true)}>
              Audio
            </button>
            <button type="button" className="dh-btn" onClick={() => void project()}>
              Proietta Paura e conti
            </button>
            {scene && !readOnly ? (
              <button type="button" className="dh-btn dh-btn-quieto sm:ml-auto" onClick={() => setCloseOpen(true)}>
                Chiudi sessione
              </button>
            ) : null}
          </div>
        </header>

        {error ? (
          <Avviso role="alert" className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              className="dh-btn"
              onClick={() => {
                setError("");
                void reload();
              }}
            >
              Ricarica
            </button>
          </Avviso>
        ) : null}

        {!scene || !state ? (
          error ? null : <p role="status">Caricamento della scena…</p>
        ) : (
          <>
            {readOnly ? <Avviso>La sessione è chiusa: la scena è in sola lettura.</Avviso> : null}
            {!state.opened ? (
              readOnly ? null : (
                <PresenceForm
                  title="Chi è al tavolo?"
                  confirmLabel="Apri la scena"
                  hint={(count) =>
                    scene.carriedFear === null
                      ? `La Paura partirà da ${Math.min(count, 12)}.`
                      : `La Paura riprende da ${scene.carriedFear}, come le risorse dei personaggi dall'ultima sessione.`
                  }
                  party={scene.party}
                  initial={scene.party.map((p) => p.id)}
                  disabled={pending}
                  onConfirm={(present) => send({ type: "open", present })}
                />
              )
            ) : (
              <>
                <div className="grid items-start gap-6 lg:grid-cols-2">
                  <FearPanel state={state} disabled={readOnly} send={send} />
                  <CountersPanel state={state} disabled={readOnly} send={send} />
                </div>
                <GroupPanel campaignId={campaignId} state={state} party={scene.party} disabled={readOnly} send={send} />
                <EnvironmentPanel environment={state.environment} disabled={readOnly} send={send} />
                <AdversariesPanel state={state} disabled={readOnly} send={send} />
                <BattlePoints state={state} />
              </>
            )}
          </>
        )}

        {/* Si prepara anche a scena chiusa; in scena si aggiunge solo a scena aperta. */}
        <ArchivePanel campaignId={campaignId} canAdd={!readOnly && Boolean(state?.opened)} send={send} />

        <RegiaSheet sessionId={sessionId} campaignId={campaignId} campaignType={campaignType} open={imagesOpen} onOpenChange={setImagesOpen} />
        <GmAudioForgeSheet
          open={audioOpen}
          onOpenChange={setAudioOpen}
          forge={audioForge}
          spotifyEmbedPlaylistId={spotifyPlaylist}
          onSpotifyEmbedPlaylistIdChange={setSpotifyPlaylist}
        />
        <EndSessionWizard
          isDaggerheart
          open={closeOpen}
          onOpenChange={setCloseOpen}
          sessionId={sessionId}
          campaignId={campaignId}
          campaignType={campaignType}
          sessionLabel={sessionLabel}
          initialXpGained={0}
        />
      </div>
    </div>
  );
}
