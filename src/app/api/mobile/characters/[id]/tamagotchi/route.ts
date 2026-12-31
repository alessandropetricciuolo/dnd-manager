import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import {
  applyTamagotchiDecay,
  normalizeTamagotchiState,
  TAVERN_REWARD_THRESHOLD,
} from "../../../../../../../mobile/src/lib/character-tamagotchi";
import {
  parseTamagotchiPostBody,
  processTamagotchiPostMutation,
  resolveDeathActiveSince,
  type TamagotchiCasStore,
} from "../../../../../../../mobile/src/lib/tamagotchi-mutation-processor";

export const runtime = "nodejs";

function extractBearerToken(request: NextRequest): string | null {
  const auth = request.headers.get("authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

async function authorizeTamagotchiAccess(request: NextRequest, characterId: string) {
  const token = extractBearerToken(request);
  if (!token) {
    return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }

  const admin: any = createSupabaseAdminClient();
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }

  const userId = userData.user.id;
  const { data: character, error: charErr } = await admin
    .from("campaign_characters")
    .select("id, name, campaign_id, assigned_to, tamagotchi_state, tavern_score, lowpoly_avatar_url")
    .eq("id", characterId)
    .maybeSingle();

  if (charErr) {
    const msg = (charErr.message || "").toLowerCase();
    if (msg.includes("tamagotchi_state") || msg.includes("lowpoly_avatar_url") || msg.includes("tavern_score")) {
      return { error: NextResponse.json({ error: "tamagotchi_not_migrated" }, { status: 503 }) };
    }
    return { error: NextResponse.json({ error: "database_error" }, { status: 500 }) };
  }

  if (!character) {
    return { error: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  }

  const { data: campaign, error: campaignErr } = await admin
    .from("campaigns")
    .select("type, concluded_at")
    .eq("id", character.campaign_id)
    .maybeSingle();

  if (campaignErr) {
    return { error: NextResponse.json({ error: "database_error" }, { status: 500 }) };
  }
  if (!campaign || campaign.concluded_at || campaign.type !== "long") {
    return { error: NextResponse.json({ error: "long_campaign_only" }, { status: 403 }) };
  }

  if (character.assigned_to !== userId) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }

  return { admin, character, userId };
}

/** When PG death was switched on; null while off or before the table exists. */
async function readDeathActiveSince(admin: any) {
  return resolveDeathActiveSince(
    await admin.from("tavern_settings").select("death_active_since").maybeSingle()
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auth = await authorizeTamagotchiAccess(request, id);
  if ("error" in auth) return auth.error;

  const death = await readDeathActiveSince(auth.admin);
  if (!death.ok) return NextResponse.json({ error: "database_error" }, { status: 500 });

  const nowIso = new Date().toISOString();
  const normalized = normalizeTamagotchiState(auth.character.tamagotchi_state, nowIso);
  const state = applyTamagotchiDecay(normalized, nowIso);

  const tavernScore = auth.character.tavern_score ?? 0;
  const rewardUnlocked = normalized.tavernRewardUnlocked || tavernScore >= TAVERN_REWARD_THRESHOLD;
  const canonicalState = {
    ...normalized,
    tavernScore,
    tavernRewardUnlocked: rewardUnlocked,
  };
  return NextResponse.json({
    state: { ...state, tavernScore, tavernRewardUnlocked: rewardUnlocked },
    canonicalState,
    tavernScore: auth.character.tavern_score ?? 0,
    reward: { threshold: TAVERN_REWARD_THRESHOLD, unlocked: rewardUnlocked, decorationId: "tavern_copper_cup" },
    lowpolyAvatarUrl: auth.character.lowpoly_avatar_url ?? null,
    deathActiveSince: death.deathActiveSince,
    serverNow: nowIso,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auth = await authorizeTamagotchiAccess(request, id);
  if ("error" in auth) return auth.error;

  const body = await request.json().catch(() => null);
  const parsed = parseTamagotchiPostBody(body);
  if (!parsed) {
    return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  }

  const store: TamagotchiCasStore = {
    async readRawState() {
      const { data, error } = await auth.admin
        .from("campaign_characters")
        .select("tamagotchi_state, tavern_score")
        .eq("id", id)
        .eq("assigned_to", auth.userId)
        .maybeSingle();
      if (error || !data) return { rawState: null, error: error?.message || "character_unavailable" };
      return { rawState: { ...(data.tamagotchi_state ?? {}), tavernScore: data.tavern_score ?? 0 } };
    },
    async compareAndSwap(expectedStateVersion, nextState, score, options) {
      if (score) {
        const { data, error } = await auth.admin.rpc("apply_tavern_score_mutation", {
          p_character_id: id,
          p_player_id: score.playerId,
          p_expected_state_version: expectedStateVersion,
          p_next_state: nextState,
          p_mutation_id: score.mutationId,
          p_points: score.points,
          p_source: score.source,
        }).maybeSingle();
        if (error) return { swapped: false, error: error.message || "database_error" };
        return {
          swapped: Boolean(data?.applied),
          duplicate: Boolean(data?.duplicate),
          tavernScore: typeof data?.tavern_score === "number" ? data.tavern_score : undefined,
          pointsAwarded: typeof data?.points_awarded === "number" ? data.points_awarded : undefined,
        };
      }
      let query = auth.admin
        .from("campaign_characters")
        .update({ tamagotchi_state: nextState, ...(options?.resetScore ? { tavern_score: 0 } : {}) })
        .eq("id", id)
        .eq("assigned_to", auth.userId);

      if (expectedStateVersion === null) {
        query = query.is("tamagotchi_state->>stateVersion", null);
      } else {
        query = query.eq("tamagotchi_state->>stateVersion", expectedStateVersion);
      }

      const { data, error } = await query.select("id").maybeSingle();
      if (error) {
        return { swapped: false, error: error.message || "database_error" };
      }
      return { swapped: Boolean(data?.id) };
    },
  };

  const death = await readDeathActiveSince(auth.admin);
  if (!death.ok) return NextResponse.json({ error: "database_error" }, { status: 500 });
  const { deathActiveSince } = death;
  const rawState = auth.character.tamagotchi_state;
  const result = await processTamagotchiPostMutation({
    // Same override as readRawState: the score column is authoritative. A null state stays null.
    initialRawState: rawState ? { ...rawState, tavernScore: auth.character.tavern_score ?? 0 } : rawState,
    characterName: auth.character.name || "Eroe",
    lowpolyAvatarUrl: auth.character.lowpoly_avatar_url ?? null,
    parsed,
    store,
    playerId: auth.userId,
    deathActiveSince,
  });

  return NextResponse.json(
    result.status === 200
      ? { ...result.body, deathActiveSince, serverNow: new Date().toISOString() }
      : result.body,
    { status: result.status }
  );
}
