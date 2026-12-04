// Gate 3: axe finds nothing on the page, in every mode, with each dialog open, and with symbols on.
// Needs the `axe-core` dev dependency (npm install). Runs in Chromium; axe results do not depend on the engine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import playwright from 'playwright';
import { startServer } from './server.mjs';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
let server;
let browser;
before(async () => { server = await startServer(); browser = await playwright.chromium.launch(); });
after(async () => { await browser?.close(); await server.close(); });

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function scan(page, label) {
  const results = await page.evaluate(async (tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags } }), TAGS);
  const found = results.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  assert.deepEqual(found, [], `${label}: ${found.join('; ')}`);
}

for (const scheme of ['light', 'dark']) {
  test(`axe is clean (${scheme})`, async () => {
    // bypassCSP: the page CSP rightly refuses the inline axe script that the test injects.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, bypassCSP: true });
    const page = await context.newPage();
    await page.goto(`${server.base}/`);
    await page.waitForSelector('.ct-cell');
    await page.addScriptTag({ content: axeSource });
    await scan(page, 'Classic');
    await page.click('[data-mode="zen"]');
    await scan(page, 'Zen');
    await page.click('[data-mode="daily"]');
    await scan(page, 'Daily');
    await page.click('[data-mode="sprint"]');
    await scan(page, 'Sprint 60');
    await page.click('[data-mode="endless"]');
    await scan(page, 'Endless');
    await page.click('[data-mode="slide"]');
    await page.waitForSelector('.ct-board.slide');
    await scan(page, 'Slide');
    await page.click('[data-ct="level"]');
    await scan(page, 'Slide level list');
    await page.click('[data-ct="level-close"]');
    await page.click('[data-mode="daily"]');
    await page.click('[data-ct="opts"]');
    await scan(page, 'Settings dialog');
    await page.click('[data-ct="opt-cb"]');
    await page.click('[data-ct="opt-close"]');
    await scan(page, 'color-blind symbols');
    await page.click('[data-ct="opts"]');
    await page.click('[data-ct="opt-tutorial"]');
    await scan(page, 'Tutorial, step 1');
    await page.click('[data-ct="tut-board"] button.ct-cell');
    await scan(page, 'Tutorial, after the tap');
    await context.close();
  });
}

// Week 4: the content pages. 320 px is the narrowest width WCAG 1.4.10 asks for (no sideways scrolling).
const CONTENT = ['/guides/', '/guides/how-to-play-color-tiles/', '/guides/color-tiles-tips-and-strategy/', '/guides/color-tiles-combos-explained/', '/guides/color-tiles-slide-mode-guide/', '/guides/color-tiles-advanced-strategy/', '/guides/color-tiles-high-score-guide/', '/guides/color-tiles-sprint-and-endless-guide/', '/levels/', '/levels/level-1/', '/levels/level-30/', '/press/', '/about/', '/404.html'];
for (const scheme of ['light', 'dark']) {
  test(`axe is clean on content pages at 320 px (${scheme})`, async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 }, colorScheme: scheme, bypassCSP: true });
    const page = await context.newPage();
    for (const path of CONTENT) {
      await page.goto(`${server.base}${path}`);
      await page.addScriptTag({ content: axeSource });
      await scan(page, path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `${path}: page scrolls sideways by ${overflow}px`);
    }
    await context.close();
  });
}

test('homepage content: diagrams are labelled, FAQ and guide cards are present', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${server.base}/`);
  assert.ok(await page.locator('.diagram svg[role="img"][aria-label]').count() >= 1, 'board diagram missing or unlabelled');
  assert.ok(await page.locator('.faq h3').count() >= 6, 'FAQ missing');
  assert.equal(await page.locator('.cards li').count(), 7, 'guide cards');
  await context.close();
});
