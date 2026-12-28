"use client";

// Carte fisiche dei presenti: mancanze con alternative, copie possedute per mazzo, elenco per persona.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { saveDaggerheartCardStock } from "@/app/campaigns/daggerheart-print-actions";
import type { CardPlace, CardReport } from "@/lib/daggerheart/cards";
import { Avviso, Sezione } from "./kit";

const PLACE_LABELS: Record<CardPlace, string> = { character: "Personaggio", loadout: "Dotazione", vault: "Riserva" };

export function CardReportView({ campaignId, report }: { campaignId: string; report: CardReport }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const short = report.rows.filter((row) => row.missing > 0);
  const decks = Array.from(new Set(report.rows.map((row) => row.deck)));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const entries = Object.entries(draft).map(([key, value]) => ({ key, owned: value.trim() ? Number(value) : NaN }));
    if (entries.some((e) => !Number.isInteger(e.owned) || e.owned < 0 || e.owned > 99)) {
      toast.error("Le copie vanno da 0 a 99.");
      return;
    }
    setBusy(true);
    try {
      const result = await saveDaggerheartCardStock(campaignId, entries);
      if (result.success) {
        toast.success("Copie salvate.");
        setDraft({});
        router.refresh();
      } else toast.error(result.error);
    } catch {
      toast.error("Salvataggio delle copie non riuscito. Riprova.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Sezione titolo="Carte che mancano">
        {short.length === 0 ? (
          <p className="text-sm">Nessuna carta mancante con le copie indicate.</p>
        ) : (
          <ul className="divide-y divide-brass-base/20 text-sm">
            {short.map((row) => (
              <li key={row.key} className="space-y-1 break-words py-3">
                <p><strong>{row.name}</strong> · {row.deck}</p>
                <Avviso>
                  Servono {row.holders.length}, possedute {row.owned}, mancano {row.missing}.
                </Avviso>
                <p>Richiesta da {row.holders.map((h) => `${h.name} (${PLACE_LABELS[h.place]})`).join(", ")}.</p>
                {row.alternatives.map((alternative) => (
                  <p key={alternative.holderId} className="text-barber-paper/70">
                    Alternative per{" "}
                    <Link href={`/campaigns/${campaignId}/daggerheart/${alternative.holderId}/edit`} className="underline">
                      {alternative.holderName}
                    </Link>
                    : {alternative.cards.map((c) => `${c.name} (${c.domain}, livello ${c.level})`).join("; ") || "nessuna con una copia libera"}.
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
        {short.length ? (
          <p className="mt-2 text-sm text-barber-paper/70">
            Nessuna sostituzione è automatica: condividi la carta o modifica il personaggio.
          </p>
        ) : null}
      </Sezione>

      <Sezione titolo="Per mazzo, con le copie che possiedi">
        <form onSubmit={save} className="space-y-4">
          {decks.map((deck) => (
            <fieldset key={deck} className="min-w-0">
              <legend className="font-serif text-lg font-bold text-barber-gold">{deck}</legend>
              <ul className="divide-y divide-brass-base/20 text-sm">
                {report.rows.filter((row) => row.deck === deck).map((row) => (
                  <li key={row.key} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="min-w-0 flex-[1_1_14rem] break-words">
                      <strong>{row.name}</strong>
                      <span className="block text-barber-paper/70">
                        {row.holders.map((h) => `${h.name} (${PLACE_LABELS[h.place]})`).join(", ")}
                      </span>
                    </span>
                    <label className="flex items-center gap-2">
                      Copie
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={99}
                        className="dh-campo w-20"
                        aria-label={`Copie possedute di ${row.name}`}
                        value={draft[row.key] ?? String(row.owned)}
                        onChange={(e) => setDraft((old) => ({ ...old, [row.key]: e.target.value }))}
                      />
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
          <button type="submit" className="dh-btn dh-btn-primario" disabled={busy || Object.keys(draft).length === 0}>
            {busy ? "Salvataggio…" : "Salva le copie"}
          </button>
        </form>
      </Sezione>

      <Sezione titolo="Per persona">
        <div className="space-y-4">
          {report.people.map((person) => (
            <div key={person.id} className="min-w-0 break-words text-sm">
              <h3 className="font-serif text-lg font-bold text-barber-gold">{person.name}</h3>
              <ul className="divide-y divide-brass-base/20">
                {person.cards.map((card) => (
                  <li key={card.key} className="py-1">
                    {card.name} · {card.deck} · {PLACE_LABELS[card.place]}
                    {card.missing ? <span className="text-amber-400"> · non basta per tutti</span> : null}
                  </li>
                ))}
              </ul>
              {person.removed.length ? (
                <p className="mt-1 text-barber-paper/70">Rimosse, da non consegnare: {person.removed.join(", ")}.</p>
              ) : null}
            </div>
          ))}
        </div>
      </Sezione>
    </div>
  );
}
