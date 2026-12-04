import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BOARD_CLEAR_BONUS, COLOR_CLEAR_BONUS, boardHash, cloneState, comboLevel, createBoard, dailySeed,
  findValidTaps, hashString, hint, nextMultiplier, replay, restore, snapshot, summarize, tap, tileCount, utcDay,
} from '../assets/games/color-tiles/js/engine.js';
import { lcg, make } from './helpers.mjs';

/* ---------- seeds ---------- */

test('hashString is FNV-1a 32-bit', () => {
  assert.equal(hashString(''), 0x811c9dc5);
  assert.equal(hashString('a'), 0xe40c292c);
  assert.equal(hashString('foobar'), 0xbf9cf968);
});

test('daily seed depends on the UTC day only', () => {
  assert.equal(utcDay(new Date(Date.UTC(2026, 11, 1, 23, 59, 59))), '20261201');
  assert.equal(utcDay(new Date(Date.UTC(2026, 0, 5, 0, 0, 0))), '20260105');
  assert.equal(dailySeed('20261201'), dailySeed('20261201'));
  assert.notEqual(dailySeed('20261201'), dailySeed('20261202'));
});

/* ---------- tap rules ---------- */

test('a tap clears the nearest pair, skipping empty cells', () => {
  const s = make([
    '4.1.4',
    '.....',
    '2.x.2',
    '.....',
    '4.3.4',
  ]);
  const res = tap(s, 2, 2, 0);
  assert.equal(res.hit, true);
  assert.deepEqual(res.removed.map(({ r, c }) => [r, c]), [[2, 0], [2, 4]]);
  assert.equal(res.mult, 10);
  assert.equal(res.points, 2 * 10 + COLOR_CLEAR_BONUS); // color 2 is gone
  assert.equal(s.cells[2 * 5 + 0], 0, 'cleared cells stay empty (no gravity)');
  assert.equal(s.cells[0 * 5 + 2], 1, 'unmatched tiles stay');
});

test('every color with two tiles in reach is cleared together', () => {
  const s = make([
    '3...3',
    '..1..',
    '.2x2.',
    '..1..',
    '3...3',
  ]);
  const res = tap(s, 2, 2, 0);
  assert.equal(res.removed.length, 4);
  assert.equal(res.points, 4 * 10 + 2 * COLOR_CLEAR_BONUS);
});

test('three of a kind clear, the odd tile stays', () => {
  const s = make([
    '1...1',
    '..1..',
    '.1x1.',
    '..2..',
    '2...2',
  ]);
  const res = tap(s, 2, 2, 0);
  assert.deepEqual(res.removed.map(({ color }) => color), [1, 1, 1]);
  assert.equal(s.cells[3 * 5 + 2], 2);
  assert.equal(res.points, 30);
});

test('a miss costs time, resets the chain and changes nothing else', () => {
  const s = make(['.1.', '3x4', '.2.', '1.1'], { wrongMs: 5000 });
  s.chain = 3; s.lastT = 0;
  const before = s.cells.slice();
  const res = tap(s, 1, 1, 100);
  assert.equal(res.hit, false);
  assert.equal(res.timeDelta, -5000);
  assert.equal(s.wrong, 1);
  assert.equal(s.chain, 0);
  assert.deepEqual([...s.cells], [...before]);
});

test('tapping a tile or leaving the board is ignored and not logged', () => {
  const s = make(['1.1', '...', '2.2']);
  assert.deepEqual(tap(s, 0, 0, 0), { ok: false, reason: 'tile' });
  assert.deepEqual(tap(s, 9, 9, 0), { ok: false, reason: 'range' });
  assert.deepEqual(tap(s, 0.5, 1, 0), { ok: false, reason: 'range' });
  assert.equal(s.taps, 0);
  assert.equal(s.log.length, 0);
});

/* ---------- combo and score ---------- */

// Six independent pairs in rows 0, 2, 4, ... so every tap is isolated.
const GROUPS = ['1.1', '...', '2.2', '...', '3.3', '...', '4.4', '...', '5.5', '...', '6.6'];

test('combo multiplier climbs 1.0, 1.2, 1.5, 2.0 and stops there', () => {
  const s = make([...GROUPS, '...', '1.1', '...', '2.2']);
  const mults = [0, 2, 4, 6, 8, 10].map((r, k) => tap(s, r, 1, k * 1000).mult);
  assert.deepEqual(mults, [10, 12, 15, 20, 20, 20]);
  assert.equal(s.bestChain, 6);
});

