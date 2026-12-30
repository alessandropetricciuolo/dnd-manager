import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPreferences, defaultPreferences, parseStoredPreferences, serverPreferences,
} from '../push-preferences';

const read = (value: object) => parseStoredPreferences(JSON.stringify(value)).preferences;

describe('push preferences', () => {
  it('turns needs on for a fresh install', () => {
    assert.deepEqual(defaultPreferences, { whispers: true, sessions: true, needs: true });
  });

  it('ignores a legacy needs:false written without the user choosing it', () => {
    assert.equal(read({ whispers: true, sessions: true, needs: false, enabled: true }).needs, true);
    assert.equal(read({ whispers: true, sessions: true, enabled: false }).needs, true);
  });

  it('keeps an explicit off after re-read and after a later unrelated update', () => {
    const off = applyPreferences(defaultPreferences, { needs: false });
    const reread = read({ ...off, enabled: true });
    assert.equal(reread.needs, false);
    const later = applyPreferences(reread, { whispers: false });
    assert.equal(read({ ...later, enabled: false }).needs, false);
  });

  it('keeps an explicit on', () => {
    const on = applyPreferences(applyPreferences(defaultPreferences, { needs: false }), { needs: true });
    assert.equal(on.needsChosen, true);
    assert.equal(read({ ...on, enabled: true }).needs, true);
  });

  it('does not mark needs as chosen when another category changes', () => {
    assert.equal(applyPreferences(defaultPreferences, { sessions: false }).needsChosen, undefined);
  });

  it('sends only the three categories to the server', () => {
    const chosen = applyPreferences(defaultPreferences, { needs: false });
    const stored = { ...chosen, enabled: true };
    assert.deepEqual(serverPreferences(stored), { whispers: true, sessions: true, needs: false });
  });

  it('keeps whispers and sessions on unless stored as false', () => {
    assert.deepEqual(read({}), { whispers: true, sessions: true, needs: true });
    const prefs = read({ whispers: false, sessions: false });
    assert.equal(prefs.whispers, false);
    assert.equal(prefs.sessions, false);
  });

  it('reports whether notifications were enabled', () => {
    assert.equal(parseStoredPreferences('{"enabled":true}').enabled, true);
    assert.equal(parseStoredPreferences('{}').enabled, false);
  });
});
