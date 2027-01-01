import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPoints, parseLeaderboardEntries } from '../tavern-leaderboard';

const row = (over: Record<string, unknown> = {}) => ({
  rank: 1,
  characterId: 'a',
  characterName: 'Thorin',
  score: 52340,
  isMe: false,
  ...over,
});

test('parseLeaderboardEntries keeps valid rows in server order', () => {
  const entries = parseLeaderboardEntries({
    entries: [
      row({
        avatar: {
          characterClass: 'Guerriero',
          raceSlug: 'nano',
          imageUrl: 'https://example.test/a.png',
          appearance: { hairSwatch: 'copper' },
        },
      }),
      row({ rank: 2, characterId: 'b', score: 10 }),
    ],
  });
  assert.deepEqual(entries.map((entry) => entry.characterId), ['a', 'b']);
  assert.deepEqual(entries[0].avatar, {
    characterClass: 'Guerriero',
    raceSlug: 'nano',
    imageUrl: 'https://example.test/a.png',
    appearance: { hairSwatch: 'copper' },
  });
});

test('parseLeaderboardEntries drops invalid rows and payloads', () => {
  const entries = parseLeaderboardEntries({
    entries: [
      null,
      'x',
      row({ rank: '1' }),
      row({ characterId: 5 }),
      row({ characterName: null }),
      row({ score: 1.5 }),
      row({ isMe: undefined }),
      row({ characterId: 'ok' }),
    ],
  });
  assert.deepEqual(entries.map((entry) => entry.characterId), ['ok']);
  assert.deepEqual(parseLeaderboardEntries(null), []);
  assert.deepEqual(parseLeaderboardEntries({ entries: 'no' }), []);
});

test('parseLeaderboardEntries tolerates missing or malformed avatars', () => {
  const [missing, broken, badLook] = parseLeaderboardEntries({
    entries: [
      row(),
      row({ avatar: 'nope' }),
      row({ avatar: { characterClass: 3, appearance: ['x'] } }),
    ],
  });
  assert.equal(missing.avatar, null);
  assert.equal(broken.avatar, null);
  assert.deepEqual(badLook.avatar, { characterClass: null, raceSlug: null, imageUrl: null, appearance: null });
});

test('formatPoints groups thousands with dots, four digits included', () => {
  assert.equal(formatPoints(0), '0');
  assert.equal(formatPoints(610), '610');
  assert.equal(formatPoints(9300), '9.300');
  assert.equal(formatPoints(52340), '52.340');
  assert.equal(formatPoints(1250000), '1.250.000');
});