test('combo window is 2500 ms, inclusive', () => {
  const a = make([...GROUPS, '...', '1.1', '...', '2.2']);
  tap(a, 0, 1, 0);
  assert.equal(tap(a, 2, 1, 2500).mult, 12);
  const b = make([...GROUPS, '...', '1.1', '...', '2.2']);
  tap(b, 0, 1, 0);
  assert.equal(tap(b, 2, 1, 2501).mult, 10);
});

test('a miss in the middle of a streak resets the multiplier', () => {
  const s = make([...GROUPS, '...', '1.1', '...', '2.2']);
  tap(s, 0, 1, 0);
  tap(s, 2, 1, 500);
  assert.equal(tap(s, 1, 1, 900).hit, false);
  assert.equal(tap(s, 4, 1, 1200).mult, 10);
});

test('nextMultiplier and comboLevel follow the window', () => {
  const s = make([...GROUPS, '...', '1.1', '...', '2.2']);
  assert.equal(nextMultiplier(s, 0), 10);
  tap(s, 0, 1, 1000);
  assert.equal(comboLevel(s, 3000), 1);
  assert.equal(nextMultiplier(s, 3000), 12);
  assert.equal(nextMultiplier(s, 3501), 10);
});

test('clearing the last tiles gives the board bonus, clock bonus and ends a no-refill round', () => {
  const s = make(['1.1', '...', '2.2'], { clearBonusMs: 10000 });
  const a = tap(s, 0, 1, 0);
  assert.equal(a.points, 20 + COLOR_CLEAR_BONUS);
  assert.equal(a.over, null);
  const b = tap(s, 2, 1, 500);
  assert.equal(b.boardCleared, true);
  assert.equal(b.points, 24 + COLOR_CLEAR_BONUS + BOARD_CLEAR_BONUS);
  assert.equal(b.timeDelta, 10000);
  assert.equal(b.over, 'cleared');
  assert.equal(s.over, 'cleared');
  assert.deepEqual(tap(s, 0, 1, 900), { ok: false, reason: 'over' });
});

test('with no valid tap left, a no-refill round ends as stuck', () => {
  const s = make(['1.1', '...', '2..']);
  assert.equal(tap(s, 0, 1, 0).over, 'stuck');
});

test('summarize: accuracy bonus needs 95 percent and 10 attempts', () => {
  const s = make(['1.1'], { stars: [100, 200, 300] });
  s.score = 1000; s.correct = 19; s.wrong = 1;
  assert.deepEqual([summarize(s).accuracy, summarize(s).score, summarize(s).accuracyBonus], [95, 1100, true]);
  s.correct = 18; s.wrong = 1; // 94.7 percent
  assert.equal(summarize(s).accuracyBonus, false);
  s.correct = 9; s.wrong = 0; // perfect, but only 9 attempts
  assert.equal(summarize(s).score, 1000);
  s.correct = 0; s.wrong = 0;
  assert.equal(summarize(s).accuracy, 0);
});

test('summarize: stars and the next threshold', () => {
  const s = make(['1.1'], { stars: [1000, 2000, 3000] });
  s.score = 2500;
  const r = summarize(s);
  assert.equal(r.stars, 2);
  assert.equal(r.nextStar, 3000);
  s.score = 3000;
  assert.equal(summarize(s).stars, 3);
  assert.equal(summarize(s).nextStar, null);
  assert.equal(summarize(make(['1.1'], { stars: null })).stars, 0);
});

/* ---------- refill ---------- */

test('a stuck board is refilled with valid moves when refill is on', () => {
  const s = createBoard(7, { refill: true, clearBonusMs: 10000 });
  // Leave one pair plus one lone tile, then clear the pair: stuck.
  s.cells.fill(0); s.counts.fill(0);
  const put = (r, c, color) => { s.cells[r * s.cols + c] = color; s.counts[color]++; };
  put(0, 0, 1); put(0, 2, 1); put(5, 5, 2);
  const res = tap(s, 0, 1, 0);
  assert.equal(res.hit, true);
  assert.ok(res.refilled.length >= 2, 'tiles were added');
  assert.equal(res.over, null);
  assert.ok(findValidTaps(s).length >= 1);
  assert.equal(s.refills, 1);
  assert.equal(res.timeDelta, 0, 'a refill after a stuck board gives no clock bonus');
});

