import Link from "next/link";
import { it } from "date-fns/locale";
import { getCampaignSessionsForGm } from "@/app/campaigns/gm-actions";
import { Avviso, Sezione } from "@/components/daggerheart/kit";
import { formatSessionInRome } from "@/lib/session-datetime";

/** Sessioni programmate di una campagna Daggerheart, ciascuna con «Apri Regia». Solo GM/Admin. */
export async function DaggerheartSessionPicker({ campaignId }: { campaignId: string }) {
  const result = await getCampaignSessionsForGm(campaignId);
  const sessions = result.success ? result.data ?? [] : [];
  return (
    <div className="m-4 text-[#f5f2eb]">
      <Sezione titolo="Regia Daggerheart" className="space-y-3">
        {!result.success ? (
          <Avviso role="alert">{result.error}</Avviso>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-[#cdc5b4]">
            Nessuna sessione programmata. Creane una dalla scheda Sessioni per aprire la Regia.
          </p>
        ) : (
          <ul className="divide-y divide-[#c89d49]/20">
            {sessions.map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="min-w-0 break-words text-sm">
                  <strong className="block font-serif text-base">{session.title || "Sessione"}</strong>
                  <span className="text-[#ada28d]">
                    {formatSessionInRome(session.scheduled_at, "EEEE d MMMM, HH:mm", { locale: it })}
                  </span>
                </span>
                <Link href={`/campaigns/${campaignId}/regia-daggerheart?sessionId=${session.id}`} className="dh-btn dh-btn-primario">
                  Apri Regia
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/campaigns/${campaignId}?tab=sessioni`} className="inline-block text-sm text-[#cdc5b4] underline underline-offset-2">
          Vai alle sessioni
        </Link>
      </Sezione>
    </div>
  );
}
