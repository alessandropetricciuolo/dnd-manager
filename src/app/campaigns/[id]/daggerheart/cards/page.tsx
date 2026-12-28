import { getDaggerheartPrintData } from "@/app/campaigns/daggerheart-print-actions";
import { CardReportView } from "@/components/daggerheart/card-report";
import { Avviso, Sezione } from "@/components/daggerheart/kit";
import { DaggerheartPageFrame } from "@/components/daggerheart/page-frame";
import { cardReport } from "@/lib/daggerheart/cards";
import { DH_PRINT_LIMIT } from "@/lib/daggerheart/print-selection";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pg?: string | string[]; scelta?: string }>;
};

/** Stampa di gruppo e carte fisiche (GM/Admin). I presenti si scelgono qui e viaggiano nell'indirizzo. */
export default async function DaggerheartCardsPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { pg, scelta } = await searchParams;
  const result = await getDaggerheartPrintData(id);
  if (!result.success) {
    return <DaggerheartPageFrame campaignId={id} title="Stampa e carte" error={result.error} />;
  }
  const { catalog, characters, unreadable, owned, stockUnavailable } = result.data;
  const chosen = [pg ?? []].flat();
  const present = scelta ? characters.filter((c) => chosen.includes(c.id)) : characters;
  const report = cardReport(catalog, present, owned);

  return (
    <DaggerheartPageFrame campaignId={id} title="Stampa e carte">
      {unreadable.length ? <Avviso>Schede non leggibili, escluse: {unreadable.join(", ")}.</Avviso> : null}
      {stockUnavailable ? (
        <Avviso role="alert">Le copie salvate non sono disponibili: la distinta conta una copia per carta.</Avviso>
      ) : null}
      {characters.length === 0 ? (
        <p className="border-y border-brass-base/30 py-6 text-center text-sm">Nessun personaggio Daggerheart.</p>
      ) : (
        <>
          <Sezione titolo="Presenti a questa partita">
            {/* Modulo GET: la stessa selezione aggiorna la pagina o produce i PDF. */}
            <form method="get" action={`/campaigns/${id}/daggerheart/cards`} className="space-y-4">
              <input type="hidden" name="campaignId" value={id} />
              <input type="hidden" name="scelta" value="1" />
              <ul key={present.map((c) => c.id).join()} className="grid gap-x-6 sm:grid-cols-2">
                {characters.map((c) => (
                  <li key={c.id}>
                    <label className="flex min-h-10 items-center gap-3 break-words text-sm">
                      <input type="checkbox" name="pg" value={c.id} defaultChecked={present.includes(c)} />
                      <span className="min-w-0">{c.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="dh-btn dh-btn-primario">Aggiorna distinta</button>
                <button type="submit" className="dh-btn" formAction="/api/daggerheart-sheet/group" formTarget="_blank">
                  Stampa le schede
                </button>
                <button type="submit" className="dh-btn" formAction="/api/daggerheart-cards" formTarget="_blank">
                  Stampa la distinta carte
                </button>
              </div>
              <p className="text-sm text-barber-paper/70">
                Si stampano solo i personaggi spuntati (al massimo {DH_PRINT_LIMIT}). La distinta usa le copie salvate.
              </p>
            </form>
          </Sezione>
          {present.length ? (
            <CardReportView campaignId={id} report={report} />
          ) : (
            <Avviso>Spunta almeno un personaggio e aggiorna la distinta.</Avviso>
          )}
        </>
      )}
    </DaggerheartPageFrame>
  );
}
