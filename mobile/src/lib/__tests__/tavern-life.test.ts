import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyTamagotchiAction,
  applyTamagotchiAppearance,
  applyTamagotchiCareGameReward,
  applyTamagotchiDecay,
  applyTamagotchiDiceReward,
  applyTamagotchiInnkeeperTrophy,
  createInitialTamagotchiState,
  normalizeTamagotchiState,
  zeroSinceIso,
  type TamagotchiState,
} from '../character-tamagotchi';
import {
  RESURRECTION_BAR,
  TAVERN_DYING_HOURS,
  getTavernLife,
  resurrectTamagotchi,
} from '../tavern-life';

const START = '2027-01-01T00:00:00.000Z';
const ACTIVE = '2026-12-01T00:00:00.000Z';

function at(hours: number): string {
  return new Date(Date.parse(START) + hours * 3_600_000).toISOString();
}

function bars(value: number, extra: Partial<TamagotchiState> = {}): TamagotchiState {
  return {
    ...createInitialTamagotchiState(START),
    hunger: value,
    happiness: value,
    energy: value,
    hygiene: value,
    ...extra,
  };
}

test('costanti della morte', () => {
  assert.equal(TAVERN_DYING_HOURS, 48);
  assert.equal(RESURRECTION_BAR, 50);
});

test('con la funzione spenta nessuno muore', () => {
  assert.deepEqual(getTavernLife(bars(100), null, at(1000)), { status: 'alive' });
  assert.deepEqual(getTavernLife(bars(0, { dyingSince: START }), null, at(1000)), { status: 'alive' });
});

test('dalle barre piene: viva, in fin di vita a 40 ore, morta a 88', () => {
  const state = bars(100);
  assert.deepEqual(getTavernLife(state, ACTIVE, at(39)), { status: 'alive' });
  assert.deepEqual(getTavernLife(state, ACTIVE, at(40)), { status: 'dying', diesAt: at(88) });
  assert.deepEqual(getTavernLife(state, ACTIVE, at(88)), { status: 'dead', diesAt: at(88) });
});

test('chi era già a zero conta 48 ore dall’accensione', () => {
  assert.deepEqual(getTavernLife(bars(0), at(500), at(501)), { status: 'dying', diesAt: at(548) });
  assert.deepEqual(getTavernLife(bars(0), at(500), at(499)), { status: 'alive' });
});

test('zeroSinceIso usa dyingSince oppure il calo, mai nel futuro', () => {
  assert.equal(zeroSinceIso(bars(100), at(39)), null);
  assert.equal(zeroSinceIso(bars(100), at(100)), at(40));
  assert.equal(zeroSinceIso(bars(0, { dyingSince: at(3), lastUpdatedAt: at(10) }), at(11)), at(3));
});

test('il calo imposta dyingSince e l’aspetto non fa ripartire il conto', () => {
  const decayed = applyTamagotchiDecay(bars(100), at(45));
  assert.equal(decayed.dyingSince, at(40));

  const dressed = applyTamagotchiAppearance(decayed, { hairStyle: 'long' }, 'Mira', at(46)).state;
  assert.equal(dressed.dyingSince, at(40));
  assert.deepEqual(getTavernLife(dressed, ACTIVE, at(46)), { status: 'dying', diesAt: at(88) });

  assert.equal(applyTamagotchiDecay(dressed, at(60)).dyingSince, at(40));
});

test('trofei e aspetto su barre a zero non spostano il conto', () => {
  const zero = bars(0);
  const trophy = applyTamagotchiInnkeeperTrophy(zero, 'Mira', at(10)).state;
  assert.equal(trophy.dyingSince, START);
  const dressed = applyTamagotchiAppearance(zero, { hairStyle: 'long' }, 'Mira', at(10)).state;
  assert.equal(dressed.dyingSince, START);
});

test('azioni e premi rifiutati lasciano dyingSince dov’era', () => {
  const dying = bars(0, {
    dyingSince: at(1),
    lastUpdatedAt: at(10),
    lastActionByType: { play: at(10), pet: at(10) },
    lastCareGameRewardByStat: { happiness: at(10) },
  });
  const now = at(10.01);
  assert.equal(applyTamagotchiAction(dying, 'pet', 'Mira', now).state.dyingSince, at(1));
  assert.equal(applyTamagotchiDiceReward(dying, true, 'Mira', now).state.dyingSince, at(1));
  const trophyOnly = applyTamagotchiCareGameReward(dying, 'happiness', true, 'Mira', now);
  assert.equal(trophyOnly.applied, true);
  assert.equal(trophyOnly.state.dyingSince, at(1));
});

