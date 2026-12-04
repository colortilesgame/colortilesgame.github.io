import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardHash, findValidTaps, matchCount } from '../assets/games/color-tiles/js/engine.js';
import { MODES, Session, configFor } from '../assets/games/color-tiles/js/modes.js';

const clock = () => {
  const c = { t: 1000, now: () => c.t, advance: (ms) => { c.t += ms; } };
  return c;
};
const wrongCell = (state) => {
  for (let i = 0; i < state.cells.length; i++) {
    if (!state.cells[i] && !matchCount(state, Math.floor(i / state.cols), i % state.cols)) return [Math.floor(i / state.cols), i % state.cols];
  }
  throw new Error('no wrong cell on this board');
};
const tileCell = (state) => {
  const i = state.cells.findIndex((v) => v > 0);
  return [Math.floor(i / state.cols), i % state.cols];
};

test('daily is 8x10 everywhere; classic and zen follow the screen', () => {
  assert.deepEqual([configFor('daily', true).cols, configFor('daily', true).rows], [8, 10]);
  assert.deepEqual([configFor('daily', false).cols, configFor('daily', false).rows], [8, 10]);
  assert.deepEqual([configFor('classic', true).cols, configFor('classic', true).rows], [10, 8]);
  assert.deepEqual([configFor('classic', false).cols, configFor('classic', false).rows], [8, 10]);
  assert.deepEqual([configFor('zen', true).cols, configFor('zen', true).rows], [10, 8]);
  assert.throws(() => configFor('nope', true));
});

test('the clock does not start until the first accepted tap', () => {
  const c = clock();
  const s = new Session('classic', 11, false, c.now);
  c.advance(30000);
  assert.equal(s.remaining(), 120000);
  assert.equal(s.status, 'ready');
  const [r, col] = tileCell(s.state);
  assert.equal(s.tap(r, col).reason, 'tile');
  assert.equal(s.status, 'ready', 'a rejected tap does not start the clock');
  const move = findValidTaps(s.state)[0];
  assert.equal(s.tap(move.r, move.c).hit, true);
  assert.equal(s.status, 'running');
  c.advance(10000);
  assert.equal(s.remaining(), 110000);
});

test('a wrong tap costs 5 seconds and ends the round when that uses up the clock', () => {
  const c = clock();
  const s = new Session('classic', 12, false, c.now);
  const move = findValidTaps(s.state)[0];
  s.tap(move.r, move.c);
  c.advance(10000);
  const [r, col] = wrongCell(s.state);
  assert.equal(s.tap(r, col).timeDelta, -5000);
  assert.equal(s.remaining(), 120000 - 10000 - 5000);
  c.advance(104000);
  assert.equal(s.status, 'running');
  const [r2, c2] = wrongCell(s.state);
  s.tap(r2, c2);
  assert.equal(s.status, 'over');
  assert.equal(s.result.reason, 'time');
});

test('pause stops the clock and a paused session refuses taps', () => {
  const c = clock();
  const s = new Session('classic', 13, false, c.now);
  const move = findValidTaps(s.state)[0];
  s.tap(move.r, move.c);
  c.advance(5000);
  assert.equal(s.pause(), true);
  c.advance(60000);
  assert.equal(s.remaining(), 115000);
  assert.equal(s.tap(0, 0).reason, 'paused');
  assert.equal(s.resume(), true);
  c.advance(1000);
  assert.equal(s.remaining(), 114000);
  assert.equal(s.pause() && s.pause(), false, 'pausing twice is a no-op');
});

test('tick ends the round when time is up and the result carries the replay log', () => {
  const c = clock();
  const s = new Session('classic', 14, false, c.now);
  const move = findValidTaps(s.state)[0];
  s.tap(move.r, move.c);
  c.advance(119999);
  assert.equal(s.tick(), false);
  c.advance(2);
  assert.equal(s.tick(), true);
  assert.equal(s.result.reason, 'time');
  assert.equal(s.result.log.length, 1);
  assert.equal(s.result.seed, 14);
  assert.equal(s.tap(0, 0).reason, 'over');
});

test('hint and wild need a running clock; a hint costs its charge and 3 seconds', () => {
  const c = clock();
  const s = new Session('classic', 15, false, c.now);
  assert.equal(s.hint(), null);
  assert.equal(s.tap(...wrongCell(s.state), true).reason, 'not-running');
  assert.equal(s.status, 'ready');
  const move = findValidTaps(s.state)[0];
  s.tap(move.r, move.c);
  c.advance(1000);
  const before = s.remaining();
  const h = s.hint();
  assert.ok(h);
  assert.equal(s.remaining(), before - 3000);
  assert.equal(s.state.hintsLeft, 1);
});

test('zen has no clock, no penalty and unlimited hints', () => {
  const c = clock();
  const s = new Session('zen', 16, true, c.now);
  const move = findValidTaps(s.state)[0];
  s.tap(move.r, move.c);
  c.advance(10 ** 7);
  assert.equal(s.remaining(), Infinity);
  assert.equal(s.tick(), false);
  assert.equal(s.tap(...wrongCell(s.state)).timeDelta, 0);
  for (let i = 0; i < 5; i++) assert.ok(s.hint());
  assert.equal(s.finish('quit').stars, 0);
});

