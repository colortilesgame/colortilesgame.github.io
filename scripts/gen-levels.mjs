// Builds the 30 Slide levels (rencana 10.1 E) and writes them to disk.
//   node scripts/gen-levels.mjs            writes data/levels/color-tiles.json and content/levels/level-N.md
//   node scripts/gen-levels.mjs --check    rebuilds nothing; replays every stored solution and checks the table
//   node scripts/gen-levels.mjs --pages    rewrites only the content pages from the stored data (no solving)
//
// How a level is made: a seeded random board for the tier (grid, colors, blockers, sticky tiles from the table),
// then the solver. A board is kept only when the solver wins it, so every level is proven solvable. Levels 1-14 are
// searched exhaustively (breadth first), so `par` is the shortest possible solution (`exact: true`). Bigger boards
// use beam search: the solution is a proof of solvability and the par is the best one found (`exact: false`).
// Each tier makes more candidates than it needs, sorts them by par and spreads the levels across them, so
// difficulty rises inside a tier.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findGroups, parseLevel, play, slide, solve, solveBeam, starsFor, toRows } from '../assets/games/color-tiles/js/slide.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(root, 'data/levels/color-tiles.json');
const CONTENT = join(root, 'content/levels');
export const COLOR_NAMES = ['', 'red', 'blue', 'green', 'amber', 'purple', 'teal'];

// Table from rencana 10.1 E. `tiles` is the number of tiles to place (every color needs at least 4).
export const TIERS = [
  { from: 1, to: 1, cols: 3, rows: 3, colors: 2, blockers: 0, sticky: 0, tiles: 8, limit: 8 },
  { from: 2, to: 3, cols: 4, rows: 4, colors: 3, blockers: 0, sticky: 0, tiles: 12, limit: 12 },
  { from: 4, to: 8, cols: 5, rows: 5, colors: 4, blockers: 2, sticky: 0, tiles: 16, limit: 16 },
  { from: 9, to: 14, cols: 6, rows: 6, colors: 5, blockers: 3, sticky: 0, tiles: 20, limit: 20 },
  { from: 15, to: 20, cols: 7, rows: 7, colors: 6, blockers: 4, sticky: 0, tiles: 24, limit: 24 },
  { from: 21, to: 25, cols: 7, rows: 7, colors: 6, blockers: 6, sticky: 1, tiles: 24, limit: 22 },
  { from: 26, to: 30, cols: 8, rows: 8, colors: 6, blockers: 8, sticky: 2, tiles: 24, limit: 26 },
];
export const tierOf = (id) => TIERS.find((t) => id >= t.from && id <= t.to);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function candidate(tier, seed) {
  const rand = mulberry32(seed);
  const total = tier.cols * tier.rows;
  const cells = new Array(total).fill('.');
  const free = [...Array(total).keys()];
  const take = () => free.splice(Math.floor(rand() * free.length), 1)[0];
  for (let i = 0; i < tier.blockers; i++) cells[take()] = '#';
  const counts = new Array(tier.colors).fill(4);
  for (let n = tier.colors * 4; n < tier.tiles; n++) counts[Math.floor(rand() * tier.colors)]++;
  const placed = [];
  counts.forEach((count, k) => { for (let i = 0; i < count; i++) { const at = take(); cells[at] = String(k + 1); placed.push(at); } });
  for (let s = 0; s < tier.sticky; s++) {
    let at;
    do { at = placed[Math.floor(rand() * placed.length)]; } while (!/\d/.test(cells[at]));
    cells[at] = String.fromCharCode(96 + Number(cells[at]));
  }
  const board = [];
  for (let r = 0; r < tier.rows; r++) board.push(cells.slice(r * tier.cols, (r + 1) * tier.cols).join(''));
  return { id: 0, limit: tier.limit, board };
}

