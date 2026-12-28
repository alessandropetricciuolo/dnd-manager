import { usedEntries } from "@/lib/daggerheart/access";
import { loadPortrait } from "@/lib/daggerheart/portrait.server";
import { loadPrintSelection, pdfResponse } from "@/lib/daggerheart/print.server";
import { renderDaggerheartGroup } from "@/lib/pdf/daggerheart-sheet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Schede dei personaggi selezionati in un solo PDF (GM/Admin). */
export async function GET(request: Request) {
  const selection = await loadPrintSelection(request);
  if ("response" in selection) return selection.response;
  const { catalog, characters } = selection.data;
  try {
    const inputs = await Promise.all(
      characters.map(async ({ name, imageUrl, sheet }) => {
        const entries = usedEntries(catalog, sheet.choices, sheet.derived);
        if (!entries) throw new Error(`Catalogo incompleto per ${name}.`);
        return {
          choices: sheet.choices,
          derived: sheet.derived,
          entries,
          manual: sheet.mode === "manual" ? sheet.manual : undefined,
          portrait: await loadPortrait(imageUrl),
        };
      })
    );
    return pdfResponse(await renderDaggerheartGroup(inputs), "schede-gruppo-daggerheart.pdf");
  } catch (error) {
    console.error("[daggerheart-sheet-group]", error);
    return Response.json({ error: "Generazione del PDF non riuscita. Riprova." }, { status: 500 });
  }
}
