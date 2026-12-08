import {
  createDailyPuzzle,
  createLevelPuzzle,
  createPracticePuzzle,
  dailySettings,
  LEVEL_COUNT,
  levelFeature,
  levelSettings,
  rulesFirstUsedAt,
  SECTIONS,
  sectionOfLevel,
  specialRules,
  STAGES
} from '../game/levels.js';
import { boardOf, rulesOf } from '../game/customPuzzle.js';
import { GameSession } from '../game/session.js';
import { dailyScore } from '../game/dailyScore.js';
import { MAX_STARS, starLimits, starsFor } from '../game/stars.js';
import { localDateKey } from './calendar.js';
import { RULES_FROM_DAY } from './dailyResults.js';
import {
  AD_REWARD,
  MAX_SPARE_UNDOS,
  addHints,
  addSpareUndos,
  recordDailyWin,
  recordLevelWin,
  spendHint,
  spendSpareUndo
} from './economy.js';
import { lastOpenLevel } from './progress.js';
import { texts } from './texts.js';

/**
 * @typedef {{ moves: number, proven: boolean } | null} Fewest the fewest moves of a puzzle
 *   (see fewestMoves in shortest.js)
 */

/**
 * What the finish page shows.
 * @typedef {{ stars: number, maxStars: number, perfect: number, total: number,
 *   shareText: string }} FinishSummary
 */

/** After this many solutions in a row of one level without every star, the player may watch it. */
export const WATCH_AFTER_SOLVES = 3;

/** How hard each round of the plan reads in the level list, from 1 to 4 bars. */
const ROUND_DIFFICULTY = Object.freeze({ start: 1, r1: 1, r2: 2, r3: 3, master: 4, big: 4 });

/** The rule a feature of the plan is about (see levelFeature), or null for plain and mixed ones. */
const featureRule = (feature) => STAGES.find((stage) => stage.id === feature)?.rule ?? null;

/** The name of a section, as the level list and the titles show it. */
const sectionName = (section) => texts.sectionName(section.id, section.feature);

/** Hints every start of the daily puzzle comes with; they are apart from the saved hints. */
export const DAILY_HINTS = 2;
/** How long a tube stays lifted before the pour of a move being shown. */
const WATCH_LIFT_MS = 350;

/** Feedback that makes no sound and no vibration, for when none is given. */
const SILENT = Object.freeze({
  pick() {},
  putDown() {},
  reject() {},
  undo() {},
  hint() {},
  win() {}
});

/**
 * Runs the game: applies the player's actions to the session, plays the matching
 * animations, keeps the HUD and the level list up to date and saves progress.
 */
export class GameController {
  #scene;
  #hud;
  #menu;
  #rules;
  #feedback;
  #onDailySolved;
  #getDailySummary;
  #leaderboardOnline;
  #onEditPuzzle;
  #onFinished;
  #findFewestMoves;
  #findSolution;
  #progress;
  #saveProgress;
  #now;
  /** @type {GameSession} */
  #session;
  /** The numbered level on the board; null while the daily or a custom puzzle is played. */
  #level = null;
  /**
   * A custom puzzle on the board, made in the editor or opened from a shared link; it is not
   * saved, and leaves the progress as it is.
   * @type {{ puzzle: import('../game/customPuzzle.js').CustomPuzzle, fromEditor: boolean } | null}
   */
  #custom = null;
  /**
   * More of a section the player has solved, on the board: a new puzzle with the rules of one of
   * its levels, dealt from `seed`. It counts for nothing, like a custom puzzle.
   * @type {{ section: number, level: number, seed: number } | null}
   */
  #practice = null;
  /** Picks practice puzzles: a number from 0 up to 1. */
  #random;
  /** The calendar day of the daily puzzle being played. */
  #puzzleDay;
  /** When the puzzle on the board was put there, in ms: the daily puzzle's clock. */
  #startedAt = 0;
  /** @type {Promise<Fewest>} the fewest moves of the puzzle on the board, once worked out */
  #fewest;
  /** @type {Fewest | undefined} the same, as soon as it is known */
  #fewestKnown;
  /** The last hint and the position it was for: asking again there costs nothing. */
  #lastHint = null;

  /** Hints left in the daily puzzle at hand; the saved hints are not used there. */
  #dailyHints = DAILY_HINTS;
  /**
   * How many solutions in a row the level on the board has had without every star; it starts
   * over on another level.
   */
  #tries = { level: null, count: 0 };
  /**
   * The solution being shown, one move for each tap: the moves, how many are played and
   * whether one is playing. Null when the player plays themselves.
   * @type {{ moves: Array<[number, number]>, done: number, busy: boolean } | null}
   */
  #watch = null;
  /** Set while the win celebration plays; input waits until it is over. Pours do not block. */
  #animating = false;
  /** Whether the puzzle on the board got its extra tube (one to a puzzle). */
  #extraTube = false;
  /** A level opened for a look that is still locked (see previewLevels); never counts as solved. */
  #previewLevel = null;
  /** Levels beyond the ones the player has reached that can be played anyway, for trying. */
  #previewLevels;
  /** Pending extra frames after a puzzle was put on the board (see #showBoard). */
  #redrawTimers = [];

