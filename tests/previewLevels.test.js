import { describe, expect, it } from 'vitest';
import { LEVEL_COUNT, SECTIONS } from '../src/game/levels.js';
import { previewLevelsOf } from '../app/src/previewLevels.js';

describe('the levels opened for a look', () => {
  it('are the first and the last level of every section', () => {
    const levels = [...previewLevelsOf(true)].sort((a, b) => a - b);
    expect(levels).toHaveLength(SECTIONS.length * 2);
    expect(levels[0]).toBe(1);
    expect(levels.at(-1)).toBe(LEVEL_COUNT);
    for (const { first, count } of SECTIONS) {
      expect(levels).toContain(first);
      expect(levels).toContain(first + count - 1);
    }
  });

  it('are none when it is turned off', () => {
    expect(previewLevelsOf(false).size).toBe(0);
  });
});
