import test from 'node:test';
import assert from 'node:assert/strict';
import { pushDeviceSchema, pushPayload, retryAt, ticketOutcome, type PushJob } from '../push';
import { createMobilePushDeviceHandlers } from '../push-device-http';
import { createPushDispatchGetHandler } from '../push-dispatch-http';
import { dispatchMobilePushes, type PushDispatchDependencies } from '../push-dispatch';

test('device registration cannot choose actor or accept arbitrary token', () => {
  const device = { token: 'ExpoPushToken[abc_123]', platform: 'ios', enabled: true, whispers: true, sessions: false, needs: true };
  assert.equal(pushDeviceSchema.safeParse(device).success, true);
  assert.equal(pushDeviceSchema.parse({ ...device, needs: undefined }).needs, false);
  assert.equal(pushDeviceSchema.safeParse({ ...device, user_id: 'another-user' }).success, false);
  assert.equal(pushDeviceSchema.safeParse({ ...device, token: 'https://evil.example' }).success, false);
});
test('lock screen payload is generic and contains only navigation identifiers', () => {
  const job: PushJob = { id: 1, user_id: 'user', token: 'ExpoPushToken[abc]', kind: 'whisper', campaign_id: 'campaign', session_id: null, source_id: 'message', attempts: 1 };
  const payload = pushPayload(job);
  assert.equal(payload.body, 'Hai ricevuto un nuovo sussurro.');
  assert.deepEqual(payload.data, { kind: 'whisper', campaignId: 'campaign', sessionId: null, recipientId: 'user', whisperId: 'message' });
  assert.equal(payload.priority, 'high');
  assert.equal('badge' in payload, false);
  assert.equal('message' in payload.data, false);
});
test('Tamagotchi need push stays generic and includes only the route identifiers', () => {
  const job: PushJob = {
    id: 2, user_id: 'user', token: 'ExpoPushToken[abc]', kind: 'tamagotchi_need',
    campaign_id: 'campaign', session_id: null, character_id: 'character', stat: 'energy',
    source_id: '1', attempts: 1,
  };
  const payload = pushPayload(job);
  assert.equal(payload.body, 'Il tuo personaggio è stanco. Il fuoco della Taverna è acceso.');
  assert.deepEqual(payload.data, {
    kind: 'tamagotchi_need', campaignId: 'campaign', sessionId: null, recipientId: 'user',
    characterId: 'character', stat: 'energy',
  });
  assert.equal('value' in payload.data, false);
});
test('dying character push opens the Tavern without naming a care bar', () => {
  const job: PushJob = {
    id: 3, user_id: 'user', token: 'ExpoPushToken[abc]', kind: 'tamagotchi_dying',
    campaign_id: 'campaign', session_id: null, character_id: 'character', stat: null,
    source_id: 'character:dying:1', attempts: 1,
  };
  const payload = pushPayload(job);
  assert.equal(payload.body, 'Il tuo personaggio sta morendo. Corri in Taverna.');
  assert.deepEqual(payload.data, {
    kind: 'tamagotchi_dying', campaignId: 'campaign', sessionId: null, recipientId: 'user', characterId: 'character',
  });
});
const milestoneJob: PushJob = {
  id: 4, user_id: 'user', token: 'ExpoPushToken[abc]', kind: 'tavern_milestone',
  campaign_id: 'campaign', session_id: null, character_id: 'character', stat: null,
  source_id: 'character:milestone:10000', attempts: 1,
  details: { characterName: 'Brom', campaignName: 'Eldaria', milestone: 10000 },
};
test('Tavern milestone push names only the PG, the campaign and the points', () => {
  const payload = pushPayload(milestoneJob);
  assert.equal(payload.body, 'Brom di Eldaria ha raggiunto 10.000 punti in Taverna!');
  assert.equal(payload.channelId, 'campaigns');
  assert.deepEqual(payload.data, {
    kind: 'tavern_milestone', campaignId: 'campaign', sessionId: null, recipientId: 'user', characterId: 'character',
  });
  assert.equal(
    pushPayload({ ...milestoneJob, details: { characterName: 'Brom', campaignName: 'Eldaria', milestone: 150000 } }).body,
    'Brom di Eldaria ha raggiunto 150.000 punti in Taverna!',
  );
  for (const details of [undefined, null, {}, { characterName: 'Brom', milestone: 10000 }]) {
    assert.equal(pushPayload({ ...milestoneJob, details }).body, 'Un personaggio ha raggiunto un nuovo traguardo in Taverna!');
  }
});
test('milestone push ignores categories but honours the general switches', async () => {
  const off = { whispers: false, sessions: false, needs: false };
  for (const [preferences, expected] of [
    [{ ...off, enabled: true, notificationsDisabled: false }, 1],
    [{ ...off, enabled: false, notificationsDisabled: false }, 0],
    [{ ...off, enabled: true, notificationsDisabled: true }, 0],
  ] as const) {
    let sent = 0;
    await dispatchMobilePushes(dispatchDeps({
      claimJobs: async () => [milestoneJob],
      getPreferences: async () => preferences,
      send: async () => { sent++; return { status: 'ok', id: 'ticket' }; },
    }), 1000);
    assert.equal(sent, expected);
  }
});
test('dying push follows the needs preference, not the sessions one', async () => {
  const dyingJob: PushJob = { ...whisperJob, kind: 'tamagotchi_dying', character_id: 'character', source_id: 'character:dying:1' };
  for (const needs of [true, false]) {
    let sent = 0;
    await dispatchMobilePushes(dispatchDeps({
      claimJobs: async () => [dyingJob],
      getPreferences: async () => ({ enabled: true, whispers: true, sessions: !needs, needs, notificationsDisabled: false }),
      send: async () => { sent++; return { status: 'ok', id: 'ticket' }; },
    }), 1000);
    assert.equal(sent, needs ? 1 : 0);
  }
});
test('tickets distinguish accepted, transient failure and invalid devices; retry bounded', () => {
  assert.equal(ticketOutcome({ status: 'ok', id: 'receipt' }, 1).status, 'ticket');
  assert.equal(ticketOutcome(undefined, 1).status, 'pending');
  assert.equal(ticketOutcome(undefined, 5).status, 'failed');
  assert.equal(ticketOutcome({ status: 'error', details: { error: 'DeviceNotRegistered' } }, 1).status, 'failed');
  assert.equal(Date.parse(retryAt(20, 0)), 3600000);
});

