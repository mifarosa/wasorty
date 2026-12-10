import { LEVEL_COUNT, levelOfCatalog, SECTIONS } from '../src/game/levels.js';
import { describe, expect, it } from 'vitest';
import { localDateKey } from '../src/app/calendar.js';
import { INITIAL_HINTS } from '../src/app/economy.js';
import {
  INITIAL_PROGRESS,
  lastOpenLevel,
  loadProgress,
  normalizeProgress,
  progressFromCatalog,
  saveProgress
} from '../src/app/progress.js';

function memoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value))
  };
}

describe('normalizeProgress', () => {
  it('keeps valid progress', () => {
    const progress = {
      mode: 'daily',
      solved: 7,
      current: 3,
      dailyDone: '2026-10-09',
      hints: 0,
      spareUndos: 4,
      records: {
        3: {
          best: 3,
          attempts: [
            { moves: 14, stars: 2 },
            { moves: 12, stars: 3 }
          ]
        }
      }
    };
    expect(normalizeProgress(progress)).toEqual(progress);
  });

  it('gives saves from before hints were counted the hints of a new player', () => {
    expect(normalizeProgress({ solved: 40, current: 41 })).toMatchObject({
      hints: INITIAL_HINTS,
      spareUndos: 0,
      records: {}
    });
  });

  it('trims a stock of spare undos saved before it had a limit', () => {
    expect(normalizeProgress({ spareUndos: 40 }).spareUndos).toBe(5);
  });

  it('drops records that make no sense', () => {
    const records = {
      0: { best: 3, attempts: [] },
      x: { best: 3, attempts: [] },
      2: {
        best: 9,
        attempts: [
          { moves: -1, stars: 2 },
          { moves: 20, stars: 2 }
        ]
      },
      5: { best: 0, attempts: [] },
      7: 'three stars',
      8: {
        best: 1,
        attempts: Array.from({ length: 8 }, (_, i) => ({ moves: 30 - i, stars: 1 }))
      }
    };
    expect(normalizeProgress({ records }).records).toEqual({
      2: { best: 2, attempts: [{ moves: 20, stars: 2 }] },
      8: { best: 1, attempts: [27, 26, 25, 24, 23].map((moves) => ({ moves, stars: 1 })) }
    });
  });

  it('keeps a solution that earned no star', () => {
    const records = { 3: { best: 0, attempts: [{ moves: 40, stars: 0 }] } };
    expect(normalizeProgress({ records }).records).toEqual(records);
  });

  it('replaces invalid fields with the initial values', () => {
    expect(normalizeProgress({ mode: 'race', solved: -2, current: 'x', dailyDone: 5 })).toEqual(
      INITIAL_PROGRESS
    );
    expect(normalizeProgress({ solved: 2.5 }).solved).toBe(0);
    expect(normalizeProgress(null)).toEqual(INITIAL_PROGRESS);
  });

  it('never lets the current level be a locked one', () => {
    expect(normalizeProgress({ solved: 4, current: 9 }).current).toBe(5);
    expect(normalizeProgress({ solved: 4, current: 0 }).current).toBe(1);
  });

  it('ends at the last level', () => {
    expect(normalizeProgress({ solved: 900, current: 901 })).toMatchObject({
      solved: LEVEL_COUNT,
      current: LEVEL_COUNT
    });
    expect(lastOpenLevel({ solved: LEVEL_COUNT })).toBe(LEVEL_COUNT);
  });

  it('reads saves from before the level list, which kept only the next level', () => {
    expect(normalizeProgress({ mode: 'level', level: 7, dailyDone: null })).toEqual({
      ...INITIAL_PROGRESS,
      mode: 'level',
      solved: 6,
      current: 7,
      dailyDone: null
    });
  });
});

describe('lastOpenLevel', () => {
  it('opens one level past the solved ones', () => {
    expect(lastOpenLevel({ solved: 0 })).toBe(1);
    expect(lastOpenLevel({ solved: 120 })).toBe(121);
  });
});

