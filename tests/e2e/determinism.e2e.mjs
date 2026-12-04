// Gate 2: the same seed gives the same board in Chromium, Firefox and WebKit.
// Loads the engine source in each browser and compares with the Node results and the golden file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import playwright from 'playwright';
import { boardHash, createBoard, dailySeed, findValidTaps, replay, tap } from '../../assets/games/color-tiles/js/engine.js';
import { configFor } from '../../assets/games/color-tiles/js/modes.js';
import { browserNames, startServer } from './server.mjs';

const golden = JSON.parse(readFileSync(new URL('../golden/board-hashes.json', import.meta.url), 'utf8'));
const CLASSIC = { cols: 8, rows: 10, limitMs: 120000, wrongMs: 5000, clearBonusMs: 10000, hints: 2, hintCostMs: 3000, wild: 1, refill: true };

// A fixed script of 60 taps: always the first valid move, which exercises scoring, combo and refill.
function scripted(seed) {
  const s = createBoard(seed, CLASSIC);
  for (let k = 0; k < 60 && !s.over; k++) {
    const m = findValidTaps(s)[0];
    if (!m) break;
    tap(s, m.r, m.c, k * 900);
  }
  return { score: s.score, hash: boardHash(s), log: s.log.length };
}
const expected = [101, 202, 303].map((seed) => ({ seed, ...scripted(seed) }));

const DAYS = ['20261129', '20261130', '20261231', '20270101', '20280229'];
const DAILY = configFor('daily', true);
const dailyHashes = DAYS.map((day) => boardHash(createBoard(dailySeed(day), DAILY)));

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.close(); });

for (const name of browserNames()) {
  describe(name, () => {
    let browser;
    before(async () => { browser = await playwright[name].launch(); });
    after(async () => { await browser?.close(); });

    test('board hashes match the golden file', async () => {
      const page = await browser.newPage();
      await page.goto(`${server.base}/blank`);
      const hashes = await page.evaluate(async (boards) => {
        const { boardHash, createBoard } = await import('/src/engine.js');
        return boards.map(({ cols, rows, seed }) => boardHash(createBoard(seed, { cols, rows })));
      }, golden.boards);
      assert.deepEqual(hashes, golden.boards.map((b) => b.hash));
      await page.close();
    });

    test('a scripted round gives the same score and board', async () => {
      const page = await browser.newPage();
      await page.goto(`${server.base}/blank`);
      const got = await page.evaluate(async ({ seeds, cfg }) => {
        const { boardHash, createBoard, findValidTaps, tap } = await import('/src/engine.js');
        return seeds.map((seed) => {
          const s = createBoard(seed, cfg);
          for (let k = 0; k < 60 && !s.over; k++) {
            const m = findValidTaps(s)[0];
            if (!m) break;
            tap(s, m.r, m.c, k * 900);
          }
          return { seed, score: s.score, hash: boardHash(s), log: s.log.length };
        });
      }, { seeds: expected.map((e) => e.seed), cfg: CLASSIC });
      assert.deepEqual(got, expected);
      await page.close();
    });

    test('the Daily board for a date is identical in every browser', async () => {
      const page = await browser.newPage();
      await page.goto(`${server.base}/blank`);
      const got = await page.evaluate(async ({ days, cfg }) => {
        const { boardHash, createBoard, dailySeed } = await import('/src/engine.js');
        return days.map((day) => boardHash(createBoard(dailySeed(day), cfg)));
      }, { days: DAYS, cfg: DAILY });
      assert.deepEqual(got, dailyHashes);
      await page.close();
    });

    test('a replay validated in the browser accepts a log recorded in Node', async () => {
      const page = await browser.newPage();
      await page.goto(`${server.base}/blank`);
      const s = createBoard(404, CLASSIC);
      for (let k = 0; k < 40 && !s.over; k++) { const m = findValidTaps(s)[0]; if (!m) break; tap(s, m.r, m.c, k * 700); }
      const result = await page.evaluate(async ({ seed, cfg, log }) => {
        const { boardHash, replay } = await import('/src/engine.js');
        const { state, valid } = replay(seed, cfg, log);
        return { valid, score: state.score, hash: boardHash(state) };
      }, { seed: 404, cfg: CLASSIC, log: s.log });
      assert.deepEqual(result, { valid: true, score: s.score, hash: boardHash(s) });
      assert.equal(replay(404, CLASSIC, s.log).valid, true);
      await page.close();
    });
  });
}
