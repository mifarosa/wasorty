import { describe, expect, it } from 'vitest';
import { generatePuzzle, tubeSizes } from '../src/game/generator.js';
import { FEWEST_MOVES } from '../src/game/fewestTable.js';
import {
  BOARD_RULES,
  CATALOG_COUNT,
  catalogOfLevel,
  createDailyPuzzle,
  createLevelPuzzle,
  createPracticePuzzle,
  dailySettings,
  dealPuzzle,
  levelFeature,
  levelOfCatalog,
  levelSettings,
  LEVEL_COUNT,
  MAX_COLOR_COUNT,
  rulesFirstUsedAt,
  SECTIONS,
  sectionOfLevel,
  specialRules,
  STAGES
} from '../src/game/levels.js';
import { createRandom, hashString } from '../src/game/random.js';
import { topRun, TUBE_CAPACITY } from '../src/game/rules.js';
import { solve } from '../src/game/solver.js';

// The first one-way level and the first master puzzle of the catalog, written out by hand so a
// change to the dealing shows up here. A puzzle keeps its deal wherever the plan puts it.
const PINNED_LEVEL_16 = [
  [0, 2, 3, 1],
  [1, 3, 4, 2],
  [3, 1, 0, 0],
  [1, 2, 3, 4],
  [2, 0, 4, 4],
  [],
  []
];
const PINNED_LEVEL_321 = [
  [2, 5, 1, 0, 6],
  [5, 2, 3, 2, 1],
  [3, 3, 6, 6, 0],
  [4, 4, 4, 6, 4],
  [1, 5, 3, 1, 4],
  [1, 0, 6, 5, 2],
  [2, 3, 0, 5, 0],
  [],
  []
];

function countUnits(tubes) {
  const counts = new Map();
  for (const color of tubes.flat()) counts.set(color, (counts.get(color) ?? 0) + 1);
  return counts;
}