  /**
   * @param {object} deps
   * @param {import('../scene/tubeScene.js').TubeScene} deps.scene
   * @param {import('./hud.js').Hud} deps.hud
   * @param {import('./levelMenu.js').LevelMenu} deps.menu
   * @param {import('./rulesDialog.js').RulesDialog} deps.rules
   * @param {(puzzle: { level: number } | { day: string }) => Promise<Fewest>} deps.findFewestMoves
   * @param {(puzzle: { level: number }) => Promise<Array<[number, number]> | null>}
   *   [deps.findSolution] a shortest solution of a numbered level
   * @param {import('./feedback.js').Feedback} [deps.feedback] sounds and vibration
   * @param {(day: string, result: { moves: number, seconds: number, stars: number }) => void}
   *   [deps.onDailySolved] called with each solution of a daily puzzle, with its points, the hints
   *   taken and the moves played
   * @param {(today: Date) => { today: { moves: number, seconds: number, stars: number } | null,
   *   streak: number }} [deps.getDailySummary] the player's daily result and streak
   * @param {boolean} [deps.leaderboardOnline] whether daily scores are shared with others
   * @param {(summary: FinishSummary) => void} [deps.onFinished] shows the page for a player who
   *   has finished the last level
   * @param {(puzzle: import('../game/customPuzzle.js').CustomPuzzle) => void} [deps.onEditPuzzle]
   *   takes a custom puzzle back to the editor after a test play
   * @param {import('./progress.js').Progress} deps.progress
   * @param {(progress: import('./progress.js').Progress) => void} deps.saveProgress
   * @param {Set<number>} [deps.previewLevels] locked levels that can be opened for a look; a
   *   solution of one counts for nothing (no stars, no progress)
   * @param {() => Date} [deps.now]
   * @param {() => number} [deps.random] picks the puzzles of practice (Math.random)
   */
  constructor({
    scene,
    hud,
    menu,
    rules,
    findFewestMoves,
    findSolution = () => Promise.resolve(null),
    feedback = SILENT,
    onDailySolved = () => {},
    getDailySummary = () => ({ today: null, streak: 0 }),
    leaderboardOnline = false,
    onEditPuzzle = () => {},
    onFinished = () => {},
    progress,
    saveProgress,
    previewLevels = new Set(),
    now = () => new Date(),
    random = Math.random
  }) {
    this.#scene = scene;
    this.#hud = hud;
    this.#menu = menu;
    this.#rules = rules;
    this.#feedback = feedback;
    this.#onDailySolved = onDailySolved;
    this.#getDailySummary = getDailySummary;
    this.#leaderboardOnline = leaderboardOnline;
    this.#onEditPuzzle = onEditPuzzle;
    this.#onFinished = onFinished;
    this.#findFewestMoves = findFewestMoves;
    this.#findSolution = findSolution;
    this.#progress = { ...progress };
    this.#saveProgress = saveProgress;
    this.#previewLevels = previewLevels;
    this.#now = now;
    this.#random = random;
  }

