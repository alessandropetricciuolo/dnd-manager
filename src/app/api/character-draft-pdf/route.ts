import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";
import { isCharacterSheetV1 } from "@/lib/character-sheet";
import { normalizeCharacterDraftSheet } from "@/lib/normalize-character-draft-sheet";
import { sanitizeGmFeatures, type GmDefinedFeatureInput } from "@/lib/character-sheet-mutations";
import { renderCharacterDraftPdf } from "@/lib/pdf/character-draft-pdf";
import { MAX_CHARACTER_STORY_PDF_CHARS } from "@/lib/pdf/append-character-story-page";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const { user, profile, supabase } = await getRequestAuthContext();
  if (!user) return Response.json({ error: "Accesso richiesto." }, { status: 401 });
  if (profile?.role !== "gm" && profile?.role !== "admin") {
    return Response.json({ error: "Riservato a Master e Admin." }, { status: 403 });
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 650_000) return Response.json({ error: "Richiesta troppo grande." }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Richiesta non valida." }, { status: 400 });
  }
  const campaignId = typeof body.campaignId === "string" ? body.campaignId.trim() : "";
  if (!campaignId || !isCharacterSheetV1(body.sheet) ||
      (body.story !== undefined && (typeof body.story !== "string" || body.story.length > MAX_CHARACTER_STORY_PDF_CHARS))) {
    return Response.json({ error: "Dati della scheda non validi." }, { status: 400 });
  }
  if (body.currentHp !== undefined && body.currentHp !== null &&
      (typeof body.currentHp !== "number" || !Number.isInteger(body.currentHp) || body.currentHp < 0 ||
       body.currentHp > (body.sheet.hpMax ?? 100000))) {
    return Response.json({ error: "PF attuali non validi." }, { status: 400 });
  }
  let sheet = body.sheet;
  const { data: campaign, error } = await supabase.from("campaigns").select("type").eq("id", campaignId).maybeSingle();
  if (error || !campaign) return Response.json({ error: "Campagna non trovata." }, { status: 404 });
  const type = String((campaign as { type?: unknown }).type ?? "");
  const characterId = typeof body.characterId === "string" ? body.characterId.trim() : "";
  let editing = false;
  if (characterId) {
    if (!["long", "quest", "oneshot"].includes(type)) return Response.json({ error: "Campagna non consentita." }, { status: 400 });
    const { data: character, error: characterError } = await supabase.from("campaign_characters")
      .select("rules_snapshot").eq("id", characterId).eq("campaign_id", campaignId).maybeSingle();
    if (characterError || !character) return Response.json({ error: "Personaggio non trovato." }, { status: 404 });
    editing = true;
    if (sheet.source === "recovered") {
      const prior = character.rules_snapshot as Record<string, unknown> | null;
      const original = prior?.character_sheet as Record<string, unknown> | undefined;
      if (original?.source !== "recovered") return Response.json({ error: "Provenienza non valida." }, { status: 400 });
      sheet = { ...sheet, level: original.level as number | undefined, recovery: original.recovery as typeof sheet.recovery };
    }
  }
  if (!editing && !((type === "long" && sheet.source === "manual") ||
        (["quest", "oneshot"].includes(type) && sheet.source === "generator"))) {
    return Response.json({ error: "Tipo di scheda non consentito per questa campagna." }, { status: 400 });
  }
  const normalized = editing ? { ok: true as const, sheet: sheet } : normalizeCharacterDraftSheet(sheet);
  if (!normalized.ok) return Response.json({ error: normalized.error }, { status: 400 });
  let features: GmDefinedFeatureInput[] = [];
  if (body.trackedFeatures !== undefined) {
    if ((!editing && type !== "long") || !sanitizeGmFeatures(body.trackedFeatures as GmDefinedFeatureInput[], [])) {
      return Response.json({ error: "Capacità a usi non valide." }, { status: 400 });
    }
    features = body.trackedFeatures as GmDefinedFeatureInput[];
  }
  try {
    const bytes = await renderCharacterDraftPdf(normalized.sheet, body.story as string | undefined, features, body.currentHp as number | null | undefined);
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="scheda-personaggio.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[character-draft-pdf]", error);
    return Response.json({ error: "Impossibile generare il PDF." }, { status: 500 });
  }
}
