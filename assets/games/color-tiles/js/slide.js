// Color Tiles, Slide mode. Pure: no DOM, no Date, no randomness. Rules: docs/aturan-color-tiles.md section 12.
// A level is data (assets/games/color-tiles/levels.json). Everything here is integer math on a byte array,
// so the browser, the build-time solver and the tests all get the same result.

export const MIN_GROUP = 4; // tiles of one color that touch (4 directions) clear together
export const GROUP_BONUS = 2; // extra moves for each group cleared by a slide
export const WALL = 32; // blocker: never moves, never clears
export const STICKY = 8; // flag added to a color: a sticky tile stays put until a neighbor clears

export const DIRS = {
  U: [-1, 0],
  D: [1, 0],
  L: [0, -1],
  R: [0, 1],
};
export const DIR_NAMES = { U: 'up', D: 'down', L: 'left', R: 'right' };

export const isTile = (v) => v > 0 && v < WALL;
export const colorOf = (v) => v & 7;
export const isSticky = (v) => v > 0 && v < WALL && (v & STICKY) !== 0;

/**
 * Board letters: "." empty, "#" blocker, "1".."6" a tile, "a".."f" a sticky tile of color 1..6.
 * Returns a fresh game state.
 */
export function parseLevel(level) {
  const rows = level.board.length;
  const cols = level.board[0].length;
  const cells = new Uint8Array(cols * rows);
  level.board.forEach((line, r) => {
    if (line.length !== cols) throw new Error(`level ${level.id}: row ${r} has ${line.length} columns, expected ${cols}`);
    [...line].forEach((ch, c) => {
      let v = 0;
      if (ch === '#') v = WALL;
      else if (ch >= '1' && ch <= '6') v = Number(ch);
      else if (ch >= 'a' && ch <= 'f') v = (ch.charCodeAt(0) - 96) | STICKY;
      else if (ch !== '.') throw new Error(`level ${level.id}: unknown character "${ch}"`);
      cells[r * cols + c] = v;
    });
  });
  const state = {
    id: level.id,
    cols,
    rows,
    cells,
    limit: level.limit,
    moves: level.limit, // moves left
    used: 0, // slides made
    groups: 0, // groups cleared so far
    left: 0,
    over: null, // null | 'won' | 'moves' | 'stuck'
    log: '', // slides made, as letters (U, D, L, R)
  };
  state.left = countTiles(cells);
  return state;
}

export function countTiles(cells) {
  let n = 0;
  for (let i = 0; i < cells.length; i++) if (isTile(cells[i])) n++;
  return n;
}

/** Board letters again, the inverse of parseLevel (used by the generator and by tests). */
export function toRows(state) {
  const out = [];
  for (let r = 0; r < state.rows; r++) {
    let line = '';
    for (let c = 0; c < state.cols; c++) {
      const v = state.cells[r * state.cols + c];
      if (v === 0) line += '.';
      else if (v === WALL) line += '#';
      else if (isSticky(v)) line += String.fromCharCode(96 + colorOf(v));
      else line += String(v);
    }
    out.push(line);
  }
  return out;
}

export function cloneState(state) {
  return { ...state, cells: state.cells.slice() };
}

/** Compact key of a board (colors, sticky flags and blockers). Equal boards give equal keys. */
export const boardKey = (cells) => String.fromCharCode.apply(null, cells);

/* ---------- sliding ---------- */

// For a direction, the cells of each line ordered from the front (where tiles travel to) to the back.
const lineCache = new Map();
function lines(cols, rows, dir) {
  const id = `${cols}x${rows}${dir}`;
  let out = lineCache.get(id);
  if (out) return out;
  out = [];
  if (dir === 'L' || dir === 'R') {
    for (let r = 0; r < rows; r++) {
      const line = [];
      for (let k = 0; k < cols; k++) line.push(r * cols + (dir === 'L' ? k : cols - 1 - k));
      out.push(line);
    }
  } else {
    for (let c = 0; c < cols; c++) {
      const line = [];
      for (let k = 0; k < rows; k++) line.push((dir === 'U' ? k : rows - 1 - k) * cols + c);
      out.push(line);
    }
  }
  lineCache.set(id, out);
  return out;
}

/**
 * Moves every free tile as far as it goes toward `dir`. Blockers, the edge, other tiles and sticky tiles stop it.
 * Changes `cells` and returns the list of moves [{ from, to }] (empty when nothing can move).
 */
export function shift(cells, cols, rows, dir) {
  const moves = [];
  for (const line of lines(cols, rows, dir)) {
    let write = 0;
    for (let k = 0; k < line.length; k++) {
      const v = cells[line[k]];
      if (v === 0) continue;
      if (v === WALL || isSticky(v)) { write = k + 1; continue; }
      if (write !== k) {
        cells[line[write]] = v;
        cells[line[k]] = 0;
        moves.push({ from: line[k], to: line[write] });
      }
      write++;
    }
  }
  return moves;
}

