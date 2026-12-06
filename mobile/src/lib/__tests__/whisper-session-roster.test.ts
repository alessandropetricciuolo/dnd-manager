import assert from 'node:assert/strict';
import test from 'node:test';
import { getWhisperSessionRoster } from '../whisper-session-roster';

test('a tavolo si invia una volta per account ai soli iscritti ammessi', () => {
  const firstTable = [
    { player_id: 'approved', status: 'approved' },
    { player_id: 'confirmed', status: 'confirmed' },
    { player_id: 'attended', status: 'attended' },
    { player_id: 'approved', status: 'confirmed' },
    { player_id: 'pending', status: 'pending' },
    { player_id: 'waitlist', status: 'waitlist' },
    { player_id: 'cancelled', status: 'cancelled' },
    { player_id: 'rejected', status: 'rejected' },
    { player_id: 'absent', status: 'absent' },
  ];
  const secondTable = [{ player_id: 'other-table', status: 'confirmed' }];

  assert.deepEqual(getWhisperSessionRoster(firstTable).map((player) => player.player_id), [
    'approved', 'confirmed', 'attended',
  ]);
  assert.deepEqual(getWhisperSessionRoster(secondTable).map((player) => player.player_id), ['other-table']);
  assert.deepEqual(getWhisperSessionRoster([]), []);
});

test('una presenza registrata come assente esclude anche un iscritto confermato', () => {
  const signups = [
    { player_id: 'late-cancel', status: 'confirmed' },
    { player_id: 'late-cancel', status: 'absent' },
    { player_id: 'absent-in-draft', status: 'approved' },
    { player_id: 'absent-final', status: 'absent' },
    { player_id: 'present', status: 'confirmed' },
  ];

  assert.deepEqual(getWhisperSessionRoster(signups, {
    'absent-in-draft': 'absent',
    'absent-final': 'attended',
    'not-signed-up': 'attended',
  }), [{ player_id: 'present', status: 'confirmed' }]);
});
