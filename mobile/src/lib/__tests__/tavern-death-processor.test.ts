import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialTamagotchiState, type TamagotchiState } from '../character-tamagotchi';
import {
  PREVIOUS_LIFE_TOLERANCE_MS,
  parseTamagotchiPostBody,
  processTamagotchiPostMutation,
  resolveDeathActiveSince,
  type TamagotchiCasStore,
} from '../tamagotchi-mutation-processor';
import { getTavernLife } from '../tavern-life';

const START = '2027-01-01T00:00:00.000Z';
const ACTIVE = '2026-12-01T00:00:00.000Z';
// Bars at 0 since START: the PG dies at hour 48.
const DIES = 48;

function at(hours: number): string {
  return new Date(Date.parse(START) + hours * 3_600_000).toISOString();
}

function emptyBars(extra: Partial<TamagotchiState> = {}): TamagotchiState {
  return {
    ...createInitialTamagotchiState(START),
    hunger: 0,
    happiness: 0,
    energy: 0,
    hygiene: 0,
    dyingSince: START,
    stateVersion: 3,
    tavernScore: 400,
    tavernRewardUnlocked: true,
    ...extra,
  };
}

/** In-memory twin of the route store: the score column overrides the state. */
function createStore(initial: TamagotchiState) {
  const db = {
    state: initial,
    score: initial.tavernScore ?? 0,
    writes: [] as Array<{ scored: boolean; resetScore: boolean }>,
  };
  const store: TamagotchiCasStore = {
    async readRawState() {
      return { rawState: { ...db.state, tavernScore: db.score } };
    },
    async compareAndSwap(expectedVersion, nextState, scoreEvent, options) {
      if (String(db.state.stateVersion ?? 0) !== String(expectedVersion ?? 0)) {
        return { swapped: false };
      }
      db.state = nextState;
      if (scoreEvent) db.score += scoreEvent.points;
      if (options?.resetScore) db.score = 0;
      db.writes.push({ scored: Boolean(scoreEvent), resetScore: Boolean(options?.resetScore) });
      return { swapped: true, tavernScore: db.score, pointsAwarded: scoreEvent?.points ?? 0 };
    },
  };
  return { db, store };
}

async function post(
  target: ReturnType<typeof createStore>,
  body: Record<string, unknown>,
  nowHours: number,
  options: { initialRawState?: unknown; deathActiveSince?: string | null } = {}
) {
  const parsed = parseTamagotchiPostBody(body);
  assert.ok(parsed);
  const result = await processTamagotchiPostMutation({
    initialRawState: options.initialRawState ?? { ...target.db.state, tavernScore: target.db.score },
    characterName: 'Mira',
    lowpolyAvatarUrl: null,
    parsed,
    playerId: 'player-1',
    store: target.store,
    serverNowIso: at(nowHours),
    deathActiveSince: options.deathActiveSince === undefined ? ACTIVE : options.deathActiveSince,
  });
  assert.equal(result.status, 200);
  if (result.status !== 200) throw new Error('unexpected status');
  return result.body;
}

const BLOCKED_BODIES: Array<[string, Record<string, unknown>]> = [
  ['action', { action: 'feed' }],
  ['care_game_reward', {
    kind: 'care_game_reward',
    stat: 'energy',
    excellent: false,
    evidence: { kind: 'hearth', levels: [0.7, 0.7, 0.7] },
  }],
  ['dice_reward', { kind: 'dice_reward', won: true }],
  ['innkeeper_trophy', { kind: 'innkeeper_trophy' }],
  ['set_appearance', { kind: 'set_appearance', appearance: { hairStyle: 'long' } }],
];

for (const [kind, body] of BLOCKED_BODIES) {
  test(`PG morto: ${kind} non ha effetto`, async () => {
    const target = createStore(emptyBars());
    const result = await post(target, { ...body, mutationId: `dead-${kind}` }, DIES + 1);
    assert.equal(result.applied, false);
    assert.equal(result.pointsAwarded, 0);
    assert.match(result.message, /è morto/);
    assert.equal(target.db.score, 400);
    assert.equal(target.db.state.hunger, 0);
    assert.equal(target.db.state.dyingSince, START);
    assert.equal(target.db.state.lastUpdatedAt, START);
    assert.equal(target.db.state.innkeeperTrophyUnlockedAt, undefined);
    assert.equal(target.db.state.appearance, undefined);

    const retry = await post(target, { ...body, mutationId: `dead-${kind}` }, DIES + 2);
    assert.equal(retry.deduplicated, true);
    assert.equal(retry.applied, false);
  });
}

