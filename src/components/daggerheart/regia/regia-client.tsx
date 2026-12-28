"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { GmAudioForgeSheet } from "@/components/gm/gm-audio-forge-sheet";
import { RegiaSheet } from "@/components/gm/regia-sheet";
import { EndSessionWizard } from "@/components/sessions/end-session-wizard";
import { openProjectionWindow } from "@/lib/browser/projection-window";
import { useGmAudioForge } from "@/lib/gm-audio-forge/use-gm-audio-forge";
import { AdversariesPanel } from "./adversaries-panel";
import { CountersPanel } from "./counters-panel";
import { FearPanel } from "./fear-panel";
import { GroupPanel } from "./group-panel";
import { PresenceForm } from "./presence-form";
import { useDhScene } from "./use-scene";

export function DaggerheartRegia({
  campaignId,
  sessionId,
  sessionLabel,
  resumeClose,
}: {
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
      <div className="mx-auto w-full max-w-6xl space-y-3 px-3 py-4 text-barber-paper">
        <header className="space-y-2">
          <Link href={campaignHref} className="inline-block text-sm underline">
            Torna alla campagna
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-serif text-2xl font-bold text-barber-gold">Regia · {sessionLabel}</h1>
            <span className="text-xs text-barber-paper/60" role="status">
              {pending ? "Salvataggio…" : ""}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={readOnly || pending || !state?.history.length} onClick={() => send({ type: "undo" })}>
              Annulla
            </Button>
            <Button variant="outline" onClick={() => setImagesOpen(true)}>
              Immagini
            </Button>
            <Button variant="outline" onClick={() => setAudioOpen(true)}>
              Audio
            </Button>
            <Button variant="outline" onClick={() => void project()}>
              Proietta Paura e conti
            </Button>
            {scene && !readOnly ? (
              <Button variant="outline" onClick={() => setCloseOpen(true)}>
                Chiudi sessione
              </Button>
            ) : null}
          </div>
        </header>

        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            <span>{error}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setError("");
                void reload();
              }}
            >
              Ricarica
            </Button>
          </div>
        ) : null}

        {!scene || !state ? (
          error ? null : <p role="status">Caricamento della scena…</p>
        ) : (
          <>
            {readOnly ? <p className="text-sm text-amber-200">La sessione è chiusa: la scena è in sola lettura.</p> : null}
            {!state.opened ? (
              readOnly ? null : (
                <PresenceForm
                  title="Chi è al tavolo?"
                  confirmLabel="Apri la scena"
                  hint={(count) => `La Paura partirà da ${Math.min(count, 12)}.`}
                  party={scene.party}
                  initial={scene.party.map((p) => p.id)}
                  disabled={pending}
                  onConfirm={(present) => send({ type: "open", present })}
                />
              )
            ) : (
              <>
                <div className="grid items-start gap-3 md:grid-cols-2">
                  <FearPanel state={state} disabled={readOnly} send={send} />
                  <CountersPanel state={state} disabled={readOnly} send={send} />
                </div>
                <GroupPanel campaignId={campaignId} state={state} party={scene.party} disabled={readOnly} send={send} />
                <AdversariesPanel state={state} disabled={readOnly} send={send} />
              </>
            )}
          </>
        )}

        <RegiaSheet sessionId={sessionId} campaignId={campaignId} campaignType="oneshot" open={imagesOpen} onOpenChange={setImagesOpen} />
        <GmAudioForgeSheet
          open={audioOpen}
          onOpenChange={setAudioOpen}
          forge={audioForge}
          spotifyEmbedPlaylistId={spotifyPlaylist}
          onSpotifyEmbedPlaylistIdChange={setSpotifyPlaylist}
        />
        <EndSessionWizard
          open={closeOpen}
          onOpenChange={setCloseOpen}
          sessionId={sessionId}
          campaignId={campaignId}
          campaignType="oneshot"
          sessionLabel={sessionLabel}
          initialXpGained={0}
        />
      </div>
    </div>
  );
}
