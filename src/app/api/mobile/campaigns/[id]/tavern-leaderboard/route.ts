import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";

export const runtime = "nodejs";

function extractBearerToken(request: NextRequest): string | null {
  const match = (request.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const token = extractBearerToken(request);
  if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id: campaignId } = await context.params;
  const admin: any = createSupabaseAdminClient();
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const userId = userData.user.id;
  const [{ data: campaign, error: campaignError }, { data: profile, error: profileError }] = await Promise.all([
    admin.from("campaigns").select("id, type, gm_id, concluded_at").eq("id", campaignId).maybeSingle(),
    admin.from("profiles").select("role").eq("id", userId).maybeSingle(),
  ]);
  if (campaignError || profileError) return NextResponse.json({ error: "database_error" }, { status: 500 });
  if (!campaign || campaign.concluded_at || campaign.type !== "long") return NextResponse.json({ error: "not_found" }, { status: 404 });

  const isAdmin = profile?.role === "admin";
  const isGm = campaign.gm_id === userId;
  const { data: membership, error: membershipError } = await admin
    .from("campaign_members")
    .select("player_id")
    .eq("campaign_id", campaignId)
    .eq("player_id", userId)
    .maybeSingle();
  if (membershipError) return NextResponse.json({ error: "database_error" }, { status: 500 });
  if (!membership && !isGm && !isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data: campaignMembers, error: campaignMembersError } = await admin
    .from("campaign_members")
    .select("player_id")
    .eq("campaign_id", campaignId);
  if (campaignMembersError) return NextResponse.json({ error: "database_error" }, { status: 500 });
  const currentMemberIds = new Set((campaignMembers ?? []).map((member: any) => member.player_id));
  currentMemberIds.add(campaign.gm_id);

  const { data: characters, error: charactersError } = await admin
    .from("campaign_characters")
    .select("id, name, tavern_score, assigned_to")
    .eq("campaign_id", campaignId)
    .not("assigned_to", "is", null)
    .order("tavern_score", { ascending: false })
    .order("name", { ascending: true });
  if (charactersError) return NextResponse.json({ error: "database_error" }, { status: 500 });

  let rank = 0;
  let previousScore: number | null = null;
  let myCharacterId: string | null = null;
  const eligibleCharacters = (characters ?? []).filter((character: any) => currentMemberIds.has(character.assigned_to));
  const entries = eligibleCharacters.map((character: any, index: number) => {
    const score = Number(character.tavern_score ?? 0);
    if (score !== previousScore) rank = index + 1;
    previousScore = score;
    const isMe = character.assigned_to === userId;
    if (isMe) myCharacterId = character.id;
    return { rank, characterId: character.id, characterName: character.name, score, isMe };
  });

  return NextResponse.json({ entries, myCharacterId });
}