const sampleDevice = { token: 'ExpoPushToken[abc_123]', platform: 'ios' as const, enabled: true, whispers: true, sessions: false, needs: false };

test('device routes reject invalid bearer before creating a database client', async () => {
  let created = 0;
  const handlers = createMobilePushDeviceHandlers(() => { created++; throw new Error('must not initialize'); });
  const request = new Request('https://local/api/mobile/push/device', { method: 'PUT', body: JSON.stringify(sampleDevice) });
  assert.equal((await handlers.PUT(request)).status, 401);
  assert.equal(created, 0);
});

test('device registration derives ownership from the authenticated actor, and DELETE is actor scoped', async () => {
  const registered: unknown[] = [];
  const deleted: unknown[] = [];
  const handlers = createMobilePushDeviceHandlers(() => ({
    getUser: async (accessToken) => accessToken === 'valid' ? { id: 'actor-1' } : null,
    upsertDevice: async (userId, device) => { registered.push({ userId, device }); },
    deleteDevice: async (userId, token) => { deleted.push({ userId, token }); },
  }));

  const forged = new Request('https://local/api/mobile/push/device', {
    method: 'PUT', headers: { authorization: 'Bearer valid', 'content-type': 'application/json' },
    body: JSON.stringify({ ...sampleDevice, user_id: 'victim' }),
  });
  assert.equal((await handlers.PUT(forged)).status, 400);
  assert.equal(registered.length, 0);

  const valid = new Request('https://local/api/mobile/push/device', {
    method: 'PUT', headers: { authorization: 'Bearer valid', 'content-type': 'application/json' }, body: JSON.stringify(sampleDevice),
  });
  assert.equal((await handlers.PUT(valid)).status, 200);
  assert.deepEqual(registered, [{ userId: 'actor-1', device: sampleDevice }]);

  const remove = new Request('https://local/api/mobile/push/device', {
    method: 'DELETE', headers: { authorization: 'Bearer valid', 'content-type': 'application/json' }, body: JSON.stringify({ token: sampleDevice.token }),
  });
  assert.equal((await handlers.DELETE(remove)).status, 200);
  assert.deepEqual(deleted, [{ userId: 'actor-1', token: sampleDevice.token }]);
});

const whisperJob: PushJob = { id: 42, user_id: 'actor-1', token: sampleDevice.token, kind: 'whisper', campaign_id: 'campaign-1', session_id: null, source_id: 'message-1', attempts: 1 };
function dispatchDeps(overrides: Partial<PushDispatchDependencies> = {}): PushDispatchDependencies {
  return {
    listReceiptJobs: async () => [], fetchReceipts: async () => ({}), claimJobs: async () => [whisperJob],
    getPreferences: async () => ({ enabled: true, whispers: true, sessions: true, notificationsDisabled: false }),
    whisperCount: async () => 1, isEligible: async () => true, send: async () => ({ status: 'ok', id: 'ticket-1' }),
    disableDevice: async () => {}, updateJob: async () => {}, ...overrides,
  };
}

test('only devices supporting badge reconciliation receive the current unread count', async () => {
  for (const whisperBadge of [true, false]) {
    const sent: ReturnType<typeof pushPayload>[] = [];
    await dispatchMobilePushes(dispatchDeps({
      getPreferences: async () => ({ enabled: true, whispers: true, sessions: false, notificationsDisabled: false, whisperBadge }),
      whisperCount: async () => 3,
      send: async (payload) => { sent.push(payload); return { status: 'ok', id: 'ticket' }; },
    }));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].badge, whisperBadge ? 3 : undefined);
  }
});

