import { ATTEMPTS_KEPT, INITIAL_HINTS, MAX_SPARE_UNDOS } from './economy.js';
import { LEVEL_COUNT, catalogOfLevel, levelOfCatalog } from '../game/levels.js';
import { MAX_STARS } from '../game/stars.js';

/**
 * The player's progress, kept in the browser's localStorage.
 *
 * Levels unlock in order, so the solved levels are always 1 to `solved` and the next one
 * after them is the furthest the player can go.
 *
 * @typedef {object} Progress
 * @property {'level' | 'daily'} mode which puzzle is being played
 * @property {number} solved how many levels are solved
 * @property {number} current the level to play, at most one past the solved ones
 * @property {string | null} dailyDone date key of the last solved daily puzzle
 * @property {number} hints hints the player has left
 * @property {number} spareUndos undos the player has earned, for when a level's run out
 * @property {Record<number, LevelRecord>} records per level, how it went when it was solved
 */

/**
 * @typedef {object} LevelRecord
 * @property {number} best the most stars earned on the level
 * @property {Array<{ moves: number, stars: number }>} attempts the last few solutions, oldest
 *   first
 */

/**
 * Where progress is kept. Version 2 numbers the levels in the order of the plan (see levels.js);
 * version 1 numbered them as the catalog does, and is read once to carry a player over.
 */
const STORAGE_KEY = 'suloop:progress:v2';
const CATALOG_STORAGE_KEY = 'suloop:progress:v1';

/** @type {Readonly<Progress>} */
export const INITIAL_PROGRESS = Object.freeze({
  mode: 'level',
  solved: 0,
  current: 1,
  dailyDone: null,
  hints: INITIAL_HINTS,
  spareUndos: 0,
  records: Object.freeze({})
});

/** The highest level the player may open. */
export function lastOpenLevel({ solved }) {
  return Math.min(solved + 1, LEVEL_COUNT);
}

/**
 * Turns whatever was stored into valid progress; anything unexpected falls back to the
 * initial value, so an old or edited save can never break the game.
 * @returns {Progress}
 */
export function normalizeProgress(saved) {
  const data = saved && typeof saved === 'object' ? saved : {};
  // Saves from before the level list only kept `level`, the next level to play.
  const legacyLevel = Number.isInteger(data.level) && data.level > 0 ? data.level : null;

  const solvedValue = Number.isInteger(data.solved) ? data.solved : (legacyLevel ?? 1) - 1;
  const solved = Math.min(Math.max(solvedValue, 0), LEVEL_COUNT);
  const currentValue = Number.isInteger(data.current) ? data.current : (legacyLevel ?? 1);
  return {
    mode: data.mode === 'daily' ? 'daily' : 'level',
    solved,
    current: clamp(currentValue, 1, lastOpenLevel({ solved })),
    dailyDone: typeof data.dailyDone === 'string' ? data.dailyDone : null,
    // Saves from before hints were counted start with the hints of a new player.
    hints: isCount(data.hints) ? data.hints : INITIAL_HINTS,
    // Saves from before the stock had a limit keep what fits in it.
    spareUndos: isCount(data.spareUndos) ? Math.min(data.spareUndos, MAX_SPARE_UNDOS) : 0,
    records: normalizeRecords(data.records)
  };
}

/** Keeps the records of real levels, and of those only what makes sense. */
function normalizeRecords(saved) {
  if (!saved || typeof saved !== 'object') return {};

  const records = {};
  for (const [key, record] of Object.entries(saved)) {
    const level = Number(key);
    if (
      !Number.isInteger(level) ||
      level < 1 ||
      level > LEVEL_COUNT ||
      !record ||
      typeof record !== 'object'
    )
      continue;

    const attempts = Array.isArray(record.attempts)
      ? record.attempts
          .filter((attempt) => isCount(attempt?.moves) && isStars(attempt.stars))
          .map(({ moves, stars }) => ({ moves, stars }))
          .slice(-ATTEMPTS_KEPT)
      : [];
    const best = Math.max(isStars(record.best) ? record.best : 0, ...attempts.map((a) => a.stars));
    if (best > 0 || attempts.length > 0) records[level] = { best, attempts };
  }
  return records;
}

function isCount(value) {
  return Number.isInteger(value) && value >= 0;
}

function isStars(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_STARS;
}

/**
 * @param {Storage | null} [storage]
 * @returns {Progress}
 */
export function loadProgress(storage = browserStorage()) {
  try {
    const saved = storage?.getItem(STORAGE_KEY) ?? null;
    if (saved !== null) return normalizeProgress(JSON.parse(saved));
    const old = storage?.getItem(CATALOG_STORAGE_KEY) ?? null;
    return old === null ? { ...INITIAL_PROGRESS } : progressFromCatalog(JSON.parse(old));
  } catch {
    return { ...INITIAL_PROGRESS };
  }
}

/**
 * Carries progress over from the order of the catalog (the first releases) to the order of the
 * plan. Every puzzle keeps its stars and solutions where it is now. The player is as far as the
 * puzzles they solved reach without a gap: the new levels the plan put in between them count as
 * solved, and the first puzzle they had not solved yet is where they go on.
 * @returns {Progress}
 */
export function progressFromCatalog(saved) {
  const old = normalizeProgress(saved);
  const records = {};
  for (const [id, record] of Object.entries(old.records)) {
    const level = levelOfCatalog(Number(id));
    if (level !== null) records[level] = record;
  }
  let solved = 0;
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const id = catalogOfLevel(level);
    if (id === null) continue;
    if (id > old.solved) break;
    solved = level;
  }
  return normalizeProgress({
    ...old,
    solved,
    current: Math.min(solved + 1, LEVEL_COUNT),
    records
  });
}

/**
 * @param {Progress} progress
 * @param {Storage | null} [storage]
 */
export function saveProgress(progress, storage = browserStorage()) {
  // Another tab of the game may have solved more levels meanwhile; never write fewer.
  const next = normalizeProgress(progress);
  const solved = Math.max(next.solved, loadProgress(storage).solved);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ ...next, solved }));
  } catch {
    // Storage can be full or blocked (e.g. private browsing); progress then lasts for this visit only.
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/** Even reading `localStorage` throws when the browser blocks site data. */
function browserStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
