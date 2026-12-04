// Regenerates tests/golden/board-hashes.json. Run only when the rules change on purpose:
//   node tests/make-golden.mjs
// The Playwright test checks every browser against this file.
import { writeFileSync } from 'node:fs';
import { boardHash, createBoard, dailySeed } from '../assets/games/color-tiles/js/engine.js';

const SIZES = [[8, 10], [10, 8], [14, 9]];
const boards = [];
for (const [cols, rows] of SIZES) {
  for (const seed of [1, 2, 3, 42, 2026, 123456789, 4294967295, dailySeed('20261201'), dailySeed('20270101')]) {
    boards.push({ cols, rows, seed, hash: boardHash(createBoard(seed, { cols, rows })) });
  }
}
writeFileSync(new URL('./golden/board-hashes.json', import.meta.url), `${JSON.stringify({ rules: 1, boards }, null, 2)}\n`);
console.log(`${boards.length} boards written`);
