import { SECTIONS } from '../../src/game/levels.js';

/**
 * Opens the first (easy) and the last (hard) level of every section for a look, without solving
 * the levels before them, so a build can be tried on all kinds of boards. Playing one counts
 * for nothing: no stars and no progress (see `previewLevels` of GameController).
 *
 * It is off for the build that goes to the App Store, and can be set to true for a build that is
 * only tried out.
 */
export const PREVIEW_LEVELS = false;

/** @returns {Set<number>} the levels that can be opened for a look */
export function previewLevelsOf(enabled = PREVIEW_LEVELS) {
  if (!enabled) return new Set();
  return new Set(SECTIONS.flatMap(({ first, count }) => [first, first + count - 1]));
}