describe('loadProgress and saveProgress', () => {
  it('round-trips progress through storage', () => {
    const storage = memoryStorage();
    const progress = {
      ...INITIAL_PROGRESS,
      solved: 12,
      current: 4,
      dailyDone: '2026-10-08',
      hints: 5,
      records: { 4: { best: 2, attempts: [{ moves: 19, stars: 2 }] } }
    };
    saveProgress(progress, storage);
    expect(loadProgress(storage)).toEqual(progress);
  });

  it('never lowers the solved levels another tab has saved', () => {
    const storage = memoryStorage();
    saveProgress({ mode: 'level', solved: 90, current: 91, dailyDone: null }, storage);
    // A tab that was opened earlier still thinks 79 levels are solved.
    saveProgress({ mode: 'level', solved: 79, current: 12, dailyDone: '2026-10-12' }, storage);

    expect(loadProgress(storage)).toEqual({
      ...INITIAL_PROGRESS,
      mode: 'level',
      solved: 90,
      current: 12,
      dailyDone: '2026-10-12'
    });
  });

  it('starts fresh when nothing or something unreadable is stored', () => {
    const storage = memoryStorage();
    expect(loadProgress(storage)).toEqual(INITIAL_PROGRESS);

    storage.setItem('suloop:progress:v2', '{not json');
    expect(loadProgress(storage)).toEqual(INITIAL_PROGRESS);
  });

  it('keeps working when storage is unavailable or throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      }
    };
    expect(loadProgress(null)).toEqual(INITIAL_PROGRESS);
    expect(loadProgress(broken)).toEqual(INITIAL_PROGRESS);
    expect(() => saveProgress(INITIAL_PROGRESS, broken)).not.toThrow();
  });
});

describe('progress from the first releases', () => {
  it('is carried over once from where the first releases kept it, then saved anew', () => {
    const storage = memoryStorage();
    storage.setItem(
      'suloop:progress:v1',
      JSON.stringify({ mode: 'level', solved: 20, current: 21, hints: 7, records: {} })
    );
    const progress = loadProgress(storage);
    expect(progress).toMatchObject({ solved: 20, current: 21, hints: 7 });
    saveProgress({ ...progress, hints: 1 }, storage);
    expect(loadProgress(storage).hints).toBe(1);
    expect(JSON.parse(storage.getItem('suloop:progress:v1')).hints).toBe(7);
  });

  it('keeps the stars of every puzzle where the plan puts it now', () => {
    const progress = progressFromCatalog({
      solved: 330,
      current: 331,
      records: { 44: { best: 2, attempts: [] }, 321: { best: 3, attempts: [] } }
    });
    expect(progress.records[levelOfCatalog(44)].best).toBe(2);
    expect(progress.records[levelOfCatalog(321)].best).toBe(3);
    expect(Object.keys(progress.records)).toHaveLength(2);
  });

  it('takes the player as far as the puzzles they solved reach without a gap', () => {
    // The start and the one-way levels of round one were the first twenty of the catalog.
    expect(progressFromCatalog({ solved: 20, current: 21 })).toMatchObject({
      solved: 20,
      current: 21
    });
    // With catalog 44 to 50 solved too, round one reaches through the tall tubes (catalog 44 to
    // 48); the levels that mix them come after, and are left to play.
    const tall = SECTIONS.find((section) => section.id === 'r1-tall');
    expect(progressFromCatalog({ solved: 50, current: 51 }).solved).toBe(tall.first + 4);
    // A player who solved the whole catalog has every level up to the last puzzle they had.
    const all = progressFromCatalog({ solved: 400, current: 400 });
    expect(all.solved).toBe(LEVEL_COUNT);
    expect(progressFromCatalog({ solved: 0, current: 1 })).toMatchObject({ solved: 0, current: 1 });
  });
});

describe('localDateKey', () => {
  it('formats the local date with zero padding', () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
