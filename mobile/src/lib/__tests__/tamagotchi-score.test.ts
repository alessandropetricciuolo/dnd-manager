import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialTamagotchiState,
  type TamagotchiState,
} from '../character-tamagotchi';
import {
  parseTamagotchiPostBody,
  processTamagotchiPostMutation,
  type TamagotchiCasStore,
} from '../tamagotchi-mutation-processor';

function createStore(initialState: TamagotchiState): TamagotchiCasStore {
  let state = initialState;
  let score = initialState.tavernScore ?? 0;
  const events = new Map<string, number>();

  return {
    async readRawState() {
      return { rawState: { ...state, tavernScore: score } };
    },
    async compareAndSwap(expectedVersion, nextState, scoreEvent) {
      if (String(state.stateVersion ?? 0) !== String(expectedVersion ?? 0)) {
        return { swapped: false, tavernScore: score };
      }
      if (scoreEvent && events.has(scoreEvent.mutationId)) {
        return {
          swapped: false,
          duplicate: true,
          tavernScore: score,
          pointsAwarded: events.get(scoreEvent.mutationId),
        };
      }
      state = nextState;
      if (scoreEvent) {
        score += scoreEvent.points;
        events.set(scoreEvent.mutationId, scoreEvent.points);
      }
      return { swapped: true, tavernScore: score, pointsAwarded: scoreEvent?.points ?? 0 };
    },
  };
}

test('verified care game result determines bar and cumulative score, including at a full bar', async () => {
  const initial = { ...createInitialTamagotchiState('2026-01-01T10:00:00.000Z'), energy: 100 };
  const store = createStore(initial);
  const parsed = parseTamagotchiPostBody({
    kind: 'care_game_reward',
    stat: 'energy',
    excellent: false,
    evidence: { kind: 'hearth', levels: [0.7, 0.7, 0.7] },
    mutationId: 'care-1',
    occurredAt: '2026-01-01T10:01:00.000Z',
  });
  assert.ok(parsed);

  const first = await processTamagotchiPostMutation({
    initialRawState: initial,
    characterName: 'Eroe',
    lowpolyAvatarUrl: null,
    parsed,
    playerId: 'player-1',
    store,
    serverNowIso: '2026-01-01T10:01:00.000Z',
  });
  assert.equal(first.status, 200);
  if (first.status !== 200) return;
  assert.equal(first.body.after, 100);
  assert.equal(first.body.pointsAwarded, 24);
  assert.equal(first.body.tavernScore, 24);

  const retry = await processTamagotchiPostMutation({
    initialRawState: first.body.canonicalState,
    characterName: 'Eroe',
    lowpolyAvatarUrl: null,
    parsed,
    playerId: 'player-1',
    store,
    serverNowIso: '2026-01-01T10:01:01.000Z',
  });
  assert.equal(retry.status, 200);
  if (retry.status !== 200) return;
  assert.equal(retry.body.deduplicated, true);
  assert.equal(retry.body.tavernScore, 24);
});

test('legacy care payload keeps existing reward behavior without cumulative points', async () => {
  const initial = createInitialTamagotchiState('2026-01-01T10:00:00.000Z');
  const parsed = parseTamagotchiPostBody({
    kind: 'care_game_reward',
    stat: 'energy',
    excellent: true,
    mutationId: 'legacy-care',
    occurredAt: '2026-01-01T10:01:00.000Z',
  });
  assert.ok(parsed);
  const result = await processTamagotchiPostMutation({
    initialRawState: initial,
    characterName: 'Eroe',
    lowpolyAvatarUrl: null,
    parsed,
    playerId: 'player-1',
    store: createStore(initial),
    serverNowIso: '2026-01-01T10:01:00.000Z',
  });
  assert.equal(result.status, 200);
  if (result.status !== 200) return;
  assert.equal(result.body.pointsAwarded, 0);
  assert.equal(result.body.tavernScore, 0);
  assert.equal(result.body.after, 94);
});

test('accepted quick care action awards its main-stat bonus once', async () => {
  const initial = createInitialTamagotchiState('2026-01-01T10:00:00.000Z');
  const parsed = parseTamagotchiPostBody({ action: 'feed', mutationId: 'feed-1' });
  assert.ok(parsed);
  const result = await processTamagotchiPostMutation({
    initialRawState: initial,
    characterName: 'Eroe',
    lowpolyAvatarUrl: null,
    parsed,
    playerId: 'player-1',
    store: createStore(initial),
    serverNowIso: '2026-01-01T10:01:00.000Z',
  });
  assert.equal(result.status, 200);
  if (result.status !== 200) return;
  assert.equal(result.body.pointsAwarded, 12);
  assert.equal(result.body.tavernScore, 12);
});
