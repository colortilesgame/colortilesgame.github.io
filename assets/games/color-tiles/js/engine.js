// Color Tiles engine. Pure: no DOM, no Date, no Math.random. Rules: docs/aturan-color-tiles.md.
// Everything that decides an outcome is integer math, so any browser or Node gives the same board.

export const COLORS = 6;
export const MULT = [10, 12, 15, 20]; // combo multiplier in tenths
export const COMBO_WINDOW_MS = 2500;
export const TILE_POINTS = 10;
export const COLOR_CLEAR_BONUS = 100;
export const BOARD_CLEAR_BONUS = 500;
export const MIN_ATTEMPTS_FOR_BONUS = 10;
export const PLACEMENT_ATTEMPTS = 64;

export const DEFAULTS = {
  cols: 8,
  rows: 10,
  colors: COLORS,
  density: [55, 65], // percent of cells holding a tile
  minValid: 12,
  refill: true,
  limitMs: 0, // 0 = no clock (owned by the session, kept here for replay checks)
  wrongMs: 0,
  wrongPoints: 0, // points lost by a wrong tap (Sprint 60); the score never goes below 0
  clearBonusMs: 0,
  // Endless: every correct tap gives time back. The refund starts at tapBonusMs and drops by tapBonusStepMs for every
  // tapBonusTiles tiles cleared so far (never below 0), so the pace rises the longer a round lasts.
  tapBonusMs: 0,
  tapBonusStepMs: 0,
  tapBonusTiles: 30,
  hints: Infinity,
  hintCostMs: 0,
  wild: Infinity,
  stars: null, // [T1, T2, T3] or null
};

// up, down, left, right. The order is part of the rules (it fixes the order of removed tiles).
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/* ---------- seeds and PRNG ---------- */

export function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Daily seed for a UTC date given as "YYYYMMDD". */
export const dailySeed = (ymd) => hashString(`color-tiles:daily:${ymd}`);

