import { DEAL_TICKETS } from './dealTable.js';
import { generatePuzzle } from './generator.js';
import { createRandom, hashString } from './random.js';
import { TALL_TUBE_CAPACITY, TUBE_CAPACITY } from './rules.js';

/**
 * How a puzzle is dealt and played.
 * @typedef {object} PuzzleSettings
 * @property {number} colorCount
 * @property {number} emptyTubeCount empty full-size tubes
 * @property {number} halfTubeCount empty tubes that hold only HALF_TUBE_SIZE units
 * @property {number} oneWayTubeCount empty tubes that take liquid but never give it back
 * @property {number} crackedTubeCount empty tubes that can be poured into only a few times
 * @property {number} lockedTubeCount filled tubes locked until their key color is complete
 * @property {number} oilColorCount colors that are oil and float on top of the water
 * @property {number} capacity units of each color, and what a full-size tube holds
 * @property {boolean} hiddenColors whether only the top unit of each tube shows at first
 * @property {number | null} undoLimit moves the player may take back; null for no limit
 * @property {number} [dealNodes] the search steps allowed to prove a deal solvable; only boards of
 *   many colors have it (see BIG_BOARD_COLORS)
 */

/** From this many colors on a board is dealt with a search budget (see PuzzleSettings.dealNodes). */
const BIG_BOARD_COLORS = 11;
const BIG_BOARD_DEAL_NODES = 2000;

const PLAIN = Object.freeze({
  halfTubeCount: 0,
  oneWayTubeCount: 0,
  crackedTubeCount: 0,
  lockedTubeCount: 0,
  oilColorCount: 0,
  capacity: TUBE_CAPACITY,
  hiddenColors: false,
  undoLimit: null
});

export const DAILY_COLOR_COUNT = 7;
/** @type {Readonly<PuzzleSettings>} */
export const DAILY_SETTINGS = Object.freeze({
  ...PLAIN,
  colorCount: DAILY_COLOR_COUNT,
  emptyTubeCount: 2
});

/** @typedef {'limitedUndo' | 'oneWayTube' | 'tallTubes' | 'hiddenColors' | 'crackedTube'
 *   | 'lockedTube' | 'halfTube' | 'oil'} SpecialRule */

/** The board rules, in the order the stages bring them in. */
export const BOARD_RULES = Object.freeze([
  'oneWayTube',
  'tallTubes',
  'hiddenColors',
  'crackedTube',
  'lockedTube',
  'halfTube',
  'oil'
]);

/**
 * THE CATALOG. The puzzles of the game, by the number each had in the first releases of the
 * game (1 to CATALOG_COUNT): `level-<number>` seeds the deal and `rules-<number>` the rules,
 * so a puzzle stays the same wherever the order below puts it. The order the player meets them
 * in is LEVEL_PLAN, further down.
 *
 * The stages of the catalog. Each one after the first brings in one rule: it comes on its own
 * first, then mixed with rules of the stages before, in parts that get harder.
 *
 * A part lists its levels (`count`), the colors rising across it, rules every level of it
 * adds (`also`), a range of rules drawn for each level (`pick`), and a rule whose tube comes
 * twice (`twice`). Drawn rules are fixed by the level number, so every player gets the same.
 * A part may set its own undo limit (`undoLimit`, a number or null), which the long boards at
 * the end of a stage have: forty moves are not three undos' worth.
 *
 * Difficulty was set by how often random play still solves a board (see the README), and by
 * keeping every level quick to deal.
 */
