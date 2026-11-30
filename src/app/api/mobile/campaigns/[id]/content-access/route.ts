import { NextRequest, NextResponse } from "next/server";
import {
  getMobilePlayerContentAccess,
  syncMobilePlayerContentAccess,
} from "@/lib/mobile/campaign-manage-service";
import { createSupabaseMobileCampaignManageDependencies } from "@/lib/mobile/campaign-manage-supabase-deps";

export const runtime = "nodejs";

function extractBearer(req: NextRequest): string | null {
  return req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const url = new URL(req.url);
    const playerId = url.searchParams.get("playerId");
    const result = await getMobilePlayerContentAccess(
      params.id,
      playerId,
      extractBearer(req),
      createSupabaseMobileCampaignManageDependencies(),
    );
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[api/mobile/campaigns/content-access GET]", err);
    return NextResponse.json(
      { error: "content_access_failed", message: "Errore nel caricamento degli sblocchi." },
      { status: 500 },
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const result = await syncMobilePlayerContentAccess(
      params.id,
      extractBearer(req),
      payload,
      createSupabaseMobileCampaignManageDependencies(),
    );
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[api/mobile/campaigns/content-access PUT]", err);
    return NextResponse.json(
      { error: "content_access_sync_failed", message: "Errore durante l'aggiornamento degli sblocchi." },
      { status: 500 },
    );
  }
}
