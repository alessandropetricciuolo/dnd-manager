import { normalizeTamagotchiState } from "../../../mobile/src/lib/character-tamagotchi";
import { getTavernLife } from "../../../mobile/src/lib/tavern-life";

export type TavernCharacterRow = {
  id: string;
  name: string;
  tavern_score: number | string | null;
  assigned_to: string;
  character_class?: string | null;
  race_slug?: string | null;
  image_url?: string | null;
  lowpoly_avatar_url?: string | null;
  tamagotchi_state?: unknown;
};

export type TavernAvatar = {
  characterClass: string | null;
  raceSlug: string | null;
  imageUrl: string | null;
  appearance: Record<string, unknown> | null;
};

export type TavernLeaderboardEntry = {
  rank: number;
  characterId: string;
  characterName: string;
  score: number;
  isMe: boolean;
  avatar?: TavernAvatar;
};

export type TavernDeathContext = { deathActiveSince: string | null; nowIso: string };

const PODIUM_SIZE = 3;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The tamagotchi state holds private care data: only the chosen look leaves the server.
function avatarOf(character: TavernCharacterRow): TavernAvatar {
  const state = character.tamagotchi_state;
  return {
    characterClass: character.character_class ?? null,
    raceSlug: character.race_slug ?? null,
    imageUrl: character.lowpoly_avatar_url ?? character.image_url ?? null,
    appearance: isObject(state) && isObject(state.appearance) ? state.appearance : null,
  };
}

// A dead PG counts for nothing here, but the stored score stays: resurrection turns it into bestScore.
function scoreOf(character: TavernCharacterRow, { deathActiveSince, nowIso }: TavernDeathContext): number {
  const state = normalizeTamagotchiState(character.tamagotchi_state, nowIso);
  if (getTavernLife(state, deathActiveSince, nowIso).status === "dead") return 0;
  return Number(character.tavern_score ?? 0);
}

export function buildTavernLeaderboard(
  characters: TavernCharacterRow[],
  memberIds: Set<string>,
  userId: string,
  death: TavernDeathContext,
) {
  const ranked = characters
    .filter((character) => memberIds.has(character.assigned_to))
    .map((character) => ({ character, score: scoreOf(character, death) }))
    .sort((a, b) => b.score - a.score || a.character.name.localeCompare(b.character.name, "it"));

  let rank = 0;
  let previousScore: number | null = null;
  let myCharacterId: string | null = null;
  const entries = ranked.map(({ character, score }, index): TavernLeaderboardEntry => {
    if (score !== previousScore) rank = index + 1;
    previousScore = score;
    const isMe = character.assigned_to === userId;
    if (isMe) myCharacterId = character.id;
    return {
      rank, characterId: character.id, characterName: character.name, score, isMe,
      ...(index < PODIUM_SIZE ? { avatar: avatarOf(character) } : {}),
    };
  });

  return { entries, myCharacterId };
}
