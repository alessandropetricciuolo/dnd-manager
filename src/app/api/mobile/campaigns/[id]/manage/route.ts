import { NextRequest, NextResponse } from "next/server";
import {
  executeMobileCampaignManageAction,
  getMobileCampaignManagementSnapshot,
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
    const result = await getMobileCampaignManagementSnapshot(
      params.id,
      extractBearer(req),
      createSupabaseMobileCampaignManageDependencies(),
    );
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[api/mobile/campaigns/manage GET]", err);
    return NextResponse.json(
      { error: "manage_snapshot_failed", message: "Errore nel caricamento del pannello campagna." },
      { status: 500 },
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const result = await executeMobileCampaignManageAction(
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
    console.error("[api/mobile/campaigns/manage POST]", err);
    return NextResponse.json(
      { error: "manage_action_failed", message: "Errore durante il salvataggio." },
      { status: 500 },
    );
  }
}