/** Whether a slide in `dir` would move anything. Does not change the state. */
export function canSlide(state, dir) {
  const probe = state.cells.slice();
  return shift(probe, state.cols, state.rows, dir).length > 0;
}

export const legalDirs = (state) => Object.keys(DIRS).filter((d) => canSlide(state, d));

/** Finds groups of 4 or more same-color tiles that touch. Returns arrays of cell indices. */
export function findGroups(cells, cols, rows) {
  const seen = new Uint8Array(cells.length);
  const out = [];
  const stack = [];
  for (let start = 0; start < cells.length; start++) {
    const v = cells[start];
    if (seen[start] || !isTile(v)) continue;
    const color = colorOf(v);
    const group = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      group.push(i);
      const r = Math.floor(i / cols);
      const c = i % cols;
      const next = [];
      if (r > 0) next.push(i - cols);
      if (r < rows - 1) next.push(i + cols);
      if (c > 0) next.push(i - 1);
      if (c < cols - 1) next.push(i + 1);
      for (const j of next) {
        if (!seen[j] && isTile(cells[j]) && colorOf(cells[j]) === color) { seen[j] = 1; stack.push(j); }
      }
    }
    if (group.length >= MIN_GROUP) out.push(group.sort((a, b) => a - b));
  }
  return out;
}

/** Releases sticky tiles next to the given cleared cells. Returns the released cell indices. */
function release(cells, cols, rows, cleared) {
  const freed = [];
  for (const i of cleared) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const near = [];
    if (r > 0) near.push(i - cols);
    if (r < rows - 1) near.push(i + cols);
    if (c > 0) near.push(i - 1);
    if (c < cols - 1) near.push(i + 1);
    for (const j of near) {
      if (isSticky(cells[j])) { cells[j] &= ~STICKY; freed.push(j); }
    }
  }
  return freed;
}

/**
 * One slide. Returns { ok: false, reason } when it is refused ('over', 'blocked': nothing would move; nothing changes),
 * otherwise { ok: true, dir, moved, groups: [[{ r, c, color }]], bonus, released, won, over, moves }.
 * Cost: 1 move per slide. Each group cleared gives +2 moves. Won when no tile is left.
 */
export function slide(state, dir) {
  if (state.over) return { ok: false, reason: 'over' };
  if (!DIRS[dir]) return { ok: false, reason: 'direction' };
  const { cols, rows, cells } = state;
  const moved = shift(cells, cols, rows, dir);
  if (!moved.length) return { ok: false, reason: 'blocked' };

  state.used++;
  state.moves--;
  state.log += dir;

  const found = findGroups(cells, cols, rows);
  const gone = [];
  const groups = found.map((group) => group.map((i) => ({ r: Math.floor(i / cols), c: i % cols, color: colorOf(cells[i]) })));
  for (const group of found) for (const i of group) { gone.push(i); cells[i] = 0; }
  const released = release(cells, cols, rows, gone).map((i) => ({ r: Math.floor(i / cols), c: i % cols }));
  const bonus = found.length * GROUP_BONUS;
  state.moves += bonus;
  state.groups += found.length;
  state.left -= gone.length;

  if (state.left === 0) state.over = 'won';
  else if (state.moves <= 0) state.over = 'moves';
  else if (!legalDirs(state).length) state.over = 'stuck';

  return {
    ok: true,
    dir,
    moved: moved.map(({ from, to }) => ({ from: { r: Math.floor(from / cols), c: from % cols }, to: { r: Math.floor(to / cols), c: to % cols } })),
    groups,
    bonus,
    released,
    won: state.over === 'won',
    over: state.over,
    moves: state.moves,
  };
}

/** Runs a string of slides ("LURD") on a fresh copy of a level. `valid` is false when a slide was refused. */
export function play(level, letters) {
  const state = parseLevel(level);
  let valid = true;
  for (const dir of letters) {
    const res = slide(state, dir);
    if (!res.ok) { valid = false; break; }
  }
  return { state, valid };
}

/* ---------- stars ---------- */

/** Stars for a solved level. `level.stars` is [two, three]: the most slides allowed for 2 and for 3 stars. Any win earns 1. */
export function starsFor(level, used) {
  const [two, three] = level.stars;
  if (used <= three) return 3;
  if (used <= two) return 2;
  return 1;
}

/* ---------- solver ---------- */

/**
 * Breadth-first search over distinct boards. A board can be reached with different amounts of moves left
 * (groups give moves back), so a board is expanded again only when it comes back with more moves left.
 * Returns { solved, path, nodes, exhausted }: `path` is the shortest winning string of slides.
 */