function solveAny(level) {
  const exact = solve(level, { maxNodes: 60000 });
  if (exact.solved) return { path: exact.path, exact: true };
  if (!exact.exhausted) return null; // the whole space was searched: unsolvable
  const beam = solveBeam(level, { width: 1500, maxDepth: 70 });
  return beam.solved ? { path: beam.path, exact: false } : null;
}

/** The solution replayed step by step, for the level guide pages: direction, groups cleared, moves left after it. */
function trace(level, path) {
  const state = parseLevel(level);
  const steps = [];
  for (const dir of path) {
    const res = slide(state, dir);
    if (!res.ok) throw new Error(`level ${level.id}: slide ${dir} refused while tracing`);
    const clears = new Map();
    for (const group of res.groups) clears.set(group[0].color, [...(clears.get(group[0].color) ?? []), group.length]);
    steps.push({ d: dir, clear: [...clears].map(([color, sizes]) => [color, ...sizes]), left: res.moves });
  }
  return steps;
}

function build() {
  const levels = [];
  for (const tier of TIERS) {
    const need = tier.to - tier.from + 1;
    const want = need === 1 ? 1 : need * 5;
    const pool = [];
    for (let attempt = 0; pool.length < want && attempt < want * 40; attempt++) {
      const seed = (tier.from * 100003 + attempt * 7919 + 17) >>> 0;
      const level = candidate(tier, seed);
      const state = parseLevel(level);
      if (findGroups(state.cells, state.cols, state.rows).length) continue; // would clear on the first slide
      const found = solveAny(level);
      if (!found || found.path.length < 2) continue;
      pool.push({ level, ...found, seed });
    }
    if (pool.length < need) throw new Error(`tier ${tier.from}-${tier.to}: only ${pool.length} solvable boards found`);
    pool.sort((a, b) => a.path.length - b.path.length || a.seed - b.seed);
    for (let k = 0; k < need; k++) {
      // Spread over the sorted pool: the first level of a tier gets one of the easiest boards, the last one of the hardest.
      const pick = need === 1 ? 0 : Math.round((k * (pool.length - 1)) / (need - 1) * 0.85 + (pool.length - 1) * 0.05);
      const chosen = pool.splice(Math.min(pick, pool.length - 1), 1)[0];
      const id = tier.from + k;
      const par = chosen.path.length;
      const level = {
        id,
        cols: tier.cols,
        rows: tier.rows,
        colors: tier.colors,
        blockers: tier.blockers,
        sticky: tier.sticky,
        limit: tier.limit,
        par,
        exact: chosen.exact,
        stars: [par + Math.max(2, Math.round(par * 0.3)), par],
        board: chosen.level.board,
        solution: chosen.path,
      };
      level.steps = trace(level, level.solution);
      levels.push(level);
    }
  }
  levels.sort((a, b) => a.id - b.id);
  return levels;
}

/* ---------- checks (also used by tests/slide.test.mjs) ---------- */

