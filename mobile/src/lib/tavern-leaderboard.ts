import { normalizeTamagotchiAppearance, type TamagotchiAppearance } from './tamagotchi-appearance';

export type LeaderboardAvatar = {
  characterClass: string | null;
  raceSlug: string | null;
  imageUrl: string | null;
  appearance: TamagotchiAppearance | null;
};

export type LeaderboardEntry = {
  rank: number;
  characterId: string;
  characterName: string;
  score: number;
  isMe: boolean;
  /** Sent only for the first three; older servers never send it. */
  avatar: LeaderboardAvatar | null;
};

const asText = (value: unknown) => (typeof value === 'string' ? value : null);

function parseAvatar(raw: unknown): LeaderboardAvatar | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const avatar = raw as Record<string, unknown>;
  return {
    characterClass: asText(avatar.characterClass),
    raceSlug: asText(avatar.raceSlug),
    imageUrl: asText(avatar.imageUrl),
    appearance: normalizeTamagotchiAppearance(avatar.appearance) ?? null,
  };
}

/** Reads the leaderboard response, keeping the server order and dropping invalid rows. */
export function parseLeaderboardEntries(payload: unknown): LeaderboardEntry[] {
  const rows = (payload as { entries?: unknown } | null | undefined)?.entries;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((raw: unknown) => {
    if (!raw || typeof raw !== 'object') return [];
    const row = raw as Record<string, unknown>;
    const { rank, characterId, characterName, score, isMe } = row;
    if (
      !Number.isInteger(rank) ||
      typeof characterId !== 'string' ||
      typeof characterName !== 'string' ||
      !Number.isInteger(score) ||
      typeof isMe !== 'boolean'
    ) {
      return [];
    }
    return [{
      rank: rank as number,
      characterId,
      characterName,
      score: score as number,
      isMe,
      avatar: parseAvatar(row.avatar),
    }];
  });
}

/** Italian grouping from four digits up (9.300), which `toLocaleString` may skip. */
export function formatPoints(points: number): string {
  return String(Math.trunc(points)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
