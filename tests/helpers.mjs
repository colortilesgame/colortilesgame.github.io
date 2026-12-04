import { createBoard } from '../assets/games/color-tiles/js/engine.js';

export const ENGINE = new URL('../assets/games/color-tiles/js/engine.js', import.meta.url).pathname;

/**
 * Builds a game state from an ASCII picture: "." or "x" = empty, "1".."6" = tile color.
 * Defaults to no refill so tests see the raw rules.
 */
export function make(picture, config = {}) {
  const rows = picture.length;
  const cols = picture[0].length;
  const state = createBoard(1, { cols, rows, refill: false, minValid: 0, ...config });
  state.cells.fill(0);
  state.counts.fill(0);
  picture.forEach((line, r) => {
    if (line.length !== cols) throw new Error(`row ${r} has ${line.length} columns, expected ${cols}`);
    [...line].forEach((ch, c) => {
      const color = Number(ch);
      if (Number.isInteger(color) && color > 0) {
        state.cells[r * cols + c] = color;
        state.counts[color]++;
      }
    });
  });
  state.over = null;
  state.log = [];
  state.score = 0;
  state.taps = state.correct = state.wrong = 0;
  return state;
}

/** Small deterministic generator for test bots, independent of the engine's PRNG. */
export function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
