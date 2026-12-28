"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { assignCharacter, deleteCharacter } from "@/app/campaigns/character-actions";
import type { DaggerheartCharacterList, DaggerheartCharacterSummary } from "@/app/campaigns/daggerheart-actions";
import { Avviso, Sezione } from "./kit";

export function DaggerheartCharactersSection({
  campaignId,
  list,
  error,
  players,
  isGm,
}: {
  campaignId: string;
  list: DaggerheartCharacterList | null;
  error?: string;
  players: { id: string; label: string }[];
  isGm: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const base = `/campaigns/${campaignId}/daggerheart`;

  const run = async (id: string, action: () => Promise<{ success: boolean; error?: string }>, done: string) => {
    setBusy(id);
    try {
      const result = await action();
      if (result.success) toast.success(done);
      else toast.error(result.error ?? "Operazione non riuscita.");
      router.refresh();
    } catch {
      toast.error("Operazione non riuscita. Riprova.");
    } finally {
      setBusy(null);
    }
  };

  const remove = (character: DaggerheartCharacterSummary) => {
    if (!window.confirm(`Eliminare definitivamente ${character.name}?`)) return;
    void run(character.id, () => deleteCharacter(character.id), "Personaggio eliminato.");
  };

  const characters = list?.characters ?? [];

  return (
    <div className="space-y-6 text-barber-paper">
      {isGm ? (
        <div className="flex justify-end">
          <Link href={`${base}/new`} className="dh-btn dh-btn-primario">Nuovo personaggio</Link>
        </div>
      ) : null}

      {error ? (
        <Avviso role="alert">{error}</Avviso>
      ) : characters.length === 0 ? (
        <p className="border-y border-brass-base/30 py-6 text-center text-sm text-barber-paper/70">
          {isGm ? "Nessun personaggio Daggerheart." : "Il Master non ti ha ancora assegnato un personaggio."}
        </p>
      ) : (
        <ul className="min-w-0 divide-y divide-brass-base/30 border-y border-brass-base/30">
          {characters.map((character) => (
            <li
              key={character.id}
              className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-3 py-4"
            >
              <div className="min-w-0 flex-[1_1_16rem] break-words">
                <h3 className="font-serif text-xl font-bold text-barber-gold">{character.name}</h3>
                <p className="text-sm text-barber-paper/70">
                  {[`Livello ${character.level}`, character.characterClass, character.classSubclass].filter(Boolean).join(" · ")}
                </p>
              </div>
              {/* Assegnazione e azioni vanno a capo insieme quando il contenitore è stretto. */}
              <div className="flex min-w-0 max-w-full flex-wrap items-end gap-3">
                {isGm ? (
                  <label className="block min-w-0 w-64 max-w-full text-sm">
                    <span className="mb-1 block text-barber-paper/70">Giocatore assegnato</span>
                    <select
                      className="dh-campo w-full"
                      value={character.assignedTo ?? ""}
                      disabled={busy === character.id}
                      onChange={(e) =>
                        void run(character.id, () => assignCharacter(character.id, e.target.value || null), "Assegnazione aggiornata.")
                      }
                    >
                      <option value="">Nessuno</option>
                      {character.assignedTo && !players.some((p) => p.id === character.assignedTo) ? (
                        <option value={character.assignedTo}>Giocatore non più iscritto</option>
                      ) : null}
                      {players.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  </label>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Link href={`${base}/${character.id}`} className="dh-btn">Scheda</Link>
                  {isGm ? (
                    <>
                      <Link href={`${base}/${character.id}/edit`} className="dh-btn">Modifica</Link>
                      <button type="button" className="dh-btn dh-btn-quieto" disabled={busy === character.id} onClick={() => remove(character)}>
                        Elimina
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {isGm && list && list.cards.length > 0 ? (
        <Sezione titolo="Carte fisiche da preparare">
          <ul className="divide-y divide-brass-base/20 text-sm">
            {list.cards.map((card, i) => (
              <li key={`${card.slug}-${i}`} className="break-words py-2">
                <strong>{card.name}</strong>: {card.owners.join(", ")}
                {card.owners.length > 1 ? (
                  <Avviso className="mt-1">Attenzione: serve a {card.owners.length} personaggi.</Avviso>
                ) : null}
              </li>
            ))}
          </ul>
        </Sezione>
      ) : null}
    </div>
  );
}
