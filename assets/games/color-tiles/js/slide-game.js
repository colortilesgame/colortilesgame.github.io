// Slide mode controller: loads the level list, runs a SlideRun and drives the view.
// Kept apart from main.js so the timed modes stay untouched. Rules: docs/aturan-color-tiles.md section 12.
import { DIR_NAMES, SlideRun } from './slide.js';
import { NAMES, number } from './render.js';

const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(3 - n) : '–');

/**
 * @param {{ view: object, store: object, fx: () => object, setShare: (text: string) => void }} ctx
 *   `fx` returns the current sound and haptics object.
 */
export function createSlideGame({ view, store, fx, setShare }) {
  let levels = null;
  let run = null;
  let current = 1;
  let token = 0; // a newer start() call makes an older, slower one give up

  const total = () => levels.length;
  const entry = () => store.levelEntry(current);

  /** Fetches the level list once. Resolves to false when it cannot be loaded. */
  async function load() {
    if (levels) return true;
    const url = view.el.data?.dataset.levels;
    if (!url) return false;
    try {
      const response = await fetch(url);
      if (!response.ok) return false;
      const list = await response.json();
      if (!Array.isArray(list) || !list.length) return false;
      levels = list;
      return true;
    } catch {
      return false;
    }
  }

  /** First level with no stars yet, so a returning player lands where they stopped. */
  function firstOpen() {
    const saved = store.setting('slideLevel', 0);
    if (saved >= 1 && saved <= total()) return saved;
    for (const { id } of levels) if (!store.levelEntry(id)) return id;
    return 1;
  }

  function hud() {
    const st = run.state;
    const best = entry();
    view.slideHud({
      moves: st.moves,
      level: `${st.id}`,
      tiles: st.left,
      best: best ? stars(best.stars) : '–',
      ratio: st.moves / st.limit,
      low: run.status === 'playing' && st.moves <= 3,
    });
  }

  function bar() {
    view.levelBar(current, total(), { prev: current > 1, next: current < total() });
  }

  function controls() {
    view.controls({
      hintLeft: 0, hintOn: false, wildLeft: 0, wildOn: false, wildArmed: false,
      undoShown: true, undoOn: run.canUndo, pauseOn: false, paused: false, confirmNew: false, soundOn: fx().sound,
    });
  }

  const startText = () => 'Swipe, press the arrow keys or use the buttons. Four or more tiles of one color that touch clear and give +2 moves.';

  /** Starts a level. Returns false when the level list could not be loaded. */
  async function start(id) {
    const mine = ++token;
    view.status('Loading levels…');
    if (!(await load())) {
      if (mine === token) view.status('The levels could not be loaded. Check your connection and try again.');
      return false;
    }
    if (mine !== token) return true;
    current = Math.min(total(), Math.max(1, Math.floor(id) || firstOpen()));
    const level = levels[current - 1];
    run = new SlideRun(level);
    store.setSetting('slideLevel', current);
    view.closeResult();
    view.layout('slide');
    view.buildSlideBoard(level.cols, level.rows, level.id);
    view.paintSlide(run.state);
    view.info(`Level ${current}: ${level.limit} moves to start · 3 stars at ${level.par} slides`);
    view.status(startText());
    view.say(`Level ${current}. ${level.limit} moves. ${run.state.left} tiles.`);
    hud();
    bar();
    controls();
    return true;
  }

  const active = () => run !== null;

  function dir(d) {
    if (!run || run.status === 'over' || document.querySelector('dialog[open]')) return;
    const res = run.slide(d);
    if (!res.ok) {
      if (res.reason === 'blocked') { view.status('Nothing can move that way. It costs no move.'); view.say('Nothing can move that way.'); }
      return;
    }
    view.paintSlide(run.state);
    view.slideMotion(res);

    const parts = [`Slid ${DIR_NAMES[d]}.`];
    if (res.groups.length) {
      const named = res.groups.map((g) => `${g.length} ${NAMES[g[0].color]}`).join(', ');
      parts.push(`Cleared ${named}. +${res.bonus} moves.`);
      fx().play('hit');
      fx().buzz('hit');
    }
    if (res.released.length) parts.push(res.released.length > 1 ? 'Sticky tiles are free.' : 'A sticky tile is free.');
    if (!run.state.over) parts.push(`${run.state.moves} moves left.`);
    view.status(parts.join(' '));
    view.say(parts.join(' '));
    hud();
    controls();
    if (run.state.over) finish();
  }

  function finish() {
    const result = run.result;
    const level = run.level;
    const st = run.state;
    if (result.won) {
      fx().play('clear');
      const { improved } = store.recordLevel(result.id, result.stars, result.used);
      const best = store.levelEntry(result.id);
      view.buildLevelGrid(levels.map(({ id }) => ({ id, stars: store.levelEntry(id)?.stars ?? 0 })), current);
      setShare(`Color Tiles Slide level ${result.id} ${stars(result.stars)}\n${result.used} slides (par ${result.par})\n${location.origin}${location.pathname}?utm_source=share&utm_medium=slide&mode=slide&level=${result.id}`);
      hud();
      view.showSlideResult({
        title: `Level ${result.id} cleared!`,
        won: true,
        stars: result.stars,
        final: `${result.used} ${result.used === 1 ? 'slide' : 'slides'}`,
        best: improved ? 'New best!' : `Best ${best.bestMoves} slides`,
        stats: [['Slides', String(result.used)], ['Par', String(result.par)], ['Moves left', String(result.movesLeft)]],
        tip: result.nextStarAt ? `${result.nextStarAt} slides or fewer earns ${result.stars + 1} stars.` : 'You matched the reference solution. Three stars.',
        again: result.id < total() ? 'Next level' : 'Play again',
        extra: 'Replay level',
        canShare: true,
      });
      view.say(`Level cleared in ${result.used} slides. ${result.stars} stars.`);
    } else {
      fx().play('end');
      view.showSlideResult({
        title: result.reason === 'moves' ? 'Out of moves' : 'No tile can move',
        won: false,
        stars: 0,
        final: `${st.left} ${st.left === 1 ? 'tile' : 'tiles'} left`,
        best: '',
        stats: [['Slides', String(result.used)], ['Tiles left', String(st.left)], ['Moves', String(level.limit)]],
        tip: 'Undo your last slide and try another way, or start the level again.',
        again: 'Restart level',
        extra: 'Undo last move',
        canShare: false,
      });
      view.say(result.reason === 'moves' ? 'Out of moves.' : 'No tile can move.');
    }
  }

  function undo() {
    if (!run || !run.undo()) return false;
    view.closeResult();
    view.paintSlide(run.state);
    view.status('Undone.');
    view.say('Last slide undone.');
    hud();
    controls();
    return true;
  }

  const restart = () => start(current);
  const go = (delta) => start(current + delta);

  /** The result dialog's main button: next level after a win, restart after a loss. */
  function again() {
    if (!run) return;
    if (run.result?.won && current < total()) go(1); else restart();
  }

  /** The result dialog's second button: replay after a win, undo after a loss. */
  function extra() {
    if (run?.result?.won) restart(); else undo();
  }

  /** Opens the level list. */
  function openLevels(dialog) {
    view.buildLevelGrid(levels.map(({ id }) => ({ id, stars: store.levelEntry(id)?.stars ?? 0 })), current);
    const { solved, stars: earned } = store.levelTotals();
    view.el['level-grid'].dataset.summary = `${solved} of ${total()} solved, ${number(earned)} stars`;
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  }

  /** Called when saved data was cleared. */
  function refresh() { if (run) { hud(); bar(); } }

  function leave() { token++; run = null; }

  return { start, dir, undo, restart, go, again, extra, openLevels, refresh, leave, active, get id() { return current; } };
}
