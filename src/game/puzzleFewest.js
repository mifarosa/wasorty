import { fewestMovesOf } from './customPuzzle.js';
import { FEWEST_MOVES } from './fewestTable.js';
import {
  createDailyPuzzle,
  createLevelPuzzle,
  createPracticePuzzle,
  levelSettings
} from './levels.js';
import { fewestMoves, solveShortest } from './shortest.js';
import { solve } from './solver.js';

/**
 * The search a practice puzzle gets: a small part of the usual. It is worked out while the player
 * plays, on the phone itself, and a slow phone would stutter for seconds on a big board; it only
 * sets the stars of a puzzle that counts for nothing.
 */
const PRACTICE_NODES = 8_000;
/** From this many colors a practice board gets only the hurried search, with this many steps. */
const PRACTICE_BIG_COLORS = 11;
const PRACTICE_BIG_NODES = 2_000;

/**
 * The fewest moves of a puzzle named by its level number, its date, or a custom puzzle's
 * plain data: what the worker answers, and the page works out itself when it has no worker.
 *
 * The ready-made levels (every level of the game) look theirs up in a table worked out beforehand, so every
 * player sees the same number at once. The daily puzzle and custom puzzles
 * are searched for here: first for the shortest solution, and when that is too big, the
 * best of a few tries with fixed seeds, so the same puzzle gives the same number everywhere.
 * A practice puzzle (more of a solved section, see createPracticePuzzle) is searched for too, with
 * a small budget.
 * @param {{ level: number } | { day: string } | { custom: import('./customPuzzle.js').CustomPuzzle }
 *   | { practice: { level: number, seed: number } }} puzzle
 * @returns {{ moves: number, proven: boolean } | null}
 */
export function fewestMovesOfPuzzle(puzzle) {
  if (puzzle.custom) return fewestMovesOf(puzzle.custom);
  if (puzzle.practice) {
    const { level, seed } = puzzle.practice;
    const { tubes, board } = createPracticePuzzle(level, seed);
    if (levelSettings(level).colorCount < PRACTICE_BIG_COLORS) {
      const shortest = solveShortest(tubes, { board, maxNodes: PRACTICE_NODES });
      if (shortest) return { moves: shortest.length, proven: true };
    }
    // A big board: a short search that hurries toward the goal, then any solution.
    const hurried = solveShortest(tubes, { board, maxNodes: PRACTICE_BIG_NODES, weight: 4 });
    if (hurried) return { moves: hurried.length, proven: false };
    const any = solve(tubes, { board, maxNodes: PRACTICE_NODES });
    return any ? { moves: any.length, proven: false } : null;
  }
  const baked = puzzle.level !== undefined ? FEWEST_MOVES[puzzle.level - 1] : undefined;
  if (baked !== undefined) return { moves: baked, proven: true };
  const { tubes, board } =
    puzzle.level !== undefined ? createLevelPuzzle(puzzle.level) : createDailyPuzzle(puzzle.day);
  return fewestMoves(tubes, { board });
}

/**
 * A shortest solution of a numbered level, as the moves to play. The ready-made levels are
 * rated against their shortest solution, so playing this one earns every star; a level too big
 * to search for it gets the shortest the hurried searches find.
 * @param {{ level: number }} puzzle
 * @returns {Array<[number, number]> | null} null when nothing found a solution
 */
export function solutionOfPuzzle({ level }) {
  const { tubes, board } = createLevelPuzzle(level);
  for (const weight of [1, 1.5, 2.5, 4]) {
    const found = solveShortest(tubes, { board, maxNodes: 250_000, weight });
    if (found) return found;
  }
  return null;
}
