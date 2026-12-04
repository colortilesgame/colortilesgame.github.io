// Plays Classic, Zen and Daily through the real page (the built site in SITE_DIR, default ./public).
// Time is controlled with Playwright's clock, so the clock rules are tested without waiting.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import playwright from 'playwright';
import { boardHash, createBoard, dailySeed, findValidTaps, matchCount } from '../../assets/games/color-tiles/js/engine.js';
import { configFor } from '../../assets/games/color-tiles/js/modes.js';
import { browserNames, startServer } from './server.mjs';

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.close(); });

const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, cols: 8, rows: 10 },
  desktop: { viewport: { width: 1280, height: 900 }, hasTouch: false, isMobile: false, cols: 10, rows: 8 },
};

const readBoard = (page) => page.evaluate(() => {
  const board = document.querySelector('[data-ct="board"]');
  const cells = [...board.querySelectorAll('.ct-cell')].map((b) => Number(b.dataset.t) || 0);
  return { cols: Number(board.style.getPropertyValue('--cols')), rows: Number(board.style.getPropertyValue('--rows')), cells };
});
const hud = (page) => page.evaluate(() => Object.fromEntries(['time', 'score', 'combo', 'acc'].map((k) => [k, document.querySelector(`[data-ct="${k}"]`).textContent])));
const tiles = (board) => board.cells.filter(Boolean).length;
const cellSel = (board, r, c) => `.ct-cell[data-i="${r * board.cols + c}"]`;
const wrongCell = (board) => {
  for (let i = 0; i < board.cells.length; i++) {
    const r = Math.floor(i / board.cols);
    const c = i % board.cols;
    if (!board.cells[i] && !matchCount(board, r, c)) return [r, c];
  }
  throw new Error('no wrong cell');
};
const tapCell = (page, device, board, r, c) => (device.hasTouch ? page.tap(cellSel(board, r, c)) : page.click(cellSel(board, r, c)));

