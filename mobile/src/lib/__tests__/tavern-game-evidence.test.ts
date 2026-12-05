import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHygieneGame } from '../care-mini-games';
import { bankCurrentTurn, createLocandiereMatch, rollCurrentTurn, type LocandiereMove } from '../locandiere-dice';
import { evaluateTavernGameEvidence, readTavernGameEvidence, type TavernGameEvidence } from '../tavern-game-evidence';

test('Taverna recomputes minigame quality from complete evidence', () => {
  const recipe = ['broth', 'herbs', 'roots'] as const;
  const cauldron: TavernGameEvidence = { kind: 'cauldron', recipe: [...recipe], picks: [...recipe], timing: 0.5 };
  assert.equal(evaluateTavernGameEvidence('hunger', cauldron), true);
  assert.equal(evaluateTavernGameEvidence('hunger', { ...cauldron, picks: ['roots', ...recipe] }), false);
  assert.equal(evaluateTavernGameEvidence('hunger', { ...cauldron, picks: ['broth'] }), null);
  assert.equal(evaluateTavernGameEvidence('energy', cauldron), null);

  assert.equal(evaluateTavernGameEvidence('energy', { kind: 'hearth', levels: [0.6, 0.65, 0.72] }), true);
  assert.equal(evaluateTavernGameEvidence('energy', { kind: 'hearth', levels: [0.6, 0.65, 0.9] }), false);
  assert.equal(readTavernGameEvidence({ kind: 'hearth', levels: [0.6, 0.65, NaN] }), null);

  const hits = createHygieneGame().stains.map(({ id, maxHits }) => ({ stainId: id, count: maxHits }));
  assert.equal(evaluateTavernGameEvidence('hygiene', { kind: 'hygiene', hits }), true);
  assert.equal(evaluateTavernGameEvidence('hygiene', { kind: 'hygiene', hits: hits.slice(0, -1) }), false);
  assert.equal(evaluateTavernGameEvidence('hygiene', { kind: 'hygiene', hits: [hits[0], hits[0]] }), null);
});

test('Taverna replays a full dice match and rejects illegal or partial turns', () => {
  const round: LocandiereMove[] = [[6, 6], 'bank', [1, 1]];
  const moves = [...round, ...round, ...round];
  assert.equal(evaluateTavernGameEvidence('happiness', { kind: 'dice', moves }), true);
  assert.equal(evaluateTavernGameEvidence('happiness', { kind: 'dice', moves: moves.slice(0, -1) }), null);
  assert.equal(evaluateTavernGameEvidence('happiness', { kind: 'dice', moves: [[6, 6], 'bank', 'bank'] }), null);
  assert.equal(readTavernGameEvidence({ kind: 'dice', moves: [[7, 1]] }), null);
});

test('the innkeeper can pass with zero points after the final allowed roll', () => {
  let match = rollCurrentTurn(createLocandiereMatch(1), () => 0);
  for (let turnRoll = 0; turnRoll < 4; turnRoll += 1) {
    let die = 0;
    match = rollCurrentTurn(match, () => die++ === 0 ? 0 : 0.3);
  }
  assert.equal(match.activeActor, 'innkeeper');
  assert.equal(match.turnPoints, 0);
  assert.equal(bankCurrentTurn(match).activeActor, 'player');
});