/** "YYYYMMDD" for a Date, in UTC. */
export function utcDay(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}`;
}

// mulberry32, with the state kept on the game object so a replay can continue the stream.
function rand(state) {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(state.rng ^ (state.rng >>> 15), 1 | state.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296; // exact: divides by 2^32
}
const randInt = (state, n) => Math.floor(rand(state) * n);

/* ---------- board lookup ---------- */

function nearest(state, r, c, dr, dc) {
  const { cols, rows, cells } = state;
  let rr = r + dr;
  let cc = c + dc;
  while (rr >= 0 && rr < rows && cc >= 0 && cc < cols) {
    const i = rr * cols + cc;
    if (cells[i]) return i;
    rr += dr;
    cc += dc;
  }
  return -1;
}

/** Indices of the nearest tile in each direction, in DIRS order (up to 4). */
function reach(state, r, c) {
  const out = [];
  for (const [dr, dc] of DIRS) {
    const i = nearest(state, r, c, dr, dc);
    if (i >= 0) out.push(i);
  }
  return out;
}

/** Tiles a normal tap on empty cell (r, c) would clear: every color with 2 or more in reach. */
function matches(state, r, c) {
  const near = reach(state, r, c);
  if (near.length < 2) return [];
  return near.filter((i) => near.some((j) => j !== i && state.cells[j] === state.cells[i]));
}

/** How many tiles a tap on empty cell (r, c) would clear (0 = wrong tap). */
export const matchCount = (state, r, c) => matches(state, r, c).length;

export function findValidTaps(state) {
  const { cols, rows, cells } = state;
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cells[r * cols + c]) continue;
      const n = matches(state, r, c).length;
      if (n) out.push({ r, c, n });
    }
  }
  return out;
}

const countValid = (state) => findValidTaps(state).length;
export const isEmpty = (state) => state.counts.every((n, color) => color === 0 || n === 0);
export const tileCount = (state) => state.cells.length - state.cells.reduce((n, v) => n + (v ? 0 : 1), 0);

export function boardHash(state) {
  let h = 0x811c9dc5;
  const feed = (byte) => { h ^= byte; h = Math.imul(h, 0x01000193); };
  feed(state.cols);
  feed(state.rows);
  for (let i = 0; i < state.cells.length; i++) feed(state.cells[i]);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/* ---------- placement (initial board and refill) ---------- */

// Adds tiles to random empty cells. Colors are handed out in pairs to the color with the fewest tiles.
// Tries up to PLACEMENT_ATTEMPTS layouts and keeps the first with enough valid taps (else the best).
function fill(state) {
  const { cfg, cells, counts } = state;
  const total = cells.length;
  const empties = [];
  for (let i = 0; i < total; i++) if (!cells[i]) empties.push(i);

  const [lo, hi] = cfg.density;
  const percent = lo + randInt(state, hi - lo + 1);
  const target = Math.floor((total * percent + 50) / 100);
  let need = Math.min(target - (total - empties.length), empties.length);
  need -= need % 2;
  if (need < 2) return 0;

  let best = null;
  for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt++) {
    const pool = empties.slice();
    for (let k = 0; k < need; k++) { // partial Fisher-Yates: first `need` entries are the chosen cells
      const j = k + randInt(state, pool.length - k);
      [pool[k], pool[j]] = [pool[j], pool[k]];
    }
    const trial = counts.slice();
    const colors = [];
    for (let k = 0; k < need; k += 2) {
      let low = Infinity;
      const ties = [];
      for (let color = 1; color <= cfg.colors; color++) {
        if (trial[color] < low) { low = trial[color]; ties.length = 0; }
        if (trial[color] === low) ties.push(color);
      }
      const color = ties[randInt(state, ties.length)];
      trial[color] += 2;
      colors.push(color, color);
    }
    for (let k = 0; k < need; k++) cells[pool[k]] = colors[k];
    const valid = countValid(state);
    if (!best || valid > best.valid) best = { valid, cells: pool.slice(0, need), colors };
    if (valid >= cfg.minValid) { best = { valid, cells: pool.slice(0, need), colors }; break; }
    for (let k = 0; k < need; k++) cells[pool[k]] = 0; // undo this layout and try again
  }
  // Re-apply the winner (it was undone if it was not the last attempt).
  best.cells.forEach((cell, k) => { cells[cell] = best.colors[k]; });
  state.counts = recount(cells, cfg.colors);
  state.lastFill = best.valid;
  return need;
}

function recount(cells, colors) {
  const counts = new Array(colors + 1).fill(0);
  for (let i = 0; i < cells.length; i++) if (cells[i]) counts[cells[i]]++;
  return counts;
}

/* ---------- creation ---------- */

export function createBoard(seed, config = {}) {
  const cfg = { ...DEFAULTS, ...config };
  const state = {
    cfg,
    seed: seed >>> 0,
    cols: cfg.cols,
    rows: cfg.rows,
    cells: new Uint8Array(cfg.cols * cfg.rows),
    counts: new Array(cfg.colors + 1).fill(0),
    rng: seed | 0,
    score: 0,
    taps: 0, // accepted actions that hit or missed (not hints)
    correct: 0,
    wrong: 0,
    chain: 0, // consecutive correct taps still alive
    lastT: -Infinity,
    bestChain: 0,
    hintsLeft: cfg.hints,
    wildLeft: cfg.wild,
    cleared: 0, // tiles removed in total
    refills: 0,
    boards: 0, // boards cleared completely in this round
    over: null, // null | 'cleared' | 'stuck' (set by the engine); sessions add 'time'
    log: [],
    lastFill: 0,
  };
  fill(state);
  if (state.lastFill < cfg.minValid) {
    throw new Error(`createBoard: no layout with ${cfg.minValid} valid taps for seed ${seed}`);
  }
  return state;
}

/** Copy of a game state (for Undo and tests). The log is copied too. */
export function cloneState(state) {
  return { ...state, cells: state.cells.slice(), counts: state.counts.slice(), log: state.log.map((e) => e.slice()) };
}

/**
 * Cheap copy of everything an action can change, for Undo. The log is not copied, only its length,
 * because actions only ever append to it. Restore with `restore`.
 */
export function snapshot(state) {
  const { cfg, log, cells, counts, ...scalars } = state;
  return { scalars, cells: cells.slice(), counts: counts.slice(), logLength: log.length };
}

/** Puts a state back the way `snapshot` found it (the PRNG position included, so refills repeat). */
export function restore(state, snap) {
  Object.assign(state, snap.scalars);
  state.cells = snap.cells.slice();
  state.counts = snap.counts.slice();
  state.log.length = snap.logLength;
}

/* ---------- combo ---------- */

/** Consecutive correct taps still alive at time t. */
export const comboLevel = (state, t) => (state.chain > 0 && t - state.lastT <= COMBO_WINDOW_MS ? state.chain : 0);

/** Multiplier (in tenths) the next normal tap would get at time t. */
export const nextMultiplier = (state, t) => MULT[Math.min(comboLevel(state, t), MULT.length - 1)];

/* ---------- actions ---------- */

/**
 * Tap empty cell (r, c) at active play time t (ms). `wild` uses the Wild Tap rules.
 * Returns { ok: false, reason } when the action is not accepted (nothing changes, nothing is logged),
 * otherwise { ok: true, hit, ... } with everything a UI needs to animate it.
 */
export function tap(state, r, c, t, wild = false) {
  const { cfg, cols, rows, cells } = state;
  if (state.over) return { ok: false, reason: 'over' };
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= rows || c < 0 || c >= cols) {
    return { ok: false, reason: 'range' };
  }
  if (cells[r * cols + c]) return { ok: false, reason: 'tile' };
  if (wild && state.wildLeft <= 0) return { ok: false, reason: 'no-wild' };

  const hits = wild ? reach(state, r, c) : matches(state, r, c);
  if (wild && hits.length < 2) return { ok: false, reason: 'wild-needs-two' };

  t = Math.floor(t);
  state.log.push([t, r, c, wild ? 1 : 0]);
  state.taps++;

  if (!hits.length) {
    state.wrong++;
    state.chain = 0;
    state.lastT = -Infinity;
    const penalty = Math.min(state.score, cfg.wrongPoints);
    state.score -= penalty;
    return { ok: true, hit: false, wild: false, r, c, removed: [], points: 0, penalty, mult: 0, timeDelta: -cfg.wrongMs || 0, over: null };
  }

  if (wild) state.wildLeft--;
  state.correct++;
  const alive = comboLevel(state, t);
  const mult = MULT[Math.min(alive, MULT.length - 1)];
  if (wild) {
    if (alive) state.lastT = t; // keeps the chain alive without growing it
  } else {
    state.chain = alive + 1;
    state.lastT = t;
    if (state.chain > state.bestChain) state.bestChain = state.chain;
  }

  const removed = hits.map((i) => ({ r: Math.floor(i / cols), c: i % cols, color: cells[i] }));
  const gone = new Set();
  for (const i of hits) {
    state.counts[cells[i]]--;
    gone.add(cells[i]);
    cells[i] = 0;
  }
  const refund = Math.max(0, cfg.tapBonusMs - cfg.tapBonusStepMs * Math.floor(state.cleared / cfg.tapBonusTiles));
  state.cleared += hits.length;

  let points = hits.length * mult;
  let colorBonuses = 0;
  for (const color of gone) if (state.counts[color] === 0) colorBonuses++;
  points += colorBonuses * COLOR_CLEAR_BONUS;

  let timeDelta = refund;
  let boardCleared = false;
  let refilled = null;
  if (isEmpty(state)) {
    boardCleared = true;
    points += BOARD_CLEAR_BONUS;
    timeDelta += cfg.clearBonusMs;
    state.boards++;
  }
  state.score += points;

  if (boardCleared && !cfg.refill) {
    state.over = 'cleared';
  } else if (boardCleared || countValid(state) === 0) {
    if (cfg.refill) {
      const before = cells.slice();
      fill(state);
      state.refills++;
      refilled = [];
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] && !before[i]) refilled.push({ r: Math.floor(i / cols), c: i % cols, color: cells[i] });
      }
      if (!refilled.length || countValid(state) === 0) state.over = 'stuck';
    } else {
      state.over = 'stuck';
    }
  }

  return { ok: true, hit: true, wild, r, c, removed, points, mult, colorBonuses, boardCleared, timeDelta, refilled, over: state.over };
}

/** Hint: the empty cell that clears the most tiles (ties: smallest row, then column). */
export function hint(state, t) {
  if (state.over) return null;
  if (state.hintsLeft <= 0) return null;
  let best = null;
  for (const move of findValidTaps(state)) if (!best || move.n > best.n) best = move;
  if (!best) return null;
  state.hintsLeft--;
  state.log.push([Math.floor(t), best.r, best.c, 2]);
  return { r: best.r, c: best.c, n: best.n, timeDelta: -state.cfg.hintCostMs || 0 };
}

/* ---------- end of round ---------- */

const starsFor = (cfg, score) => (cfg.stars ? cfg.stars.filter((limit) => score >= limit).length : 0);

/** Final numbers for a round: accuracy, accuracy bonus, stars. Does not change the state. */
export function summarize(state) {
  const { cfg } = state;
  const attempts = state.correct + state.wrong;
  const bonus = attempts >= MIN_ATTEMPTS_FOR_BONUS && state.correct * 100 >= 95 * attempts;
  const score = bonus ? Math.floor((state.score * 11) / 10) : state.score;
  const stars = starsFor(cfg, score);
  return {
    baseScore: state.score,
    score,
    accuracyBonus: bonus,
    accuracy: attempts ? Math.floor((state.correct * 100) / attempts) : 0,
    attempts,
    bestChain: state.bestChain,
    cleared: state.cleared,
    boards: state.boards,
    stars,
    nextStar: cfg.stars && stars < cfg.stars.length ? cfg.stars[stars] : null,
  };
}

/* ---------- replay ---------- */

/**
 * Runs a log from [t, r, c, kind] entries on a fresh board.
 * `valid` is false if an action was rejected, came after time ran out, or a hint differs from the engine's.
 */
export function replay(seed, config, log) {
  const state = createBoard(seed, config);
  let budget = state.cfg.limitMs;
  let valid = true;
  for (const [t, r, c, kind] of log) {
    if (state.over || (state.cfg.limitMs && t > budget)) { valid = false; break; }
    let res;
    if (kind === 2) {
      res = hint(state, t);
      if (!res || res.r !== r || res.c !== c) { valid = false; break; }
    } else {
      res = tap(state, r, c, t, kind === 1);
      if (!res.ok) { valid = false; break; }
    }
    budget += res.timeDelta;
  }
  return { state, valid };
}
