import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SlideRun, WALL, boardKey, canSlide, findGroups, legalDirs, parseLevel, play, shift, slide, solve, starsFor, toRows,
} from '../assets/games/color-tiles/js/slide.js';

// A level from a picture. "." empty, "#" blocker, "1".."6" tile, "a".."f" sticky tile of color 1..6.
const level = (board, limit = 10, extra = {}) => ({ id: 0, limit, board, stars: [limit, 1], ...extra });
const rows = (state) => toRows(state);

/* ---------- sliding ---------- */

test('every free tile slides as far as it goes and stops at tiles, blockers and the edge', () => {
  const s = parseLevel(level(['1.2..', '.#.3.', '4....']));
  const res = slide(s, 'L');
  assert.equal(res.ok, true);
  assert.deepEqual(rows(s), ['12...', '.#3..', '4....']);
  assert.equal(res.moved.length, 2);
  slide(s, 'R');
  assert.deepEqual(rows(s), ['...12', '.#..3', '....4']);
});

test('up and down slide whole columns', () => {
  const s = parseLevel(level(['..1', '.2.', '3..']));
  slide(s, 'U');
  assert.deepEqual(rows(s), ['321', '...', '...']);
  slide(s, 'D');
  assert.deepEqual(rows(s), ['...', '...', '321']);
});

test('a slide that moves nothing is refused, free, and not logged', () => {
  const s = parseLevel(level(['12.', '...', '...']));
  const before = boardKey(s.cells);
  const res = slide(s, 'L');
  assert.deepEqual(res, { ok: false, reason: 'blocked' });
  assert.equal(s.moves, 10);
  assert.equal(s.used, 0);
  assert.equal(s.log, '');
  assert.equal(boardKey(s.cells), before);
  assert.equal(canSlide(s, 'L'), false);
  assert.equal(canSlide(s, 'R'), true);
  assert.deepEqual(legalDirs(s), ['D', 'R']);
});

test('shift is the same on a raw array, and an unknown direction is refused', () => {
  const cells = new Uint8Array([0, 1, 0, 2]);
  assert.equal(shift(cells, 4, 1, 'L').length, 2);
  assert.deepEqual([...cells], [1, 2, 0, 0]);
  assert.equal(slide(parseLevel(level(['1.'])), 'X').reason, 'direction');
});

/* ---------- groups, bonus, win and loss ---------- */

test('four tiles of one color that touch clear after a slide, and give +2 moves', () => {
  const s = parseLevel(level(['11.1', '1...', '2..2'], 5));
  const res = slide(s, 'L');
  // row 0 becomes 111., so the L-shaped group of four (three in row 0 plus the tile under) clears
  assert.equal(res.groups.length, 1);
  assert.equal(res.groups[0].length, 4);
  assert.equal(res.bonus, 2);
  assert.equal(s.moves, 5 - 1 + 2);
  assert.equal(s.left, 2);
  assert.deepEqual(rows(s), ['....', '....', '22..']);
});

test('three tiles, or four that only touch diagonally, do not clear', () => {
  const three = parseLevel(level(['1.1.1', '.....', '2...2'], 5));
  assert.equal(slide(three, 'L').groups.length, 0);
  const diagonal = parseLevel(level(['1..', '.1.', '..1', '1..'], 5));
  assert.deepEqual(findGroups(diagonal.cells, diagonal.cols, diagonal.rows), []);
});

test('two groups in one slide give +4 and the move still costs 1', () => {
  const s = parseLevel(level(['1.11', '1.1.', '2.22', '2.2.', '3..3'], 6));
  const res = slide(s, 'L');
  assert.equal(res.groups.length, 2);
  assert.equal(res.bonus, 4);
  assert.equal(s.moves, 6 - 1 + 4);
});

test('clearing the last tile wins at once, even on the last move', () => {
  const s = parseLevel(level(['1.11', '1...'], 1));
  const res = slide(s, 'L');
  assert.equal(res.won, true);
  assert.equal(s.over, 'won');
  assert.equal(s.moves, 2, '1 move spent, +2 earned');
  assert.equal(slide(s, 'R').reason, 'over');
});

test('running out of moves with tiles left ends the level', () => {
  const s = parseLevel(level(['1.2', '...', '3.4', '...', '5.6'], 1));
  const res = slide(s, 'L');
  assert.equal(res.ok, true);
  assert.equal(s.over, 'moves');
  assert.equal(slide(s, 'R').ok, false);
});

