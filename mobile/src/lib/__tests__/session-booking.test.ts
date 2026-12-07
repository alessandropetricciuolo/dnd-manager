import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlayerSeeCompletedSession,
  countConfirmedSignups,
  enrichPlayerSession,
  formatSessionRomeDateAndTime,
  normalizeSessionPartyBadge,
  resolveSessionDisplayTitle,
  resolveSessionLocation,
  resolveSignupTargetStatus,
  validateSessionFeedbackPayload,
} from '../session-booking';

test('resolves confirmed when below capacity and waitlist when full', () => {
  const oneConfirmed = [{ status: 'confirmed' as const }, { status: 'cancelled' as const }];
  assert.equal(countConfirmedSignups(oneConfirmed), 1);
  assert.equal(resolveSignupTargetStatus(oneConfirmed, 2), 'confirmed');

  const twoConfirmed = [{ status: 'confirmed' as const }, { status: 'approved' as const }];
  assert.equal(countConfirmedSignups(twoConfirmed), 2);
  assert.equal(resolveSignupTargetStatus(twoConfirmed, 2), 'waitlist');
});

test('enrichPlayerSession distinguishes confirmed vs waitlist for current user', () => {
  const session = enrichPlayerSession(
    {
      id: 'sess-1',
      max_players: 2,
      session_signups: [
        { id: 's1', session_id: 'sess-1', player_id: 'p1', status: 'confirmed' },
        { id: 's2', session_id: 'sess-1', player_id: 'p2', status: 'approved' },
        { id: 's3', session_id: 'sess-1', player_id: 'me', status: 'waitlist' },
      ],
    },
    'me'
  );

  assert.equal(session.confirmedCount, 2);
  assert.equal(session.isFull, true);
  assert.equal(session.isConfirmed, false);
  assert.equal(session.isWaitlist, true);
});

test('canPlayerSeeCompletedSession mirrors Web Long party visibility rules', () => {
  const memberMap = { 'camp-long': 'party-alpha' };

  // Global completed session in joined Long campaign -> visible
  assert.equal(
    canPlayerSeeCompletedSession(
      {
        status: 'completed',
        campaign_id: 'camp-long',
        party_id: null,
        campaigns: { name: 'Eldaria', type: 'long' },
        isConfirmed: false,
        mySignup: null,
      },
      { isGmOrAdmin: false, memberPartyByCampaignId: memberMap }
    ),
    true
  );

  // Own party completed session -> visible
  assert.equal(
    canPlayerSeeCompletedSession(
      {
        status: 'completed',
        campaign_id: 'camp-long',
        party_id: 'party-alpha',
        campaigns: { name: 'Eldaria', type: 'long' },
        isConfirmed: false,
        mySignup: null,
      },
      { isGmOrAdmin: false, memberPartyByCampaignId: memberMap }
    ),
    true
  );

  // Other party completed session (not attended) -> hidden
  assert.equal(
    canPlayerSeeCompletedSession(
      {
        status: 'completed',
        campaign_id: 'camp-long',
        party_id: 'party-bravo',
        campaigns: { name: 'Eldaria', type: 'long' },
        isConfirmed: false,
        mySignup: null,
      },
      { isGmOrAdmin: false, memberPartyByCampaignId: memberMap }
    ),
    false
  );
});

test('normalizeSessionPartyBadge and validateSessionFeedbackPayload handle inputs safely', () => {
  const badge = normalizeSessionPartyBadge([{ name: 'Compagnia del Corvo', color: '#22c55e' }]);
  assert.deepEqual(badge, { name: 'Compagnia del Corvo', color: '#22c55e' });

  assert.equal(
    validateSessionFeedbackPayload({ sessionRating: 5, campaignRating: 4, comment: ' Ottima! ' }).valid,
    true
  );
  assert.equal(
    validateSessionFeedbackPayload({ sessionRating: 0, campaignRating: 4 }).valid,
    false
  );
});

test('formatSessionRomeDateAndTime converts UTC ISO into Europe/Rome date and time across CET and CEST', () => {
  assert.deepEqual(formatSessionRomeDateAndTime('2026-12-10T19:00:00.000Z'), {
    date: '2026-12-10',
    time: '20:00',
  });
  assert.deepEqual(formatSessionRomeDateAndTime('2026-07-10T18:00:00.000Z'), {
    date: '2026-07-10',
    time: '20:00',
  });
  assert.equal(formatSessionRomeDateAndTime('invalid'), null);
});

test('resolveSessionDisplayTitle and resolveSessionLocation fall back cleanly when title or location are null', () => {
  assert.equal(
    resolveSessionDisplayTitle({ title: null, campaigns: { name: 'Le cronache Di Eldaria' } }),
    'Le cronache Di Eldaria',
  );
  assert.equal(
    resolveSessionDisplayTitle({ title: '  ', campaigns: null }, 'Campagna FallBack'),
    'Campagna FallBack',
  );
  assert.equal(
    resolveSessionDisplayTitle({ title: 'Capitolo Speciale', campaigns: { name: 'Eldaria' } }),
    'Capitolo Speciale',
  );
  assert.equal(
    resolveSessionLocation({ location: null, notes: 'Taverna del Drago' }),
    'Taverna del Drago',
  );
  assert.equal(
    resolveSessionLocation({ location: 'Sala Est', notes: 'Note diverse' }),
    'Sala Est',
  );
  assert.equal(resolveSessionLocation({ location: '  ', notes: null }), null);
});