test('daily ends when no move is left instead of refilling', () => {
  assert.equal(MODES.daily.refill, false);
  assert.equal(MODES.classic.refill, true);
  const c = clock();
  const s = new Session('daily', 17, true, c.now);
  let guard = 0;
  while (s.status !== 'over' && guard++ < 200) {
    const move = findValidTaps(s.state)[0];
    if (!move) break;
    c.advance(100);
    s.tap(move.r, move.c);
  }
  assert.equal(s.status, 'over');
  assert.ok(['stuck', 'cleared'].includes(s.result.reason));
  assert.equal(s.state.refills, 0);
});

test('zen Undo takes back hits, misses and Wild taps, without limit', () => {
  const c = clock();
  const s = new Session('zen', 21, true, c.now);
  assert.equal(s.canUndo, false, 'nothing to undo before the first tap');
  const hashes = [boardHash(s.state)];
  const scores = [0];
  let taps = 0;
  while (taps < 25 && s.status !== 'over') {
    const move = findValidTaps(s.state)[0];
    assert.ok(move);
    c.advance(400);
    s.tap(move.r, move.c);
    hashes.push(boardHash(s.state));
    scores.push(s.state.score);
    taps++;
  }
  assert.equal(s.canUndo, true);
  for (let k = taps; k > 0; k--) {
    assert.equal(s.undo(), true);
    assert.equal(boardHash(s.state), hashes[k - 1], `board after undoing tap ${k}`);
    assert.equal(s.state.score, scores[k - 1]);
    assert.equal(s.state.log.length, k - 1, 'the replay log shrinks with the board');
  }
  assert.equal(s.undo(), false, 'back at the start there is nothing left');
  assert.equal(s.state.correct + s.state.wrong, 0);
});

test('zen Undo reverses a miss (accuracy and chain) and a Wild tap', () => {
  const c = clock();
  const s = new Session('zen', 22, false, c.now);
  const first = findValidTaps(s.state)[0];
  s.tap(first.r, first.c);
  const afterFirst = { hash: boardHash(s.state), correct: s.state.correct, chain: s.state.chain };
  s.tap(...wrongCell(s.state));
  assert.equal(s.state.wrong, 1);
  assert.equal(s.state.chain, 0);
  assert.equal(s.undo(), true);
  assert.deepEqual({ hash: boardHash(s.state), correct: s.state.correct, chain: s.state.chain }, afterFirst);
  assert.equal(s.state.wrong, 0);
  const move = findValidTaps(s.state)[0];
  assert.equal(s.tap(move.r, move.c, true).hit, true, 'Wild tap');
  assert.notEqual(boardHash(s.state), afterFirst.hash);
  assert.equal(s.undo(), true);
  assert.equal(boardHash(s.state), afterFirst.hash);
});

test('after Undo the same tap gives the same result, refills included', () => {
  const c = clock();
  const s = new Session('zen', 23, true, c.now);
  let guard = 0;
  let refillTap = null;
  while (!refillTap && guard++ < 400) {
    const move = findValidTaps(s.state)[0];
    c.advance(300);
    const before = s.state.refills;
    const res = s.tap(move.r, move.c);
    if (s.state.refills > before) refillTap = { move, res };
  }
  assert.ok(refillTap, 'a refill happened');
  const after = { hash: boardHash(s.state), score: s.state.score };
  assert.equal(s.undo(), true);
  assert.notEqual(boardHash(s.state), after.hash);
  const { move } = refillTap;
  s.tap(move.r, move.c);
  assert.deepEqual({ hash: boardHash(s.state), score: s.state.score }, after, 'the refill repeats exactly');
});

test('Undo is only for Zen and only while the round runs', () => {
  const c = clock();
  const classic = new Session('classic', 24, false, c.now);
  const move = findValidTaps(classic.state)[0];
  classic.tap(move.r, move.c);
  assert.equal(classic.canUndo, false);
  assert.equal(classic.undo(), false);
  const daily = new Session('daily', 24, false, c.now);
  const dm = findValidTaps(daily.state)[0];
  daily.tap(dm.r, dm.c);
  assert.equal(daily.undo(), false, 'Daily has no Undo');

  const zen = new Session('zen', 24, false, c.now);
  assert.equal(zen.undo(), false, 'ready: nothing yet');
  const zm = findValidTaps(zen.state)[0];
  zen.tap(zm.r, zm.c);
  zen.pause();
  assert.equal(zen.canUndo, false, 'paused');
  assert.equal(zen.undo(), false);
  zen.resume();
  assert.equal(zen.undo(), true);
});

test('Daily sessions carry their UTC day and practice flag', () => {
  const c = clock();
  const a = new Session('daily', 1, false, c.now, { day: '20261129', practice: false });
  assert.equal(a.day, '20261129');
  assert.equal(a.practice, false);
  const b = new Session('daily', 1, false, c.now, { day: '20261129', practice: true });
  assert.equal(b.practice, true);
  assert.equal(boardHash(a.state), boardHash(b.state), 'practice plays the same board as the official run');
  assert.equal(new Session('classic', 1, false, c.now).day, null);
});
