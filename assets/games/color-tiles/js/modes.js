// Modes and the round session. The session owns the clock; the engine only sees active play time.
// No DOM here, so it can be tested with a fake clock.
import { createBoard, hint, restore, snapshot, summarize, tap } from './engine.js';

// Rules table: docs/aturan-color-tiles.md sections 1, 5, 7 and 11.
export const MODES = {
  classic: {
    label: 'Classic',
    limitMs: 120000,
    wrongMs: 5000,
    clearBonusMs: 10000,
    hints: 2,
    hintCostMs: 3000,
    wild: 1,
    refill: true,
    stars: [1500, 3500, 6500],
  },
  zen: {
    label: 'Zen',
    limitMs: 0,
    wrongMs: 0,
    clearBonusMs: 0,
    hints: Infinity,
    hintCostMs: 0,
    wild: Infinity,
    refill: true,
    stars: null,
    undo: true, // unlimited Undo (section 7); Zen scores are not saved because of it
  },
  sprint: {
    label: 'Sprint 60',
    limitMs: 60000,
    wrongMs: 0, // no time penalty: a wrong tap costs points instead
    wrongPoints: 50,
    clearBonusMs: 0,
    hints: 0,
    hintCostMs: 0,
    wild: 1,
    refill: true,
    stars: [800, 2000, 4000],
  },
  endless: {
    label: 'Endless',
    limitMs: 60000,
    wrongMs: 5000,
    tapBonusMs: 1500, // every correct tap gives 1.5 s back, 0.1 s less for every 30 tiles cleared
    tapBonusStepMs: 100,
    tapBonusTiles: 30,
    clearBonusMs: 0,
    hints: 2,
    hintCostMs: 3000,
    wild: 1,
    refill: true,
    stars: [1500, 6000, 14000],
  },
  daily: {
    label: 'Daily',
    limitMs: 90000,
    wrongMs: 5000,
    clearBonusMs: 0,
    hints: 2,
    hintCostMs: 3000,
    wild: 1,
    refill: false,
    stars: [600, 1000, 1400],
    cols: 8, // fixed on every device so the puzzle is identical for everyone
    rows: 10,
  },
};

/** Engine config for a mode. `wide` picks 10x8 over 8x10 for modes that follow the screen. */
export function configFor(mode, wide) {
  const base = MODES[mode];
  if (!base) throw new Error(`Unknown mode: ${mode}`);
  const { label, ...cfg } = base; // label is for the UI
  if (!cfg.cols) {
    cfg.cols = wide ? 10 : 8;
    cfg.rows = wide ? 8 : 10;
  }
  return cfg;
}

export class Session {
  /**
   * @param {string} mode  key of MODES
   * @param {number} seed
   * @param {boolean} wide  true when the screen is at least 600 px wide
   * @param {() => number} now  clock in ms (performance.now in the browser)
   * @param {{ day?: string, practice?: boolean }} [opts]  Daily: the UTC day ("YYYYMMDD") and whether
   *   this is a practice run (the official attempt for that day is already used)
   */
  constructor(mode, seed, wide, now, opts = {}) {
    this.mode = mode;
    this.seed = seed >>> 0;
    this.now = now;
    this.day = opts.day ?? null;
    this.practice = Boolean(opts.practice);
    this._undo = []; // snapshots taken before each accepted tap (modes with `undo` only)
    this.state = createBoard(this.seed, configFor(mode, wide));
    this.status = 'ready'; // ready -> running <-> paused -> over
    this.result = null;
    this._accum = 0; // active ms from finished stretches
    this._since = 0; // clock value when the current stretch began
    this._adjust = 0; // penalties (negative) and bonuses (positive) in ms
  }

  get cfg() { return this.state.cfg; }
  get timed() { return this.cfg.limitMs > 0; }

  /** Active play time in ms (pauses excluded). */
  elapsed() {
    return this._accum + (this.status === 'running' ? this.now() - this._since : 0);
  }

  /** Time left in ms, or Infinity when the mode has no clock. */
  remaining() {
    return this.timed ? this.cfg.limitMs + this._adjust - this.elapsed() : Infinity;
  }

  _start() {
    if (this.status === 'ready') {
      this.status = 'running';
      this._since = this.now();
    }
  }

  _apply(res) {
    if (res.timeDelta) this._adjust += res.timeDelta;
    if (res.over) this.finish(res.over);
    else this._checkTime();
  }

  _checkTime() {
    if (this.status === 'running' && this.remaining() <= 0) this.finish('time');
  }

  /** Call from a timer. Returns true when the round is over. */
  tick() {
    this._checkTime();
    return this.status === 'over';
  }

  /** Normal tap or Wild tap. The first accepted action starts the clock. */
  tap(r, c, wild = false) {
    if (this.status === 'over' || this.status === 'paused') return { ok: false, reason: this.status };
    this._checkTime();
    if (this.status === 'over') return { ok: false, reason: 'over' };
    if (wild && this.status === 'ready') return { ok: false, reason: 'not-running' };
    const wasReady = this.status === 'ready';
    this._start();
    const snap = this.cfg.undo ? snapshot(this.state) : null;
    const res = tap(this.state, r, c, this.elapsed(), wild);
    if (!res.ok) {
      if (wasReady) { this.status = 'ready'; } // a rejected first tap must not start the clock
      return res;
    }
    if (snap) this._undo.push(snap);
    this._apply(res);
    return res;
  }

  /** True when Undo would do something (Zen only, while the round runs). */
  get canUndo() {
    return Boolean(this.cfg.undo) && this.status === 'running' && this._undo.length > 0;
  }

  /** Takes back the last accepted tap (a miss, a hit or a Wild tap). Returns false when there is nothing to undo. */
  undo() {
    if (!this.canUndo) return false;
    restore(this.state, this._undo.pop());
    return true;
  }

  /** Hint: only while the clock runs. Returns the engine result or null. */
  hint() {
    if (this.status !== 'running') return null;
    this._checkTime();
    if (this.status !== 'running') return null;
    const res = hint(this.state, this.elapsed());
    if (res) this._apply(res);
    return res;
  }

  pause() {
    if (this.status !== 'running') return false;
    this._accum += this.now() - this._since;
    this.status = 'paused';
    return true;
  }

  resume() {
    if (this.status !== 'paused') return false;
    this._since = this.now();
    this.status = 'running';
    return true;
  }

  /** Ends the round. reason: 'time' | 'stuck' | 'cleared' | 'quit'. */
  finish(reason) {
    if (this.status === 'over') return this.result;
    if (this.status === 'running') this._accum += this.now() - this._since;
    this.status = 'over';
    this.result = { ...summarize(this.state), reason, mode: this.mode, seed: this.seed, log: this.state.log, elapsed: this._accum };
    return this.result;
  }
}