test('clearing the whole board refills it and pays the clock bonus', () => {
  const s = createBoard(8, { refill: true, clearBonusMs: 10000 });
  s.cells.fill(0); s.counts.fill(0);
  s.cells[0] = 3; s.cells[2] = 3; s.counts[3] = 2;
  const res = tap(s, 0, 1, 0);
  assert.equal(res.boardCleared, true);
  assert.equal(res.timeDelta, 10000);
  assert.ok(tileCount(s) >= 40);
  assert.ok(findValidTaps(s).length >= s.cfg.minValid);
});

/* ---------- Wild and Hint ---------- */

test('Wild Tap clears every tile in reach, once, without touching the chain', () => {
  const s = make(['.1.', '3x4', '.2.', '5.5'], { wild: 1 });
  s.chain = 2; s.lastT = 1000;
  const res = tap(s, 1, 1, 1500, true);
  assert.equal(res.removed.length, 4);
  assert.equal(res.mult, 15, 'uses the multiplier that is already running');
  assert.equal(s.chain, 2, 'chain does not grow');
  assert.equal(s.lastT, 1500, 'but stays alive');
  assert.equal(s.wildLeft, 0);
  assert.equal(tap(s, 1, 1, 1600, true).reason, 'no-wild');
});

test('Wild Tap with fewer than two tiles in reach is refused and free', () => {
  const s = make(['1..', '.x.', '...', '2.2'], { wild: 1 });
  assert.deepEqual(tap(s, 1, 1, 0, true), { ok: false, reason: 'wild-needs-two' });
  assert.equal(s.wildLeft, 1);
  assert.equal(s.log.length, 0);
});

test('Wild Tap does not restart a dead chain', () => {
  const s = make(['.1.', '3x4', '.2.', '5.5'], { wild: 1 });
  s.chain = 2; s.lastT = 0;
  tap(s, 1, 1, 9000, true);
  assert.equal(s.lastT, 0);
  assert.equal(comboLevel(s, 9000), 0);
});

test('Hint picks the move that clears the most tiles and spends a charge', () => {
  const s = make(['1.1.2', '.....', '3.3.2', '.....', '4.4.4'], { hints: 2, hintCostMs: 3000 });
  s.cells[4 * 5 + 3] = 0; // (4,3) is empty: left 4, right 4 -> 2 tiles
  const best = findValidTaps(s).reduce((a, m) => (m.n > a.n ? m : a));
  const h = hint(s, 500);
  assert.equal(h.n, best.n);
  assert.equal(h.timeDelta, -3000);
  assert.equal(s.hintsLeft, 1);
  assert.deepEqual(s.log.at(-1), [500, h.r, h.c, 2]);
  hint(s, 600);
  assert.equal(hint(s, 700), null, 'no charges left');
});

test('Hint with no valid move does not spend a charge', () => {
  const s = make(['1..', '...', '..2'], { hints: 2 });
  assert.equal(hint(s, 0), null);
  assert.equal(s.hintsLeft, 2);
});

/* ---------- generator ---------- */

for (const [cols, rows] of [[8, 10], [10, 8], [14, 9]]) {
  test(`10,000 seeds on ${cols}x${rows}: always at least 12 valid taps, balanced colors, density 55-65% (rounded to an even tile count)`, () => {
    const total = cols * rows;
    let min = Infinity;
    for (let seed = 1; seed <= 10000; seed++) {
      const s = createBoard(seed * 2654435761, { cols, rows });
      const valid = findValidTaps(s).length;
      if (valid < min) min = valid;
      assert.ok(valid >= 12, `seed ${seed}: only ${valid} valid taps`);
      const tiles = tileCount(s);
      assert.ok(tiles % 2 === 0 && tiles * 100 >= 55 * total - 200 && tiles * 100 <= 65 * total + 100, `seed ${seed}: ${tiles} tiles`);
      const counts = s.counts.slice(1);
      assert.ok(counts.every((n) => n % 2 === 0), `seed ${seed}: odd color count ${counts}`);
      assert.ok(Math.max(...counts) - Math.min(...counts) <= 2, `seed ${seed}: unbalanced ${counts}`);
    }
    assert.ok(min >= 12);
  });
}

test('the same seed gives the same board, different seeds differ', () => {
  const a = createBoard(12345, { cols: 8, rows: 10 });
  const b = createBoard(12345, { cols: 8, rows: 10 });
  assert.equal(boardHash(a), boardHash(b));
  assert.deepEqual([...a.cells], [...b.cells]);
  assert.notEqual(boardHash(a), boardHash(createBoard(12346, { cols: 8, rows: 10 })));
});

/* ---------- replay ---------- */

