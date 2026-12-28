import assert from 'node:assert/strict';
import test from 'node:test';
import { projectMobileCharacter } from '../character-projection';
import { isDaggerheartCharacter } from '../daggerheart';

test('riconosce un PG Daggerheart anche dopo la proiezione mobile', () => {
  const row = { name: 'PG', rules_snapshot: { system: 'daggerheart', schemaVersion: 1 } };
  assert.equal(isDaggerheartCharacter(row), true);
  assert.equal(isDaggerheartCharacter(projectMobileCharacter(row)), true);
});

test('i PG D&D e senza snapshot restano sulla scheda D&D', () => {
  for (const rules_snapshot of [{ max_hp: 10 }, null, undefined]) {
    assert.equal(isDaggerheartCharacter({ rules_snapshot }), false);
  }
  assert.equal(isDaggerheartCharacter(null), false);
});