export const STAGES = Object.freeze([
  {
    id: 'easy',
    rule: null,
    undoLimit: null,
    parts: [
      { count: 5, colors: [3, 3] },
      { count: 10, colors: [4, 5] }
    ]
  },
  {
    id: 'oneWay',
    rule: 'oneWayTube',
    undoLimit: 4,
    parts: [
      { count: 5, colors: [5, 6] },
      { count: 10, colors: [6, 8] },
      { count: 5, colors: [9, 10] },
      { count: 8, colors: [11, 12], undoLimit: 6 }
    ]
  },
  {
    id: 'tall',
    rule: 'tallTubes',
    undoLimit: 4,
    parts: [
      { count: 5, colors: [5, 6] },
      { count: 10, colors: [6, 7], also: ['oneWayTube'] },
      { count: 10, colors: [7, 8], also: ['oneWayTube'] },
      { count: 8, colors: [10, 11], also: ['oneWayTube'], undoLimit: 6 }
    ]
  },
  {
    id: 'hidden',
    rule: 'hiddenColors',
    undoLimit: 3,
    parts: [
      { count: 5, colors: [5, 6] },
      { count: 10, colors: [6, 7], pick: { from: ['tallTubes', 'oneWayTube'], count: [1, 1] } },
      { count: 15, colors: [6, 8], also: ['tallTubes', 'oneWayTube'] }
    ]
  },
  {
    id: 'cracked',
    rule: 'crackedTube',
    undoLimit: 3,
    parts: [
      { count: 5, colors: [6, 7] },
      { count: 15, colors: [6, 7], pick: { from: ['tallTubes', 'hiddenColors'], count: [1, 2] } },
      {
        count: 15,
        colors: [6, 8],
        pick: { from: ['oneWayTube', 'tallTubes', 'hiddenColors'], count: [2, 3] }
      },
      { count: 10, colors: [11, 12], undoLimit: 6 }
    ]
  },
  {
    id: 'locked',
    rule: 'lockedTube',
    undoLimit: 3,
    parts: [
      { count: 5, colors: [6, 7] },
      { count: 15, colors: [7, 7], pick: { from: ['crackedTube', 'oneWayTube'], count: [1, 1] } },
      { count: 20, colors: [7, 9], twice: 'lockedTube' },
      { count: 10, colors: [11, 12], undoLimit: 6 }
    ]
  },
  {
    id: 'half',
    rule: 'halfTube',
    undoLimit: 3,
    parts: [
      { count: 5, colors: [5, 6] },
      { count: 20, colors: [4, 5], also: ['tallTubes'] },
      {
        count: 20,
        colors: [6, 7],
        pick: { from: ['lockedTube', 'crackedTube', 'hiddenColors'], count: [2, 3] }
      },
      { count: 12, colors: [11, 13], undoLimit: 6 }
    ]
  },
  {
    id: 'oil',
    rule: 'oil',
    undoLimit: 3,
    parts: [
      { count: 5, colors: [4, 5] },
      { count: 20, colors: [4, 5], pick: { from: ['oneWayTube', 'halfTube'], count: [1, 1] } },
      {
        count: 25,
        colors: [4, 5],
        pick: {
          from: [
            'oneWayTube',
            'tallTubes',
            'hiddenColors',
            'crackedTube',
            'lockedTube',
            'halfTube'
          ],
          count: [2, 3]
        }
      },
      { count: 12, colors: [11, 12], undoLimit: 6 }
    ]
  }
]);

/** 40 puzzles, each with a few rules drawn from all of them. */
export const MASTER_STAGE = Object.freeze({
  id: 'master',
  count: 40,
  rule: null,
  undoLimit: 3,
  pick: { from: BOARD_RULES, count: [3, 4] },
  colors: [5, 7]
});

/**
 * 40 plain boards of twelve colors and more, the kind of board a phone has room for when the
 * tubes are drawn in four rows.
 */
export const GIANT_STAGE = Object.freeze({
  id: 'giant',
  count: 40,
  rule: null,
  undoLimit: 6,
  colors: [12, 16]
});

const stageLevelCount = (stage) => stage.parts.reduce((sum, part) => sum + part.count, 0);

/** Puzzles of the catalog in the stages; the master puzzles come after them, then the giant ones. */
const STAGE_LEVEL_COUNT = STAGES.reduce((sum, stage) => sum + stageLevelCount(stage), 0);

/** Every puzzle of the catalog. */
export const CATALOG_COUNT = STAGE_LEVEL_COUNT + MASTER_STAGE.count + GIANT_STAGE.count;

