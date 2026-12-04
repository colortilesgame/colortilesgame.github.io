// Plays many Classic and Daily rounds with simple bots to calibrate the star thresholds.
//   node scripts/sim.mjs [rounds]
// Bots: casual, average, expert (tap speed and miss rate). Prints score percentiles per mode (and boards cleared
// for Endless). Pass a mode name as the second argument to run only that mode.
import { createBoard, findValidTaps, summarize, tap } from '../assets/games/color-tiles/js/engine.js';
import { configFor } from '../assets/games/color-tiles/js/modes.js';

const rounds = Number(process.argv[2] ?? 300);
const only = process.argv[3];
const PROFILES = {
  casual: { gap: [1400, 2600], miss: 0.15 },
  average: { gap: [800, 1500], miss: 0.08 },
  expert: { gap: [450, 800], miss: 0.03 },
};

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function play(mode, seed, p) {
  const roll = rng(seed ^ 0x9e3779b9);
  const state = createBoard(seed, configFor(mode, false));
  let t = 0;
  let budget = state.cfg.limitMs;
  while (!state.over) {
    t += p.gap[0] + Math.floor(roll() * (p.gap[1] - p.gap[0]));
    if (t > budget) break;
    let res;
    const moves = findValidTaps(state);
    if (roll() < p.miss) {
      const empties = [];
      for (let i = 0; i < state.cells.length; i++) if (!state.cells[i]) empties.push(i);
      const i = empties[Math.floor(roll() * empties.length)];
      res = tap(state, Math.floor(i / state.cols), i % state.cols, t);
    } else if (moves.length) {
      moves.sort((a, b) => b.n - a.n);
      const pool = moves.slice(0, Math.max(3, Math.ceil(moves.length / 4)));
      const m = pool[Math.floor(roll() * pool.length)];
      res = tap(state, m.r, m.c, t);
    } else break;
    if (res?.timeDelta) budget += res.timeDelta;
  }
  const sum = summarize(state);
  return { score: sum.score, boards: sum.boards, seconds: Math.round(t / 1000) };
}

const pct = (a, q) => a[Math.min(a.length - 1, Math.floor(q * a.length))];
for (const mode of ['classic', 'sprint', 'endless', 'daily'].filter((m) => !only || m === only)) {
  for (const [name, p] of Object.entries(PROFILES)) {
    const runs = Array.from({ length: rounds }, (_, k) => play(mode, k + 1, p));
    const scores = runs.map((x) => x.score).sort((a, b) => a - b);
    const boards = runs.map((x) => x.boards).sort((a, b) => a - b);
    const secs = runs.map((x) => x.seconds).sort((a, b) => a - b);
    const extra = mode === 'endless' ? `  seconds median ${pct(secs, 0.5)} p90 ${pct(secs, 0.9)}  boards median ${pct(boards, 0.5)} p90 ${pct(boards, 0.9)}` : '';
    console.log(`${mode.padEnd(8)} ${name.padEnd(8)} p10 ${pct(scores, 0.1)}  median ${pct(scores, 0.5)}  p90 ${pct(scores, 0.9)}${extra}`);
  }
}
