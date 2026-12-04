// Gate 3: no long task (over 50 ms) from the game while it boots and a round is played in every mode.
// Runs in Chromium only (the Long Tasks API does not exist elsewhere) with the CPU slowed down, because
// the target is a mid-range phone, not the developer's machine. Default 2x; CPU_THROTTLE=4 is a harsher
// exploratory run (a few 50-80 ms rendering tasks can show up there); CPU_THROTTLE=1 turns it off.
// Tasks before first contentful paint belong to page load, which Lighthouse already gates (TBT).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import playwright from 'playwright';
import { findValidTaps } from '../../assets/games/color-tiles/js/engine.js';
import { startServer } from './server.mjs';

const THROTTLE = Number(process.env.CPU_THROTTLE ?? 2);
let server;
let browser;
before(async () => { server = await startServer(); browser = await playwright.chromium.launch(); });
after(async () => { await browser?.close(); await server.close(); });

for (const [name, opts] of Object.entries({
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1280, height: 900 } },
})) {
  test(`${name}: no long task from the game (CPU x${THROTTLE})`, async () => {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const slow = (rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
    if (process.env.THROTTLE_FROM_LOAD) await slow(THROTTLE);
    await page.addInitScript(() => {
      window.__long = [];
      try {
        new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); })
          .observe({ type: 'longtask', buffered: true });
      } catch { /* not supported */ }
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const step = (label) => page.evaluate((l) => performance.mark(l), label);
    // Input goes in at plain coordinates. page.click() runs its own hit-target checks inside the page,
    // and with the CPU slowed those checks show up as long tasks that are not the game's.
    const press = async (selector) => {
      const at = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el || el.disabled || el.hidden) return null;
        el.scrollIntoView({ block: 'nearest' }); // controls under the board can be below the fold
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, selector);
      if (!at) throw new Error(`cannot press ${selector}: ${await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.outerHTML.slice(0, 120) + " mode=" + document.querySelector("[data-mode][aria-pressed=true]")?.dataset.mode + " status=" + document.querySelector("[data-ct=status]").textContent : "missing"; }, selector)}`);
      if (opts.hasTouch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    };
    const maybe = (selector) => press(selector).catch(() => {});
    const click = async (selector, label) => { await step(label); await press(selector); };

    await page.goto(`${server.base}/`);
    await page.waitForSelector('.ct-cell');
    await page.waitForTimeout(800); // the game boots in small tasks after the first paint
    if (!process.env.THROTTLE_FROM_LOAD) await slow(THROTTLE);

    const read = () => page.evaluate(() => {
      const board = document.querySelector('[data-ct="board"]');
      return { cols: Number(board.style.getPropertyValue('--cols')), rows: Number(board.style.getPropertyValue('--rows')), cells: [...board.querySelectorAll('.ct-cell')].map((b) => Number(b.dataset.t) || 0) };
    });

    await click('.ct-cell[data-i="0"]', 'first tap (opens tutorial)');
    for (let i = 1; i <= 3; i++) {
      await click('[data-ct="tut-board"] button.ct-cell', `tutorial ${i}: practice tap`);
      await click('[data-ct="tut-next"]', `tutorial ${i}: next`);
    }
    for (const mode of ['classic', 'zen', 'daily']) {
      if (mode !== 'classic') await click(`[data-mode="${mode}"]`, `switch to ${mode}`);
      await page.waitForTimeout(150);
      await step(`play ${mode}`);
      for (let k = 0; k < 40; k++) {
        const b = await read();
        const m = findValidTaps(b)[0];
        if (!m) break;
        await press(`.ct-cell[data-i="${m.r * b.cols + m.c}"]`);
        if (k % 10 === 5) await maybe('[data-ct="hint"]');
      }
      if (mode === 'zen') { await click('[data-ct="undo"]', 'undo'); await maybe('[data-ct="undo"]'); }
      await step('new game');
      await maybe('[data-ct="newgame"]');
      await maybe('[data-ct="newgame"]');
    }
    if (await page.evaluate(() => document.querySelector('[data-ct="result"]').open)) await click('[data-ct="again"]', 'play again');
    await click('[data-ct="opts"]', 'open settings');
    await click('[data-ct="opt-cb"]', 'color-blind symbols on');
    await click('[data-ct="opt-close"]', 'close settings');
    await page.waitForTimeout(500);

    const { long, marks, fcp } = await page.evaluate(() => ({
      long: window.__long,
      marks: performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]),
      fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0),
    }));
    const phase = (t) => marks.filter(([, at]) => at <= t + 1).at(-1)?.[0] ?? 'boot';
    const game = long.filter(([start]) => start >= fcp);
    const report = game.map(([start, ms]) => `${ms} ms during "${phase(start)}"`);
    assert.deepEqual(errors, []);
    assert.deepEqual(report, [], `long tasks after first paint: ${report.join('; ')}`);
    await context.close();
  });
}