// Plays a bot: mostly valid taps, some misses, some Wild and Hint. Returns the log and final state.
function playBot(seed, cfg) {
  const pick = lcg(seed ^ 0x5bd1e995);
  const s = createBoard(seed, cfg);
  let t = 0;
  let budget = s.cfg.limitMs;
  for (let step = 0; step < 150 && !s.over; step++) {
    t += 300 + Math.floor(pick() * 1800);
    if (s.cfg.limitMs && t > budget) break;
    const roll = pick();
    let res;
    if (roll < 0.05) res = hint(s, t);
    else if (roll < 0.1) {
      const moves = findValidTaps(s);
      const m = moves[Math.floor(pick() * moves.length)];
      res = m ? tap(s, m.r, m.c, t, true) : null;
    } else if (roll < 0.25) {
      const empties = [];
      for (let i = 0; i < s.cells.length; i++) if (!s.cells[i]) empties.push(i);
      const i = empties[Math.floor(pick() * empties.length)];
      res = tap(s, Math.floor(i / s.cols), i % s.cols, t);
    } else {
      const moves = findValidTaps(s);
      const m = moves[Math.floor(pick() * moves.length)];
      res = m ? tap(s, m.r, m.c, t) : null;
    }
    if (res && res.timeDelta) budget += res.timeDelta;
  }
  return s;
}

const CLASSIC = { cols: 8, rows: 10, limitMs: 120000, wrongMs: 5000, clearBonusMs: 10000, hints: 2, hintCostMs: 3000, wild: 1, refill: true };
const DAILY = { cols: 8, rows: 10, limitMs: 90000, wrongMs: 5000, hints: 2, hintCostMs: 3000, wild: 1, refill: false };

for (const [name, cfg] of [['classic', CLASSIC], ['daily', DAILY]]) {
  test(`replay reproduces a ${name} round exactly`, () => {
    for (let seed = 1; seed <= 40; seed++) {
      const played = playBot(seed, cfg);
      const { state, valid } = replay(seed, cfg, played.log);
      assert.ok(valid, `seed ${seed} replay rejected`);
      assert.equal(state.score, played.score);
      assert.equal(boardHash(state), boardHash(played));
      assert.deepEqual(state.log, played.log);
    }
  });
}

test('replay rejects actions after time runs out, forged hints and rejected actions', () => {
  const played = playBot(3, CLASSIC);
  assert.ok(played.log.length > 5);
  assert.equal(replay(3, CLASSIC, [...played.log, [10 ** 7, 0, 0, 0]]).valid, false);
  const forged = played.log.map((e) => e.slice());
  const h = forged.findIndex((e) => e[3] === 2);
  if (h >= 0) { forged[h][1] = (forged[h][1] + 1) % 10; assert.equal(replay(3, CLASSIC, forged).valid, false); }
  const start = createBoard(3, CLASSIC);
  const tileAt = start.cells.findIndex((v) => v > 0);
  const onTile = [[0, Math.floor(tileAt / start.cols), tileAt % start.cols, 0]];
  assert.equal(replay(3, CLASSIC, onTile).valid, false, 'a tap on a tile is rejected');
});

test('cloneState is independent of the original', () => {
  const a = createBoard(5, CLASSIC);
  const b = cloneState(a);
  const m = findValidTaps(a)[0];
  tap(a, m.r, m.c, 0);
  assert.notEqual(boardHash(a), boardHash(b));
  assert.equal(b.log.length, 0);
  assert.equal(b.score, 0);
});

test('snapshot and restore put back cells, counts, score, chain, PRNG and log length', () => {
  const s = createBoard(77, { ...CLASSIC, hints: 2 });
  const m = findValidTaps(s)[0];
  tap(s, m.r, m.c, 1000);
  const snap = snapshot(s);
  const hashBefore = boardHash(s);
  const scoreBefore = s.score;
  for (let k = 0; k < 8 && !s.over; k++) { const n = findValidTaps(s)[0]; if (n) tap(s, n.r, n.c, 2000 + k * 400); }
  assert.notEqual(boardHash(s), hashBefore);
  restore(s, snap);
  assert.equal(boardHash(s), hashBefore);
  assert.equal(s.score, scoreBefore);
  assert.equal(s.log.length, 1);
  assert.equal(s.counts.slice(1).reduce((a, b) => a + b, 0), tileCount(s));
  // the restored game plays on exactly like the original did
  const again = replay(77, { ...CLASSIC, hints: 2 }, s.log).state;
  assert.equal(boardHash(again), hashBefore);
});
