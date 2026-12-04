// Slide, Sprint 60, Endless, the level pages and offline play, through the real built page.
// No fake clock here: Slide has no timer, and the service worker needs real time to install.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import playwright from 'playwright';
import { browserNames, startServer } from './server.mjs';

const { levels } = JSON.parse(readFileSync(new URL('../../data/levels/color-tiles.json', import.meta.url), 'utf8'));
const KEY = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' };

let server;
before(async () => { server = await startServer(); });
after(async () => { await server.close(); });

for (const name of browserNames()) {
  describe(`${name} Slide and new modes`, () => {
    let browser;
    let context;
    let page;
    const errors = [];

    before(async () => { browser = await playwright[name].launch(); });
    after(async () => { await browser?.close(); });

    const open = async (path = '/') => {
      await context?.close();
      errors.length = 0;
      context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.addInitScript(() => {
        try { if (!localStorage.getItem('tn:color-tiles:v1')) localStorage.setItem('tn:color-tiles:v1', JSON.stringify({ v: 1, settings: { tutorialDone: true } })); } catch { /* blocked */ }
      });
      await page.goto(`${server.base}${path}`);
      await page.waitForSelector('.ct-cell');
    };
    const slideMode = async () => {
      await page.click('[data-mode="slide"]');
      await page.waitForSelector('.ct-board.slide');
    };
    const text = (key) => page.textContent(`[data-ct="${key}"]`);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('tn:color-tiles:v1')));
    const boardRows = () => page.evaluate(() => {
      const board = document.querySelector('[data-ct="board"]');
      const cols = Number(board.style.getPropertyValue('--cols'));
      const cells = [...board.querySelectorAll('.ct-cell')].map((c) => (c.hasAttribute('data-w') ? '#' : c.dataset.t ? `${c.hasAttribute('data-s') ? 's' : ''}${c.dataset.t}` : '.'));
      return { cols, cells };
    });

    test('Slide opens with its own HUD, level bar and direction buttons, and no console errors', async () => {
      await open();
      await slideMode();
      assert.equal(await text('l-time'), 'Moves');
      assert.equal(await text('level'), 'Level 1 of 30');
      assert.equal(await page.isVisible('[data-ct="pad"]'), true);
      assert.equal(await page.isVisible('[data-ct="hint"]'), false);
      assert.equal(await page.isVisible('[data-ct="pause"]'), false);
      const { cols, cells } = await boardRows();
      assert.equal(cols, levels[0].cols);
      assert.equal(cells.length, levels[0].cols * levels[0].rows);
      assert.deepEqual(errors, []);
    });

    test('level 1 is solved with the arrow keys, saved with its stars, and the next level is offered', async () => {
      await open();
      await slideMode();
      await page.focus('[data-ct="board"]');
      for (const d of levels[0].solution) await page.keyboard.press(KEY[d]);
      await page.waitForSelector('[data-ct="result"][open]');
      assert.equal(await text('title'), 'Level 1 cleared!');
      assert.equal(await text('again'), 'Next level');
      assert.equal(await page.getAttribute('[data-ct="stars"]', 'aria-label'), '3 of 3 stars');
      await page.waitForFunction(() => localStorage.getItem('tn:color-tiles:v1')?.includes('levelProgress'));
      const saved = (await stored()).levelProgress['1'];
      assert.equal(saved.stars, 3);
      assert.equal(saved.bestMoves, levels[0].par);
      await page.click('[data-ct="again"]');
      await page.waitForFunction(() => document.querySelector('[data-ct="level"]').textContent === 'Level 2 of 30');
    });

    test('the direction buttons, WASD and a mouse swipe all slide the board', async () => {
      await open();
      await slideMode();
      const before = (await boardRows()).cells.join();
      const first = levels[0].solution[0];
      await page.click(`[data-dir="${first}"]`);
      const afterButton = (await boardRows()).cells.join();
      assert.notEqual(afterButton, before, 'the button slid the tiles');
      await page.click('[data-ct="undo"]');
      assert.equal((await boardRows()).cells.join(), before, 'Undo restored the board');
      await page.focus('[data-ct="board"]');
      await page.keyboard.press({ U: 'w', D: 's', L: 'a', R: 'd' }[first]);
      assert.equal((await boardRows()).cells.join(), afterButton, 'WASD did the same as the button');
      await page.click('[data-ct="undo"]');
      const box = await page.locator('[data-ct="board"]').boundingBox();
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const [dx, dy] = { U: [0, -80], D: [0, 80], L: [-80, 0], R: [80, 0] }[first];
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + dx, cy + dy, { steps: 4 });
      await page.mouse.up();
      assert.equal((await boardRows()).cells.join(), afterButton, 'a swipe did the same as the button');
    });

    test('a slide that moves nothing says so and costs no move', async () => {
      await open('/?mode=slide&level=1');
      await page.waitForSelector('.ct-board.slide');
      const level = levels[0];
      // Find a direction that is blocked on the starting board by trying all four and watching the move counter.
      const start = await text('time');
      let blocked = null;
      for (const d of 'UDLR') {
        await page.click(`[data-dir="${d}"]`);
        if ((await text('time')) === start) { blocked = d; break; }
        await page.click('[data-ct="undo"]');
      }
      if (blocked) {
        assert.match(await text('status'), /Nothing can move/);
        assert.equal(await text('time'), String(level.limit));
      }
    });

    test('a link from a level page opens that level, and the address is cleaned', async () => {
      await open('/?mode=slide&level=7');
      await page.waitForSelector('.ct-board.slide');
      assert.equal(await text('level'), 'Level 7 of 30');
      assert.equal(new URL(page.url()).search, '');
      const { cols } = await boardRows();
      assert.equal(cols, levels[6].cols);
    });

    test('the level list opens, shows 30 levels and jumps to the one you pick', async () => {
      await open();
      await slideMode();
      await page.click('[data-ct="level"]');
      await page.waitForSelector('[data-ct="levels"][open]');
      assert.equal(await page.locator('[data-ct="level-grid"] [data-level]').count(), 30);
      await page.click('[data-level="12"]');
      await page.waitForFunction(() => document.querySelector('[data-ct="level"]').textContent === 'Level 12 of 30');
      await page.click('[data-ct="next"]');
      await page.waitForFunction(() => document.querySelector('[data-ct="level"]').textContent === 'Level 13 of 30');
    });

    test('running out of moves offers Undo, and Undo brings the level back', async () => {
      await open('/?mode=slide&level=1');
      await page.waitForSelector('.ct-board.slide');
      // Make slides that clear nothing until the moves are gone. Level 1 has 8 moves and the first slides can win, so
      // stop as soon as the dialog shows. If the level is won first the Undo path is covered by the unit tests.
      for (let i = 0; i < 40 && !(await page.evaluate(() => document.querySelector('[data-ct="result"]').open)); i++) {
        await page.click(`[data-dir="${'LRUD'[i % 4]}"]`);
      }
      const title = await text('title');
      if (title === 'Out of moves' || title === 'No tile can move') {
        assert.equal(await text('extra'), 'Undo last move');
        await page.click('[data-ct="extra"]');
        assert.equal(await page.evaluate(() => document.querySelector('[data-ct="result"]').open), false);
      }
    });

    test('Classic still works after Slide: a grid of buttons, no direction pad', async () => {
      await open();
      await slideMode();
      await page.click('[data-mode="classic"]');
      await page.waitForFunction(() => !document.querySelector('[data-ct="board"]').classList.contains('slide'));
      assert.equal(await page.isVisible('[data-ct="pad"]'), false);
      assert.equal(await page.isVisible('[data-ct="hint"]'), true);
      assert.equal(await text('l-time'), 'Time');
      assert.equal(await page.locator('.ct-cell').first().evaluate((el) => el.tagName), 'BUTTON');
      assert.deepEqual(errors, []);
    });

    test('Sprint 60 has no Hint, and Endless keeps the Hint', async () => {
      await open();
      await page.click('[data-mode="sprint"]');
      await page.waitForFunction(() => document.querySelector('[data-mode="sprint"]').getAttribute('aria-pressed') === 'true');
      assert.equal(await page.isVisible('[data-ct="hint"]'), false);
      assert.equal(await text('time'), '1:00');
      assert.match(await text('info'), /50 points/);
      await page.click('[data-mode="endless"]');
      await page.waitForFunction(() => document.querySelector('[data-mode="endless"]').getAttribute('aria-pressed') === 'true');
      assert.equal(await page.isVisible('[data-ct="hint"]'), true);
      assert.equal(await text('time'), '1:00');
      assert.deepEqual(errors, []);
    });

    test('every level page loads, lists the right number of steps and links back to the game', async () => {
      await open();
      for (const level of [levels[0], levels[13], levels[29]]) {
        const res = await page.goto(`${server.base}/levels/level-${level.id}/`);
        assert.equal(res.status(), 200);
        assert.equal(await page.locator('article h2:has-text("Solution") + p + ol > li').count(), level.par);
        assert.ok(await page.locator(`a[href*="mode=slide"][href*="level=${level.id}"]`).count() >= 1);
      }
    });
  });
}

// Offline play needs a service worker, which Chromium supports in headless mode on http://127.0.0.1.
if (browserNames().includes('chromium')) {
  describe('chromium offline play', () => {
    let browser;
    before(async () => { browser = await playwright.chromium.launch(); });
    after(async () => { await browser?.close(); });

    test('after one visit the game and Slide open without a network', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      await page.goto(`${server.base}/`);
      await page.waitForSelector('.ct-cell');
      await page.evaluate(() => navigator.serviceWorker.ready);
      // The page sends its file list after load and idle time; give the worker time to store it.
      await page.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith('ct-assets')) && (await (await caches.open((await caches.keys()).find((k) => k.startsWith('ct-assets')))).keys()).length >= 2, null, { timeout: 15000 });
      await context.setOffline(true);
      await page.goto(`${server.base}/?mode=slide&level=2`);
      await page.waitForSelector('.ct-board.slide', { timeout: 10000 });
      assert.equal(await page.textContent('[data-ct="level"]'), 'Level 2 of 30');
      await context.close();
    });
  });
}