/** The number of the first puzzle of each stage in the catalog, by stage index. */
const STAGE_STARTS = Object.freeze(
  STAGES.map(
    (_, index) => 1 + STAGES.slice(0, index).reduce((sum, s) => sum + stageLevelCount(s), 0)
  )
);

export const MAX_COLOR_COUNT = Math.max(
  DAILY_COLOR_COUNT,
  ...STAGES.flatMap((stage) => stage.parts.map((part) => part.colors[1])),
  MASTER_STAGE.colors[1],
  GIANT_STAGE.colors[1]
);

/** Seeds to try for one puzzle. Almost every puzzle comes from the first one. */
const SEED_ATTEMPTS = 10;

function isMasterLevel(level) {
  return level > STAGE_LEVEL_COUNT && level <= STAGE_LEVEL_COUNT + MASTER_STAGE.count;
}

function isGiantLevel(level) {
  return level > STAGE_LEVEL_COUNT + MASTER_STAGE.count;
}

function stageIndexOfLevel(level) {
  let index = STAGE_STARTS.length - 1;
  while (STAGE_STARTS[index] > level) index--;
  return index;
}

/**
 * How a puzzle of the catalog is dealt and played, by its number there. Its undo limit is the
 * catalog's; the plan sets its own.
 * @param {number} level 1 to CATALOG_COUNT
 * @returns {Readonly<PuzzleSettings>}
 */
function catalogSettings(level) {
  // Drawn rules and colors come from a seed of their own, so they never change a deal.
  const random = createRandom(hashString(`rules-${level}`));
  if (isGiantLevel(level)) {
    // Plain boards, the colors rising from the first giant level to the last.
    const [from, to] = GIANT_STAGE.colors;
    const step = level - STAGE_LEVEL_COUNT - MASTER_STAGE.count - 1;
    const colorCount = from + Math.floor((step * (to - from + 1)) / GIANT_STAGE.count);
    return buildSettings({ colorCount, rules: [], undoLimit: GIANT_STAGE.undoLimit });
  }
  if (isMasterLevel(level)) {
    const rules = drawRules(random, MASTER_STAGE.pick);
    const [fewest, most] = MASTER_STAGE.colors;
    // More rules and oil leave room for fewer colors.
    const colorCount = Math.max(
      fewest,
      most - (rules.length - 3) - (rules.includes('oil') ? 1 : 0) - Math.floor(random() * 2)
    );
    return buildSettings({ colorCount, rules, undoLimit: MASTER_STAGE.undoLimit });
  }

  const stageIndex = stageIndexOfLevel(level);
  const stage = STAGES[stageIndex];
  let position = level - STAGE_STARTS[stageIndex];
  const part = stage.parts.find((candidate) => (position -= candidate.count) < 0);
  const step = position + part.count;
  const [from, to] = part.colors;
  const colorCount = from + Math.floor((step * (to - from + 1)) / part.count);
  const rules = [
    ...(stage.rule ? [stage.rule] : []),
    ...(part.also ?? []),
    ...(part.pick ? drawRules(random, part.pick) : [])
  ];
  return buildSettings({
    colorCount,
    rules,
    undoLimit: part.undoLimit === undefined ? stage.undoLimit : part.undoLimit,
    twice: part.twice
  });
}

