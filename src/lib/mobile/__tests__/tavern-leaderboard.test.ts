import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTavernLeaderboard, type TavernCharacterRow, type TavernDeathContext } from '../tavern-leaderboard';

const row = (id: string, name: string, score: number | string | null, owner: string, extra: Partial<TavernCharacterRow> = {}): TavernCharacterRow =>
  ({ id, name, tavern_score: score, assigned_to: owner, ...extra });

const NOW = '2027-01-10T12:00:00.000Z';
const OFF = { deathActiveSince: null, nowIso: NOW };
const ON = { deathActiveSince: '2027-01-01T00:00:00.000Z', nowIso: NOW };
const hoursAgo = (hours: number) => new Date(Date.parse(NOW) - hours * 3_600_000).toISOString();
const emptyBars = (zeroHoursAgo: number, extra: Record<string, unknown> = {}) => ({
  hunger: 0, happiness: 0, energy: 0, hygiene: 0,
  lastUpdatedAt: hoursAgo(zeroHoursAgo), dyingSince: hoursAgo(zeroHoursAgo), ...extra,
});

test('ranks by score then name, shares the rank on ties and keeps only current members', () => {
  const result = buildTavernLeaderboard([
    row('c', 'Zora', 500, 'u3'),
    row('x', 'Uscito', 900, 'gone'),
    row('a', 'Brom', 700, 'u1'),
    row('n', 'Libero', 800, ''),
    row('b', 'Aldo', '500', 'me'),
    row('d', 'Dina', null, 'u4'),
  ], new Set(['u1', 'u3', 'u4', 'me']), 'me', OFF);
  assert.deepEqual(result.entries.map(({ rank, characterId, characterName, score, isMe }) => ({ rank, characterId, characterName, score, isMe })), [
    { rank: 1, characterId: 'a', characterName: 'Brom', score: 700, isMe: false },
    { rank: 2, characterId: 'b', characterName: 'Aldo', score: 500, isMe: true },
    { rank: 2, characterId: 'c', characterName: 'Zora', score: 500, isMe: false },
    { rank: 4, characterId: 'd', characterName: 'Dina', score: 0, isMe: false },
  ]);
  assert.equal(result.myCharacterId, 'b');
  assert.equal(buildTavernLeaderboard([], new Set(), 'me', OFF).myCharacterId, null);
});

test('only the first three carry the avatar, and nothing else of the tamagotchi state leaves', () => {
  const appearance = { skin: 'elf' };
  const { entries } = buildTavernLeaderboard([
    row('a', 'A', 400, 'u', {
      character_class: 'Mago', race_slug: 'elfo', image_url: 'https://img/a', lowpoly_avatar_url: 'https://low/a',
      tamagotchi_state: { appearance, hunger: 12, lastUpdatedAt: 'segreto' },
    }),
    row('b', 'B', 300, 'u', { image_url: 'https://img/b', tamagotchi_state: { appearance: 'rotto' } }),
    row('c', 'C', 200, 'u', { tamagotchi_state: 'rotto' }),
    row('d', 'D', 100, 'u', { character_class: 'Ladro', tamagotchi_state: { appearance } }),
  ], new Set(['u']), 'altro', OFF);
  assert.deepEqual(entries[0].avatar, { characterClass: 'Mago', raceSlug: 'elfo', imageUrl: 'https://low/a', appearance });
  assert.deepEqual(entries[1].avatar, { characterClass: null, raceSlug: null, imageUrl: 'https://img/b', appearance: null });
  assert.deepEqual(entries[2].avatar, { characterClass: null, raceSlug: null, imageUrl: null, appearance: null });
  assert.equal('avatar' in entries[3], false);
  assert.equal(JSON.stringify(entries).includes('segreto'), false);
  assert.equal(JSON.stringify(entries).includes('hunger'), false);
});

const single = (state: unknown, options: TavernDeathContext = ON) =>
  buildTavernLeaderboard([row('a', 'A', 900, 'u', { tamagotchi_state: state })], new Set(['u']), 'u', options).entries[0].score;

test('points are kept while death is off or not yet active, and while the PG is only dying', () => {
  assert.equal(single(emptyBars(100), OFF), 900);
  assert.equal(single(emptyBars(100), { deathActiveSince: '2027-02-01T00:00:00.000Z', nowIso: NOW }), 900);
  assert.equal(single(emptyBars(47)), 900);
});

test('a PG just re-assigned keeps its points, and a missing or malformed state is alive', () => {
  assert.equal(single(emptyBars(100, { graceSince: hoursAgo(1) })), 900);
  for (const state of [null, undefined, 'rotto', 42, [], {}, { lastUpdatedAt: 'ieri', hunger: 'x' }]) {
    assert.equal(single(state), 900);
  }
});

test('life is judged on the stored bars: long silence counts from the moment they reach zero', () => {
  const full = { hunger: 100, happiness: 100, energy: 100, hygiene: 100 };
  assert.equal(single({ ...full, lastUpdatedAt: '2026-01-01T00:00:00.000Z' }), 0);
  assert.equal(single({ ...full, lastUpdatedAt: NOW }), 900);
});

test('a dead PG scores zero, drops below the living and gives up rank and avatar', () => {
  const rows = [
    row('m', 'Morto', 900, 'u', { tamagotchi_state: emptyBars(48) }),
    row('a', 'Aldo', 700, 'u'),
    row('b', 'Brom', 500, 'u'),
    row('c', 'Cora', 300, 'u'),
  ];
  const { entries } = buildTavernLeaderboard(rows, new Set(['u']), 'altro', ON);
  assert.deepEqual(entries.map(({ rank, characterId, score }) => [rank, characterId, score]), [
    [1, 'a', 700], [2, 'b', 500], [3, 'c', 300], [4, 'm', 0],
  ]);
  assert.deepEqual(entries.map((entry) => 'avatar' in entry), [true, true, true, false]);
  assert.equal(rows[0].tavern_score, 900);
});
