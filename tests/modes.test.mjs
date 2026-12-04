import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardHash, createBoard, findValidTaps, replay, summarize, tap } from '../assets/games/color-tiles/js/engine.js';
import { MODES, Session, configFor } from '../assets/games/color-tiles/js/modes.js';
import { make } from './helpers.mjs';

const clock = () => { const c = { t: 0, now: () => c.t, advance: (ms) => { c.t += ms; } }; return c; };
const wrong = (s) => {
  for (let i = 0; i < s.cells.length; i++) {
    if (!s.cells[i] && !findValidTaps(s).some((m) => m.r * s.cols + m.c === i)) return i;
  }
  throw new Error('no wrong cell');
};

test('Sprint 60: 60 seconds, no time penalty, 50 points per wrong tap, floor at 0, no Hint', () => {
  const cfg = configFor('sprint', false);
  assert.equal(cfg.limitMs, 60000);
  assert.equal(cfg.wrongMs, 0);
  assert.equal(cfg.hints, 0);
  const c = clock();
  const s = new Session('sprint', 21, false, c.now);
  const first = findValidTaps(s.state)[0];
  const hit = s.tap(first.r, first.c);
  assert.ok(hit.hit);
  const before = s.state.score;
  const i = wrong(s.state);
  const res = s.tap(Math.floor(i / s.state.cols), i % s.state.cols);
  assert.equal(res.hit, false);
  assert.equal(res.timeDelta, 0);
  assert.equal(res.penalty, Math.min(before, 50));
  assert.equal(s.state.score, Math.max(0, before - 50));
  assert.equal(s.remaining(), 60000);
  // The score never goes below zero.
  const j = wrong(s.state);
  s.tap(Math.floor(j / s.state.cols), j % s.state.cols);
  s.tap(Math.floor(j / s.state.cols), j % s.state.cols);
  assert.ok(s.state.score >= 0);
  assert.equal(s.hint(), null, 'no Hint charges');
});

test('a wrong tap in the old modes still costs no points', () => {
  for (const mode of ['classic', 'daily']) {
    const s = createBoard(5, configFor(mode, false));
    const i = wrong(s);
    const res = tap(s, Math.floor(i / s.cols), i % s.cols, 1000);
    assert.equal(res.penalty, 0);
    assert.equal(s.score, 0);
  }
});

test('Endless: a correct tap gives 1.5 s back; the refund drops 0.1 s for every 30 tiles cleared', () => {
  const s = make(['1.1', '...', '...'], { tapBonusMs: 1500, tapBonusStepMs: 100, tapBonusTiles: 30 });
  assert.equal(tap(s, 0, 1, 0).timeDelta, 1500);
  const late = make(['1.1', '...'], { tapBonusMs: 1500, tapBonusStepMs: 100, tapBonusTiles: 30 });
  late.cleared = 60; // two levels in
  assert.equal(tap(late, 0, 1, 0).timeDelta, 1300);
  const gone = make(['1.1'], { tapBonusMs: 1500, tapBonusStepMs: 100, tapBonusTiles: 30 });
  gone.cleared = 30 * 15;
  assert.equal(tap(gone, 0, 1, 0).timeDelta, 0, 'never below zero');
});

test('Endless keeps the 5 second miss penalty and refills a stuck board like Classic', () => {
  const cfg = configFor('endless', false);
  assert.equal(cfg.wrongMs, 5000);
  assert.equal(cfg.refill, true);
  assert.equal(cfg.limitMs, 60000);
});

test('boards cleared are counted, and reported by summarize', () => {
  const s = make(['1.1', '2.2'], { refill: true, minValid: 0 });
  tap(s, 0, 1, 0);
  tap(s, 1, 1, 100);
  assert.equal(s.boards, 1);
  assert.equal(summarize(s).boards, 1);
});

test('stars are set for every scored mode and rise with the score', () => {
  for (const mode of ['classic', 'sprint', 'endless', 'daily']) {
    const stars = MODES[mode].stars;
    assert.equal(stars.length, 3);
    assert.ok(stars[0] < stars[1] && stars[1] < stars[2], mode);
  }
  assert.equal(MODES.zen.stars, null);
});

test('replay reproduces Sprint and Endless rounds', () => {
  for (const mode of ['sprint', 'endless']) {
    const cfg = configFor(mode, false);
    for (let seed = 1; seed <= 15; seed++) {
      const s = createBoard(seed, cfg);
      let t = 0;
      let budget = cfg.limitMs;
      for (let step = 0; step < 120 && !s.over; step++) {
        t += 700;
        if (t > budget) break;
        const moves = findValidTaps(s);
        const res = step % 7 === 3 || !moves.length ? tap(s, 0, 0, t) : tap(s, moves[0].r, moves[0].c, t);
        if (res.timeDelta) budget += res.timeDelta;
      }
      const again = replay(seed, cfg, s.log);
      assert.ok(again.valid, `${mode} seed ${seed}`);
      assert.equal(again.state.score, s.score);
      assert.equal(boardHash(again.state), boardHash(s));
    }
  }
});

test('Endless can run past its starting minute because hits refund time', () => {
  const c = clock();
  const s = new Session('endless', 31, false, c.now);
  let taps = 0;
  while (s.status !== 'over' && taps < 400) {
    const moves = findValidTaps(s.state);
    if (!moves.length) break;
    c.advance(600);
    s.tap(moves[0].r, moves[0].c);
    taps++;
    if (c.t > 70000) break;
  }
  assert.ok(c.t > 60000, 'a fast player gets past the first 60 seconds');
});