describe('random', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('stays within [0, 1)', () => {
    const random = createRandom(7);
    for (let i = 0; i < 1000; i++) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('hashes text to a stable 32-bit seed', () => {
    expect(hashString('level-1')).toBe(2877856819);
  });
});

describe('the plan', () => {
  const rulesOf = (level) => specialRules(levelSettings(level)).filter((r) => r !== 'limitedUndo');
  const levelsOf = (section) => Array.from({ length: section.count }, (_, i) => section.first + i);
  const sectionsOf = (round) => SECTIONS.filter((section) => section.round === round);
  const stageRule = (id) => STAGES.find((stage) => stage.id === id).rule;

  it('goes from the start through three rounds of every stage, the mixed levels and the big boards', () => {
    expect(SECTIONS.map((section) => section.id)).toEqual([
      'start',
      ...['r1', 'r2', 'r3'].flatMap((round) =>
        ['oneWay', 'tall', 'hidden', 'cracked', 'locked', 'half', 'oil'].map(
          (id) => `${round}-${id}`
        )
      ),
      'masterEasy',
      'masterMid',
      'masterHard',
      'big-giant',
      ...['oneWay', 'tall', 'hidden', 'cracked', 'locked', 'half', 'oil'].map((id) => `big-${id}`)
    ]);
    expect(LEVEL_COUNT).toBe(452);
    // The sections follow each other without a gap.
    SECTIONS.forEach((section, index) => {
      expect(section.index).toBe(index);
      expect(section.first).toBe(
        index === 0 ? 1 : SECTIONS[index - 1].first + SECTIONS[index - 1].count
      );
      for (const level of levelsOf(section)) expect(sectionOfLevel(level)).toBe(section);
    });
    expect(SECTIONS.at(-1).first + SECTIONS.at(-1).count - 1).toBe(LEVEL_COUNT);
  });

  it('lets the undo limit tighten round by round, with none at the start and in the first round', () => {
    const limits = { start: null, r1: null, r2: 5, r3: 4, master: 4, big: 6 };
    for (const section of SECTIONS) {
      expect(section.undoLimit, section.id).toBe(limits[section.round]);
      for (const level of levelsOf(section)) {
        expect(levelSettings(level).undoLimit).toBe(section.undoLimit);
      }
    }
  });

  it('starts with plain boards of three colors, then four and five', () => {
    const start = SECTIONS[0];
    expect(start.count).toBe(15);
    expect([1, 5, 6, 10, 11, 15].map((level) => levelSettings(level).colorCount)).toEqual([
      3, 3, 4, 4, 5, 5
    ]);
    for (const level of levelsOf(start)) expect(rulesOf(level)).toEqual([]);
  });

  it('keeps the colors of a round within reach, harder each round, the big boards last', () => {
    const most = { start: 5, r1: 7, r2: 8, r3: 10, master: 7 };
    for (const section of SECTIONS) {
      for (const level of levelsOf(section)) {
        const colors = levelSettings(level).colorCount;
        if (section.round === 'big') expect(colors, `level ${level}`).toBeGreaterThanOrEqual(9);
        else expect(colors, `level ${level}`).toBeLessThanOrEqual(most[section.round]);
      }
    }
  });

  it('brings each rule in on its own, in round one, and every level of a stage has its rule', () => {
    for (const section of sectionsOf('r1')) {
      const rule = stageRule(section.feature);
      // The first five levels are the rule alone; then a few mix it with earlier ones.
      for (let level = section.first; level < section.first + 5; level++) {
        expect(rulesOf(level)).toEqual([rule]);
      }
    }
    for (const round of ['r1', 'r2', 'r3']) {
      for (const section of sectionsOf(round)) {
        for (const level of levelsOf(section))
          expect(rulesOf(level)).toContain(stageRule(section.feature));
      }
    }
  });

  it('ends the section of every stage with a few levels that mix its rule with earlier ones', () => {
    const mixes = { r1: 3, r2: 4, r3: 4 };
    for (const round of ['r1', 'r2', 'r3']) {
      for (const section of sectionsOf(round)) {
        const mixed = levelsOf(section).filter((level) => catalogOfLevel(level) === null);
        // The first stage of the first round has nothing before it to mix with.
        const count = round === 'r1' && section.feature === 'oneWay' ? 0 : mixes[round];
        expect(mixed, section.id).toHaveLength(count);
        // They come last in the section.
        expect(mixed).toEqual(levelsOf(section).slice(section.count - count));
        const rank = BOARD_RULES.indexOf(stageRule(section.feature));
        for (const level of mixed) {
          expect(levelFeature(level)).toBe('master');
          const rules = rulesOf(level);
          expect(rules).toContain(stageRule(section.feature));
          expect(rules.length).toBeGreaterThanOrEqual(2);
          if (rank > 0)
            for (const rule of rules) expect(BOARD_RULES.indexOf(rule)).toBeLessThanOrEqual(rank);
        }
      }
    }
  });

  it('puts the mixed puzzles from the quickest to the longest, three or four rules each', () => {
    const master = sectionsOf('master').flatMap(levelsOf);
    expect(master).toHaveLength(40);
    for (let i = 1; i < master.length; i++) {
      expect(FEWEST_MOVES[master[i] - 1]).toBeGreaterThanOrEqual(FEWEST_MOVES[master[i - 1] - 1]);
    }
    for (const level of master) {
      expect(rulesOf(level).length).toBeGreaterThanOrEqual(3);
      expect(rulesOf(level).length).toBeLessThanOrEqual(4);
    }
  });

  it('ends with the big boards of every stage, the plain giant ones first', () => {
    const big = sectionsOf('big');
    expect(big.map((section) => section.feature)).toEqual([
      'giant',
      'oneWay',
      'tall',
      'hidden',
      'cracked',
      'locked',
      'half',
      'oil'
    ]);
    const giant = levelsOf(big[0]);
    expect(giant).toHaveLength(10);
    for (const level of giant) expect(rulesOf(level)).toEqual([]);
    expect(levelSettings(giant[0]).colorCount).toBe(12);
    expect(levelSettings(giant.at(-1)).colorCount).toBe(16);
    for (const section of big.slice(1)) {
      for (const level of levelsOf(section))
        expect(rulesOf(level)).toContain(stageRule(section.feature));
    }
  });

  it('keeps every puzzle of the catalog once, but thirty of the giant ones', () => {
    const kept = new Set();
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const id = catalogOfLevel(level);
      if (id === null) continue;
      expect(kept.has(id)).toBe(false);
      kept.add(id);
      expect(levelOfCatalog(id)).toBe(level);
    }
    expect(CATALOG_COUNT).toBe(400);
    expect(kept.size).toBe(370);
    for (let id = 1; id <= 360; id++) expect(kept.has(id), `catalog ${id}`).toBe(true);
    expect(levelOfCatalog(362)).toBeNull();
  });

  it('keep two spare tubes, and one plain empty tube next to a lock or oil', () => {
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const s = levelSettings(level);
      const spare = s.emptyTubeCount + s.oneWayTubeCount + s.crackedTubeCount + s.halfTubeCount;
      expect(spare).toBeGreaterThanOrEqual(2);
      if (s.lockedTubeCount > 0 || s.oilColorCount > 0) {
        expect(s.emptyTubeCount).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('never need more colors than the maximum', () => {
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      expect(levelSettings(level).colorCount).toBeLessThanOrEqual(MAX_COLOR_COUNT);
    }
  });
});

describe('rulesFirstUsedAt', () => {
  const first = (id) => SECTIONS.find((section) => section.id === id).first;

  it('names every rule at the first level that has it, and the undo limit where it changes', () => {
    const told = {};
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      for (const rule of rulesFirstUsedAt(level)) (told[rule] ??= []).push(level);
    }
    expect(told).toEqual({
      oneWayTube: [16],
      tallTubes: [21],
      hiddenColors: [29],
      crackedTube: [37],
      lockedTube: [45],
      halfTube: [53],
      oil: [61],
      // Round two brings the limit in (5), round three tightens it (4), the big boards loosen it (6).
      limitedUndo: [first('r2-oneWay'), first('r3-oneWay'), first('big-giant')]
    });
  });
});

describe('practice', () => {
  it('deals a new puzzle like a level, the same for the same seed', () => {
    for (const section of SECTIONS) {
      const level = section.first + section.count - 1;
      const { tubes, board } = createPracticePuzzle(level, 7);
      expect(createPracticePuzzle(level, 7).tubes).toEqual(tubes);
      expect(createPracticePuzzle(level, 8).tubes).not.toEqual(tubes);
      expect(countUnits(tubes).size).toBe(levelSettings(level).colorCount);
      expect(solve(tubes, { board })).not.toBeNull();
    }
  });
});

describe('generatePuzzle', () => {
  it('deals the same puzzle for the same seed', () => {
    expect(generatePuzzle(123, { colorCount: 5 }).tubes).toEqual(
      generatePuzzle(123, { colorCount: 5 }).tubes
    );
  });

  it('deals full tubes of every color plus two empty ones', () => {
    const { tubes } = generatePuzzle(99, { colorCount: 6 });

    expect(tubes).toHaveLength(8);
    expect(tubes.slice(6)).toEqual([[], []]);
    expect([...countUnits(tubes).values()]).toEqual(Array(6).fill(TUBE_CAPACITY));
  });

  it('deals only solvable puzzles that do not start half sorted', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { tubes } = generatePuzzle(seed, { colorCount: 4 });
      expect(solve(tubes)).not.toBeNull();
      expect(tubes.every((tube) => topRun(tube).count < 3)).toBe(true);
    }
  });
});