test('una cura in fin di vita cancella dyingSince e riporta in vita', () => {
  const dying = applyTamagotchiDecay(bars(100), at(45));
  const results = [
    applyTamagotchiAction(dying, 'pet', 'Mira', at(50)).state,
    applyTamagotchiDiceReward(dying, false, 'Mira', at(50)).state,
    applyTamagotchiCareGameReward(dying, 'energy', false, 'Mira', at(50)).state,
  ];
  for (const state of results) {
    assert.equal(state.dyingSince, undefined);
    assert.equal('dyingSince' in state, false);
    assert.deepEqual(getTavernLife(state, ACTIVE, at(50)), { status: 'alive' });
  }
});

test('normalizeTamagotchiState conserva i campi di vita validi', () => {
  const state = normalizeTamagotchiState(
    bars(0, { dyingSince: at(1), bornAt: START, deaths: 2, bestScore: 700 })
  );
  assert.equal(state.dyingSince, at(1));
  assert.equal(state.bornAt, START);
  assert.equal(state.deaths, 2);
  assert.equal(state.bestScore, 700);
});

test('normalizeTamagotchiState scarta valori non validi', () => {
  const state = normalizeTamagotchiState({
    ...bars(0),
    dyingSince: 'ieri',
    bornAt: '',
    deaths: -1,
    bestScore: -5,
  });
  for (const key of ['dyingSince', 'bornAt', 'deaths', 'bestScore']) {
    assert.equal(key in state, false, key);
  }
  assert.equal('dyingSince' in normalizeTamagotchiState(bars(10, { dyingSince: at(1) })), false);
});

test('la resurrezione riparte da zero e conserva la memoria', () => {
  const dead = bars(0, {
    dyingSince: at(40),
    tavernScore: 100000,
    bestScore: 500,
    deaths: 1,
    stateVersion: 4,
    appliedMutationIds: ['a', 'b'],
    innkeeperTrophyUnlockedAt: START,
    careExcellentCounts: { hunger: 3 },
    unlockedCareTrophies: { hunger: START },
    tavernRewardUnlocked: true,
    appearance: {
      capeStyle: 'hearth_scarf',
      offHand: 'firefly_lantern',
      brooch: 'dragon_pin',
      mainHand: 'dragon_blade',
      headgear: 'dragon_crown',
      hairSwatch: 'raven',
      outfitSwatch: 'crimson',
    },
  });

  const reborn = resurrectTamagotchi(dead, 100000, 'Mira', at(100));

  assert.deepEqual(
    [reborn.hunger, reborn.happiness, reborn.energy, reborn.hygiene],
    [50, 50, 50, 50]
  );
  assert.equal(reborn.tavernScore, 0);
  assert.equal(reborn.bestScore, 100000);
  assert.equal(reborn.deaths, 2);
  assert.equal(reborn.bornAt, at(100));
  assert.equal(reborn.lastUpdatedAt, at(100));
  assert.equal(reborn.tavernRewardUnlocked, false);
  for (const key of ['dyingSince', 'innkeeperTrophyUnlockedAt', 'careExcellentCounts', 'unlockedCareTrophies']) {
    assert.equal(key in reborn, false, key);
  }
  assert.deepEqual(reborn.appearance, { hairSwatch: 'raven', outfitSwatch: 'crimson' });
  assert.equal(reborn.stateVersion, 5);
  assert.deepEqual(reborn.appliedMutationIds, ['a', 'b']);
  assert.deepEqual(getTavernLife(reborn, ACTIVE, at(100)), { status: 'alive' });
});

test('la resurrezione toglie il cappello a traguardo e l’aspetto rimasto vuoto', () => {
  const reborn = resurrectTamagotchi(
    bars(0, { appearance: { headgear: 'innkeeper_cap' }, bestScore: 900 }),
    100,
    'Mira',
    at(100)
  );
  assert.equal('appearance' in reborn, false);
  assert.equal(reborn.bestScore, 900);
  assert.equal(reborn.deaths, 1);
});

test('graceSince fa ripartire il conto e le cure lo conservano', () => {
  assert.deepEqual(getTavernLife(bars(0, { graceSince: at(500) }), ACTIVE, at(501)), {
    status: 'dying',
    diesAt: at(548),
  });
  assert.deepEqual(getTavernLife(bars(0, { graceSince: 'ieri' }), ACTIVE, at(100)), {
    status: 'dead',
    diesAt: at(48),
  });
  const state = normalizeTamagotchiState(bars(100, { graceSince: at(1) }));
  assert.equal(state.graceSince, at(1));
  assert.equal(applyTamagotchiDecay(state, at(45)).graceSince, at(1));
  assert.equal(applyTamagotchiAction(state, 'pet', 'Mira', at(50)).state.graceSince, at(1));
  assert.equal(applyTamagotchiDiceReward(state, true, 'Mira', at(50)).state.graceSince, at(1));
  assert.equal('graceSince' in normalizeTamagotchiState(bars(0, { graceSince: 'ieri' })), false);
});
