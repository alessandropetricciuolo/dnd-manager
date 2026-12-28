// Solo server: dati comuni alle due stampe del GM.
import { getDaggerheartPrintData, type DaggerheartPrintData } from "@/app/campaigns/daggerheart-print-actions";
import { parsePrintRequest } from "./print-selection";

/** Dati dei soli personaggi richiesti (i diritti li verifica l'azione), o la risposta di errore. */
export async function loadPrintSelection(
  request: Request
): Promise<{ data: DaggerheartPrintData } | { response: Response }> {
  const fail = (error: string, status: number) => ({ response: Response.json({ error }, { status }) });
  const wanted = parsePrintRequest(request.url);
  if (!wanted) return fail("Seleziona da 1 a 30 personaggi.", 400);
  const result = await getDaggerheartPrintData(wanted.campaignId);
  if (!result.success) return fail(result.error, result.error === "Non autenticato." ? 401 : 403);
  const characters = result.data.characters.filter((c) => wanted.ids.includes(c.id));
  if (characters.length !== wanted.ids.length) return fail("Personaggio non trovato.", 404);
  return { data: { ...result.data, characters } };
}

export function pdfResponse(bytes: Uint8Array, filename: string): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