describe('level and daily puzzles', () => {
  // Players share and compare levels, so a release must never change an existing level.
  it('keeps level layouts stable across releases', () => {
    expect(createLevelPuzzle(1).tubes).toEqual([[1, 0, 1, 2], [0, 2, 1, 2], [1, 0, 0, 2], [], []]);
    expect(createLevelPuzzle(16).tubes).toEqual(PINNED_LEVEL_16);
    expect(createLevelPuzzle(levelOfCatalog(321)).tubes).toEqual(PINNED_LEVEL_321);
  });

  it(
    'deals every level with its settings, and every level can be solved',
    { timeout: 120_000 },
    () => {
      // Every level of the game.
      for (let level = 1; level <= LEVEL_COUNT; level++) {
        const { tubes, board } = createLevelPuzzle(level);
        const settings = levelSettings(level);
        const { colorCount, emptyTubeCount, halfTubeCount, capacity } = settings;
        const emptyCount =
          emptyTubeCount + halfTubeCount + settings.oneWayTubeCount + settings.crackedTubeCount;
        expect(countUnits(tubes).size).toBe(colorCount);
        expect(new Set(countUnits(tubes).values())).toEqual(new Set([capacity]));
        expect(tubes.filter((tube) => tube.length === 0)).toHaveLength(emptyCount);
        expect(tubes.map((_, i) => board.sizeOf(i))).toEqual(tubeSizes(settings));
        expect(board.oneWay.size).toBe(settings.oneWayTubeCount);
        expect(board.cracked.size).toBe(settings.crackedTubeCount);
        expect(board.locks.size).toBe(settings.lockedTubeCount);
        expect(board.oilColors.size).toBe(settings.oilColorCount);
        expect(solve(tubes, { board })).not.toBeNull();
      }
    }
  );

  it("moves on to another seed when a key's own seed deals no solvable puzzle", () => {
    // Seven colors and one empty tube from the seed of "level-924" never make a solvable board.
    const settings = { ...levelSettings(1), colorCount: 7, emptyTubeCount: 1 };
    expect(generatePuzzle(hashString('level-924'), settings)).toBeNull();

    const { tubes } = dealPuzzle('level-924', settings);
    expect(tubes).toEqual(dealPuzzle('level-924', settings).tubes);
    expect(countUnits(tubes).size).toBe(7);
    expect(solve(tubes)).not.toBeNull();
  });

  it('keeps daily layouts stable across releases', () => {
    // The daily puzzle has dealt with rules since 2026-10-25; this one is a tall-tube day.
    expect(createDailyPuzzle('2026-10-09').tubes).toEqual([
      [2, 4, 0, 3, 2],
      [1, 4, 2, 5, 2],
      [0, 1, 3, 4, 3],
      [3, 0, 4, 5, 5],
      [5, 1, 0, 2, 3],
      [0, 5, 1, 1, 4],
      [],
      []
    ]);
  });

  it('deals every daily puzzle with one or two rules, the same on every device', () => {
    for (let day = 0; day < 400; day++) {
      const key = new Date(Date.UTC(2026, 9, 25 + day)).toISOString().slice(0, 10);
      const rules = specialRules(dailySettings(key)).filter((rule) => rule !== 'limitedUndo');
      expect(rules.length).toBeGreaterThanOrEqual(1);
      expect(rules.length).toBeLessThanOrEqual(2);
      expect(dailySettings(key).colorCount).toBeGreaterThanOrEqual(5);
      const { tubes } = createDailyPuzzle(key);
      expect(countUnits(tubes).size).toBe(dailySettings(key).colorCount);
      expect(createDailyPuzzle(key).tubes).toEqual(tubes);
    }
  });
});
