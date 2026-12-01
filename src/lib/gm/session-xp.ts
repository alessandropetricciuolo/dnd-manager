import type { CampaignCharacterRow } from "@/app/campaigns/character-actions";
import type { InitiativeEntry } from "@/components/gm/initiative-tracker";

export type PerCharacterState = {
  present?: boolean;
  plus: number;
  minus: number;
  customXp: number | null;
};

export type StoredXpState = {
  version: 2;
  extraXpManual: number;
  bankedMonsterXp: number;
  perCharacter: Record<string, PerCharacterState>;
};

type InitiativeStorageEntry = Pick<
  InitiativeEntry,
  "entityId" | "type" | "hp" | "exp" | "isDead"
>;
type AttendanceMap = Record<string, "attended" | "absent">;
const XP_STEP = 50;
function defaultPerCharacterState(): PerCharacterState {
  return { plus: 0, minus: 0, customXp: null, present: true };
}
function isMonsterDead(entry: InitiativeStorageEntry | InitiativeEntry) {
  if (entry.type !== "monster" && entry.type !== "custom") return false;
  return entry.isDead === true || entry.hp <= 0;
}

function distributeCombatXp(characters: CampaignCharacterRow[], combatXp: number, extraXp: number) {
  const knownLevels = characters.filter(({ level }) => Number.isInteger(level) && level > 0);
  const lowestLevel = Math.min(...knownLevels.map(({ level }) => level));
  const highestLevel = Math.max(...knownLevels.map(({ level }) => level));
  if (combatXp === 0 || lowestLevel >= highestLevel) return new Map<string, number>();

  const combatShare = Math.floor(combatXp / characters.length);
  const extraShare = Math.floor(extraXp / characters.length);
  // Use stable character order for indivisible PE, including the deduction from the highest level.
  const sortedCharacters = [...characters].sort((a, b) => a.id.localeCompare(b.id));
  const combatShares = new Map(sortedCharacters.map(({ id }, index) => [
    id,
    combatShare + (index < combatXp % characters.length ? 1 : 0),
  ]));
  const recipients = sortedCharacters.filter(({ level }) => level === lowestLevel);
  const donors = sortedCharacters.filter(({ level }) => level === highestLevel);
  const availableXp = donors.reduce((total, { id }) => total + (combatShares.get(id) ?? 0), 0);
  const bonus = Math.min(Math.floor(combatShare / 5), Math.floor(availableXp / recipients.length));
  const transfer = bonus * recipients.length;
  const deduction = Math.floor(transfer / donors.length);

  for (const { id } of recipients) {
    combatShares.set(id, (combatShares.get(id) ?? 0) + bonus);
  }
  donors.forEach(({ id }, index) => {
    const remainder = index < transfer % donors.length ? 1 : 0;
    combatShares.set(id, (combatShares.get(id) ?? 0) - deduction - remainder);
  });
  for (const [id, share] of combatShares) {
    combatShares.set(id, share + extraShare);
  }
  return combatShares;
}

export function computeSessionXpAwards({
  characters,
  attendance,
  xpState,
  initiativeEntries,
  resolvedMonsterXp,
  redistributeCombatXpByLevel = false,
}: {
  characters: CampaignCharacterRow[];
  attendance?: AttendanceMap;
  xpState: StoredXpState;
  initiativeEntries?: InitiativeEntry[];
  resolvedMonsterXp?: number;
  redistributeCombatXpByLevel?: boolean;
}) {
  const deadMonsterXp = resolvedMonsterXp ?? monsterXp(initiativeEntries ?? []);

  const extraXp = Math.max(0, Math.trunc(xpState.extraXpManual || 0));
  const combatXp = deadMonsterXp + Math.max(0, Math.trunc(xpState.bankedMonsterXp || 0));
  const totalBaseXp = combatXp + extraXp;
  const presentCharacters = characters.filter((character) => {
    if (attendance && character.assigned_to) {
      return attendance[character.assigned_to] !== "absent";
    }
    return (xpState.perCharacter[character.id]?.present ?? true) === true;
  });

  const basePerPlayer =
    presentCharacters.length > 0
      ? Math.floor(totalBaseXp / presentCharacters.length)
      : 0;
  const sharesByCharacter = redistributeCombatXpByLevel
    ? distributeCombatXp(presentCharacters, combatXp, extraXp)
    : undefined;
  const computedXpByCharacterId: Record<string, number> = {};
  const finalXpByCharacterId: Record<string, number> = {};

  for (const character of characters) {
    const state =
      xpState.perCharacter[character.id] ?? defaultPerCharacterState();
    const isPresent =
      attendance && character.assigned_to
        ? attendance[character.assigned_to] !== "absent"
        : (state.present ?? true);
    if (!isPresent) {
      computedXpByCharacterId[character.id] = 0;
      finalXpByCharacterId[character.id] = 0;
      continue;
    }
    const delta = (state.plus - state.minus) * XP_STEP;
    const share = sharesByCharacter?.get(character.id) ?? basePerPlayer;
    const computed = Math.max(0, share + delta);
    computedXpByCharacterId[character.id] = computed;
    finalXpByCharacterId[character.id] =
      state.customXp != null && Number.isFinite(state.customXp)
        ? Math.max(0, Math.trunc(state.customXp))
        : computed;
  }

  return {
    deadMonsterXp,
    totalBaseXp,
    basePerPlayer,
    computedXpByCharacterId,
    finalXpByCharacterId,
    awards: characters
      .filter((character) => character.assigned_to)
      .map((character) => ({
        playerId: character.assigned_to as string,
        xp: finalXpByCharacterId[character.id] ?? 0,
      }))
      .filter((award) => attendance?.[award.playerId] !== "absent"),
  };
}

export function monsterXp(entries: InitiativeEntry[]) {
  return entries.reduce(
    (total, entry) =>
      total +
      (isMonsterDead(entry) ? Math.max(0, Math.trunc(entry.exp ?? 0)) : 0),
    0,
  );
}
