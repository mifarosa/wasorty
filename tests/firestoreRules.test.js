import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG_COUNT, LEVEL_COUNT } from '../src/game/levels.js';

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

/** The highest `solved` the rules let a progress document of `collection` have. */
function solvedLimit(collection) {
  const block = rules.split(`match /${collection}/{uid}`)[1].split('match /')[0];
  return Number(/request\.resource\.data\.solved <= (\d+)/.exec(block)[1]);
}

// The rules are published by hand (see docs/firebase.md); this keeps them in step with the game.
describe('the rules of the database', () => {
  it('let the progress of the plan have every level solved', () => {
    expect(solvedLimit('progress2')).toBe(LEVEL_COUNT);
  });

  it('keep the progress of the first releases as it was, every puzzle of the catalog', () => {
    expect(solvedLimit('progress')).toBe(CATALOG_COUNT);
  });
});
