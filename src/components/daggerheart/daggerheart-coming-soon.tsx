import Link from "next/link";

/** Avviso mostrato al posto degli strumenti D&D nelle campagne Daggerheart. */
export function DaggerheartComingSoon({ campaignId }: { campaignId?: string }) {
  return (
    <div className="m-4 rounded-xl border border-barber-gold/40 bg-barber-gold/10 px-5 py-8 text-center text-barber-paper">
      <p className="font-serif text-lg font-bold text-barber-gold">GM Screen Daggerheart in arrivo</p>
      <p className="mt-2 text-sm text-barber-paper/70">
        Sessioni, prenotazioni e schede dei personaggi funzionano già. Per Daggerheart manca solo il GM Screen.
      </p>
      {campaignId ? (
        <Link href={`/campaigns/${campaignId}`} className="mt-3 inline-block text-sm underline">
          Torna alla campagna
        </Link>
      ) : null}
    </div>
  );
}
