/** Sistema di gioco di una campagna (`campaigns.game_system_id`). */
export const DND5E_SYSTEM_ID = "00000000-0000-4000-8000-000000000001";
export const DAGGERHEART_SYSTEM_ID = "00000000-0000-4000-8000-000000000005";

export type GameSystem = "dnd5e" | "daggerheart";

export const GAME_SYSTEM_LABELS: Record<GameSystem, string> = {
  dnd5e: "D&D 5e",
  daggerheart: "Daggerheart",
};

export function isDaggerheart(id: string | null | undefined): boolean {
  return id === DAGGERHEART_SYSTEM_ID;
}

export function gameSystemOf(id: string | null | undefined): GameSystem {
  return isDaggerheart(id) ? "daggerheart" : "dnd5e";
}

export function gameSystemIdOf(system: GameSystem): string {
  return system === "daggerheart" ? DAGGERHEART_SYSTEM_ID : DND5E_SYSTEM_ID;
}

export const DAGGERHEART_FORMATS = ["oneshot", "quest", "long"] as const;
export const DAGGERHEART_FORMAT_ERROR =
  "Daggerheart è disponibile per One Shot, Quest e Long. La Guida del Giocatore richiede il formato Long.";

/** Daggerheart non esiste come Torneo; il flag «campagna lunga» (Guida) vale solo col formato Long. */
export function isValidSystemFormat(system: GameSystem, type: string | null, isLongCampaign = false): boolean {
  if (system !== "daggerheart") return true;
  if (!(DAGGERHEART_FORMATS as readonly (string | null)[]).includes(type)) return false;
  return !isLongCampaign || type === "long";
}

/** Valore del campo di form `game_system`; assente o vuoto = D&D 5e (comportamento storico). */
export function parseGameSystem(raw: string | null | undefined): GameSystem | null {
  const value = raw?.trim().toLowerCase();
  if (!value) return "dnd5e";
  return value === "dnd5e" || value === "daggerheart" ? value : null;
}