test('before the read-state migration dispatch checks eligibility and omits the badge', async () => {
  for (const eligible of [true, false]) {
    const sent: ReturnType<typeof pushPayload>[] = [];
    await dispatchMobilePushes(dispatchDeps({
      whisperCount: async () => undefined,
      isEligible: async () => eligible,
      send: async payload => { sent.push(payload); return { status: 'ok', id: 'ticket' }; },
    }));
    assert.equal(sent.length, eligible ? 1 : 0);
    if (eligible) assert.equal('badge' in sent[0], false);
  }
});

test('dispatch skips disabled preferences and jobs whose access changed', async () => {
  for (const deps of [
    dispatchDeps({ getPreferences: async () => ({ enabled: false, whispers: true, sessions: true, notificationsDisabled: false }) }),
    dispatchDeps({ getPreferences: async () => ({ enabled: true, whispers: true, sessions: true, notificationsDisabled: true }) }),
    dispatchDeps({ claimJobs: async () => [{ ...whisperJob, kind: 'tamagotchi_need', character_id: 'character', stat: 'energy' }], getPreferences: async () => ({ enabled: true, whispers: true, sessions: true, needs: false, notificationsDisabled: false }) }),
    dispatchDeps({ whisperCount: async () => null }),
  ]) {
    const updates: any[] = [];
    let sent = 0;
    const result = await dispatchMobilePushes({ ...deps, send: async () => { sent++; return { status: 'ok', id: 'ticket' }; }, updateJob: async (id, patch) => { updates.push({ id, patch }); } }, 1000);
    assert.equal(result.accepted, 0);
    assert.equal(sent, 0);
    assert.equal(updates[0].patch.status, 'skipped');
  }
});

test('dispatch sends a critical need only when the dedicated preference is enabled', async () => {
  const needJob: PushJob = {
    id: 43, user_id: 'actor-1', token: sampleDevice.token, kind: 'tamagotchi_need',
    campaign_id: 'campaign-1', session_id: null, character_id: 'character-1', stat: 'energy',
    source_id: 'character-1:energy:1', attempts: 1,
  };
  let sentPayload: any = null;
  await dispatchMobilePushes(dispatchDeps({
    claimJobs: async () => [needJob],
    getPreferences: async () => ({ enabled: true, whispers: true, sessions: false, needs: true, notificationsDisabled: false }),
    send: async (payload) => { sentPayload = payload; return { status: 'ok', id: 'ticket' }; },
  }), 1000);
  assert.equal(sentPayload.body, 'Il tuo personaggio è stanco. Il fuoco della Taverna è acceso.');
  assert.equal(sentPayload.data.stat, 'energy');
});

test('dispatch retries temporary ticket failures and disables only the owning device on DeviceNotRegistered', async () => {
  const updated: any[] = [];
  const disabled: any[] = [];
  await dispatchMobilePushes(dispatchDeps({
    send: async () => undefined,
    updateJob: async (id, patch) => { updated.push({ id, patch }); },
  }), 1000);
  assert.equal(updated[0].patch.status, 'pending');
  assert.equal(updated[0].patch.available_at, retryAt(1, 1000));

  updated.length = 0;
  await dispatchMobilePushes(dispatchDeps({
    send: async () => ({ status: 'error', details: { error: 'DeviceNotRegistered' } }),
    disableDevice: async (userId, token, sentAt) => { disabled.push({ userId, token, sentAt }); },
    updateJob: async (id, patch) => { updated.push({ id, patch }); },
  }), 1000);
  assert.deepEqual(disabled, [{ userId: 'actor-1', token: sampleDevice.token, sentAt: new Date(1000).toISOString() }]);
  assert.equal(updated[0].patch.status, 'failed');
});

test('receipt DeviceNotRegistered disables the device within the original actor scope', async () => {
  const disabled: any[] = [];
  const updates: any[] = [];
  const receiptJob = { id: 7, token: sampleDevice.token, user_id: 'old-owner', ticket_id: 'receipt-7', sent_at: new Date(0).toISOString() };
  await dispatchMobilePushes(dispatchDeps({
    listReceiptJobs: async () => [receiptJob],
    fetchReceipts: async () => ({ 'receipt-7': { status: 'error', details: { error: 'DeviceNotRegistered' } } }),
    claimJobs: async () => [],
    disableDevice: async (userId, token, sentAt) => { disabled.push({ userId, token, sentAt }); },
    updateJob: async (id, patch) => { updates.push({ id, patch }); },
  }), Date.now());
  assert.deepEqual(disabled, [{ userId: 'old-owner', token: sampleDevice.token, sentAt: receiptJob.sent_at }]);
  assert.deepEqual(updates, [{ id: 7, patch: { status: 'failed', last_error: 'DeviceNotRegistered' } }]);
});

test('dispatch cron route rejects invalid bearer without initializing dependencies', async () => {
  let created = 0;
  const handler = createPushDispatchGetHandler(() => 'cron-secret', () => { created++; throw new Error('not expected'); });
  const response = await handler(new Request('https://local/api/mobile/push/dispatch', { headers: { authorization: 'Bearer wrong' } }));
  assert.equal(response.status, 401);
  assert.equal(created, 0);
});