export function verify(levels) {
  const problems = [];
  if (levels.length !== 30) problems.push(`expected 30 levels, found ${levels.length}`);
  levels.forEach((level, index) => {
    const err = (m) => problems.push(`level ${level.id}: ${m}`);
    if (level.id !== index + 1) err('ids must be 1 to 30 in order');
    const tier = tierOf(level.id);
    if (!tier) return err('no tier in the table');
    if (level.cols !== tier.cols || level.rows !== tier.rows) err('grid differs from the table');
    if (level.limit !== tier.limit) err('move limit differs from the table');
    if (level.board.length !== level.rows || level.board.some((row) => row.length !== level.cols)) err('board does not match its grid');
    const joined = level.board.join('');
    const count = (re) => (joined.match(re) ?? []).length;
    if (count(/#/g) !== tier.blockers) err(`needs ${tier.blockers} blockers, has ${count(/#/g)}`);
    if (count(/[a-f]/g) !== tier.sticky) err(`needs ${tier.sticky} sticky tiles, has ${count(/[a-f]/g)}`);
    const colors = new Set([...joined].filter((c) => /[1-6a-f]/.test(c)).map((c) => (/\d/.test(c) ? Number(c) : c.charCodeAt(0) - 96)));
    if (colors.size !== tier.colors) err(`needs ${tier.colors} colors, has ${colors.size}`);
    for (const color of colors) {
      const n = count(new RegExp(`[${color}${String.fromCharCode(96 + color)}]`, 'g'));
      if (n < 4) err(`color ${color} has only ${n} tiles, a group needs 4`);
    }
    const start = parseLevel(level);
    if (findGroups(start.cells, start.cols, start.rows).length) err('the board already holds a group of 4');
    const { state, valid } = play(level, level.solution);
    if (!valid) err('the stored solution has a refused slide');
    else if (state.over !== 'won') err(`the stored solution ends as "${state.over}", not "won"`);
    else if (state.used !== level.par) err(`par is ${level.par} but the solution has ${state.used} slides`);
    if (!(level.stars[1] === level.par && level.stars[0] > level.par)) err('stars must be [two, three] with three = par');
    if (starsFor(level, level.par) !== 3) err('par does not earn 3 stars');
    if (level.steps.length !== level.par) err('steps do not match the solution');
  });
  return problems;
}

/* ---------- content pages ---------- */

const dateToday = () => new Date().toISOString().slice(0, 10);

function describe(level) {
  const size = `${level.cols}×${level.rows}`;
  const bits = [`${level.colors} colors`];
  if (level.blockers) bits.push(`${level.blockers} blockers`);
  if (level.sticky) bits.push(`${level.sticky} sticky tile${level.sticky > 1 ? 's' : ''}`);
  const solution = level.exact ? `the shortest solution (${level.par} slides)` : `a ${level.par}-slide solution`;
  let text = `Color Tiles Slide level ${level.id}: ${size} board, ${bits.join(', ')} and ${level.limit} moves. Walkthrough of ${solution} and tips for 3 stars.`;
  if (text.length > 155) text = text.replace('Color Tiles Slide level', 'Slide level');
  return text;
}

function page(level, date) {
  return `---
title: "Slide Level ${level.id}: Solution and Tips"
description: "${describe(level)}"
level: ${level.id}
date: ${date}
lastmod: ${date}
weight: ${level.id}
---
`;
}

function write(levels) {
  mkdirSync(dirname(DATA), { recursive: true });
  // One level per line keeps the diff readable and the file small (the steps are most of its size).
  writeFileSync(DATA, `{"version":1,"levels":[\n${levels.map((l) => JSON.stringify(l)).join(',\n')}\n]}\n`);
  mkdirSync(CONTENT, { recursive: true });
  const date = dateToday();
  for (const level of levels) {
    const file = join(CONTENT, `level-${level.id}.md`);
    // Keep the original publication date when a page already exists.
    let published = date;
    if (existsSync(file)) published = readFileSync(file, 'utf8').match(/^date: (\S+)$/m)?.[1] ?? date;
    writeFileSync(file, page(level, published).replace(/^lastmod: .*$/m, `lastmod: ${date}`));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const { levels } = JSON.parse(readFileSync(DATA, 'utf8'));
    const problems = verify(levels);
    problems.forEach((p) => console.error(`error ${p}`));
    console.log(`${levels.length} levels, ${problems.length} problems`);
    process.exit(problems.length ? 1 : 0);
  }
  if (process.argv.includes('--pages')) {
    const { levels } = JSON.parse(readFileSync(DATA, 'utf8'));
    write(levels);
    console.log(`rewrote ${levels.length} pages`);
    process.exit(0);
  }
  const started = Date.now();
  const levels = build();
  const problems = verify(levels);
  if (problems.length) { problems.forEach((p) => console.error(`error ${p}`)); process.exit(1); }
  write(levels);
  for (const l of levels) console.log(`level ${String(l.id).padStart(2)}  ${l.cols}x${l.rows}  par ${String(l.par).padStart(2)}${l.exact ? ' exact' : ' beam '}  limit ${l.limit}`);
  console.log(`wrote ${levels.length} levels in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