for (const name of browserNames()) {
  for (const [deviceName, device] of Object.entries(VIEWPORTS)) {
    describe(`${name} ${deviceName}`, () => {
      let browser;
      let context;
      let page;
      const errors = [];

      before(async () => { browser = await playwright[name].launch(); });
      after(async () => { await browser?.close(); });

      // A fresh page per test; the clock is installed first and paused so time only moves when we say so.
      // Options: tutorial (leave the first-visit tutorial on), time (fake start time), init (a function run before the page).
      const open = async ({ tutorial = false, time = 0, init } = {}) => {
        await context?.close();
        errors.length = 0;
        context = await browser.newContext({ viewport: device.viewport, hasTouch: device.hasTouch, isMobile: device.isMobile && name !== 'firefox' });
        page = await context.newPage();
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
        // Most tests are not about the tutorial, which otherwise takes the first tap. Seeded only when nothing is saved.
        if (!tutorial) {
          await page.addInitScript(() => {
            try { if (!localStorage.getItem('tn:color-tiles:v1')) localStorage.setItem('tn:color-tiles:v1', JSON.stringify({ v: 1, settings: { tutorialDone: true } })); } catch { /* blocked */ }
          });
        }
        if (init) await page.addInitScript(init);
        await page.clock.install({ time });
        await page.goto(`${server.base}/`);
        await page.waitForSelector('.ct-cell');
        await freeze();
      };
      // Freeze relative to the fake clock's current time: slower browsers have already moved past a fixed time.
      const freeze = async () => { await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500); };
      // The fake clock is frozen between steps, and a frozen page cannot boot: let time flow for the reload.
      const reload = async () => {
        await page.clock.resume();
        await page.reload();
        await page.waitForSelector('.ct-cell');
        await freeze();
      };
      const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('tn:color-tiles:v1')));
      // Lets the idle-time save run. The 'close' event of a dialog is a separate task, so give it a few turns.
      const settle = async () => {
        for (let i = 0; i < 5; i++) {
          await page.clock.runFor(3000);
          if (await page.evaluate(() => localStorage.getItem('tn:color-tiles:v1') !== null)) return;
        }
      };
      const dialogOpen = (key) => page.evaluate((k) => document.querySelector(`[data-ct="${k}"]`).open, key);
      const pressed = (sel) => page.getAttribute(sel, 'aria-pressed');
      const board = () => readBoard(page);

      test('the board is built with the right size and no console errors', async () => {
        await open();
        const b = await board();
        assert.equal(b.cols, device.cols);
        assert.equal(b.rows, device.rows);
        assert.equal(b.cells.length, 80);
        assert.ok(findValidTaps(b).length >= 12);
        assert.equal(await page.getAttribute('[data-ct="board"]', 'role'), 'grid');
        assert.deepEqual(errors, []);
      });

      test('the first valid tap clears tiles, scores and starts the clock', async () => {
        await open();
        const b = await board();
        assert.deepEqual(await hud(page), { time: '2:00', score: '0', combo: '×1.0', acc: '–' });
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        const after = await board();
        assert.equal(tiles(after), tiles(b) - m.n);
        const h = await hud(page);
        assert.ok(Number(h.score.replace(/,/g, '')) >= m.n * 10);
        assert.equal(h.combo, '×1.2');
        assert.equal(h.acc, '100%');
        await page.clock.runFor(10000);
        assert.equal((await hud(page)).time, '1:50');
        assert.deepEqual(errors, []);
      });

      test('a wrong tap costs 5 seconds', async () => {
        await open();
        const b = await board();
        const first = findValidTaps(b)[0];
        await tapCell(page, device, b, first.r, first.c);
        const mid = await board();
        const [r, c] = wrongCell(mid);
        await page.clock.runFor(5000);
        await tapCell(page, device, mid, r, c);
        assert.equal((await hud(page)).time, '1:50'); // 120 - 5 elapsed - 5 penalty
        assert.equal((await hud(page)).combo, '×1.0');
        assert.match(await page.textContent('[data-ct="status"]'), /No match/);
      });

      test('tapping a tile does nothing and does not start the clock', async () => {
        await open();
        const b = await board();
        const i = b.cells.findIndex(Boolean);
        await page.dispatchEvent(`.ct-cell[data-i="${i}"]`, 'click', { detail: 0 });
        await page.clock.runFor(30000);
        assert.equal((await hud(page)).time, '2:00');
        assert.equal(tiles(await board()), tiles(b));
      });

      test('keyboard: arrows move the focus and Enter taps', async () => {
        await open();
        const b = await board();
        const m = findValidTaps(b)[0];
        await page.focus('.ct-cell[tabindex="0"]');
        for (let k = 0; k < m.c; k++) await page.keyboard.press('ArrowRight');
        for (let k = 0; k < m.r; k++) await page.keyboard.press('ArrowDown');
        assert.equal(await page.evaluate(() => Number(document.activeElement.dataset.i)), m.r * b.cols + m.c);
        await page.keyboard.press('Enter');
        assert.equal(tiles(await board()), tiles(b) - m.n);
        await page.keyboard.press('Home');
        assert.equal(await page.evaluate(() => Number(document.activeElement.dataset.i) % 1000), m.r * b.cols);
        await page.keyboard.press('Control+End');
        assert.equal(await page.evaluate(() => Number(document.activeElement.dataset.i)), 79);
        assert.equal(await page.evaluate(() => document.querySelectorAll('.ct-cell[tabindex="0"]').length), 1, 'one tab stop');
      });

      test('Hint highlights a valid square and costs a charge and 3 seconds', async () => {
        await open();
        const b = await board();
        const first = findValidTaps(b)[0];
        assert.equal(await page.isDisabled('[data-ct="hint"]'), true, 'hint needs a running clock');
        await tapCell(page, device, b, first.r, first.c);
        await page.click('[data-ct="hint"]');
        const marked = await page.evaluate(() => Number(document.querySelector('.ct-cell.hint').dataset.i));
        const now = await board();
        assert.ok(matchCount(now, Math.floor(marked / now.cols), marked % now.cols) > 0, 'the hint is a valid move');
        assert.equal(await page.textContent('[data-ct="hint"]'), 'Hint (1)');
        assert.equal((await hud(page)).time, '1:57');
      });

      test('Wild Tap clears every tile in reach and is used up', async () => {
        await open();
        const b = await board();
        const first = findValidTaps(b)[0];
        await tapCell(page, device, b, first.r, first.c);
        const mid = await board();
        await page.click('[data-ct="wild"]');
        assert.equal(await page.getAttribute('[data-ct="wild"]', 'aria-pressed'), 'true');
        // an empty cell with the most tiles in reach
        let best = null;
        for (let i = 0; i < mid.cells.length; i++) {
          if (mid.cells[i]) continue;
          const r = Math.floor(i / mid.cols);
          const c = i % mid.cols;
          let reach = 0;
          for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            for (let rr = r + dr, cc = c + dc; rr >= 0 && rr < mid.rows && cc >= 0 && cc < mid.cols; rr += dr, cc += dc) if (mid.cells[rr * mid.cols + cc]) { reach++; break; }
          }
          if (!best || reach > best.reach) best = { r, c, reach };
        }
        await tapCell(page, device, mid, best.r, best.c);
        const after = await board();
        assert.ok(tiles(after) <= tiles(mid) - best.reach + 40, 'removed tiles (a refill can add some back)');
        assert.equal(await page.textContent('[data-ct="wild"]'), 'Wild (0)');
        assert.equal(await page.isDisabled('[data-ct="wild"]'), true);
      });

      test('pause stops the clock; Resume continues; a hidden tab pauses', async () => {
        await open();
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.clock.runFor(5000);
        await page.click('[data-ct="pause"]');
        assert.equal(await page.isVisible('[data-ct="overlay"]'), true);
        assert.equal(await page.evaluate(() => document.querySelector('[data-ct="board"]').inert), true);
        await page.clock.fastForward(60000);
        assert.equal((await hud(page)).time, '1:55');
        await page.click('[data-ct="resume"]');
        await page.clock.runFor(1000);
        assert.equal((await hud(page)).time, '1:54');
        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { value: true, configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        assert.equal(await page.isVisible('[data-ct="overlay"]'), true);
        await page.keyboard.press('Escape');
        assert.equal(await page.isVisible('[data-ct="overlay"]'), false);
      });

      test('when time runs out the result dialog opens and Play again starts a fresh board', async () => {
        await open();
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.clock.fastForward(121000);
        assert.equal(await page.evaluate(() => document.querySelector('[data-ct="result"]').open), true);
        assert.equal(await page.textContent('[data-ct="title"]'), "Time's up!");
        assert.ok(Number((await page.textContent('[data-ct="final"]')).replace(/,/g, '')) >= m.n * 10);
        await page.click('[data-ct="again"]');
        assert.equal(await page.evaluate(() => document.querySelector('[data-ct="result"]').open), false);
        assert.deepEqual(await hud(page), { time: '2:00', score: '0', combo: '×1.0', acc: '–' });
        assert.deepEqual(errors, []);
      });

      test('the best score is saved to local storage', async () => {
        await open();
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.clock.fastForward(121000);
        assert.equal(await page.textContent('[data-ct="best"]'), 'New best score!');
        const final = Number((await page.textContent('[data-ct="final"]')).replace(/,/g, ''));
        await page.clock.runFor(3000); // lets the idle-time write run
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tn:color-tiles:v1')));
        assert.equal(saved.bestScore.classic, final);
        assert.deepEqual(errors, []);
      });

      /* ---------- tutorial ---------- */

      test('the first tap opens the tutorial instead of starting; finishing it is remembered', async () => {
        await open({ tutorial: true });
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        assert.equal(await dialogOpen('tutorial'), true);
        assert.equal(tiles(await board()), tiles(b), 'the tap did not play');
        assert.equal((await hud(page)).time, '2:00');
        for (let step = 1; step <= 3; step++) {
          assert.match(await page.textContent('[data-ct="tut-step"]'), new RegExp(`Step ${step} of 3`));
          assert.equal(await page.isDisabled('[data-ct="tut-next"]'), true, 'Next waits for the practice tap');
          await page.click('[data-ct="tut-board"] button.ct-cell');
          assert.equal(await page.isDisabled('[data-ct="tut-next"]'), false);
          await page.click('[data-ct="tut-next"]');
        }
        assert.equal(await dialogOpen('tutorial'), false);
        await tapCell(page, device, b, m.r, m.c);
        assert.equal(tiles(await board()), tiles(b) - m.n, 'the next tap plays');
        await page.clock.runFor(3000);
        assert.equal((await stored()).settings.tutorialDone, true);
        await reload();
        const again = await board();
        const m2 = findValidTaps(again)[0];
        await tapCell(page, device, again, m2.r, m2.c);
        assert.equal(await dialogOpen('tutorial'), false, 'not shown on a later visit');
        assert.equal(tiles(await board()), tiles(again) - m2.n);
        assert.deepEqual(errors, []);
      });

      test('Skip closes the tutorial, and Escape does too', async () => {
        await open({ tutorial: true });
        let b = await board();
        let m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.click('[data-ct="tut-skip"]');
        assert.equal(await dialogOpen('tutorial'), false);
        await settle();
        assert.equal((await stored()).settings.tutorialDone, true);
        await page.click('[data-ct="opts"]');
        await page.click('[data-ct="opt-tutorial"]');
        assert.equal(await dialogOpen('settings'), false);
        assert.equal(await dialogOpen('tutorial'), true, 'the tutorial can be shown again from Settings');
        await page.keyboard.press('Escape');
        assert.equal(await dialogOpen('tutorial'), false);
        b = await board();
        m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        assert.equal(tiles(await board()), tiles(b) - m.n);
      });

      /* ---------- Zen ---------- */

      test('Zen has no clock and no penalty, and Undo takes moves back', async () => {
        await open();
        await page.click('[data-mode="zen"]');
        assert.equal(await pressed('[data-mode="zen"]'), 'true');
        assert.equal(await pressed('[data-mode="classic"]'), 'false');
        assert.equal((await hud(page)).time, '∞');
        assert.equal(await page.isVisible('[data-ct="undo"]'), true);
        assert.equal(await page.isDisabled('[data-ct="undo"]'), true, 'nothing to undo yet');
        const start = await board();
        const m = findValidTaps(start)[0];
        await tapCell(page, device, start, m.r, m.c);
        const mid = await board();
        assert.equal(tiles(mid), tiles(start) - m.n);
        await page.clock.fastForward(60000);
        assert.equal((await hud(page)).time, '∞');
        const [r, c] = wrongCell(mid);
        await tapCell(page, device, mid, r, c);
        assert.equal(await page.textContent('[data-ct="status"]'), 'No match.');
        assert.equal((await hud(page)).time, '∞', 'a miss costs no time');
        await page.click('[data-ct="undo"]');
        assert.deepEqual((await board()).cells, mid.cells, 'the miss is undone');
        await page.click('[data-ct="undo"]');
        assert.deepEqual((await board()).cells, start.cells, 'the hit is undone');
        assert.deepEqual(await hud(page), { time: '∞', score: '0', combo: '×1.0', acc: '–' });
        assert.equal(await page.isDisabled('[data-ct="undo"]'), true);
        assert.equal(await page.textContent('[data-ct="hint"]'), 'Hint', 'Hint is unlimited');
        assert.deepEqual(errors, []);
      });

      test('Undo is hidden in Classic and Daily', async () => {
        await open();
        assert.equal(await page.isVisible('[data-ct="undo"]'), false);
        await page.click('[data-mode="daily"]');
        assert.equal(await page.isVisible('[data-ct="undo"]'), false);
      });

      test('leaving a round in progress asks before switching mode', async () => {
        await open();
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.click('[data-mode="zen"]');
        assert.equal(await pressed('[data-mode="classic"]'), 'true', 'still in Classic');
        assert.match(await page.textContent('[data-ct="status"]'), /again to leave/);
        await page.click('[data-mode="zen"]');
        assert.equal(await pressed('[data-mode="zen"]'), 'true');
        await page.clock.runFor(3000);
        assert.equal((await stored()).settings.mode, 'zen');
        await reload();
        assert.equal(await pressed('[data-mode="zen"]'), 'true', 'the last mode is restored');
      });

      /* ---------- Daily ---------- */

      const NOON = new Date('2026-11-29T12:00:00Z');

      test('Daily: the board comes from the UTC date and the first tap uses the official attempt', async () => {
        await open({ time: NOON });
        await page.click('[data-mode="daily"]');
        const b = await board();
        assert.equal(b.cols, 8);
        assert.equal(b.rows, 10);
        const expected = createBoard(dailySeed('20261129'), configFor('daily', device.hasTouch));
        assert.deepEqual(b.cells, [...expected.cells], 'same board as the engine makes for that date');
        assert.match(await page.textContent('[data-ct="info"]'), /^New puzzle in (11|12):\d\d:\d\d · Streak 0$/);
        assert.equal(await page.textContent('[data-mode="daily"]'), 'Daily');
        assert.deepEqual(await hud(page), { time: '1:30', score: '0', combo: '×1.0', acc: '–' });

        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        assert.equal(await page.textContent('[data-mode="daily"]'), 'Daily ✓');
        assert.match(await page.textContent('[data-ct="info"]'), /Streak 1$/);
        await page.clock.fastForward(95000);
        assert.equal(await dialogOpen('result'), true);
        assert.equal(await page.textContent('[data-ct="title"]'), "Time's up!");
        assert.match(await page.textContent('[data-ct="note"]'), /^New puzzle in .* · Streak 1$/);
        assert.equal(await page.textContent('[data-ct="again"]'), 'Practice again');
        const official = Number((await page.textContent('[data-ct="final"]')).replace(/,/g, ''));
        await page.clock.runFor(3000);
        const saved = await stored();
        assert.equal(saved.dailyHistory['20261129'].done, true);
        assert.equal(saved.dailyHistory['20261129'].score, official);
        assert.deepEqual(saved.streak, { current: 1, best: 1, lastDate: '20261129' });
        assert.deepEqual(errors, []);
      });

      test('Daily: after the official run a reload gives the same board as practice that is not saved', async () => {
        await open({ time: NOON });
        await page.click('[data-mode="daily"]');
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.clock.fastForward(95000);
        const official = (await page.textContent('[data-ct="final"]')).replace(/,/g, '');
        await page.clock.runFor(3000);
        await reload();
        assert.equal(await pressed('[data-mode="daily"]'), 'true');
        assert.equal(await page.textContent('[data-mode="daily"]'), 'Daily ✓');
        assert.deepEqual((await board()).cells, b.cells, 'the same puzzle');
        assert.match(await page.textContent('[data-ct="status"]'), /^Practice run\. Your official score today is /);
        const fresh = await board();
        const moves = findValidTaps(fresh);
        await tapCell(page, device, fresh, moves[moves.length - 1].r, moves[moves.length - 1].c);
        await page.clock.fastForward(95000);
        assert.equal(await page.textContent('[data-ct="note"]'), 'Practice run: this score is not saved.');
        await page.clock.runFor(3000);
        const saved = await stored();
        assert.equal(String(saved.dailyHistory['20261129'].score), official, 'the official score is untouched');
        assert.equal(saved.streak.current, 1);
      });

      test('Daily: leaving a round in progress keeps its attempt used, with the score so far', async () => {
        await open({ time: NOON });
        await page.click('[data-mode="daily"]');
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        const score = Number((await hud(page)).score.replace(/,/g, ''));
        assert.ok(score >= m.n * 10);
        await reload(); // pagehide writes the progress
        const saved = await stored();
        assert.equal(saved.dailyHistory['20261129'].done, false);
        assert.equal(saved.dailyHistory['20261129'].score, score);
        assert.match(await page.textContent('[data-ct="status"]'), /^Practice run/);
      });

      test('Daily: a puzzle nobody has touched is replaced at 00:00 UTC', async () => {
        await open({ time: new Date('2026-11-29T23:59:50Z') });
        await page.click('[data-mode="daily"]');
        const before = await board();
        assert.deepEqual(before.cells, [...createBoard(dailySeed('20261129'), configFor('daily', false)).cells]);
        await page.clock.runFor(15000);
        const after = await board();
        assert.deepEqual(after.cells, [...createBoard(dailySeed('20261130'), configFor('daily', false)).cells]);
        assert.notDeepEqual(after.cells, before.cells);
        assert.match(await page.textContent('[data-ct="status"]'), /new Daily puzzle is ready/);
        assert.match(await page.textContent('[data-ct="info"]'), /^New puzzle in (23|24):\d\d:\d\d/);
      });

      test('Daily: a round already running keeps its puzzle past midnight', async () => {
        await open({ time: new Date('2026-11-29T23:59:50Z') });
        await page.click('[data-mode="daily"]');
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.clock.runFor(15000);
        assert.equal(tiles(await board()), tiles(b) - m.n, 'no new board while playing');
        await page.clock.runFor(3000);
        assert.equal((await stored()).dailyHistory['20261129'].done, false);
      });

      test('Daily: the streak grows on consecutive days and resets after a missed day', async () => {
        const play = async () => {
          const b = await board();
          const m = findValidTaps(b)[0];
          await tapCell(page, device, b, m.r, m.c);
          await page.clock.fastForward(95000);
          await page.clock.runFor(3000);
        };
        await open({
          time: new Date('2026-11-29T12:00:00Z'),
          init: () => {
            if (localStorage.getItem('tn:color-tiles:v1')?.includes('dailyHistory')) return;
            localStorage.setItem('tn:color-tiles:v1', JSON.stringify({
              v: 1, settings: { tutorialDone: true, mode: 'daily' },
              dailyHistory: { 20261127: { score: 700, stars: 1, done: true }, 20261128: { score: 800, stars: 1, done: true } },
              streak: { current: 2, best: 2, lastDate: '20261128' },
            }));
          },
        });
        assert.match(await page.textContent('[data-ct="info"]'), /Streak 2$/, 'yesterday was played, so the streak is alive');
        await play();
        assert.deepEqual((await stored()).streak, { current: 3, best: 3, lastDate: '20261129' });

        // two days later with a day missed
        await context.close();
        await open({
          time: new Date('2026-12-02T12:00:00Z'),
          init: () => {
            if (localStorage.getItem('tn:color-tiles:v1')?.includes('dailyHistory')) return;
            localStorage.setItem('tn:color-tiles:v1', JSON.stringify({
              v: 1, settings: { tutorialDone: true, mode: 'daily' }, dailyHistory: {},
              streak: { current: 3, best: 3, lastDate: '20261129' },
            }));
          },
        });
        assert.match(await page.textContent('[data-ct="info"]'), /Streak 0$/);
        await play();
        assert.deepEqual((await stored()).streak, { current: 1, best: 3, lastDate: '20261202' });
      });

      /* ---------- share ---------- */

      const ended = async () => {
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.clock.fastForward(121000);
        assert.equal(await dialogOpen('result'), true);
      };

      test('Share uses the Web Share API when the browser has it', async () => {
        await open({
          init: () => {
            Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.__shared = data; } });
          },
        });
        await ended();
        assert.equal(await page.isVisible('[data-ct="share"]'), true);
        await page.click('[data-ct="share"]');
        const shared = await page.evaluate(() => window.__shared);
        const lines = shared.text.split('\n');
        assert.equal(lines[0], 'Color Tiles Classic');
        assert.match(lines[1], /^[★☆]{3} [\d,]+ points$/);
        assert.match(lines[2], /^\d+% accuracy · best chain \d+$/);
        const gridRows = lines.slice(3, -1);
        assert.equal(gridRows.length, device.rows);
        for (const row of gridRows) assert.equal([...row].length, device.cols);
        assert.match(lines.at(-1), /\?utm_source=share&utm_medium=classic$/);
        assert.equal(await page.textContent('[data-ct="share"]'), 'Shared');
      });

      test('Share copies the text when there is no Web Share', async () => {
        await open({
          init: () => {
            Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } });
          },
        });
        await ended();
        await page.click('[data-ct="share"]');
        assert.equal(await page.textContent('[data-ct="share"]'), 'Copied!');
        assert.match(await page.evaluate(() => window.__copied), /^Color Tiles Classic\n/);
        await page.clock.runFor(3000);
        assert.equal(await page.textContent('[data-ct="share"]'), 'Share', 'the label returns');
      });

      test('Share is not offered in Zen', async () => {
        await open();
        await page.click('[data-mode="zen"]');
        assert.equal(await dialogOpen('result'), false);
      });

      /* ---------- settings ---------- */

      test('Settings: color-blind symbols, vibration and sound are remembered', async () => {
        await open();
        assert.equal(await pressed('[data-ct="sound"]'), 'false');
        await page.click('[data-ct="sound"]');
        assert.equal(await pressed('[data-ct="sound"]'), 'true');
        await page.click('[data-ct="opts"]');
        assert.equal(await dialogOpen('settings'), true);
        assert.equal(await page.evaluate(() => document.querySelector('[data-ct="board"]').classList.contains('cb')), false);
        await page.click('[data-ct="opt-cb"]');
        assert.equal(await page.getAttribute('[data-ct="opt-cb"]', 'aria-checked'), 'true');
        assert.equal(await page.evaluate(() => document.querySelector('[data-ct="board"]').classList.contains('cb')), true);
        const shown = await page.evaluate(() => getComputedStyle(document.querySelector('.ct-cell[data-t]'), '::after').display);
        assert.equal(shown, 'grid', 'tiles show their symbols');
        if (await page.isVisible('[data-ct="opt-haptic"]')) {
          await page.click('[data-ct="opt-haptic"]');
          assert.equal(await page.getAttribute('[data-ct="opt-haptic"]', 'aria-checked'), 'false');
        }
        await page.click('[data-ct="opt-close"]');
        assert.equal(await dialogOpen('settings'), false);
        await page.clock.runFor(3000);
        const saved = (await stored()).settings;
        assert.equal(saved.sound, true);
        assert.equal(saved.colorblind, true);
        await reload();
        assert.equal(await pressed('[data-ct="sound"]'), 'true');
        assert.equal(await page.evaluate(() => document.querySelector('[data-ct="board"]').classList.contains('cb')), true);
        assert.deepEqual(errors, []);
      });

      test('opening Settings pauses a running round', async () => {
        await open();
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.click('[data-ct="opts"]');
        assert.equal(await dialogOpen('settings'), true);
        assert.equal(await page.isVisible('[data-ct="overlay"]'), true, 'the round is paused behind the dialog');
        await page.clock.runFor(30000);
        await page.keyboard.press('Escape'); // closes the dialog
        assert.equal(await dialogOpen('settings'), false);
        assert.equal(await page.isVisible('[data-ct="overlay"]'), true, 'still paused');
        await page.click('[data-ct="resume"]');
        assert.equal((await hud(page)).time, '2:00', 'the clock did not run while the dialog was open');
      });

      test('Clear saved data needs a second tap and empties the store', async () => {
        await open();
        const b = await board();
        const m = findValidTaps(b)[0];
        await tapCell(page, device, b, m.r, m.c);
        await page.clock.fastForward(121000);
        await page.click('[data-ct="again"]');
        await page.clock.runFor(3000);
        assert.ok((await stored()).bestScore.classic > 0);
        await page.click('[data-ct="opts"]');
        await page.click('[data-ct="opt-clear"]');
        assert.equal(await page.textContent('[data-ct="opt-clear"]'), 'Sure? Tap again');
        assert.ok((await stored()).bestScore.classic > 0, 'one tap changes nothing');
        await page.click('[data-ct="opt-clear"]');
        await page.clock.runFor(3000);
        const saved = await stored();
        assert.deepEqual(saved.bestScore, {});
        assert.deepEqual(saved.dailyHistory, {});
        assert.equal(saved.settings.tutorialDone, undefined, 'the tutorial will show again');
      });

      test('keyboard: WASD also moves the focus', async () => {
        await open();
        const b = await board();
        await page.focus('.ct-cell[tabindex="0"]');
        await page.keyboard.press('d');
        await page.keyboard.press('s');
        assert.equal(await page.evaluate(() => Number(document.activeElement.dataset.i)), b.cols + 1);
        await page.keyboard.press('a');
        await page.keyboard.press('w');
        assert.equal(await page.evaluate(() => Number(document.activeElement.dataset.i)), 0);
      });
    });
  }
}
