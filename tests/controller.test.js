import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController, WATCH_AFTER_SOLVES } from '../src/app/controller.js';
import { INITIAL_PROGRESS } from '../src/app/progress.js';
import { tubeSizes } from '../src/game/generator.js';
import { boardOf, withRandomFill, emptyPuzzle } from '../src/game/customPuzzle.js';
import {
  createDailyPuzzle,
  createLevelPuzzle,
  createPracticePuzzle,
  LEVEL_COUNT,
  levelOfCatalog,
  levelSettings,
  SECTIONS
} from '../src/game/levels.js';
import { createRandom } from '../src/game/random.js';
import { HIDDEN } from '../src/game/rules.js';
import { fewestMoves, solveShortest } from '../src/game/shortest.js';
import { solve } from '../src/game/solver.js';

function fakeScene() {
  return {
    showPuzzle: vi.fn(),
    showContents: vi.fn(),
    showTubeStates: vi.fn(),
    setLifted: vi.fn(),
    shake: vi.fn(),
    hop: vi.fn(),
    highlight: vi.fn(),
    celebrate: vi.fn(async () => {}),
    pour: vi.fn(async () => {})
  };
}

function fakeRules() {
  return { show: vi.fn(), hide: vi.fn(), isShowingInfo: false };
}

/** Works out the fewest moves at once, as the worker would in the background. */
function findFewestMoves({ level, day, custom, practice }) {
  const { tubes, board } = custom
    ? boardOf(custom)
    : practice
      ? createPracticePuzzle(practice.level, practice.seed)
      : level !== undefined
        ? createLevelPuzzle(level)
        : createDailyPuzzle(day);
  return Promise.resolve(fewestMoves(tubes, { board }));
}

function fakeHud() {
  return {
    render: vi.fn(),
    showToast: vi.fn(),
    showWin: vi.fn(),
    hideWin: vi.fn()
  };
}

function fakeMenu() {
  return { show: vi.fn(), hide: vi.fn() };
}

const TODAY = new Date(2026, 9, 9, 12, 0);

/** Where the plan puts a puzzle of the catalog (its number in the first releases). */
const at = (catalog) => levelOfCatalog(catalog);
/** The first level of a section of the plan. */
const firstOf = (id) => SECTIONS.find((section) => section.id === id).first;

/** What the scene is given for a level: the board and each tube's size. */
const shownBoard = (level) => [
  createLevelPuzzle(level).tubes,
  expect.objectContaining({ sizes: tubeSizes(levelSettings(level)) })
];

