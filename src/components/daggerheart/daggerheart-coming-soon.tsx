import Link from "next/link";
import { Insegna } from "@/components/daggerheart/kit";

/** Avviso mostrato al posto degli strumenti D&D nelle campagne Daggerheart. */
export function DaggerheartComingSoon({ campaignId }: { campaignId?: string }) {
  return (
    <Insegna className="m-4 py-8 text-center text-barber-paper">
      <p className="font-serif text-lg font-bold text-barber-gold">GM Screen Daggerheart in arrivo</p>
      <p className="mt-2 text-sm text-barber-paper/70">
        Sessioni, prenotazioni e schede dei personaggi funzionano già. Per Daggerheart manca solo il GM Screen.
      </p>
      {campaignId ? (
        <Link href={`/campaigns/${campaignId}`} className="dh-btn-quieto mt-3 inline-flex items-center text-sm">
          Torna alla campagna
        </Link>
      ) : null}
    </Insegna>
  );
}
