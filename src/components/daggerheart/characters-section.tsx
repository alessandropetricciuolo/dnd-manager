"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { assignCharacter, deleteCharacter } from "@/app/campaigns/character-actions";
import type { DaggerheartCharacterList, DaggerheartCharacterSummary } from "@/app/campaigns/daggerheart-actions";
import { Button } from "@/components/ui/button";
import { headingClass, panelClass } from "./sheet";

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
    <div className="space-y-4 text-barber-paper">
      {isGm ? (
        <div className="flex justify-end">
          <Button asChild size="sm">
            <Link href={`${base}/new`}>Nuovo personaggio</Link>
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">{error}</p>
      ) : characters.length === 0 ? (
        <p className={`${panelClass} text-center text-sm text-barber-paper/70`}>
          {isGm ? "Nessun personaggio Daggerheart." : "Il Master non ti ha ancora assegnato un personaggio."}
        </p>
      ) : (
        <ul className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
          {characters.map((character) => (
            <li key={character.id} className={`${panelClass} min-w-0 space-y-3`}>
              <div className="min-w-0 break-words">
                <h3 className={headingClass}>{character.name}</h3>
                <p className="text-sm text-barber-paper/70">
                  {[`Livello ${character.level}`, character.characterClass, character.classSubclass].filter(Boolean).join(" · ")}
                </p>
              </div>
              {isGm ? (
                <label className="block text-sm">
                  <span className="mb-1 block">Giocatore assegnato</span>
                  <select
                    className="h-10 w-full rounded-md border border-barber-gold/30 bg-barber-dark px-2 text-sm"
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
                <Button asChild size="sm" variant="outline">
                  <Link href={`${base}/${character.id}`}>Scheda</Link>
                </Button>
                {isGm ? (
                  <>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`${base}/${character.id}/edit`}>Modifica</Link>
                    </Button>
                    <Button type="button" size="sm" variant="ghost" disabled={busy === character.id} onClick={() => remove(character)}>
                      Elimina
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {isGm && list && list.cards.length > 0 ? (
        <section className={panelClass}>
          <h3 className={headingClass}>Carte fisiche da preparare</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {list.cards.map((card, i) => (
              <li key={`${card.slug}-${i}`} className="break-words">
                <strong>{card.name}</strong>: {card.owners.join(", ")}
                {card.owners.length > 1 ? (
                  <span className="ml-2 text-amber-300">Attenzione: serve a {card.owners.length} personaggi.</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
