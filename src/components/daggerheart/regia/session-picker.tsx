import Link from "next/link";
import { it } from "date-fns/locale";
import { getCampaignSessionsForGm } from "@/app/campaigns/gm-actions";
import { Button } from "@/components/ui/button";
import { formatSessionInRome } from "@/lib/session-datetime";

/** Sessioni programmate di una campagna Daggerheart, ciascuna con «Apri Regia». Solo GM/Admin. */
export async function DaggerheartSessionPicker({ campaignId }: { campaignId: string }) {
  const result = await getCampaignSessionsForGm(campaignId);
  const sessions = result.success ? result.data ?? [] : [];
  return (
    <div className="m-4 space-y-3 rounded-xl border border-barber-gold/40 bg-barber-dark/60 p-4 text-barber-paper">
      <h2 className="font-serif text-lg font-bold text-barber-gold">Regia Daggerheart</h2>
      {!result.success ? (
        <p role="alert" className="text-sm text-amber-200">{result.error}</p>
      ) : sessions.length === 0 ? (
        <p className="text-sm text-barber-paper/70">
          Nessuna sessione programmata. Creane una dalla scheda Sessioni per aprire la Regia.
        </p>
      ) : (
        <ul className="space-y-2">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-barber-gold/20 p-3">
              <span className="text-sm">
                <strong>{session.title || "Sessione"}</strong>{" "}
                <span className="text-barber-paper/60">
                  {formatSessionInRome(session.scheduled_at, "EEEE d MMMM, HH:mm", { locale: it })}
                </span>
              </span>
              <Button asChild size="sm">
                <Link href={`/campaigns/${campaignId}/regia-daggerheart?sessionId=${session.id}`}>Apri Regia</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Link href={`/campaigns/${campaignId}?tab=sessioni`} className="inline-block text-sm underline">
        Vai alle sessioni
      </Link>
    </div>
  );
}