  /** Starts the puzzle for the current mode: today's daily puzzle or the current level. */
  start() {
    this.#puzzleDay = this.#now();
    this.#startedAt = this.#puzzleDay.getTime();
    this.#level =
      this.#custom || this.#practice || this.#isDaily()
        ? null
        : (this.#previewLevel ?? this.#progress.current);
    this.#watch = null;
    this.#extraTube = false;
    this.#dailyHints = DAILY_HINTS;
    if (this.#tries.level !== this.#level) this.#tries = { level: this.#level, count: 0 };
    const { tubes, board } = this.#custom
      ? boardOf(this.#custom.puzzle)
      : this.#practice
        ? createPracticePuzzle(this.#practice.level, this.#practice.seed)
        : this.#isDaily()
          ? createDailyPuzzle(localDateKey(this.#puzzleDay))
          : createLevelPuzzle(this.#level);
    const settings = this.#settings();
    const { hiddenColors, undoLimit } = settings;

    this.#session = new GameSession(board, tubes, { hiddenColors, undoLimit });
    this.#lastHint = null;
    this.#watchFewestMoves();
    this.#showBoard();
    this.#hud.hideWin();
    this.#menu.hide();
    this.#rules.hide();
    this.#refreshHud();
    this.#introduceNewRules();
  }

  /**
   * Works out the fewest moves of the new puzzle in the background. A puzzle replaced
   * meanwhile drops its answer.
   */
  /**
   * Puts the board of the session on the scene, as it is now. The new board is drawn once; on a
   * phone that single frame did not always reach the screen before the player touched it, so two
   * more frames follow shortly after.
   */
  #showBoard() {
    const { board, tubes } = this.#session;
    this.#scene.showPuzzle(this.#session.visibleTubes, {
      sizes: tubes.map((_, index) => board.sizeOf(index)),
      oilColors: [...board.oilColors],
      kinds: tubes.map((_, index) => ({
        oneWay: board.oneWay.has(index),
        lockKey: board.locks.get(index) ?? null,
        fills: board.cracked.get(index) ?? null
      }))
    });
    this.#scene.redraw?.();
    for (const timer of this.#redrawTimers) clearTimeout(timer);
    this.#redrawTimers = [100, 350].map((delay) => setTimeout(() => this.#scene.redraw?.(), delay));
  }

  #watchFewestMoves() {
    const session = this.#session;
    const puzzle = this.#custom
      ? { custom: this.#custom.puzzle }
      : this.#practice
        ? { practice: { level: this.#practice.level, seed: this.#practice.seed } }
        : this.#isDaily()
          ? { day: localDateKey(this.#puzzleDay) }
          : { level: this.#level };
    this.#fewestKnown = undefined;
    this.#fewest = this.#findFewestMoves(puzzle);
    this.#fewest.then((fewest) => {
      if (this.#session !== session) return;
      this.#fewestKnown = fewest;
      // The rules dialog may be waiting for it to show the stars.
      if (this.#rules.isShowingInfo) this.showInfo();
    });
  }

  /**
   * On a level that brings in new rules, shows them before the player starts; only until the
   * level is solved, so a replay goes straight to the board. The very first level explains
   * the game.
   */
  #introduceNewRules() {
    if (this.#level === null || this.#level <= this.#progress.solved) return;

    const newRules = this.#level === 1 ? ['basics'] : rulesFirstUsedAt(this.#level);
    if (newRules.length === 0) return;
    this.#rules.show({
      title: texts.newRulesTitle(newRules.length),
      rules: newRules.map((rule) => this.#describeRule(rule)),
      action: texts.gotIt
    });
  }

  /** Shows every rule of the puzzle on the board, the stars it can earn and how it went. */
  showInfo() {
    if (this.#animating) return;

    this.#putSelectionDown();
    const settings = this.#settings();
    const fewest = this.#fewestKnown;
    const attempts =
      this.#level === null ? null : (this.#progress.records[this.#level]?.attempts ?? []);
    const rules = this.#custom ? rulesOf(this.#custom.puzzle) : specialRules(settings);
    this.#rules.show({
      title: this.#title(),
      info: true,
      rules: ['basics', ...rules].map((rule) => this.#describeRule(rule)),
      stars: fewest ? this.#starRules(fewest.moves) : null,
      starsPending: texts.fewestPending,
      supplies: [
        texts.undoSupply(settings.undoLimit, this.#session.undosLeft),
        ...(settings.undoLimit === null
          ? []
          : [texts.spareUndoSupply(this.#progress.spareUndos, MAX_SPARE_UNDOS)]),
        texts.hintSupply(this.#progress.hints)
      ],
      attempts: attempts && attempts.slice().reverse(),
      action: texts.close
    });
  }

  closeRules() {
    this.#rules.hide();
  }

  /**
   * Draws the texts again, e.g. after the language was changed: every text is read when it is
   * drawn, so only what is on the screen already needs to be made again.
   */
  refreshTexts() {
    this.#refreshHud();
  }

  /** What each star takes. The daily puzzle always keeps one star (its results are shared). */
  #starRules(fewest) {
    const limits = starLimits(fewest);
    const daily = this.#isDaily();
    return (daily ? [3, 2, 1] : [3, 2, 1, 0]).map((stars) => ({
      stars,
      text: daily && stars === 1 ? texts.starRuleMore(limits.two) : texts.starRule(stars, limits)
    }));
  }

  #describeRule(rule) {
    return { id: rule, name: texts.ruleName(rule), text: texts.ruleText(rule, this.#settings()) };
  }

  /** @param {number} index */
  async tapTube(index) {
    if (this.#animating) return;
    if (this.#watch) {
      await this.#showNextMove();
      return;
    }
    await this.#handleTap(index);
  }

  async #handleTap(index) {
    const result = this.#session.tap(index);
    switch (result.type) {
      case 'selected':
        this.#scene.setLifted(result.tube, true);
        this.#feedback.pick();
        break;
      case 'deselected':
        this.#scene.setLifted(result.tube, false);
        this.#feedback.putDown();
        break;
      case 'rejected':
        this.#scene.shake(result.tube);
        this.#feedback.reject();
        break;
      case 'blocked':
        this.#scene.setLifted(result.from, false);
        this.#scene.shake(result.to);
        this.#feedback.reject();
        break;
      case 'poured':
        await this.#playPour(result);
        break;
    }
  }

  /**
   * Takes the last move back: the pour plays in reverse, after the cap comes off a tube the
   * move completed. Once the level's undos are used up, the player's spare undos pay.
   */
  undo() {
    const session = this.#session;
    if (this.#animating) return;
    if (!this.#canUndo()) {
      if (this.#undoOffer()) this.#hud.offerAd?.('undo');
      return;
    }
    if (this.#watch) {
      this.#hud.showToast(texts.watchNoUndo);
      return;
    }

    const spare = !session.canUndo;
    this.#putSelectionDown();
    const move = session.undo({ spare });
    if (!move) return;
    if (spare) {
      this.#setProgress(spendSpareUndo(this.#progress));
      this.#hud.showToast(texts.spareUndoUsed(this.#progress.spareUndos));
    }
    this.#feedback.undo();
    this.#refreshHud();

    if (move.onTop) {
      // Caps come off and locks freeze again first; the liquid then flows back.
      this.#scene.showTubeStates(this.#tubeStates());
      this.#scene.pour(move.to, move.from, move.amount, session.visibleTubes);
    } else {
      // Water that sank under oil cannot be seen leaving; the board changes at once.
      this.#scene.showContents(session.visibleTubes);
      this.#scene.showTubeStates(this.#tubeStates());
    }
  }

  restart() {
    if (this.#animating || this.#session.solved) return;
    if (this.#watch) {
      // Leaving the demonstration: the level starts over for the player.
      this.start();
      return;
    }

    this.#session.restart();
    this.#scene.showContents(this.#session.visibleTubes);
    this.#scene.showTubeStates(this.#tubeStates(), { instant: true });
    this.#refreshHud();
  }

  /**
   * Points out the next move of the shortest solution from here. A hint costs one of the
   * player's hints and counts as a move; asking again in the same position shows the same
   * move for free, and a dead end costs nothing.
   */
  showHint() {
    const session = this.#session;
    if (this.#animating || session.solved) return;
    if (this.#watch) {
      this.#hud.showToast(texts.watchNoHint);
      return;
    }

    this.#putSelectionDown();
    let move = this.#lastHint?.position === session.position ? this.#lastHint.move : null;
    // Hints on a puzzle the player made themselves cost nothing.
    const free = this.#custom?.fromEditor === true;
    if (!move) {
      const daily = this.#isDaily() && !free;
      const left = daily ? this.#dailyHints : this.#progress.hints;
      if (!free && left === 0) {
        // An app can offer an ad for more hints; the website just says there are none.
        if (this.#hud.offerAd?.('hint') !== true) {
          this.#hud.showToast(texts.noHints, { long: true });
        }
        return;
      }
      move = session.hint();
      if (!move) {
        const outOfUndos = !this.#canUndo();
        this.#hud.showToast(outOfUndos ? texts.hintDeadEndNoUndo : texts.hintDeadEnd);
        return;
      }
      if (daily) this.#dailyHints--;
      else if (!free) this.#setProgress(spendHint(this.#progress));
      session.countHint();
      this.#lastHint = { position: session.position, move };
      this.#refreshHud();
    }
    const [from, to] = move;
    this.#scene.highlight([from, to]);
    this.#feedback.hint();
    this.#hud.showToast(texts.hintMove(from, to));
  }

  /** Opens the level list over the board; from a puzzle under test, goes back to the editor. */
  showLevels() {
    if (this.#animating) return;
    if (this.#custom?.fromEditor) {
      this.leaveCustom();
      return;
    }

    this.#putSelectionDown();
    this.#menu.show(this.#levelMenuModel());
  }

  closeLevels() {
    this.#menu.hide();
  }

  /** The player's progress as it is now. */
  progress() {
    return this.#progress;
  }

  /**
   * Takes over progress that came from the player's account. When it moves the player to
   * another level the board starts over there; otherwise only the numbers on screen change.
   * @param {import('./progress.js').Progress} progress
   */
  applyProgress(progress) {
    if (this.#animating) {
      setTimeout(() => this.applyProgress(progress), 1000);
      return;
    }

    const moveOn =
      progress.current !== this.#progress.current || progress.mode !== this.#progress.mode;
    this.#setProgress(progress);
    if (moveOn) {
      this.#custom = null;
      this.#practice = null;
      this.#previewLevel = null;
      this.start();
      this.#hud.showToast(texts.cloudProgressLoaded(progress.solved));
    } else {
      this.#refreshHud();
    }
  }

  /** Plays a level picked from the list; levels that are still locked are ignored. */
  playLevel(level) {
    if (this.#animating || level < 1) return;

    this.#custom = null;
    this.#practice = null;
    if (level <= lastOpenLevel(this.#progress)) {
      this.#previewLevel = null;
      this.#updateProgress({ mode: 'level', current: level });
    } else if (this.#previewLevels.has(level)) {
      // Opened for a look: where the player really is stays as it is.
      this.#previewLevel = level;
      this.#updateProgress({ mode: 'level' });
    } else {
      return;
    }
    this.start();
  }

  playDaily() {
    if (this.#animating) return;

    this.#custom = null;
    this.#practice = null;
    this.#previewLevel = null;
    this.#updateProgress({ mode: 'daily' });
    this.start();
  }

  /**
   * More of a section the player has solved: a new puzzle with the rules of one of its levels,
   * picked at random. It counts for nothing (no stars kept, no progress) and can go on as long
   * as the player likes. Sections not solved yet are ignored.
   * @param {number} index the section, as SECTIONS numbers them
   */
  playPractice(index) {
    const section = SECTIONS[index];
    if (this.#animating || !section) return;
    if (section.first + section.count - 1 > this.#progress.solved) return;

    this.#custom = null;
    this.#previewLevel = null;
    this.#practice = {
      section: index,
      level: section.first + Math.floor(this.#random() * section.count),
      seed: Math.floor(this.#random() * 2 ** 31)
    };
    this.start();
  }

  /**
   * Closes the win dialog: on to the next level, back to the levels after the daily or a
   * shared puzzle, back to the editor after testing a custom one, or on to one more of the
   * section in practice.
   */
  continueAfterWin() {
    if (this.#practice) {
      this.playPractice(this.#practice.section);
      return;
    }
    const finished =
      this.#level === LEVEL_COUNT && !this.#custom && !this.#isDaily() && !this.#isPreview();
    this.#leaveWin();
    if (finished) this.showFinish();
  }

  #leaveWin() {
    const custom = this.#custom;
    const preview = this.#previewLevel !== null;
    this.#custom = null;
    this.#previewLevel = null;
    if (this.#isDaily()) this.#updateProgress({ mode: 'level' });
    this.start();
    if (preview) this.showLevels();
    if (custom?.fromEditor) this.#onEditPuzzle(custom.puzzle);
  }

  /** Opens the page for a player who has finished every level. */
  showFinish() {
    if (this.#progress.solved < LEVEL_COUNT) return;
    const { records } = this.#progress;
    const best = Object.values(records).map((record) => record.best);
    const stars = best.reduce((sum, value) => sum + value, 0);
    const perfect = best.filter((value) => value === MAX_STARS).length;
    this.#onFinished({
      stars,
      maxStars: LEVEL_COUNT * MAX_STARS,
      perfect,
      total: LEVEL_COUNT,
      shareText: texts.shareFinishText(stars, LEVEL_COUNT * MAX_STARS)
    });
  }

  /** Plays the puzzle just solved once more, e.g. to try for more stars. */
  replay() {
    if (this.#level !== null && this.#previewLevel === null) {
      this.#updateProgress({ current: this.#level });
    }
    this.start();
  }

  /**
   * Shows the shortest solution of the level just played, a move at a time: the board starts
   * over and every tap on a tube plays the next move. Nothing of it counts: no stars, no
   * moves in the level's record and no hints spent; the player then plays the level for real.
   */
  async watchSolution() {
    const level = this.#level;
    if (this.#animating || level === null) return;

    this.#hud.showToast(texts.watchPreparing);
    const solution = await this.#findSolution({ level });
    // The player may have gone to another level meanwhile.
    if (this.#level !== level || this.#custom || this.#isDaily()) return;
    if (!solution || solution.length === 0) {
      this.#hud.showToast(texts.watchFailed);
      return;
    }

    if (this.#previewLevel === null) this.#updateProgress({ current: level });
    this.start();
    this.#watch = { moves: solution, done: 0, busy: false };
    this.#refreshHud();
    this.#pointAtNextMove();
    this.#hud.showToast(texts.watchTapToStart, { long: true });
  }

  /** Lights up the two tubes of the move that comes next. */
  #pointAtNextMove() {
    const { moves, done } = this.#watch;
    if (done < moves.length) this.#scene.highlight(moves[done]);
  }

  /** Plays the next move of the solution being shown: lifts its tube, then pours. */
  async #showNextMove() {
    const watch = this.#watch;
    if (watch.busy || watch.done >= watch.moves.length) return;

    const [from, to] = watch.moves[watch.done];
    watch.busy = true;
    try {
      await this.#handleTap(from);
      await new Promise((resolve) => setTimeout(resolve, WATCH_LIFT_MS));
      // The player may have left the demonstration meanwhile.
      if (this.#watch !== watch) return;
      watch.done++;
      await this.#handleTap(to);
      if (this.#watch !== watch) return;
      this.#pointAtNextMove();
    } finally {
      watch.busy = false;
    }
  }

  /** The solution being shown reached its end: the player gets the level to play for real. */
  async #endWatch() {
    await this.#scene.celebrate();
    this.start();
    this.#hud.showToast(texts.watchDone, { long: true });
  }

  /**
   * Plays a custom puzzle: one being made in the editor, or one shared by link.
   * @param {import('../game/customPuzzle.js').CustomPuzzle} puzzle
   * @param {{ fromEditor?: boolean }} [options]
   */
  playCustom(puzzle, { fromEditor = false } = {}) {
    if (this.#animating) return;

    this.#custom = { puzzle, fromEditor };
    this.start();
  }

  /** Leaves a custom puzzle for the editor it came from, or for the levels. */
  leaveCustom() {
    if (this.#animating || !this.#custom) return;
    this.continueAfterWin();
  }

  /** Moves on as after a win, but lets the player pick from the level list first. */
  continueToLevels() {
    this.#leaveWin();
    this.showLevels();
  }

  /**
   * Plays a pour. The player can go on with the next move meanwhile; the scene sorts out
   * pours that overlap. Only the win celebration holds input back.
   */
  async #playPour({ from, to, amount, solved, unlocked }) {
    const session = this.#session;
    if (solved) this.#animating = true;
    this.#refreshHud();
    try {
      const poured = this.#scene.pour(from, to, amount, session.visibleTubes);
      // A cracked tube's fill is used up at once. The cap of a tube the pour completed goes
      // on once the liquid has landed (the scene waits for the pour), and a lock opens then.
      this.#scene.showTubeStates(this.#tubeStates(unlocked));
      await poured;
      // Undo, restart or another level may have replaced the board meanwhile.
      if (this.#session !== session) return;
      if (unlocked.length > 0) this.#scene.showTubeStates(this.#tubeStates());
      if (solved) await (this.#watch ? this.#endWatch() : this.#celebrateWin());
    } finally {
      if (solved) this.#animating = false;
    }
  }

  /**
   * Fills left, locks and caps, per tube.
   * @param {number[]} [stillLocked] tubes to show locked although they just opened
   */
  #tubeStates(stillLocked = []) {
    const session = this.#session;
    return session.tubes.map((tube, index) => ({
      fills: session.fills[index],
      locked: session.isLocked(index) || stillLocked.includes(index),
      capped: session.board.isComplete(tube)
    }));
  }

  /**
   * Saves the solution at once, then rates it against the fewest moves while the tubes
   * celebrate, and shows how it went.
   */
  async #celebrateWin() {
    const moves = this.#session.moveCount;
    // What the daily leaderboard keeps to be able to check a result later.
    const log = this.#session.moveLog();
    const hints = this.#session.hints;
    const notes = [];
    if (this.#level !== null && !this.#isPreview()) {
      const { opened, completed } = this.#recordSolvedLevel(this.#level);
      if (completed) notes.push(texts.practiceUnlocked(sectionName(completed)));
      if (opened) {
        notes.push(texts.stageOpened(texts.roundName(opened.round), sectionName(opened)));
      }
    }

    this.#feedback.win();
    const [fewest] = await Promise.all([this.#fewest, this.#scene.celebrate()]);
    const fewestMoves = fewest?.moves ?? moves;
    // A daily result always has a star: the leaderboard keeps results of one to three.
    const stars = this.#isDaily()
      ? Math.max(1, starsFor(moves, fewestMoves))
      : starsFor(moves, fewestMoves);
    let attempts = null;
    let shareText = null;
    let offerWatch = false;
    if (this.#isDaily()) {
      const day = localDateKey(this.#puzzleDay);
      const { progress, earnedHint } = recordDailyWin(
        this.#dailySolvedOn(this.#puzzleDay)
          ? this.#progress
          : { ...this.#progress, dailyDone: null },
        day
      );
      this.#setProgress(progress);
      if (earnedHint) notes.push(texts.earnedHint);
      // The clock runs from when the puzzle was opened; a restart does not reset it.
      const seconds = Math.max(1, Math.round((this.#now().getTime() - this.#startedAt) / 1000));
      const score = dailyScore({ moves, fewest: fewestMoves, seconds });
      this.#onDailySolved(day, { moves, seconds, stars, score, hints, log });
      const { streak } = this.#getDailySummary(this.#puzzleDay);
      if (streak >= 2) notes.push(texts.dailyStreakNote(streak));
      shareText = texts.shareDailyText(this.#puzzleDay, stars, moves, seconds, streak);
    } else if (this.#level !== null && !this.#isPreview()) {
      const { progress, earnedUndo } = recordLevelWin(
        this.#progress,
        this.#level,
        { moves, stars },
        { limitedUndo: this.#settings().undoLimit !== null }
      );
      this.#setProgress(progress);
      if (earnedUndo) notes.push(texts.earnedUndo);
      attempts = progress.records[this.#level].attempts.slice().reverse();
      shareText = texts.shareLevelText(this.#level, stars, moves, fewestMoves);
      const count = stars === MAX_STARS ? 0 : this.#tries.count + 1;
      this.#tries = { level: this.#level, count };
      offerWatch = count >= WATCH_AFTER_SOLVES && progress.records[this.#level].best < MAX_STARS;
      // Work the solution out while the player reads the result.
      if (offerWatch) this.#findSolution({ level: this.#level });
    }
    this.#refreshHud();

    this.#hud.showWin({
      title: texts.winTitle(stars),
      stars,
      moves,
      fewest: fewestMoves,
      fewestLabel: texts.fewestMoves(fewest?.proven ?? true),
      notes,
      attempts,
      continueLabel: this.#custom?.fromEditor
        ? texts.backToEditor
        : this.#practice
          ? texts.practiceNext
          : this.#level === null || this.#isPreview()
            ? texts.backToLevels
            : this.#level === LEVEL_COUNT
              ? texts.finishGame
              : texts.nextLevel,
      leaderboard: this.#isDaily() && this.#leaderboardOnline,
      watch: offerWatch,
      shareText
    });
  }

  /**
   * Saves a solved level.
   * @returns {{ opened: import('../game/levels.js').Section | null,
   *   completed: import('../game/levels.js').Section | null }} the section the solution opened,
   *   and the one it completed (which now offers more of it), the first time only
   */
  #recordSolvedLevel(level) {
    const firstSolve = level > this.#progress.solved;
    this.#updateProgress({
      solved: Math.max(this.#progress.solved, level),
      current: Math.min(level + 1, LEVEL_COUNT)
    });
    if (!firstSolve) return { opened: null, completed: null };

    const section = sectionOfLevel(level);
    const next = level < LEVEL_COUNT ? sectionOfLevel(level + 1) : null;
    return {
      opened: next && next.first === level + 1 ? next : null,
      completed: level === section.first + section.count - 1 ? section : null
    };
  }

  /** Whether an undo is possible: within the level's limit, or with a spare undo. */
  /**
   * Whether the puzzle can take an extra empty tube: once to a puzzle, in the numbered levels
   * only (the daily puzzle is ranked and a custom one is the maker's own), and not while the
   * solution is being shown.
   */
  #tubeOffer() {
    return (
      (this.#level !== null || this.#practice !== null) &&
      !this.#custom &&
      !this.#watch &&
      !this.#extraTube &&
      !this.#session.solved
    );
  }

  /** The player asks for an extra tube: an app can offer an ad for it. */
  offerTube() {
    if (this.#animating) return;
    if (this.#tubeOffer()) this.#hud.offerAd?.('tube');
    else if (this.#extraTube) this.#hud.showToast(texts.tubeAlreadyAdded);
  }

  /**
   * Adds the extra empty tube to the puzzle on the board.
   * @returns {boolean} whether it was added
   */
  addTube() {
    if (this.#animating || !this.#tubeOffer()) return false;
    this.#putSelectionDown();
    this.#session.addTube();
    this.#extraTube = true;
    this.#lastHint = null;
    this.#showBoard();
    this.#scene.showTubeStates(this.#tubeStates(), { instant: true });
    this.#refreshHud();
    return true;
  }

  /**
   * Whether the undos of this level are used up while there is a move to take back: the
   * moment an app can offer more (an ad). The levels without a limit never come to it.
   */
  #undoOffer() {
    const session = this.#session;
    return (
      this.#level !== null &&
      !this.#watch &&
      session.undosLeft === 0 &&
      session.hasMoves &&
      !this.#canUndo()
    );
  }

  /**
   * Gives what a rewarded ad promised: hints for the puzzle on the board ('hint'; in the daily
   * puzzle they last until it is over), hints for the player's stock ('savedHint', from the win
   * dialog) or spare undos ('undo').
   * @param {'hint' | 'savedHint' | 'undo' | 'tube'} kind 'tube' adds the extra empty tube
   * @param {number} [count]
   */
  grantReward(kind, count = AD_REWARD) {
    if (kind === 'tube') {
      if (this.addTube()) this.#hud.showToast(texts.rewardTube);
      return;
    }
    if (kind === 'hint' && this.#isDaily()) {
      this.#dailyHints += count;
    } else if (kind === 'hint' || kind === 'savedHint') {
      this.#setProgress(addHints(this.#progress, count));
    } else if (kind === 'undo') {
      this.#setProgress(addSpareUndos(this.#progress, count));
    } else {
      return;
    }
    if (kind !== 'savedHint') {
      this.#hud.showToast(kind === 'undo' ? texts.rewardUndos(count) : texts.rewardHints(count));
    }
    this.#refreshHud();
  }

  #canUndo() {
    const session = this.#session;
    return session.canUndo || (session.hasMoves && this.#spareUndos() > 0);
  }

  /** Spare undos the puzzle on the board can use: on numbered levels with a limit only. */
  #spareUndos() {
    return this.#level !== null && this.#session.undosLeft !== null ? this.#progress.spareUndos : 0;
  }

  /**
   * Whether the daily puzzle of the date is solved. A day marked solved but with no result of the
   * current kind (an older puzzle of the day, before it had rules) has to be solved again.
   */
  #dailySolvedOn(date) {
    const day = localDateKey(date);
    if (this.#progress.dailyDone !== day) return false;
    return day < RULES_FROM_DAY || this.#getDailySummary(date).today !== null;
  }

  #levelMenuModel() {
    const today = this.#now();
    const dailySolved = this.#dailySolvedOn(today);

    const chapters = SECTIONS.map((section) => {
      const levels = this.#levelTiles(section.first, section.count);
      const solved = countSolved(levels);
      const name = sectionName(section);
      const before = SECTIONS[section.index - 1];
      return {
        id: section.id,
        // What colors the chapter: the stage it is about, mixed, or giant.
        feature: section.feature,
        // A round starts with a heading of its own.
        heading: before?.round === section.round ? null : texts.roundName(section.round),
        name,
        detail: texts.stageDetail(section.feature, section.undoLimit),
        progress: texts.chapterProgress(solved, section.count),
        difficulty: ROUND_DIFFICULTY[section.round],
        levels,
        // Once every level of it is solved, the section offers more like it.
        practice:
          solved === section.count
            ? {
                index: section.index,
                label: texts.practiceTile,
                a11y: texts.practiceTileLabel(name),
                playing: this.#practice?.section === section.index
              }
            : null
      };
    });

    return {
      editor: {
        title: texts.editorCardTitle,
        text: texts.editorCardText,
        action: texts.editorCardAction
      },
      daily: {
        title: texts.dailyCardTitle,
        date: texts.dailyCardDate(today),
        action: texts.dailyCardAction(dailySolved),
        solved: dailySolved,
        playing: this.#isDaily(),
        ...this.#dailyCardStats(today)
      },
      chapters,
      finished:
        this.#progress.solved >= LEVEL_COUNT
          ? {
              title: texts.finishedCardTitle,
              text: texts.finishedCardText(LEVEL_COUNT),
              action: texts.finishedCardAction
            }
          : null
    };
  }

  /** Today's result and the streak, as the daily puzzle's card shows them. */
  #dailyCardStats(today) {
    const summary = this.#getDailySummary(today);
    return {
      result: summary.today
        ? {
            text: texts.dailyResult(summary.today.moves, summary.today.seconds),
            stars: summary.today.stars
          }
        : null,
      streak: summary.streak > 0 ? texts.dailyStreak(summary.streak) : null
    };
  }

  /** Tiles for `count` levels starting at `first`. */
  #levelTiles(first, count) {
    const { solved, records } = this.#progress;
    const lastOpen = lastOpenLevel(this.#progress);
    return Array.from({ length: count }, (_, i) => {
      const level = first + i;
      const state =
        level <= solved
          ? 'solved'
          : level <= lastOpen || this.#previewLevels.has(level)
            ? 'open'
            : 'locked';
      const stars = records[level]?.best ?? 0;
      return {
        level,
        state,
        stars,
        playing: level === this.#level,
        label: texts.levelTileLabel(level, state, stars)
      };
    });
  }

  #putSelectionDown() {
    const result = this.#session.deselect();
    if (result.type === 'deselected') this.#scene.setLifted(result.tube, false);
  }

  #updateProgress(changes) {
    this.#setProgress({ ...this.#progress, ...changes });
  }

  #setProgress(progress) {
    this.#progress = progress;
    this.#saveProgress(progress);
  }

  /** Whether the level on the board is one opened only for a look. */
  #isPreview() {
    return this.#previewLevel !== null && this.#level === this.#previewLevel;
  }

  #isDaily() {
    return !this.#custom && !this.#practice && this.#progress.mode === 'daily';
  }

  /** How the puzzle on the board is played. */
  #settings() {
    if (this.#custom) {
      const { hidden, undoLimit, capacity } = this.#custom.puzzle;
      return { hiddenColors: hidden, undoLimit, capacity };
    }
    if (this.#practice) return levelSettings(this.#practice.level);
    return this.#isDaily()
      ? dailySettings(localDateKey(this.#puzzleDay))
      : levelSettings(this.#level);
  }

  /** What the level is about, then the rules it adds to that, then the moves. */
  #levelSubtitle(moveCount) {
    const feature = levelFeature(this.#practice?.level ?? this.#level);
    const rule = featureRule(feature);
    const extras = specialRules(this.#settings()).filter((each) => each !== rule);
    return texts.levelSubtitle(feature, extras, moveCount);
  }

  #title() {
    if (this.#custom) return texts.customTitle(this.#custom.fromEditor);
    if (this.#practice) return texts.practiceTitle(sectionName(SECTIONS[this.#practice.section]));
    return this.#isDaily()
      ? texts.dailyTitle(this.#puzzleDay, this.#dailySolvedOn(this.#puzzleDay))
      : texts.levelTitle(this.#level);
  }

  #refreshHud() {
    const session = this.#session;
    const hints = this.#isDaily() ? this.#dailyHints : this.#progress.hints;
    const spare = this.#spareUndos();
    this.#hud.render({
      title: this.#title(),
      subtitle: this.#watch
        ? texts.watchStep(this.#watch.done, this.#watch.moves.length)
        : this.#custom
          ? texts.customSubtitle(rulesOf(this.#custom.puzzle), session.moveCount)
          : this.#isDaily()
            ? texts.moves(session.moveCount)
            : this.#levelSubtitle(session.moveCount),
      canUndo: this.#canUndo(),
      undoOffer: this.#undoOffer(),
      tubeOffer: this.#tubeOffer(),
      undoCount: texts.undoCount(session.undosLeft, spare),
      undoLabel: texts.undoLabel(session.undosLeft, spare),
      hintCount: String(hints),
      hintLabel: texts.hintLabel(hints),
      levelsLabel: this.#custom?.fromEditor ? texts.editorButton : texts.levelsButton
    });
  }
}

function countSolved(levels) {
  return levels.filter((level) => level.state === 'solved').length;
}