describe('GameController', () => {
  let scene;
  let hud;
  let menu;
  let rules;
  let saved;

  function createController(
    progress = {},
    {
      clock = () => TODAY,
      onDailySolved,
      onEditPuzzle,
      onFinished,
      getDailySummary,
      leaderboardOnline,
      previewLevels,
      random
    } = {}
  ) {
    const controller = new GameController({
      scene,
      hud,
      menu,
      rules,
      findFewestMoves,
      findSolution: async ({ level }) => {
        const { tubes, board } = createLevelPuzzle(level);
        return solveShortest(tubes, { board });
      },
      onDailySolved,
      onEditPuzzle,
      onFinished,
      getDailySummary,
      leaderboardOnline,
      previewLevels,
      random,
      progress: { ...INITIAL_PROGRESS, ...progress },
      saveProgress: (value) => saved.push(value),
      now: clock
    });
    controller.start();
    return controller;
  }

  /**
   * Plays a solution of a level, or of plain tubes (such as a daily puzzle): by default some
   * solution, as the depth-first solver finds it; `shortest` plays one of the fewest moves.
   */
  async function playSolution(controller, puzzle, { shortest = false } = {}) {
    const { tubes, board } = Array.isArray(puzzle) ? { tubes: puzzle } : puzzle;
    const moves = shortest ? solveShortest(tubes, { board }) : solve(tubes, { board });
    for (const [from, to] of moves) {
      await controller.tapTube(from);
      await controller.tapTube(to);
    }
    return moves;
  }

  /** Plays a solution that is longer than the shortest, so it earns fewer stars. */
  async function playLongSolution(controller, level) {
    const { tubes, board } = createLevelPuzzle(level);
    const moves = solve(tubes, { board });
    expect(moves.length).toBeGreaterThan(solveShortest(tubes, { board }).length);
    return playSolution(controller, createLevelPuzzle(level));
  }

  const lastWin = () => hud.showWin.mock.lastCall[0];

  const lastRender = () => hud.render.mock.lastCall[0];
  const lastMenu = () => menu.show.mock.lastCall[0];
  const tile = (level) => lastMenu().chapters.flatMap((chapter) => chapter.levels)[level - 1];

  beforeEach(() => {
    scene = fakeScene();
    hud = fakeHud();
    menu = fakeMenu();
    rules = fakeRules();
    saved = [];
  });

  it('starts the saved level', () => {
    createController({ solved: 5, current: 3 });

    expect(scene.showPuzzle).toHaveBeenCalledWith(...shownBoard(3));
    expect(lastRender()).toEqual({
      title: 'Seviye 3',
      subtitle: 'Kolay · 0 hamle',
      canUndo: false,
      undoOffer: false,
      tubeOffer: true,
      undoCount: null,
      undoLabel: 'Geri al',
      hintCount: '2',
      hintLabel: 'İpucu: 2 hakkın var',
      levelsLabel: 'Seviyeler'
    });
  });

  it('lifts a tube on the first tap and pours on the second', async () => {
    const controller = createController();
    const [from, to] = solve(createLevelPuzzle(1).tubes)[0];

    await controller.tapTube(from);
    expect(scene.setLifted).toHaveBeenCalledWith(from, true);

    await controller.tapTube(to);
    expect(scene.pour).toHaveBeenCalledWith(from, to, expect.any(Number), expect.any(Array));
    expect(lastRender()).toMatchObject({ subtitle: 'Kolay · 1 hamle', canUndo: true });
  });

  it('advances to the next level after a win', async () => {
    const controller = createController();
    const moves = await playSolution(controller, createLevelPuzzle(1));

    expect(scene.celebrate).toHaveBeenCalledOnce();
    expect(saved.at(-1)).toMatchObject({ mode: 'level', solved: 1, current: 2 });
    expect(hud.showWin).toHaveBeenCalledWith({
      title: 'Tebrikler!',
      stars: 1,
      moves: moves.length,
      fewest: 9,
      fewestLabel: 'En az',
      notes: [],
      attempts: [{ moves: moves.length, stars: 1 }],
      continueLabel: 'Sonraki seviye',
      leaderboard: false,
      watch: false,
      shareText: `Wasorty · Seviye 1 ⭐☆☆\n${moves.length} hamle (en az 9)`
    });

    controller.continueAfterWin();
    expect(scene.showPuzzle).toHaveBeenLastCalledWith(...shownBoard(2));
    expect(lastRender().title).toBe('Seviye 2');
  });

  describe('watching the solution', () => {
    /** Solves level 1 the long way `times` times, replaying in between. */
    async function solveLongly(controller, times) {
      for (let i = 0; i < times; i++) {
        if (i > 0) controller.replay();
        await playLongSolution(controller, 1);
      }
    }

    it('is offered after five solutions in a row without every star', async () => {
      const controller = createController();
      await solveLongly(controller, WATCH_AFTER_SOLVES - 1);
      expect(lastWin().watch).toBe(false);

      controller.replay();
      await playLongSolution(controller, 1);
      expect(lastWin().watch).toBe(true);
    });

    it('starts over when the level has every star or the player moves to another level', async () => {
      const controller = createController();
      await solveLongly(controller, WATCH_AFTER_SOLVES - 1);
      controller.replay();
      await playSolution(controller, createLevelPuzzle(1), { shortest: true });
      expect(lastWin().stars).toBe(3);
      expect(lastWin().watch).toBe(false);

      // Another level in between resets the count.
      controller.playLevel(2);
      controller.playLevel(1);
      await solveLongly(controller, WATCH_AFTER_SOLVES - 1);
      expect(lastWin().watch).toBe(false);
    });

    it('is not offered on the daily puzzle', async () => {
      const controller = createController({ mode: 'daily' });
      for (let i = 0; i < WATCH_AFTER_SOLVES; i++) {
        await playSolution(controller, createDailyPuzzle('2026-10-09'));
        expect(lastWin().watch).toBe(false);
        controller.replay();
      }
    });

    it('plays one move of the shortest solution for each tap and counts nothing', async () => {
      vi.useFakeTimers();
      try {
        const controller = createController();
        await solveLongly(controller, WATCH_AFTER_SOLVES);
        const solution = solveShortest(createLevelPuzzle(1).tubes, {
          board: createLevelPuzzle(1).board
        });
        const before = saved.at(-1);
        scene.pour.mockClear();

        await controller.watchSolution();
        expect(hud.hideWin).toHaveBeenCalled();
        expect(scene.highlight).toHaveBeenLastCalledWith(solution[0]);
        expect(lastRender().subtitle).toBe(`Çözümü izliyorsun · 0/${solution.length} · dokun`);

        // A tap anywhere on a tube plays the next move, whichever tube it is.
        const first = controller.tapTube(0);
        await vi.advanceTimersByTimeAsync(500);
        await first;
        expect(scene.pour).toHaveBeenCalledTimes(1);
        expect(scene.pour.mock.calls[0].slice(0, 2)).toEqual(solution[0]);
        expect(lastRender().subtitle).toBe(`Çözümü izliyorsun · 1/${solution.length} · dokun`);

        for (let i = 1; i < solution.length; i++) {
          const step = controller.tapTube(0);
          await vi.advanceTimersByTimeAsync(500);
          await step;
        }
        expect(scene.pour).toHaveBeenCalledTimes(solution.length);
        // The demonstration earns nothing: no new result, and the level starts for the player.
        expect(hud.showWin).toHaveBeenCalledTimes(WATCH_AFTER_SOLVES);
        expect(saved.at(-1)).toMatchObject({
          records: before.records,
          hints: before.hints,
          spareUndos: before.spareUndos,
          solved: before.solved
        });
        expect(lastRender().subtitle).toBe('Kolay · 0 hamle');
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not take undos or hints while the solution is shown', async () => {
      const controller = createController();
      await solveLongly(controller, WATCH_AFTER_SOLVES);
      await controller.watchSolution();
      const { hints } = saved.at(-1);

      controller.showHint();
      controller.undo();
      expect(hud.showToast).toHaveBeenCalledWith('Çözümü izlerken ipucu gerekmez.');
      expect(saved.at(-1).hints).toBe(hints);

      controller.restart();
      expect(lastRender().subtitle).toBe('Kolay · 0 hamle');
    });
  });

  it('gives every star for the fewest moves, and nothing more where undos are unlimited', async () => {
    const controller = createController();
    await playSolution(controller, createLevelPuzzle(1), { shortest: true });

    expect(lastWin()).toMatchObject({
      title: 'Mükemmel!',
      stars: 3,
      moves: 9,
      fewest: 9,
      notes: []
    });
    expect(saved.at(-1)).toMatchObject({
      spareUndos: 0,
      records: { 1: { best: 3, attempts: [{ moves: 9, stars: 3 }] } }
    });

    controller.replay();
    expect(scene.showPuzzle).toHaveBeenLastCalledWith(...shownBoard(1));
    await playSolution(controller, createLevelPuzzle(1), { shortest: true });
    expect(lastWin().attempts).toEqual([
      { moves: 9, stars: 3 },
      { moves: 9, stars: 3 }
    ]);
  });

  it('earns a spare undo for the first three stars of a level with limited undo', async () => {
    const level = firstOf('r2-oneWay');
    const controller = createController({ solved: level + 4, current: level });
    await playSolution(controller, createLevelPuzzle(level), { shortest: true });
    expect(lastWin()).toMatchObject({
      stars: 3,
      notes: ['+1 ekstra geri alma']
    });
    expect(saved.at(-1).spareUndos).toBe(1);

    controller.replay();
    await playSolution(controller, createLevelPuzzle(level), { shortest: true });
    expect(lastWin().notes).toEqual([]);
    expect(saved.at(-1).spareUndos).toBe(1);
  });

  it('keeps the last five solutions of a level, newest first, and its best stars', async () => {
    const controller = createController({ solved: 30, current: 5 });
    const long = (await playLongSolution(controller, 5)).length;
    controller.replay();
    await playSolution(controller, createLevelPuzzle(5), { shortest: true });
    for (let i = 0; i < 4; i++) {
      controller.replay();
      await playLongSolution(controller, 5);
    }

    expect(lastWin().attempts).toHaveLength(5);
    expect(lastWin().attempts.map((attempt) => attempt.moves)).toEqual([long, long, long, long, 8]);
    controller.showLevels();
    expect(tile(5)).toMatchObject({ stars: 3, label: 'Seviye 5, çözüldü, 3 yıldız' });
    expect(tile(6).stars).toBe(0);
  });

  it('marks the daily puzzle as solved and returns to the levels', async () => {
    const controller = createController({ mode: 'daily', solved: 3, current: 4 });
    expect(lastRender().title).toBe('Günün bulmacası · 9 Ekim');

    await playSolution(controller, createDailyPuzzle('2026-10-09'));
    expect(saved.at(-1)).toEqual({
      ...INITIAL_PROGRESS,
      mode: 'daily',
      solved: 3,
      current: 4,
      dailyDone: '2026-10-09',
      hints: 3
    });
    expect(lastWin()).toMatchObject({
      notes: ['Günün bulmacası: +1 ipucu!'],
      attempts: null,
      continueLabel: 'Devam et',
      // Without a shared leaderboard there is nothing to rank.
      leaderboard: false
    });

    controller.replay();
    await playSolution(controller, createDailyPuzzle('2026-10-09'));
    expect(lastWin().notes).toEqual([]);
    expect(saved.at(-1).hints).toBe(3);

    controller.continueAfterWin();
    expect(saved.at(-1)).toMatchObject({ mode: 'level', current: 4 });
    expect(scene.showPuzzle).toHaveBeenLastCalledWith(...shownBoard(4));
  });

  it('shows the streak after a daily puzzle, and the leaderboard only when scores are shared', async () => {
    const getDailySummary = () => ({ today: { moves: 20, seconds: 75, stars: 2 }, streak: 4 });
    let controller = createController({ mode: 'daily' }, { getDailySummary });
    await playSolution(controller, createDailyPuzzle('2026-10-09'));
    expect(lastWin()).toMatchObject({
      notes: expect.arrayContaining(['🔥 4 gün üst üste çözdün!']),
      leaderboard: false
    });

    controller.showLevels();
    expect(lastMenu().daily).toMatchObject({
      result: { text: '20 hamle · 1:15', stars: 2 },
      streak: '🔥 4 gün üst üste'
    });

    controller = createController({ mode: 'daily' }, { getDailySummary, leaderboardOnline: true });
    await playSolution(controller, createDailyPuzzle('2026-10-09'));
    expect(lastWin().leaderboard).toBe(true);
  });

  it('shows no result or streak on the daily card before any daily puzzle is solved', () => {
    createController().showLevels();
    expect(lastMenu().daily).toMatchObject({ result: null, streak: null });
  });

  it('reports each daily solution with the time since the puzzle was opened', async () => {
    let time = TODAY.getTime();
    const onDailySolved = vi.fn();
    const controller = createController(
      { mode: 'daily' },
      { clock: () => new Date(time), onDailySolved }
    );
    time += 95_400;
    const moves = await playSolution(controller, createDailyPuzzle('2026-10-09'));

    expect(onDailySolved).toHaveBeenCalledWith('2026-10-09', {
      moves: moves.length,
      seconds: 95,
      stars: lastWin().stars,
      score: expect.any(Number),
      hints: 0,
      log: expect.any(Array)
    });
    const { score, log } = onDailySolved.mock.calls[0][1];
    expect(score).toBeLessThanOrEqual(1000);
    expect(log).toHaveLength(moves.length);
  });

  it('announces the next section after the last level of a section, and more like it', async () => {
    const controller = createController({ solved: 14, current: 15 });
    await playSolution(controller, createLevelPuzzle(15));

    expect(lastWin().notes).toEqual(
      expect.arrayContaining([
        'Kolay bitti! Benzerlerini seviye listesinden oynayabilirsin.',
        'Yeni bölüm açıldı: Tur 1 · Tanışma · Tek Yönlü!'
      ])
    );
  });

  it('does not announce a stage again when an old level is replayed', async () => {
    const controller = createController({ solved: 20, current: 15 });
    await playSolution(controller, createLevelPuzzle(15));

    expect(lastWin().notes.some((note) => note.startsWith('Yeni bölüm'))).toBe(false);
    expect(lastWin().notes.some((note) => note.includes('Benzerlerini'))).toBe(false);
    expect(saved.at(-1)).toMatchObject({ solved: 20, current: 16 });
  });

  it('opens the mixed levels after the third round, and goes on after them', async () => {
    const last = firstOf('masterEasy') - 1;
    const controller = createController({ solved: last - 1, current: last });
    await playSolution(controller, createLevelPuzzle(last));

    expect(lastWin()).toMatchObject({
      notes: expect.arrayContaining(['Yeni bölüm açıldı: Büyük karma · Karışık · Kolay!']),
      continueLabel: 'Sonraki seviye'
    });
    controller.continueAfterWin();
    expect(lastRender()).toMatchObject({
      title: `Seviye ${last + 1}`,
      subtitle: expect.stringMatching(/^Karışık · .+ · 0 hamle$/),
      undoCount: '4'
    });
  });

  it('ends the game at the last level, with a page of its own', async () => {
    const onFinished = vi.fn();
    const controller = createController(
      { solved: LEVEL_COUNT - 1, current: LEVEL_COUNT },
      { onFinished }
    );
    await playSolution(controller, createLevelPuzzle(LEVEL_COUNT));

    expect(lastWin()).toMatchObject({ continueLabel: 'Bitir' });
    expect(saved.at(-1)).toMatchObject({ solved: LEVEL_COUNT, current: LEVEL_COUNT });
    controller.continueAfterWin();
    expect(onFinished).toHaveBeenCalledWith(
      expect.objectContaining({
        total: LEVEL_COUNT,
        maxStars: LEVEL_COUNT * 3,
        stars: expect.any(Number)
      })
    );
    expect(lastRender().title).toBe(`Seviye ${LEVEL_COUNT}`);

    controller.showLevels();
    expect(lastMenu().finished).toMatchObject({
      title: 'Tamamlandı',
      text: `${LEVEL_COUNT} seviyenin hepsini bitirdin`
    });
  });

  it('shows no finish page before every level is solved', () => {
    const onFinished = vi.fn();
    const controller = createController(
      { solved: LEVEL_COUNT - 1, current: LEVEL_COUNT },
      { onFinished }
    );
    controller.showFinish();
    expect(onFinished).not.toHaveBeenCalled();
    controller.showLevels();
    expect(lastMenu().finished).toBeNull();
  });

  it('ignores restart once the puzzle is solved', async () => {
    const controller = createController();
    await playSolution(controller, createLevelPuzzle(1));
    scene.showContents.mockClear();

    controller.restart();
    expect(scene.showContents).not.toHaveBeenCalled();
  });

  it('takes the next move while a pour is still playing', async () => {
    const pending = [];
    scene.pour.mockImplementation(() => new Promise((resolve) => pending.push(resolve)));
    const controller = createController();
    const [[from, to], [nextFrom, nextTo]] = solve(createLevelPuzzle(1).tubes);

    await controller.tapTube(from);
    const pouring = controller.tapTube(to);
    await controller.tapTube(nextFrom);
    const nextPouring = controller.tapTube(nextTo);
    expect(scene.pour).toHaveBeenCalledTimes(2);
    expect(lastRender().subtitle).toBe('Kolay · 2 hamle');

    pending.forEach((resolve) => resolve());
    await Promise.all([pouring, nextPouring]);
  });

  it('holds input back while the win is celebrated', async () => {
    let finishCelebration;
    scene.celebrate.mockImplementation(
      () => new Promise((resolve) => (finishCelebration = resolve))
    );
    const controller = createController();
    const moves = solve(createLevelPuzzle(1).tubes);
    for (const [from, to] of moves.slice(0, -1)) {
      await controller.tapTube(from);
      await controller.tapTube(to);
    }
    const [lastFrom, lastTo] = moves.at(-1);
    await controller.tapTube(lastFrom);
    const winning = controller.tapTube(lastTo);
    await Promise.resolve();

    scene.showContents.mockClear();
    controller.showLevels();
    expect(menu.show).not.toHaveBeenCalled();

    finishCelebration();
    await winning;
  });

  it('shows fills and locks again after an undo', async () => {
    const controller = createController();
    const [from, to] = solve(createLevelPuzzle(1).tubes)[0];
    await controller.tapTube(from);
    await controller.tapTube(to);
    scene.showTubeStates.mockClear();

    controller.undo();
    expect(scene.showTubeStates).toHaveBeenCalledOnce();
  });

  it('undoes a move by pouring it back', async () => {
    const controller = createController();
    const [from, to] = solve(createLevelPuzzle(1).tubes)[0];
    await controller.tapTube(from);
    await controller.tapTube(to);
    const [, , amount] = scene.pour.mock.lastCall;

    controller.undo();
    expect(scene.pour).toHaveBeenLastCalledWith(to, from, amount, createLevelPuzzle(1).tubes);
    expect(scene.showContents).not.toHaveBeenCalled();
    expect(lastRender()).toMatchObject({ subtitle: 'Kolay · 0 hamle', canUndo: false });
  });

  it('changes the board at once on undoing water that sank under oil', async () => {
    // A few moves into the first oil level that end by pouring water under oil.
    const level = at(259);
    const { tubes, board } = createLevelPuzzle(level);
    const sinks = (position, [from, to]) =>
      !board.isOil(position.tubes[from].at(-1)) && board.isOil(position.tubes[to].at(-1));
    const findPath = (position, depth) => {
      for (let from = 0; from < tubes.length; from++) {
        for (let to = 0; to < tubes.length; to++) {
          if (!board.canPourFrom(position, from) || !board.canPour(position, from, to)) continue;
          if (sinks(position, [from, to])) return [[from, to]];
          const rest = depth > 1 && findPath(board.pour(position, from, to).position, depth - 1);
          if (rest) return [[from, to], ...rest];
        }
      }
      return null;
    };
    const path = findPath(board.start(tubes), 3);
    expect(path).not.toBeNull();
    const controller = createController({ solved: level, current: level });
    for (const [from, to] of path) {
      await controller.tapTube(from);
      await controller.tapTube(to);
    }
    let before = board.start(tubes);
    for (const move of path.slice(0, -1)) before = board.pour(before, ...move).position;
    scene.pour.mockClear();

    controller.undo();
    expect(scene.pour).not.toHaveBeenCalled();
    expect(scene.showContents).toHaveBeenLastCalledWith(before.tubes);
  });

  it('caps a tube once the pour that completes it is under way, and uncaps it on undo', async () => {
    const controller = createController();
    const { tubes, board } = createLevelPuzzle(1);
    const moves = solveShortest(tubes, { board });
    let position = board.start(tubes);
    for (const [from, to] of moves) {
      position = board.pour(position, from, to).position;
      await controller.tapTube(from);
      await controller.tapTube(to);
      if (board.isComplete(position.tubes[to])) {
        // The scene was given the cap after the pour started, so it waits for the landing.
        expect(scene.pour.mock.invocationCallOrder.at(-1)).toBeLessThan(
          scene.showTubeStates.mock.invocationCallOrder.at(-1)
        );
        expect(scene.showTubeStates.mock.lastCall[0][to].capped).toBe(true);

        controller.undo();
        expect(scene.showTubeStates.mock.lastCall[0][to].capped).toBe(false);
        // The cap comes off before the liquid flows back.
        expect(scene.showTubeStates.mock.invocationCallOrder.at(-1)).toBeLessThan(
          scene.pour.mock.invocationCallOrder.at(-1)
        );
        return;
      }
    }
    throw new Error('No tube was completed');
  });

  it('gives the daily puzzle two hints of its own and keeps the saved ones', async () => {
    const controller = createController({ mode: 'daily', hints: 5 });
    expect(lastRender()).toMatchObject({ hintCount: '2' });

    controller.showHint();
    expect(lastRender()).toMatchObject({ hintCount: '1' });
    // Play the hinted move so the next hint is for a new position.
    const [from, to] = scene.highlight.mock.lastCall[0];
    await controller.tapTube(from);
    await controller.tapTube(to);
    controller.showHint();
    expect(lastRender()).toMatchObject({ hintCount: '0' });

    const [from2, to2] = scene.highlight.mock.lastCall[0];
    await controller.tapTube(from2);
    await controller.tapTube(to2);
    controller.showHint();
    expect(hud.showToast).toHaveBeenLastCalledWith(expect.any(String), { long: true });
    // The saved hints were never touched.
    expect(saved.every((progress) => progress.hints === 5)).toBe(true);
  });

  it('points out the next move of the shortest solution as a hint, for one hint', () => {
    const controller = createController();
    const { tubes, board } = createLevelPuzzle(1);
    const [from, to] = solveShortest(tubes, { board })[0];

    controller.showHint();
    expect(scene.highlight).toHaveBeenCalledWith([from, to]);
    expect(hud.showToast).toHaveBeenCalledWith(
      `${from + 1}. tüpten ${to + 1}. tüpe dök. (İpucu +1 hamle)`
    );
    expect(saved.at(-1).hints).toBe(1);
    // The hint counts as a move.
    expect(lastRender()).toMatchObject({ hintCount: '1', subtitle: 'Kolay · 1 hamle' });

    // Asking again in the same position costs nothing, neither a hint nor a move.
    controller.showHint();
    expect(scene.highlight).toHaveBeenCalledTimes(2);
    expect(saved.at(-1).hints).toBe(1);
    expect(lastRender().subtitle).toBe('Kolay · 1 hamle');
  });

  it('offers a result to share for levels and the daily puzzle, but not for custom puzzles', async () => {
    let controller = createController();
    await playSolution(controller, createLevelPuzzle(1), { shortest: true });
    expect(lastWin().shareText).toBe('Wasorty · Seviye 1 ⭐⭐⭐\n9 hamle (en az 9)');

    const getDailySummary = () => ({ today: null, streak: 3 });
    controller = createController({ mode: 'daily' }, { getDailySummary });
    await playSolution(controller, createDailyPuzzle('2026-10-09'));
    expect(lastWin().shareText).toMatch(
      /^Wasorty · Günün bulmacası, 9 Ekim [⭐☆]{3}\n\d+ hamle · \d+:\d\d · 🔥 3 gün$/u
    );

    controller = createController();
    controller.playCustom(
      { ...withRandomFill(emptyPuzzle(6), 4, createRandom(3)), undoLimit: null },
      { fromEditor: true }
    );
    await playSolution(controller, boardOf(withRandomFill(emptyPuzzle(6), 4, createRandom(3))));
    expect(lastWin().shareText).toBeNull();
  });

  it('rates a solution found with a hint one move longer', async () => {
    const controller = createController();
    controller.showHint();
    const [from, to] = scene.highlight.mock.lastCall[0];
    await controller.tapTube(from);
    await controller.tapTube(to);
    const { tubes, board } = createLevelPuzzle(1);
    const rest = solveShortest(board.pour(board.start(tubes), from, to).position, { board });
    for (const [next, target] of rest) {
      await controller.tapTube(next);
      await controller.tapTube(target);
    }

    expect(lastWin()).toMatchObject({ moves: 10, fewest: 9, stars: 3 });
  });

  it('does not give a hint back on undo, and says how to earn one when none is left', async () => {
    const controller = createController({ hints: 1 });
    controller.showHint();
    const [from, to] = scene.highlight.mock.lastCall[0];
    await controller.tapTube(from);
    await controller.tapTube(to);
    controller.undo();
    expect(saved.at(-1).hints).toBe(0);

    // Back in the hinted position: the same hint, still free.
    controller.showHint();
    expect(scene.highlight).toHaveBeenCalledTimes(2);

    await controller.tapTube(from);
    await controller.tapTube(to);
    controller.showHint();
    expect(scene.highlight).toHaveBeenCalledTimes(2);
    expect(hud.showToast).toHaveBeenLastCalledWith(
      'İpucu hakkın kalmadı. Günün bulmacasını çözünce 1 ipucu kazanırsın.',
      { long: true }
    );
    expect(lastRender()).toMatchObject({ hintCount: '0' });
  });

  it('lists the levels by section, in rounds, as solved, open or locked', () => {
    const controller = createController({ solved: 3, current: 2 });
    controller.showLevels();
    const { chapters } = lastMenu();

    expect(chapters.map((chapter) => chapter.id)).toEqual(SECTIONS.map((section) => section.id));
    expect(chapters.filter((chapter) => chapter.heading).map((chapter) => chapter.heading)).toEqual(
      ['Başlangıç', 'Tur 1 · Tanışma', 'Tur 2 · Orta', 'Tur 3 · Zor', 'Büyük karma', 'Büyükler']
    );
    expect(chapters.slice(0, 4).map((chapter) => chapter.name)).toEqual([
      'Kolay',
      'Tek Yönlü',
      'Uzun Tüp',
      'Gizli Renk'
    ]);
    expect(chapters[0]).toMatchObject({
      feature: 'easy',
      heading: 'Başlangıç',
      detail: 'Düz tüpler · sınırsız geri alma',
      progress: '3/15',
      difficulty: 1,
      practice: null
    });
    expect(chapters[1]).toMatchObject({
      feature: 'oneWay',
      detail: 'Tek yönlü tüp · sınırsız geri alma',
      progress: '0/5'
    });
    const hidden = chapters.find((chapter) => chapter.id === 'r2-hidden');
    expect(hidden).toMatchObject({
      heading: null,
      detail: 'Alttaki renkler gizli · 5 geri alma',
      difficulty: 2
    });
    expect([1, 3, 4, 5].map((level) => tile(level).state)).toEqual([
      'solved',
      'solved',
      'open',
      'locked'
    ]);
    expect(tile(2)).toMatchObject({ playing: true, label: 'Seviye 2, çözüldü', stars: 0 });
    expect(tile(5).label).toBe('Seviye 5, kilitli');
    expect(lastMenu().daily).toMatchObject({ solved: false, playing: false, action: 'Oyna' });
  });

  it('ends the list with the mixed levels and the big boards of every stage', () => {
    const levelsOf = (chapter) => chapter.levels.map((tile) => tile.level);
    createController({ solved: 3, current: 4 }).showLevels();
    const { chapters } = lastMenu();
    const names = chapters.slice(-11).map((chapter) => chapter.name);
    expect(names).toEqual([
      'Karışık · Kolay',
      'Karışık · Orta',
      'Karışık · Zor',
      'Dev',
      'Tek Yönlü',
      'Uzun Tüp',
      'Gizli Renk',
      'Çatlak Tüp',
      'Kilitli Tüp',
      'Yarım Tüp',
      'Yağ'
    ]);
    const master = chapters.at(-11);
    expect(master).toMatchObject({
      detail: 'Her seviyede 3–4 karışık kural · 4 geri alma',
      progress: '0/13'
    });
    const giant = chapters.at(-8);
    expect(giant).toMatchObject({
      detail: '12–16 renkli dev tahtalar · 6 geri alma',
      progress: '0/10',
      difficulty: 4
    });
    expect(levelsOf(chapters.at(-1)).at(-1)).toBe(LEVEL_COUNT);
  });

  it('plays a level picked from the list', () => {
    const controller = createController({ solved: 3, current: 4 });
    controller.showLevels();
    controller.playLevel(2);

    expect(saved.at(-1)).toMatchObject({ mode: 'level', current: 2 });
    expect(scene.showPuzzle).toHaveBeenLastCalledWith(...shownBoard(2));
    expect(menu.hide).toHaveBeenCalled();
    expect(lastRender().title).toBe('Seviye 2');
  });

  it('keeps locked levels closed', () => {
    const controller = createController({ solved: 3, current: 4 });
    scene.showPuzzle.mockClear();

    controller.playLevel(5);
    expect(scene.showPuzzle).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
  });

  it('switches to the daily puzzle from the list and saves the choice', () => {
    const controller = createController();
    controller.playDaily();

    expect(saved.at(-1)).toMatchObject({ mode: 'daily' });
    expect(lastRender().title).toBe('Günün bulmacası · 9 Ekim');
    controller.showLevels();
    expect(lastMenu().daily.playing).toBe(true);
  });

  it('moves on after a win and then shows the list with the next level current', async () => {
    const controller = createController();
    await playSolution(controller, createLevelPuzzle(1));

    controller.continueToLevels();
    expect(scene.showPuzzle).toHaveBeenLastCalledWith(...shownBoard(2));
    expect(tile(1).state).toBe('solved');
    expect(tile(2)).toMatchObject({ state: 'open', playing: true });
  });

  describe('levels opened for a look', () => {
    const previewLevels = new Set([60, 400]);

    it('opens only the levels it is given, without moving the player on', () => {
      const controller = createController({ solved: 3, current: 4 }, { previewLevels });
      controller.showLevels();
      expect(tile(60).state).toBe('open');
      expect(tile(400).state).toBe('open');
      expect(tile(61).state).toBe('locked');

      controller.playLevel(61);
      expect(lastRender().title).toBe('Seviye 4');
      controller.playLevel(60);
      expect(lastRender().title).toBe('Seviye 60');
      // The saved position is still where the player is.
      expect(saved.at(-1)).toMatchObject({ solved: 3, current: 4 });
    });

    it('counts a solution for nothing, and goes back to the list after it', async () => {
      const controller = createController({ solved: 3, current: 4 }, { previewLevels });
      controller.playLevel(60);
      await playSolution(controller, createLevelPuzzle(60));

      expect(lastWin().continueLabel).toBe('Devam et');
      expect(lastWin().attempts).toBeNull();
      expect(lastWin().notes).toEqual([]);
      expect(saved.at(-1)).toMatchObject({ solved: 3, current: 4 });
      expect(saved.at(-1).records[60]).toBeUndefined();

      menu.show.mockClear();
      controller.continueAfterWin();
      expect(lastRender().title).toBe('Seviye 4');
      expect(menu.show).toHaveBeenCalledOnce();
    });

    it('does not end the game when the last level is only looked at', async () => {
      const onFinished = vi.fn();
      const controller = createController({ solved: 3, current: 4 }, { previewLevels, onFinished });
      controller.playLevel(400);
      await playSolution(controller, createLevelPuzzle(400));
      controller.continueAfterWin();
      expect(onFinished).not.toHaveBeenCalled();
      expect(lastRender().title).toBe('Seviye 4');
    });

    it('has none by default', () => {
      const controller = createController({ solved: 3, current: 4 });
      controller.playLevel(60);
      expect(lastRender().title).toBe('Seviye 4');
    });
  });

  describe('more of a solved section (practice)', () => {
    /** A random that goes through the given numbers, again and again. */
    const sequence = (...values) => {
      let i = 0;
      return () => values[i++ % values.length];
    };

    it('is offered once every level of a section is solved, at the end of the section', () => {
      createController({ solved: 14, current: 15 }).showLevels();
      expect(lastMenu().chapters[0].practice).toBeNull();

      createController({ solved: 15, current: 16 }).showLevels();
      expect(lastMenu().chapters[0].practice).toEqual({
        index: 0,
        label: 'Benzeri',
        a11y: 'Kolay: benzer bir bulmaca oyna',
        playing: false
      });
      expect(lastMenu().chapters[1].practice).toBeNull();
    });

    it('plays a new puzzle like a level of the section, and counts nothing', async () => {
      const controller = createController(
        { solved: 15, current: 16 },
        { random: sequence(0.5, 0.25) }
      );
      controller.playPractice(0);

      // The level in the middle of the section, dealt from a seed of its own.
      const level = 1 + Math.floor(0.5 * 15);
      const puzzle = createPracticePuzzle(level, Math.floor(0.25 * 2 ** 31));
      expect(scene.showPuzzle).toHaveBeenLastCalledWith(
        puzzle.tubes,
        expect.objectContaining({ sizes: tubeSizes(levelSettings(level)) })
      );
      expect(lastRender()).toMatchObject({
        title: 'Benzeri · Kolay',
        subtitle: 'Kolay · 0 hamle',
        tubeOffer: true
      });
      controller.showLevels();
      expect(lastMenu().chapters[0].practice.playing).toBe(true);

      saved.length = 0;
      await playSolution(controller, puzzle);
      expect(lastWin()).toMatchObject({
        continueLabel: 'Bir tane daha',
        attempts: null,
        notes: [],
        watch: false,
        shareText: null
      });
      // No stars kept and no progress: nothing was saved.
      expect(saved).toEqual([]);
    });

    it('goes on with one more of the same section, and leaves it for a level', () => {
      const controller = createController(
        { solved: 15, current: 16 },
        { random: sequence(0.1, 0.2, 0.9, 0.7) }
      );
      controller.playPractice(0);
      const first = scene.showPuzzle.mock.lastCall[0];
      controller.continueAfterWin();
      expect(scene.showPuzzle.mock.lastCall[0]).not.toEqual(first);
      expect(lastRender().title).toBe('Benzeri · Kolay');

      controller.playLevel(16);
      expect(lastRender().title).toBe('Seviye 16');
      expect(saved.at(-1)).toMatchObject({ solved: 15, current: 16 });
    });

    it('ignores a section that is not solved yet', () => {
      const controller = createController({ solved: 15, current: 16 });
      scene.showPuzzle.mockClear();
      controller.playPractice(1);
      controller.playPractice(SECTIONS.length);
      expect(scene.showPuzzle).not.toHaveBeenCalled();
      expect(lastRender().title).toBe('Seviye 16');
    });
  });

  describe('limited undo', () => {
    async function pourOnce(controller, level) {
      const [[from, to]] = solve(createLevelPuzzle(level).tubes, {
        board: createLevelPuzzle(level).board
      });
      await controller.tapTube(from);
      await controller.tapTube(to);
      return [from, to];
    }

    // The first level of the third round, which allows four undos.
    const level = firstOf('r3-oneWay');

    it('lets a level take back as many moves as its section allows, and a restart gives them back', async () => {
      const controller = createController({ solved: level + 4, current: level });
      expect(lastRender()).toMatchObject({
        undoCount: '4',
        undoLabel: 'Geri al: bu seviyede 4 hak'
      });

      for (let i = 0; i < 4; i++) {
        await pourOnce(controller, level);
        controller.undo();
      }
      expect(lastRender()).toMatchObject({ undoCount: '0' });

      await pourOnce(controller, level);
      expect(lastRender().canUndo).toBe(false);
      scene.pour.mockClear();
      controller.undo();
      expect(scene.pour).not.toHaveBeenCalled();

      controller.restart();
      expect(lastRender()).toMatchObject({ undoCount: '4', canUndo: false });
    });

    it('spends spare undos once the level runs out, and shows them on the button', async () => {
      const controller = createController({ solved: level + 4, current: level, spareUndos: 2 });
      expect(lastRender()).toMatchObject({
        undoCount: '6',
        undoLabel: 'Geri al: bu seviyede 4 hak, 2 ekstra geri alma'
      });
      for (let i = 0; i < 4; i++) {
        await pourOnce(controller, level);
        controller.undo();
      }
      expect(saved).toEqual([]);

      await pourOnce(controller, level);
      expect(lastRender().canUndo).toBe(true);
      controller.undo();
      expect(saved.at(-1).spareUndos).toBe(1);
      expect(hud.showToast).toHaveBeenLastCalledWith('Ekstra geri alma kullandın; 1 kaldı.');
      expect(lastRender()).toMatchObject({ undoCount: '1', subtitle: 'Tek Yönlü · 0 hamle' });

      // A restart gives the level's undos back, but not the spare one.
      controller.restart();
      expect(lastRender().undoCount).toBe('5');
    });

    it('explains the limit where it starts and where it tightens', () => {
      const undoRule = () =>
        rules.show.mock.lastCall[0].rules.find((rule) => rule.id === 'limitedUndo');
      const round2 = firstOf('r2-oneWay');
      createController({ solved: round2 - 1, current: round2 });
      expect(undoRule().text).toMatch(/^Bu bölümde her seviyede 5 geri alma hakkın var/);
      createController({ solved: level - 1, current: level });
      expect(undoRule().text).toMatch(/^Bu bölümde her seviyede 4 geri alma hakkın var/);
    });

    it('leaves the easy stage and the daily puzzle without a limit, and spare undos aside', () => {
      createController({ solved: 14, current: 15, spareUndos: 3 });
      expect(lastRender()).toMatchObject({ undoCount: null, undoLabel: 'Geri al' });
      createController({ mode: 'daily', spareUndos: 3 });
      expect(lastRender()).toMatchObject({ undoCount: null, undoLabel: 'Geri al' });
    });
  });

  describe('new rules', () => {
    const shownRules = () => rules.show.mock.lastCall[0];

    it('explains the game on the very first level', () => {
      createController();
      expect(shownRules()).toMatchObject({
        title: 'Yeni kural',
        rules: [{ id: 'basics', name: 'Nasıl oynanır' }],
        action: 'Anladım'
      });
    });

    it('shows the rules a level brings in, until it is solved', () => {
      createController({ solved: 15, current: 16 });
      expect(shownRules()).toMatchObject({
        title: 'Yeni kural',
        rules: [{ id: 'oneWayTube', name: 'Tek yönlü tüp' }]
      });

      rules.show.mockClear();
      createController({ solved: 20, current: 16 });
      createController({ solved: 20, current: 17 });
      createController({ mode: 'daily' });
      expect(rules.show).not.toHaveBeenCalled();
    });

    it('shows every rule of the level, the stars and the last solutions from the info button', async () => {
      const level = at(100);
      const controller = createController({
        solved: LEVEL_COUNT,
        current: level,
        hints: 4,
        spareUndos: 1,
        records: {
          [level]: {
            best: 2,
            attempts: [
              { moves: 40, stars: 1 },
              { moves: 33, stars: 2 }
            ]
          }
        }
      });
      await Promise.resolve();
      controller.showInfo();

      const fewest = fewestMoves(createLevelPuzzle(level).tubes, {
        board: createLevelPuzzle(level).board
      }).moves;
      expect(shownRules()).toMatchObject({
        title: `Seviye ${level}`,
        info: true,
        rules: ['basics', 'limitedUndo', 'oneWayTube', 'tallTubes', 'hiddenColors'].map((id) => ({
          id
        })),
        stars: [
          { stars: 3, text: `${fewest + 1} hamleye kadar` },
          { stars: 2, text: `${fewest + 3} hamleye kadar` },
          { stars: 1, text: `${fewest + 6} hamleye kadar` },
          { stars: 0, text: `${fewest + 6} hamleden fazla` }
        ],
        supplies: [
          'Bu seviyede 4 geri alma hakkından 4 tanesi kaldı.',
          expect.stringMatching(/^1 ekstra geri alman var \(en fazla 5 birikir\)\./),
          expect.stringMatching(/^4 ipucun var\./)
        ],
        attempts: [
          { moves: 33, stars: 2 },
          { moves: 40, stars: 1 }
        ],
        action: 'Kapat'
      });
    });

    it('says the stars are being worked out until the fewest moves are known', () => {
      const controller = createController({ solved: 90, current: 80 });
      controller.showInfo();
      expect(shownRules()).toMatchObject({ stars: null, starsPending: expect.any(String) });
    });
  });

  describe('half tubes', () => {
    it('gives the scene a short tube and explains it', () => {
      createController({ solved: at(202) - 1, current: at(202) });

      const [, { sizes }] = scene.showPuzzle.mock.lastCall;
      expect(sizes.at(-1)).toBe(2);
      expect(sizes.slice(0, -1).every((size) => size === 4)).toBe(true);
      expect(lastRender().subtitle).toBe('Yarım Tüp · 0 hamle');
      expect(rules.show.mock.lastCall[0].rules.map((rule) => rule.id)).toEqual(['halfTube']);
    });

    it('can be solved by tapping', async () => {
      const controller = createController({ solved: 205, current: 202 });
      await playSolution(controller, createLevelPuzzle(202));
      expect(scene.celebrate).toHaveBeenCalledOnce();
    });
  });

  describe('hidden colors and tall tubes', () => {
    it('shows only the top colors on a hidden-color level', () => {
      createController({ solved: LEVEL_COUNT, current: at(77) });

      const [shown, options] = scene.showPuzzle.mock.lastCall;
      const real = createLevelPuzzle(at(77)).tubes;
      expect(options).toMatchObject({ sizes: tubeSizes(levelSettings(at(77))) });
      shown.forEach((tube, i) => {
        expect(tube.length).toBe(real[i].length);
        if (tube.length > 0) expect(tube.at(-1)).toBe(real[i].at(-1));
        expect(tube.slice(0, -1).every((color) => color === HIDDEN)).toBe(true);
      });
      expect(lastRender().subtitle).toBe('Gizli Renk · 0 hamle');
    });

    it('gives a tall-tube level its capacity', () => {
      createController({ solved: LEVEL_COUNT, current: at(44) });

      expect(scene.showPuzzle).toHaveBeenLastCalledWith(...shownBoard(at(44)));
      expect(scene.showPuzzle.mock.lastCall[1].sizes[0]).toBe(5);
      expect(lastRender().subtitle).toBe('Uzun Tüp · 0 hamle');
    });

    it('names the earlier rules a level mixes in after its stage', () => {
      createController({ solved: LEVEL_COUNT, current: at(53) });
      expect(lastRender().subtitle).toBe('Uzun Tüp · Tek yönlü · 0 hamle');
      createController({ solved: LEVEL_COUNT, current: at(100) });
      expect(lastRender().subtitle).toBe('Gizli Renk · Tek yönlü · Uzun tüp · 0 hamle');
      // Past two, the subtitle only counts them; the info button lists them.
      createController({ solved: LEVEL_COUNT, current: at(330) });
      expect(lastRender().subtitle).toBe('Karışık · 4 kural · 0 hamle');
    });

    it('explains a rule at the first level of its stage, and only there', () => {
      createController({ solved: at(77) - 1, current: at(77) });
      expect(rules.show.mock.lastCall[0].rules.map((rule) => rule.id)).toContain('hiddenColors');

      rules.show.mockClear();
      createController({ solved: at(77), current: at(77) + 1 });
      expect(rules.show).not.toHaveBeenCalled();
    });

    it('can be solved by tapping, with the real colors underneath', async () => {
      const controller = createController({ solved: 110, current: 100 });
      await playSolution(controller, createLevelPuzzle(100));
      expect(scene.celebrate).toHaveBeenCalledOnce();
      expect(saved.at(-1)).toMatchObject({ solved: 110, current: 101 });
    });
  });

  describe('progress from the account', () => {
    it('sends the player to the level the account is at and starts it', () => {
      const controller = createController({ solved: 3, current: 2 });
      controller.applyProgress({ ...controller.progress(), solved: 40, current: 41, hints: 6 });

      expect(saved.at(-1)).toMatchObject({ solved: 40, current: 41, hints: 6 });
      expect(scene.showPuzzle).toHaveBeenLastCalledWith(...shownBoard(41));
      expect(hud.showToast).toHaveBeenCalledWith(
        'Hesabından ilerleme yüklendi: 40 seviye çözülmüş.'
      );
      expect(lastRender()).toMatchObject({ hintCount: '6' });
    });

    it('leaves the board alone when only numbers change', () => {
      const controller = createController({ solved: 3, current: 4 });
      scene.showPuzzle.mockClear();
      controller.applyProgress({ ...controller.progress(), hints: 9 });

      expect(scene.showPuzzle).not.toHaveBeenCalled();
      expect(lastRender()).toMatchObject({ hintCount: '9' });
    });

    it('leaves the daily puzzle for the levels when the account is further along', () => {
      const controller = createController({ mode: 'daily', solved: 0, current: 1 });
      controller.applyProgress({
        ...controller.progress(),
        mode: 'level',
        solved: 20,
        current: 21
      });
      expect(lastRender().title).toBe('Seviye 21');
    });
  });

  describe('special tubes', () => {
    it('tells the scene which tubes are one-way, cracked and locked, and which colors are oil', () => {
      for (const id of [16, 107, 152, 259])
        createController({ solved: LEVEL_COUNT, current: at(id) });
      const calls = scene.showPuzzle.mock.calls.slice(-4).map(([, options]) => options);

      expect(calls[0].kinds.some((kind) => kind.oneWay)).toBe(true);
      expect(calls[1].kinds.some((kind) => kind.fills === 3)).toBe(true);
      expect(calls[2].kinds.some((kind) => kind.lockKey !== null)).toBe(true);
      expect(calls[3].oilColors).toHaveLength(1);
    });

    it('names the stage of each new kind of tube and explains it once', () => {
      const subtitles = {
        16: 'Tek Yönlü · 0 hamle',
        107: 'Çatlak Tüp · 0 hamle',
        152: 'Kilitli Tüp · 0 hamle',
        259: 'Yağ · 0 hamle'
      };
      for (const [id, subtitle] of Object.entries(subtitles)) {
        const level = at(Number(id));
        rules.show.mockClear();
        createController({ solved: level - 1, current: level });
        expect(lastRender().subtitle).toBe(subtitle);
        expect(rules.show).toHaveBeenCalledOnce();
      }
    });

    it('melts the lock only once the opening pour has landed', async () => {
      const controller = createController({ solved: LEVEL_COUNT, current: at(152) });
      const { tubes, board } = createLevelPuzzle(at(152));
      const locked = [...board.locks.keys()][0];
      const showsLocked = () => scene.showTubeStates.mock.lastCall[0][locked].locked;

      let landing;
      scene.pour.mockImplementation(() => new Promise((resolve) => (landing = resolve)));
      const moves = solve(tubes, { board });
      // Play until the move that opens the lock starts.
      let position = board.start(tubes);
      for (const [from, to] of moves) {
        const next = board.pour(position, from, to).position;
        await controller.tapTube(from);
        const pouring = controller.tapTube(to);
        if (!board.isLocked(next, locked)) {
          expect(showsLocked()).toBe(true);
          landing();
          await pouring;
          expect(showsLocked()).toBe(false);
          return;
        }
        landing();
        await pouring;
        position = next;
      }
      throw new Error('The lock never opened');
    });

    it('can solve every new kind of level by tapping', async () => {
      for (const level of [16, 44, 77, 107, 152, 180, 202, 259, 300, 321, 322, 361]) {
        scene.celebrate.mockClear();
        const controller = createController({ solved: 330, current: level });
        await playSolution(controller, createLevelPuzzle(level));
        expect(scene.celebrate).toHaveBeenCalledOnce();
      }
    });
  });

  describe('custom puzzles', () => {
    const custom = () => ({
      ...withRandomFill(emptyPuzzle(6), 4, createRandom(3)),
      undoLimit: 2
    });

    it('plays a puzzle from the editor without touching the progress, and goes back to it', async () => {
      const onEditPuzzle = vi.fn();
      const controller = createController(
        { solved: 5, current: 6, spareUndos: 3 },
        { onEditPuzzle }
      );
      controller.playCustom(custom(), { fromEditor: true });

      expect(scene.showPuzzle).toHaveBeenLastCalledWith(boardOf(custom()).tubes, expect.anything());
      expect(lastRender()).toMatchObject({
        title: 'Senin bulmacan',
        subtitle: '0 hamle',
        undoCount: '2',
        levelsLabel: 'Atölye'
      });

      const moves = await playSolution(controller, boardOf(custom()), { shortest: true });
      expect(lastWin()).toMatchObject({
        stars: 3,
        moves: moves.length,
        attempts: null,
        notes: [],
        continueLabel: 'Atölyeye dön'
      });
      expect(saved).toEqual([]);

      controller.continueAfterWin();
      expect(onEditPuzzle).toHaveBeenCalledWith(custom());
      expect(lastRender().title).toBe('Seviye 6');
    });

    it('gives free hints on your own puzzle, and goes back to the editor from the levels button', () => {
      const onEditPuzzle = vi.fn();
      const controller = createController({ hints: 0 }, { onEditPuzzle });
      controller.playCustom(custom(), { fromEditor: true });
      controller.showHint();
      expect(scene.highlight).toHaveBeenCalled();
      expect(saved).toEqual([]);

      controller.showLevels();
      expect(menu.show).not.toHaveBeenCalled();
      expect(onEditPuzzle).toHaveBeenCalled();
    });

    it('plays a shared puzzle like a level, with its hints counted, and leaves it for the levels', async () => {
      const controller = createController({ solved: 5, current: 6 });
      controller.playCustom(custom());
      expect(lastRender()).toMatchObject({ title: 'Paylaşılan bulmaca', levelsLabel: 'Seviyeler' });
      controller.showHint();
      expect(saved.at(-1).hints).toBe(1);

      await playSolution(controller, boardOf(custom()));
      expect(lastWin().continueLabel).toBe('Devam et');
      controller.continueAfterWin();
      expect(lastRender().title).toBe('Seviye 6');
    });

    it('spends no spare undos on a custom puzzle', async () => {
      const controller = createController({ spareUndos: 4 });
      const puzzle = { ...custom(), undoLimit: 0 };
      controller.playCustom(puzzle, { fromEditor: true });
      const [[from, to]] = solve(boardOf(puzzle).tubes, { board: boardOf(puzzle).board });
      await controller.tapTube(from);
      await controller.tapTube(to);
      expect(lastRender()).toMatchObject({ canUndo: false, undoCount: '0' });
    });
  });
});
