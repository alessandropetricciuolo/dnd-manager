import { getDaggerheartSheet } from "@/app/campaigns/daggerheart-actions";
import { loadPortrait } from "@/lib/daggerheart/portrait.server";
import { renderDaggerheartSheet } from "@/lib/pdf/daggerheart-sheet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PDF della scheda Daggerheart, con gli stessi accessi della scheda Web (GM/Admin o giocatore assegnato). */
export async function GET(request: Request) {
  const characterId = new URL(request.url).searchParams.get("characterId") ?? "";
  if (!UUID.test(characterId)) return Response.json({ error: "Personaggio non valido." }, { status: 400 });

  const sheet = await getDaggerheartSheet(characterId);
  if (!sheet.success) {
    const status = sheet.error === "Non autenticato." ? 401 : sheet.error === "Personaggio non trovato." ? 404 : 409;
    return Response.json({ error: sheet.error }, { status });
  }

  try {
    const pdf = await renderDaggerheartSheet({ ...sheet.data, portrait: await loadPortrait(sheet.data.imageUrl) });
    const slug = sheet.data.choices.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase();
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="scheda-${slug || "daggerheart"}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[daggerheart-sheet]", error);
    return Response.json({ error: "Generazione del PDF non riuscita. Riprova." }, { status: 500 });
  }
}
