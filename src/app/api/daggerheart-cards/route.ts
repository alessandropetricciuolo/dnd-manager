import { cardReport } from "@/lib/daggerheart/cards";
import { loadPrintSelection, pdfResponse } from "@/lib/daggerheart/print.server";
import { renderDaggerheartCardList } from "@/lib/pdf/daggerheart-cards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Distinta delle carte fisiche per i personaggi selezionati (GM/Admin). */
export async function GET(request: Request) {
  const selection = await loadPrintSelection(request);
  if ("response" in selection) return selection.response;
  const { catalog, characters, owned } = selection.data;
  try {
    const pdf = await renderDaggerheartCardList(cardReport(catalog, characters, owned));
    return pdfResponse(pdf, "distinta-carte-daggerheart.pdf");
  } catch (error) {
    console.error("[daggerheart-cards]", error);
    return Response.json({ error: "Generazione del PDF non riuscita. Riprova." }, { status: 500 });
  }
}
