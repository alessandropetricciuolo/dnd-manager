import { NextRequest, NextResponse } from "next/server";
import {
  executeMobileSessionSignupsAction,
  getMobileSessionSignupsSnapshot,
} from "@/lib/mobile/campaign-manage-service";
import { createSupabaseMobileCampaignManageDependencies } from "@/lib/mobile/campaign-manage-supabase-deps";

export const runtime = "nodejs";

function extractBearer(req: NextRequest): string | null {
  return req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string; sessionId: string } },
) {
  try {
    const result = await getMobileSessionSignupsSnapshot(
      params.id,
      params.sessionId,
      extractBearer(req),
      createSupabaseMobileCampaignManageDependencies(),
    );
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[api/mobile/campaigns/sessions/signups GET]", err);
    return NextResponse.json(
      { error: "session_signups_failed", message: "Errore nel caricamento degli iscritti." },
      { status: 500 },
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string; sessionId: string } },
) {
  try {
    const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const result = await executeMobileSessionSignupsAction(
      params.id,
      params.sessionId,
      extractBearer(req),
      payload,
      createSupabaseMobileCampaignManageDependencies(),
    );
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[api/mobile/campaigns/sessions/signups POST]", err);
    return NextResponse.json(
      { error: "session_signups_action_failed", message: "Errore nell'aggiornamento iscritti." },
      { status: 500 },
    );
  }
}