test('only sticky tiles left means nothing can move: the level ends as stuck', () => {
  const s = parseLevel(level(['1.11', '1..a'], 9));
  const res = slide(s, 'L');
  assert.equal(res.groups.length, 1);
  assert.equal(s.left, 1);
  assert.deepEqual(legalDirs(s), []);
  assert.equal(s.over, 'stuck');
  assert.equal(slide(s, 'R').reason, 'over');
});

/* ---------- blockers and sticky tiles ---------- */

test('blockers never move and never clear, even in a long line of one color', () => {
  const s = parseLevel(level(['#1111'], 4));
  assert.equal(findGroups(s.cells, s.cols, s.rows)[0].length, 4);
  assert.equal(s.cells[0], WALL);
});

test('a sticky tile stays put and stops other tiles until a neighbor clears', () => {
  const s = parseLevel(level(['1a..2', '.....', '3...3'], 9));
  slide(s, 'L');
  assert.deepEqual(rows(s).slice(0, 1), ['1a2..'], 'the sticky tile did not move; the 2 stopped against it');
});

test('a neighbor clearing releases a sticky tile, and it moves from the next slide on', () => {
  const s = parseLevel(level(['.11.', '.11b', '....'], 9));
  const res = slide(s, 'D');
  assert.equal(res.ok, true);
  assert.equal(res.groups.length, 1);
  assert.equal(res.released.length, 1, 'the sticky tile beside the cleared group is freed');
  assert.equal(s.cells[7], 2, 'free now: no sticky flag, and it did not move in the same slide');
  assert.equal(slide(s, 'D').ok, true, 'and it can move');
});

test('a sticky tile does not move, even when everything around it does', () => {
  const s = parseLevel(level(['.11b', '....'], 9));
  slide(s, 'D');
  assert.equal(s.cells[3], 2 | 8);
  assert.equal(s.cells[7], 0);
});

test('a sticky tile can be part of a group', () => {
  const s = parseLevel(level(['a1.1', '1...'], 9));
  const res = slide(s, 'L');
  assert.equal(res.groups.length, 1);
  assert.equal(res.groups[0].length, 4);
  assert.equal(s.over, 'won');
});

/* ---------- SlideRun ---------- */

test('SlideRun: Undo takes back one slide and works after a loss', () => {
  const run = new SlideRun(level(['1.2', '...', '3.4', '...', '5.6'], 1));
  assert.equal(run.status, 'ready');
  assert.equal(run.canUndo, false);
  assert.equal(run.slide('L').ok, true);
  assert.equal(run.status, 'over');
  assert.equal(run.result.won, false);
  assert.equal(run.canUndo, true);
  assert.equal(run.undo(), true);
  assert.equal(run.status, 'ready');
  assert.equal(run.state.moves, 1);
  assert.equal(run.state.used, 0);
  assert.equal(run.result, null);
  assert.equal(run.undo(), false);
});

test('SlideRun: a win cannot be undone, and carries stars and the next threshold', () => {
  const run = new SlideRun(level(['1.11', '1...'], 4, { par: 1, stars: [3, 1] }));
  run.slide('L');
  assert.equal(run.result.won, true);
  assert.equal(run.result.stars, 3);
  assert.equal(run.result.nextStarAt, null);
  assert.equal(run.canUndo, false);
});

test('stars: [two, three] are slide counts; any win earns one', () => {
  const lv = { stars: [8, 5] };
  assert.equal(starsFor(lv, 5), 3);
  assert.equal(starsFor(lv, 6), 2);
  assert.equal(starsFor(lv, 8), 2);
  assert.equal(starsFor(lv, 9), 1);
});

/* ---------- solver ---------- */

test('solve finds the shortest win and play replays it', () => {
  const lv = level(['1.11', '1...'], 4);
  const out = solve(lv);
  assert.equal(out.solved, true);
  assert.equal(out.path, 'L');
  const { state, valid } = play(lv, out.path);
  assert.equal(valid, true);
  assert.equal(state.over, 'won');
});

test('solve reports an unwinnable level instead of looping', () => {
  const out = solve(level(['1.2', '3.4'], 5));
  assert.equal(out.solved, false);
  assert.equal(out.exhausted, false);
});