/** Draws between `count[0]` and `count[1]` rules from `from`, in their stage order. */
function drawRules(random, { from, count: [fewest, most] }) {
  const count = fewest + Math.floor(random() * (most - fewest + 1));
  const pool = from.slice();
  const drawn = [];
  while (drawn.length < count && pool.length > 0) {
    drawn.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return BOARD_RULES.filter((rule) => drawn.includes(rule));
}

/**
 * Settings for a board with the given rules. A board has two spare tubes: plain empty ones,
 * or one-way, cracked and half tubes standing in for them; a further one-way, cracked or half
 * tube would make the board easier, not harder. A board with a lock or oil keeps one plain
 * empty tube: without it a locked board is often unsolvable, and an oily one takes the solver
 * seconds to deal.
 */
function buildSettings({ colorCount, rules, undoLimit, twice = null }) {
  const has = (rule) => rules.includes(rule);
  const times = (rule) => (has(rule) ? (rule === twice ? 2 : 1) : 0);
  const specials = times('oneWayTube') + times('crackedTube') + times('halfTube');
  return {
    colorCount,
    emptyTubeCount: Math.max(has('lockedTube') || has('oil') ? 1 : 0, 2 - specials),
    halfTubeCount: times('halfTube'),
    oneWayTubeCount: times('oneWayTube'),
    crackedTubeCount: times('crackedTube'),
    lockedTubeCount: times('lockedTube'),
    oilColorCount: has('oil') ? 1 : 0,
    capacity: has('tallTubes') ? TALL_TUBE_CAPACITY : TUBE_CAPACITY,
    hiddenColors: has('hiddenColors'),
    undoLimit,
    ...(colorCount >= BIG_BOARD_COLORS ? { dealNodes: BIG_BOARD_DEAL_NODES } : {})
  };
}

/**
 * The special rules in a puzzle's settings.
 * @param {PuzzleSettings} settings
 * @returns {SpecialRule[]}
 */
export function specialRules(settings) {
  const rules = [];
  if (settings.undoLimit !== null) rules.push('limitedUndo');
  if (settings.oneWayTubeCount > 0) rules.push('oneWayTube');
  if (settings.capacity > TUBE_CAPACITY) rules.push('tallTubes');
  if (settings.hiddenColors) rules.push('hiddenColors');
  if (settings.crackedTubeCount > 0) rules.push('crackedTube');
  if (settings.lockedTubeCount > 0) rules.push('lockedTube');
  if (settings.halfTubeCount > 0) rules.push('halfTube');
  if (settings.oilColorCount > 0) rules.push('oil');
  return rules;
}

/**
 * THE PLAN: the order the player meets the puzzles in. Rather than one stage after the other,
 * each getting hard on its own, every rule comes back three times, each time harder, so the game
 * goes up and down like the teeth of a saw instead of up a wall:
 *
 * - the start: plain boards (the easy stage);
 * - round 1: the first part of every stage, the rule on its own, with no undo limit; after each
 *   stage a few levels that mix its rule with the ones before (`MIXES`);
 * - round 2: the middle parts, 5 undos; round 3: the hard parts, 4 undos; each with its mixes;
 * - the master puzzles, from the quickest to the longest, in three sections;
 * - the big boards: the long boards at the end of every stage, and the giant plain ones.
 *
 * Every section, once solved, also offers more like it (see the practice of GameController).
 */
const ROUNDS = Object.freeze([
  { id: 'r1', part: 0, undoLimit: null, mixes: 3, extra: [1, 1], colors: [5, 6] },
  { id: 'r2', part: 1, undoLimit: 5, mixes: 4, extra: [1, 1], colors: [6, 7] },
  { id: 'r3', part: 2, undoLimit: 4, mixes: 4, extra: [1, 2], colors: [7, 8] }
]);
const MASTER_UNDO_LIMIT = 4;
const BIG_UNDO_LIMIT = 6;

/**
 * The master puzzles from the quickest to the longest (by their fewest moves), so that the three
 * master sections go from easy to hard.
 */
const MASTER_ORDER = Object.freeze([
  323, 335, 343, 332, 344, 324, 330, 355, 358, 328, 329, 346, 337, 352, 359, 322, 333, 336, 356,
  326, 331, 340, 350, 351, 334, 345, 348, 354, 325, 327, 347, 353, 339, 341, 349, 338, 342, 321,
  357, 360
]);
/** How many master puzzles each master section takes. */
const MASTER_SECTIONS = Object.freeze([
  ['masterEasy', 13],
  ['masterMid', 13],
  ['masterHard', 14]
]);
/** Every fourth giant puzzle, twelve colors up to sixteen: the big boards of the plain stage. */
const GIANT_PICK = 4;
/** The big boards of the hidden stage, which the catalog has none of. */
const BIG_HIDDEN = Object.freeze({ count: 8, colors: [9, 10] });

/** The catalog numbers of the puzzles in part `partIndex` of stage `stageIndex`. */
function catalogPart(stageIndex, partIndex) {
  const stage = STAGES[stageIndex];
  const first =
    STAGE_STARTS[stageIndex] +
    stage.parts.slice(0, partIndex).reduce((sum, part) => sum + part.count, 0);
  return Array.from({ length: stage.parts[partIndex]?.count ?? 0 }, (_, i) => first + i);
}

const fromCatalog = (id, feature, undoLimit) => ({
  key: `level-${id}`,
  catalog: id,
  feature,
  settings: Object.freeze({ ...catalogSettings(id), undoLimit })
});

/**
 * A level that mixes the rule of `stage` with one or two rules of the stages before it (with all
 * the others for the first stage), as easy as the round asks.
 */
function mixLevel(round, stage, index) {
  const random = createRandom(hashString(`mix-${round.id}-${stage.id}-${index}`));
  const before = BOARD_RULES.slice(0, BOARD_RULES.indexOf(stage.rule));
  const pool = before.length > 0 ? before : BOARD_RULES.filter((rule) => rule !== stage.rule);
  const extra = drawRules(random, { from: pool, count: round.extra });
  const rules = BOARD_RULES.filter((rule) => rule === stage.rule || extra.includes(rule));
  const [fewest, most] = round.colors;
  const heavy = rules.includes('oil') || rules.includes('lockedTube');
  const colorCount = Math.max(
    4,
    fewest + Math.floor(random() * (most - fewest + 1)) - (rules.length - 2) - (heavy ? 1 : 0)
  );
  return {
    key: `mix-${round.id}-${stage.id}-${index}`,
    catalog: null,
    feature: 'master',
    settings: Object.freeze(buildSettings({ colorCount, rules, undoLimit: round.undoLimit }))
  };
}

function bigHiddenLevel(index) {
  const [from, to] = BIG_HIDDEN.colors;
  const colorCount = from + Math.floor((index * (to - from + 1)) / BIG_HIDDEN.count);
  return {
    key: `big-hidden-${index}`,
    catalog: null,
    feature: 'hidden',
    settings: Object.freeze(
      buildSettings({ colorCount, rules: ['hiddenColors'], undoLimit: BIG_UNDO_LIMIT })
    )
  };
}

function buildPlan() {
  const sections = [];
  const add = (id, round, feature, undoLimit, levels) =>
    sections.push({ id, round, feature, undoLimit, levels });

  add(
    'start',
    'start',
    'easy',
    null,
    [...catalogPart(0, 0), ...catalogPart(0, 1)].map((id) => fromCatalog(id, 'easy', null))
  );

  for (const round of ROUNDS) {
    STAGES.forEach((stage, stageIndex) => {
      if (stageIndex === 0) return;
      const levels = catalogPart(stageIndex, round.part).map((id) =>
        fromCatalog(id, stage.id, round.undoLimit)
      );
      // The first stage of the first round has nothing before it to mix with.
      const mixes = round.part === 0 && stageIndex === 1 ? 0 : round.mixes;
      for (let i = 0; i < mixes; i++) levels.push(mixLevel(round, stage, i));
      add(`${round.id}-${stage.id}`, round.id, stage.id, round.undoLimit, levels);
    });
  }

  let taken = 0;
  for (const [id, count] of MASTER_SECTIONS) {
    const ids = MASTER_ORDER.slice(taken, taken + count);
    taken += count;
    add(
      id,
      'master',
      'master',
      MASTER_UNDO_LIMIT,
      ids.map((n) => fromCatalog(n, 'master', MASTER_UNDO_LIMIT))
    );
  }

  const giantFirst = STAGE_LEVEL_COUNT + MASTER_STAGE.count + 1;
  const giants = Array.from(
    { length: GIANT_STAGE.count / GIANT_PICK },
    (_, i) => giantFirst + i * GIANT_PICK
  );
  add(
    'big-giant',
    'big',
    'giant',
    BIG_UNDO_LIMIT,
    giants.map((id) => fromCatalog(id, 'giant', BIG_UNDO_LIMIT))
  );
  STAGES.forEach((stage, stageIndex) => {
    if (stageIndex === 0) return;
    const levels =
      stage.id === 'hidden'
        ? Array.from({ length: BIG_HIDDEN.count }, (_, i) => bigHiddenLevel(i))
        : catalogPart(stageIndex, 3).map((id) => fromCatalog(id, stage.id, BIG_UNDO_LIMIT));
    add(`big-${stage.id}`, 'big', stage.id, BIG_UNDO_LIMIT, levels);
  });
  return sections;
}

const PLAN_SECTIONS = buildPlan();

/** Every level of the game in order (index 0 is level 1). */
const LEVEL_PLAN = Object.freeze(PLAN_SECTIONS.flatMap((section) => section.levels));

/** Every level of the game. */
export const LEVEL_COUNT = LEVEL_PLAN.length;

/**
 * The sections of the game in order, as the level list shows them.
 * @typedef {{ id: string, round: string, feature: string, undoLimit: number | null,
 *   first: number, count: number, index: number }} Section
 * @type {ReadonlyArray<Readonly<Section>>}
 */
export const SECTIONS = Object.freeze(
  PLAN_SECTIONS.reduce((list, { id, round, feature, undoLimit, levels }, index) => {
    const first = list.length === 0 ? 1 : list.at(-1).first + list.at(-1).count;
    list.push(Object.freeze({ id, round, feature, undoLimit, first, count: levels.length, index }));
    return list;
  }, [])
);

const SECTION_OF_LEVEL = SECTIONS.flatMap((section) => Array(section.count).fill(section));

const POSITION_OF_CATALOG = new Map(
  LEVEL_PLAN.flatMap((entry, index) => (entry.catalog === null ? [] : [[entry.catalog, index + 1]]))
);

/** The section a level is in. @returns {Readonly<Section>} */
export function sectionOfLevel(level) {
  return SECTION_OF_LEVEL[level - 1];
}

/**
 * What a level's subtitle names it by: its stage, `master` for a level that mixes rules, or
 * `giant` for the plain big boards.
 */
export function levelFeature(level) {
  return LEVEL_PLAN[level - 1].feature;
}

/**
 * How a level is dealt and played.
 * @param {number} level 1 to LEVEL_COUNT
 * @returns {Readonly<PuzzleSettings>}
 */
export function levelSettings(level) {
  return LEVEL_PLAN[level - 1].settings;
}

/**
 * Where a puzzle of the catalog (its number in the first releases) is now, or null for the few
 * the plan left out. It carries the progress of a player over from the old order.
 * @returns {number | null}
 */
export function levelOfCatalog(id) {
  return POSITION_OF_CATALOG.get(id) ?? null;
}

/** What seeds the deal of a level: `level-<catalog number>`, or the key of a new level. */
export function levelKey(level) {
  return LEVEL_PLAN[level - 1].key;
}

/** The catalog number of a level, or null for the levels the catalog did not have. */
export function catalogOfLevel(level) {
  return LEVEL_PLAN[level - 1].catalog;
}

const BOARD_ORDER = Object.freeze(['limitedUndo', ...BOARD_RULES]);

const FIRST_USED = (() => {
  const seen = new Set();
  return LEVEL_PLAN.map(({ settings }, index) => {
    const news = specialRules(settings).filter((rule) => !seen.has(rule));
    for (const rule of news) seen.add(rule);
    // The undo limit is told again wherever a section changes it.
    const section = SECTION_OF_LEVEL[index];
    const before = SECTIONS[section.index - 1];
    const changes =
      section.first === index + 1 &&
      section.undoLimit !== null &&
      before !== undefined &&
      before.undoLimit !== section.undoLimit;
    if (changes && !news.includes('limitedUndo')) news.unshift('limitedUndo');
    return Object.freeze(BOARD_ORDER.filter((rule) => news.includes(rule)));
  });
})();

/**
 * What a level is the first to bring, so the game can explain it there: every rule at the first
 * level that has it, and the undo limit again where a section changes it.
 * @returns {SpecialRule[]}
 */
export function rulesFirstUsedAt(level) {
  return [...(FIRST_USED[level - 1] ?? [])];
}

/**
 * The puzzle for a numbered level: its tubes and the board's rules. Seeds come from the puzzle's
 * key, so a level looks the same on every device and after every release.
 * @returns {{ tubes: number[][], board: import('./rules.js').Board }}
 */
export function createLevelPuzzle(level) {
  const { key, settings } = LEVEL_PLAN[level - 1];
  return dealPuzzle(key, settings, DEAL_TICKETS[level - 1] ?? null);
}

/**
 * Which deal of a level is the solvable one, found by searching (what `npm run bake` writes to
 * dealTable.js, so that a phone does not have to search when a level opens).
 * @param {number} level
 * @returns {[number, number]}
 */
export function findLevelDealTicket(level) {
  const { key, settings } = LEVEL_PLAN[level - 1];
  return findDealTicket(key, settings);
}

/**
 * A puzzle like a level, but new: the level's rules and colors, dealt from `seed`. It is what
 * the player gets for more of a section they have solved.
 * @returns {{ tubes: number[][], board: import('./rules.js').Board }}
 */
export function createPracticePuzzle(level, seed) {
  return dealPuzzle(`practice-${level}-${seed}`, levelSettings(level));
}

/**
 * The daily puzzle, shared by everyone on the same calendar date ("YYYY-MM-DD").
 * @returns {{ tubes: number[][], board: import('./rules.js').Board }}
 */
export function createDailyPuzzle(dateKey) {
  return dealPuzzle(`daily-${dateKey}`, dailySettings(dateKey));
}

/**
 * How the daily puzzle of a date is dealt and played: one or two board rules drawn from the
 * date, with a color less for each rule after the first, and for oil or a lock.
 * @param {string} dateKey "YYYY-MM-DD"
 * @returns {Readonly<PuzzleSettings>}
 */
export function dailySettings(dateKey) {
  // Rules come from a seed of their own, so they never change the deal of a date.
  const random = createRandom(hashString(`daily-rules-${dateKey}`));
  const rules = drawRules(random, { from: BOARD_RULES, count: [1, 2] });
  const heavy = rules.includes('oil') || rules.includes('lockedTube');
  const colorCount = Math.max(5, DAILY_COLOR_COUNT - (rules.length - 1) - (heavy ? 1 : 0));
  return buildSettings({ colorCount, rules, undoLimit: null });
}

/**
 * Deals from the seed of `key`, or, in the rare case that seed yields no solvable puzzle,
 * from the seeds of "key#1", "key#2" and so on.
 * @param {string} key
 * @param {PuzzleSettings} settings
 */
export function dealPuzzle(key, settings, ticket = null) {
  if (ticket) {
    // The solvable deal is known: no search, only the dealing.
    const [seedAttempt, known] = ticket;
    const seedKey = seedAttempt === 0 ? key : `${key}#${seedAttempt}`;
    const puzzle = generatePuzzle(hashString(seedKey), settings, { known });
    if (puzzle) return puzzle;
  }
  for (let attempt = 0; attempt < SEED_ATTEMPTS; attempt++) {
    const seedKey = attempt === 0 ? key : `${key}#${attempt}`;
    const puzzle = generatePuzzle(hashString(seedKey), settings);
    if (puzzle) return puzzle;
  }
  throw new Error(`Could not deal a solvable puzzle for ${key}`);
}

/**
 * Searches for the solvable deal of a puzzle and says which it is: the number of the seed
 * ("key", "key#1" …) and of the deal that seed gave. See `dealPuzzle`.
 * @param {string} key
 * @param {PuzzleSettings} settings
 * @returns {[number, number]}
 */
export function findDealTicket(key, settings) {
  for (let attempt = 0; attempt < SEED_ATTEMPTS; attempt++) {
    const seedKey = attempt === 0 ? key : `${key}#${attempt}`;
    const trace = {};
    if (generatePuzzle(hashString(seedKey), settings, { trace })) return [attempt, trace.attempt];
  }
  throw new Error(`Could not deal a solvable puzzle for ${key}`);
}