test('PG morto: anche un client senza mutationId è rifiutato, senza scritture', async () => {
  const target = createStore(emptyBars());
  const result = await post(target, { action: 'feed' }, DIES + 1);
  assert.equal(result.applied, false);
  assert.match(result.message, /è morto/);
  assert.equal(target.db.writes.length, 0);
});

test('cura fatta prima della morte e inviata dopo: il PG si salva', async () => {
  const target = createStore(emptyBars());
  const result = await post(
    target,
    { action: 'feed', mutationId: 'offline-feed', occurredAt: at(DIES - 1) },
    DIES + 5
  );
  assert.equal(result.applied, true);
  assert.equal(result.canonicalState.dyingSince, undefined);
  assert.equal(result.canonicalState.lastUpdatedAt, at(DIES - 1));
  // The bars may be empty again by now, but a new countdown has started.
  assert.notEqual(getTavernLife(result.canonicalState, ACTIVE, at(DIES + 5)).status, 'dead');
});

test('cura con occurredAt successivo alla morte: rifiutata', async () => {
  const target = createStore(emptyBars());
  const result = await post(
    target,
    { action: 'feed', mutationId: 'late-feed', occurredAt: at(DIES) },
    DIES + 5
  );
  assert.equal(result.applied, false);
  assert.match(result.message, /è morto/);
});

test('con la funzione spenta le cure valgono e la resurrezione è rifiutata', async () => {
  const target = createStore(emptyBars());
  const rite = await post(target, { kind: 'resurrect', mutationId: 'rite-off' }, 1000, {
    deathActiveSince: null,
  });
  assert.equal(rite.applied, false);
  assert.equal(target.db.score, 400);
  const feed = await post(target, { action: 'feed', mutationId: 'feed-off' }, 1000, {
    deathActiveSince: null,
  });
  assert.equal(feed.applied, true);
});

test('resurrezione di un PG morto: azzera punteggio e colonna', async () => {
  const target = createStore(emptyBars({ innkeeperTrophyUnlockedAt: START }));
  const result = await post(target, { kind: 'resurrect', mutationId: 'rite-1' }, DIES + 1);
  assert.equal(result.applied, true);
  assert.equal(result.pointsAwarded, 0);
  assert.equal(result.tavernScore, 0);
  assert.equal(result.reward.unlocked, false);
  assert.equal(result.canonicalState.tavernScore, 0);
  assert.equal(result.canonicalState.tavernRewardUnlocked, false);
  assert.equal(result.canonicalState.innkeeperTrophyUnlockedAt, undefined);
  assert.equal(result.canonicalState.bornAt, at(DIES + 1));
  assert.equal(result.canonicalState.bestScore, 400);
  assert.equal(result.canonicalState.deaths, 1);
  assert.equal(result.state.hunger, 50);
  assert.equal(target.db.score, 0);
  assert.deepEqual(target.db.writes, [{ scored: false, resetScore: true }]);
});

test('resurrezione su PG vivo o in fin di vita: rifiutata', async () => {
  for (const [state, hours] of [
    [{ ...createInitialTamagotchiState(START), tavernScore: 400 }, 1],
    [emptyBars(), DIES - 1],
  ] as Array<[TamagotchiState, number]>) {
    const target = createStore(state);
    const result = await post(target, { kind: 'resurrect', mutationId: 'rite-alive' }, hours);
    assert.equal(result.applied, false);
    assert.equal(result.tavernScore, 400);
    assert.equal(target.db.score, 400);
    assert.equal(target.db.state.bornAt, undefined);
    assert.equal(target.db.writes.some((write) => write.resetScore), false);
  }
});

test('due telefoni che risorgono: un solo azzeramento e una sola morte', async () => {
  const target = createStore(emptyBars());
  const stale = { ...target.db.state, tavernScore: 400 };
  const first = await post(target, { kind: 'resurrect', mutationId: 'phone-a' }, DIES + 1);
  // The second phone starts from the same pre-resurrection snapshot: CAS conflict.
  const second = await post(target, { kind: 'resurrect', mutationId: 'phone-b' }, DIES + 1, {
    initialRawState: stale,
  });
  assert.equal(first.applied, true);
  assert.equal(second.applied, false);
  assert.equal(target.db.state.deaths, 1);
  assert.equal(target.db.state.bestScore, 400);
  assert.equal(target.db.writes.filter((write) => write.resetScore).length, 1);
});

