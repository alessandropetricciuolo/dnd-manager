import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUTORIAL_STORAGE_VERSION,
  TutorialStorageAdapter,
  buildSpotlightSvgPath,
  computeTooltipPlacement,
  loadTutorialState,
  markTourCompleted,
  parseTutorialState,
  resetTutorialState,
  resolveTourSteps,
  shouldAutoStartTour,
  tutorialStorageKeyFor,
} from '../tutorial-tours';

function createMemoryStorage(): TutorialStorageAdapter {
  const map = new Map<string, string>();
  return {
    async getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    async setItem(key: string, value: string) {
      map.set(key, value);
    },
    async removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('tutorialStorageKeyFor isolates accounts and sanitizes characters', () => {
  const k1 = tutorialStorageKeyFor('user-123');
  const k2 = tutorialStorageKeyFor('user:abc/xyz@test');
  assert.notEqual(k1, k2);
  assert.match(k2, /^[a-zA-Z0-9._-]+$/);
});

test('parseTutorialState handles null, invalid JSON, and old versions safely', () => {
  assert.deepEqual(parseTutorialState(null), { version: TUTORIAL_STORAGE_VERSION, completed: {} });
  assert.deepEqual(parseTutorialState('{broken'), { version: TUTORIAL_STORAGE_VERSION, completed: {} });
  assert.deepEqual(
    parseTutorialState(JSON.stringify({ version: 999, completed: { player_home: '2026-01-01' } })),
    { version: TUTORIAL_STORAGE_VERSION, completed: {} }
  );

  const valid = parseTutorialState(
    JSON.stringify({
      version: TUTORIAL_STORAGE_VERSION,
      completed: { player_home: '2026-12-06T12:00:00Z', unknown_tour: 'ignored' },
    })
  );
  assert.deepEqual(valid, {
    version: TUTORIAL_STORAGE_VERSION,
    completed: { player_home: '2026-12-06T12:00:00Z' },
  });
});

test('markTourCompleted and resetTutorialState persist and clear per user', async () => {
  const storage = createMemoryStorage();
  await markTourCompleted(storage, 'u1', 'player_home', '2026-12-06T14:00:00Z');
  await markTourCompleted(storage, 'u1', 'player_tavern', '2026-12-06T14:05:00Z');

  const u1State = await loadTutorialState(storage, 'u1');
  assert.equal(u1State.completed.player_home, '2026-12-06T14:00:00Z');
  assert.equal(u1State.completed.player_tavern, '2026-12-06T14:05:00Z');

  const u2State = await loadTutorialState(storage, 'u2');
  assert.deepEqual(u2State.completed, {});

  await resetTutorialState(storage, 'u1');
  const cleared = await loadTutorialState(storage, 'u1');
  assert.deepEqual(cleared.completed, {});
});

test('shouldAutoStartTour enforces review, push, modal, focus, and completion guards', () => {
  const base = {
    tourId: 'player_home' as const,
    state: { version: TUTORIAL_STORAGE_VERSION, completed: {} },
    stateLoaded: true,
    hasActiveTour: false,
    isScreenFocused: true,
    isReviewAccount: false,
    hasPendingNotification: false,
    hasOpenModal: false,
    isReady: true,
  };

  assert.equal(shouldAutoStartTour(base), true);
  assert.equal(shouldAutoStartTour({ ...base, stateLoaded: false }), false);
  assert.equal(shouldAutoStartTour({ ...base, hasActiveTour: true }), false);
  assert.equal(shouldAutoStartTour({ ...base, isScreenFocused: false }), false);
  assert.equal(shouldAutoStartTour({ ...base, isReviewAccount: true }), false);
  assert.equal(shouldAutoStartTour({ ...base, hasPendingNotification: true }), false);
  assert.equal(shouldAutoStartTour({ ...base, hasOpenModal: true }), false);
  assert.equal(shouldAutoStartTour({ ...base, isReady: false }), false);
  assert.equal(
    shouldAutoStartTour({
      ...base,
      state: { version: TUTORIAL_STORAGE_VERSION, completed: { player_home: '2026-12-06T10:00:00Z' } },
    }),
    false
  );
});

test('resolveTourSteps adapts player_home copy to Long vs non-Long and respects skipIfMissing', () => {
  const targets = new Set([
    'player_home.next_session',
    'player_home.campaigns',
    'player_tab_bar',
    'player_home.header_profile',
  ]);
  const longSteps = resolveTourSteps('player_home', targets, {
    hasJoinedLongCampaign: true,
    canAccessCharacterSheet: true,
  });
  const nonLongSteps = resolveTourSteps('player_home', targets, {
    hasJoinedLongCampaign: false,
    canAccessCharacterSheet: true,
  });

  assert.equal(longSteps.length, 5);
  assert.match(longSteps[3].body, /Diario & Lore, Taverna/);
  assert.match(nonLongSteps[3].body, /One Shot e Quest/);

  const gmWithoutSwitcher = resolveTourSteps(
    'gm_home',
    new Set(['gm_home.calendar', 'gm_tab_bar', 'gm_home.header_profile'])
  );
  assert.equal(gmWithoutSwitcher.some((s) => s.id === 'mode'), false);
});

test('buildSpotlightSvgPath builds valid outer and inner rounded cutout paths', () => {
  const fullOnly = buildSpotlightSvgPath(390, 844, null);
  assert.equal(fullOnly, 'M0 0 H390 V844 H0 Z');

  const withHole = buildSpotlightSvgPath(390, 844, {
    x: 20,
    y: 120,
    width: 100,
    height: 40,
    radius: 50,
  });
  assert.match(withHole, /^M0 0 H390 V844 H0 Z M/);
  assert.match(withHole, /A20 20 0 0 1/);
});

test('computeTooltipPlacement positions centered, below top targets, and above bottom targets', () => {
  const centered = computeTooltipPlacement({
    viewportWidth: 390,
    viewportHeight: 844,
    safeTop: 44,
    safeBottom: 34,
    hole: null,
    cardHeight: 180,
  });
  assert.equal(centered.placement, 'center');
  assert.equal(centered.arrowLeft, null);

  const belowTop = computeTooltipPlacement({
    viewportWidth: 390,
    viewportHeight: 844,
    safeTop: 44,
    safeBottom: 34,
    hole: { x: 24, y: 100, width: 342, height: 90, radius: 14 },
    cardHeight: 170,
  });
  assert.equal(belowTop.placement, 'bottom');
  assert.ok(belowTop.top >= 190);
  assert.ok(typeof belowTop.arrowLeft === 'number');

  const aboveBottom = computeTooltipPlacement({
    viewportWidth: 390,
    viewportHeight: 844,
    safeTop: 44,
    safeBottom: 34,
    hole: { x: 10, y: 740, width: 370, height: 70, radius: 12 },
    cardHeight: 170,
  });
  assert.equal(aboveBottom.placement, 'top');
  assert.ok(aboveBottom.top < 740);
});
