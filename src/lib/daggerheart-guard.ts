import { isDaggerheart } from "@/lib/game-system";

/** Le campagne Daggerheart non usano PE D&D: queste regole fermano le scritture lato server. */
export const DAGGERHEART_XP_ERROR = "Le campagne Daggerheart non assegnano PE: imposta a zero i PE e riprova.";
export const DAGGERHEART_COINS_ERROR = "Le campagne Daggerheart non usano le monete D&D.";
export const DAGGERHEART_CHARACTER_ERROR =
  "Questo è un personaggio Daggerheart: usa la scheda Daggerheart, le funzioni D&D non sono disponibili.";
export const DAGGERHEART_MONSTER_ERROR = "Mostri e incontri D&D non sono disponibili nelle campagne Daggerheart.";

export function hasXpAward(xpGained: number | null | undefined, perPlayer?: { xp: number }[] | null): boolean {
  return Number(xpGained ?? 0) > 0 || (perPlayer ?? []).some((award) => Number(award.xp) > 0);
}

/** Messaggio di rifiuto per scritture D&D su una campagna Daggerheart. */
export async function daggerheartCampaignError(
  client: { from: (table: any) => any },
  campaignId: string,
  message: string,
): Promise<string | null> {
  const { data } = await client.from("campaigns").select("game_system_id").eq("id", campaignId).single();
  return isDaggerheart(data?.game_system_id) ? message : null;
}

/** Messaggio di rifiuto se la sessione appartiene a una campagna Daggerheart e la richiesta assegna PE. */
export async function daggerheartSessionXpError(
  admin: { from: (table: any) => any },
  sessionId: string,
  xpGained: number | null | undefined,
  perPlayer?: { xp: number }[] | null,
): Promise<string | null> {
  if (!hasXpAward(xpGained, perPlayer)) return null;
  const { data: session, error } = await admin.from("sessions").select("campaign_id").eq("id", sessionId).single();
  if (error || !session) return "Sessione non trovata.";
  const { data: campaign, error: campaignError } = await admin
    .from("campaigns").select("game_system_id").eq("id", session.campaign_id).single();
  if (campaignError || !campaign) return "Campagna non leggibile: PE non applicati.";
  return isDaggerheart(campaign.game_system_id) ? DAGGERHEART_XP_ERROR : null;
}