test('lo stesso rito reinviato è deduplicato', async () => {
  const target = createStore(emptyBars());
  await post(target, { kind: 'resurrect', mutationId: 'rite-retry' }, DIES + 1);
  const retry = await post(target, { kind: 'resurrect', mutationId: 'rite-retry' }, DIES + 2);
  assert.equal(retry.applied, true);
  assert.equal(retry.deduplicated, true);
  assert.equal(target.db.state.deaths, 1);
});

test('azioni della vita precedente scartate, quelle già registrate restano deduplicate', async () => {
  const target = createStore(emptyBars({ stateVersion: 0, tavernScore: 0, dyingSince: undefined, hunger: 60 }));
  const before = await post(target, { action: 'feed', mutationId: 'old-known', occurredAt: START }, 0);
  assert.equal(before.applied, true);
  // Let it starve and die, then resurrect.
  await post(target, { kind: 'resurrect', mutationId: 'rite-2' }, 200);
  assert.equal(target.db.state.deaths, 1);

  const known = await post(target, { action: 'feed', mutationId: 'old-known', occurredAt: START }, 201);
  assert.equal(known.deduplicated, true);
  assert.equal(known.tavernScore, 0);

  for (const [kind, body] of BLOCKED_BODIES) {
    const result = await post(
      target,
      { ...body, mutationId: `old-${kind}`, occurredAt: at(199) },
      201
    );
    assert.equal(result.applied, false, kind);
    assert.equal(result.pointsAwarded, 0, kind);
    assert.match(result.message, /vita precedente/, kind);
  }
  assert.equal(target.db.score, 0);
  assert.equal(target.db.state.innkeeperTrophyUnlockedAt, undefined);

  const fresh = await post(target, { action: 'feed', mutationId: 'new-life', occurredAt: at(201) }, 202);
  assert.equal(fresh.applied, true);
  assert.equal(target.db.state.deaths, 1);
  assert.equal(target.db.state.bornAt, at(200));
});

test('resurrect richiede mutationId', () => {
  assert.equal(parseTamagotchiPostBody({ kind: 'resurrect' }), null);
  assert.equal(parseTamagotchiPostBody({ kind: 'resurrect', mutationId: '  ' }), null);
  assert.deepEqual(parseTamagotchiPostBody({ kind: 'resurrect', mutationId: 'r' }), {
    kind: 'resurrect',
    mutationId: 'r',
  });
});

test('tolleranza orologio: entro 10 minuti prima del rito vale, con ora non precedente a bornAt', async () => {
  assert.equal(PREVIOUS_LIFE_TOLERANCE_MS, 10 * 60 * 1000);
  const born = at(DIES + 1);
  const shifted = (ms: number) => new Date(Date.parse(born) + ms).toISOString();

  for (const offset of [-1, -PREVIOUS_LIFE_TOLERANCE_MS]) {
    const target = createStore(emptyBars());
    await post(target, { kind: 'resurrect', mutationId: 'rite' }, DIES + 1);
    const result = await post(
      target,
      { action: 'feed', mutationId: 'slow-phone', occurredAt: shifted(offset) },
      DIES + 1.5
    );
    assert.equal(result.applied, true, `offset ${offset}`);
    assert.equal(result.canonicalState.lastUpdatedAt, born);
    assert.equal(result.canonicalState.lastInteractionAt, born);
    assert.equal(result.canonicalState.lastActionByType.feed, born);
  }

  const target = createStore(emptyBars());
  await post(target, { kind: 'resurrect', mutationId: 'rite' }, DIES + 1);
  const old = await post(
    target,
    { action: 'feed', mutationId: 'old-life', occurredAt: shifted(-PREVIOUS_LIFE_TOLERANCE_MS - 1) },
    DIES + 1.5
  );
  assert.equal(old.applied, false);
  assert.match(old.message, /vita precedente/);
});

test('tavern_settings: solo la tabella mancante vale come funzione spenta', () => {
  assert.deepEqual(resolveDeathActiveSince({ data: { death_active_since: ACTIVE }, error: null }), {
    ok: true,
    deathActiveSince: ACTIVE,
  });
  for (const result of [
    { data: null, error: null },
    { data: { death_active_since: null }, error: null },
    { data: null, error: { code: '42P01' } },
    { data: null, error: { code: 'PGRST205' } },
  ]) {
    assert.deepEqual(resolveDeathActiveSince(result), { ok: true, deathActiveSince: null });
  }
  for (const error of [{ code: '57014' }, { code: 'PGRST301' }, { code: '' }, {}]) {
    assert.deepEqual(resolveDeathActiveSince({ data: null, error }), { ok: false });
  }
});