export function solve(level, { maxNodes = 300000 } = {}) {
  const start = parseLevel(level);
  const best = new Map([[boardKey(start.cells), start.moves]]);
  let frontier = [{ state: start, path: '' }];
  let nodes = 0;
  while (frontier.length) {
    const next = [];
    for (const { state, path } of frontier) {
      for (const dir of ['L', 'U', 'R', 'D']) {
        const child = cloneState(state);
        const res = slide(child, dir);
        if (!res.ok) continue;
        nodes++;
        if (child.over === 'won') return { solved: true, path: path + dir, nodes, exhausted: false };
        if (child.over) continue;
        const key = boardKey(child.cells);
        if ((best.get(key) ?? -1) >= child.moves) continue;
        best.set(key, child.moves);
        next.push({ state: child, path: path + dir });
        if (nodes >= maxNodes) return { solved: false, path: null, nodes, exhausted: true };
      }
    }
    frontier = next;
  }
  return { solved: false, path: null, nodes, exhausted: false };
}

/**
 * Beam search for the bigger levels, where the exact search is too slow. Keeps the `width` most promising boards
 * per layer (fewer tiles left, tiles of one color closer together, more moves left). Finds a winning string of slides
 * or gives up. The string is a proof that the level can be solved, not always the shortest one.
 */
export function solveBeam(level, { width = 1500, maxDepth = 60 } = {}) {
  const start = parseLevel(level);
  const seen = new Map([[boardKey(start.cells), start.moves]]);
  let layer = [{ state: start, path: '' }];
  let nodes = 0;
  for (let depth = 0; depth < maxDepth && layer.length; depth++) {
    const next = [];
    for (const { state, path } of layer) {
      for (const dir of ['L', 'U', 'R', 'D']) {
        const child = cloneState(state);
        const res = slide(child, dir);
        if (!res.ok) continue;
        nodes++;
        if (child.over === 'won') return { solved: true, path: path + dir, nodes };
        if (child.over) continue;
        const key = boardKey(child.cells);
        if ((seen.get(key) ?? -1) >= child.moves) continue;
        seen.set(key, child.moves);
        next.push({ state: child, path: path + dir, score: promise(child) });
      }
    }
    next.sort((a, b) => a.score - b.score);
    layer = next.slice(0, width);
  }
  return { solved: false, path: null, nodes };
}

// Lower is better. Tiles left dominates; then how far each tile is from its nearest same-color tile; then moves left.
function promise(state) {
  const { cells, cols } = state;
  const byColor = [[], [], [], [], [], [], []];
  for (let i = 0; i < cells.length; i++) if (isTile(cells[i])) byColor[colorOf(cells[i])].push(i);
  let spread = 0;
  for (const list of byColor) {
    for (const a of list) {
      let near = 99;
      for (const b of list) {
        if (a === b) continue;
        const d = Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) + Math.abs((a % cols) - (b % cols));
        if (d < near) near = d;
      }
      if (near < 99) spread += near;
    }
  }
  return state.left * 1000 + spread * 8 - state.moves * 6;
}

/* ---------- one attempt at a level ---------- */

/**
 * A play-through of one level: owns the state, Undo and the result. No clock, so no DOM and no timers.
 * Undo is unlimited (it takes back one accepted slide) and also works after running out of moves,
 * because the stars come from the length of the solution you end with, not from how many tries it took.
 */
export class SlideRun {
  constructor(level) {
    this.level = level;
    this.restart();
  }

  restart() {
    this.state = parseLevel(this.level);
    this._undo = [];
    this.result = null;
  }

  /** 'ready' before the first slide, 'playing', then 'over'. */
  get status() {
    if (this.state.over) return 'over';
    return this.state.used ? 'playing' : 'ready';
  }

  get canUndo() { return this._undo.length > 0 && this.state.over !== 'won'; }

  /** Stars you would get for a win with `used` slides. */
  stars(used = this.state.used) { return starsFor(this.level, used); }

  slide(dir) {
    if (this.state.over) return { ok: false, reason: 'over' };
    const before = { cells: this.state.cells.slice(), moves: this.state.moves, used: this.state.used, groups: this.state.groups, left: this.state.left, log: this.state.log };
    const res = slide(this.state, dir);
    if (!res.ok) return res;
    this._undo.push(before);
    if (this.state.over) this.result = this.finish();
    return res;
  }

  undo() {
    if (!this.canUndo) return false;
    Object.assign(this.state, this._undo.pop(), { over: null });
    this.result = null;
    return true;
  }

  finish() {
    const { state, level } = this;
    const won = state.over === 'won';
    return {
      won,
      reason: state.over,
      id: level.id,
      used: state.used,
      par: level.par,
      limit: level.limit,
      movesLeft: Math.max(0, state.moves),
      stars: won ? starsFor(level, state.used) : 0,
      nextStarAt: won && starsFor(level, state.used) < 3 ? (starsFor(level, state.used) === 2 ? level.stars[1] : level.stars[0]) : null,
      left: state.left,
      log: state.log,
    };
  }
}
