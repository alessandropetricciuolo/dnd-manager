"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { applyDhSceneAction, getDhScene, type DhScene } from "@/app/campaigns/daggerheart-scene-actions";
import { sceneActionSchema, type SceneAction, type SceneState } from "@/lib/daggerheart/scene";
import { SCENE_STALE_ERROR } from "@/lib/daggerheart/scene-access";

/** Un comando, o una funzione che lo costruisce sullo stato più recente al momento dell'invio. */
export type SceneCommand = SceneAction | ((state: SceneState) => SceneAction | null);
export type Send = (command: SceneCommand) => void;

const STALE_MESSAGE = "La scena è cambiata in un'altra finestra: ricaricata. Controlla e ripeti l'ultimo comando.";
const NETWORK_MESSAGE = "Connessione interrotta: il comando non è stato salvato.";

/** Scena della sessione: i comandi partono uno alla volta e lo schermo mostra solo ciò che il server ha salvato. */
export function useDhScene(campaignId: string, sessionId: string) {
  const [scene, setScene] = useState<DhScene | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(0);
  const latest = useRef<DhScene | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** Cambia dopo un errore: i comandi già in coda, decisi su uno stato superato, si scartano. */
  const generation = useRef(0);

  const store = useCallback((next: DhScene) => {
    latest.current = next;
    setScene(next);
  }, []);

  const reload = useCallback(async () => {
    try {
      const result = await getDhScene(campaignId, sessionId);
      if (result.success) store(result.data);
      else setError(result.error);
    } catch {
      setError("Connessione interrotta: la scena mostrata potrebbe non essere aggiornata. Riprova.");
    }
  }, [campaignId, sessionId, store]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const send: Send = useCallback(
    (command) => {
      const issued = generation.current;
      setPending((n) => n + 1);
      queue.current = queue.current.then(async () => {
        try {
          const current = latest.current;
          if (issued !== generation.current || !current) return;
          const action = typeof command === "function" ? command(current.state) : command;
          if (!action) return;
          if (!sceneActionSchema.safeParse(action).success) {
            setError("Valori non validi: controlla i campi.");
            return;
          }
          let message = "";
          try {
            const result = await applyDhSceneAction(campaignId, sessionId, current.revision, action);
            if (result.success) {
              setError("");
              store({ ...current, ...result.data });
              return;
            }
            message = result.error === SCENE_STALE_ERROR ? STALE_MESSAGE : result.error;
          } catch {
            message = NETWORK_MESSAGE;
          }
          generation.current += 1;
          setError(message);
          await reload();
          setError(message);
        } finally {
          setPending((n) => n - 1);
        }
      });
    },
    [campaignId, sessionId, store, reload]
  );

  return { scene, error, setError, pending: pending > 0, send, reload };
}
