import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign, PlayerCharacter } from '../../types';
import { playerSheetCampaigns } from '../player-sheet-campaigns';

const campaigns = [
  { id: 'one', type: 'oneshot' },
  { id: 'quest', type: 'quest' },
  { id: 'long', type: 'long' },
  { id: 'archive', type: 'long', concluded_at: '2026-12-31' },
  { id: 'empty', type: 'long' },
] as Campaign[];
const assigned = Object.fromEntries(
  campaigns.slice(0, 4).map(c => [c.id, [{ campaign_id: c.id } as PlayerCharacter]]),
);

test('Scheda PG apre la Long attiva e mantiene la Quest tra due sessioni', () => {
  const sheets = playerSheetCampaigns(campaigns, assigned, ['long', 'archive', 'empty'], ['one']);
  assert.deepEqual(sheets.map(c => c.id), ['long', 'one', 'quest']);
});

test('Le prenotazioni e le iscrizioni senza PG non producono schede', () => {
  assert.deepEqual(playerSheetCampaigns(campaigns, {}, ['long'], ['one', 'quest']), []);
});

test('Una One Shot conclusa e una Long archiviata escono dalle schede attive', () => {
  const sheets = playerSheetCampaigns(campaigns, assigned, ['archive'], []);
  assert.deepEqual(sheets.map(c => c.id), ['quest']);
});
