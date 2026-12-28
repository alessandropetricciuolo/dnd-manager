import { readCharacterSheetSnapshot } from './character-sheet';

export const DAGGERHEART_SHEET_TITLE = 'Personaggio Daggerheart';
export const DAGGERHEART_SHEET_MESSAGE =
  'L’app non mostra ancora le schede Daggerheart. Consulta il personaggio dal sito Barber & Dragons, nella pagina della campagna.';

/** La scheda D&D non va mostrata per un PG Daggerheart. */
export function isDaggerheartCharacter(character: { rules_snapshot?: unknown } | null | undefined): boolean {
  return readCharacterSheetSnapshot(character?.rules_snapshot).system === 'daggerheart';
}
