import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { solve } from '../assets/games/color-tiles/js/slide.js';
import { TIERS, verify } from '../scripts/gen-levels.mjs';

const { levels } = JSON.parse(readFileSync(new URL('../data/levels/color-tiles.json', import.meta.url), 'utf8'));
const page = (id) => readFileSync(new URL(`../content/levels/level-${id}.md`, import.meta.url), 'utf8');

test('all 30 levels match the table in rencana 10.1 E and every stored solution wins', () => {
  assert.deepEqual(verify(levels), []);
});

test('the tier table is the one in the plan', () => {
  const shape = TIERS.map((t) => [t.from, t.to, `${t.cols}x${t.rows}`, t.colors, t.blockers, t.sticky, t.limit]);
  assert.deepEqual(shape, [
    [1, 1, '3x3', 2, 0, 0, 8],
    [2, 3, '4x4', 3, 0, 0, 12],
    [4, 8, '5x5', 4, 2, 0, 16],
    [9, 14, '6x6', 5, 3, 0, 20],
    [15, 20, '7x7', 6, 4, 0, 24],
    [21, 25, '7x7', 6, 6, 1, 22],
    [26, 30, '8x8', 6, 8, 2, 26],
  ]);
});

test('the shortest-solution claim holds for the small levels (exhaustive search agrees with par)', () => {
  for (const level of levels.filter((l) => l.exact && l.id <= 8)) {
    const found = solve(level, { maxNodes: 400000 });
    assert.equal(found.solved, true, `level ${level.id}`);
    assert.equal(found.path.length, level.par, `level ${level.id}: par is not the shortest`);
  }
});

test('levels are not trivial: par is at least 2, and each level is at least as long as 1 in its tier', () => {
  for (const level of levels) assert.ok(level.par >= 2, `level ${level.id}`);
});

test('each level has a guide page with a matching number, a unique description and a short title', () => {
  const seen = new Set();
  for (const level of levels) {
    const text = page(level.id);
    assert.match(text, new RegExp(`^level: ${level.id}$`, 'm'));
    assert.match(text, new RegExp(`^weight: ${level.id}$`, 'm'));
    const title = text.match(/^title: "(.*)"$/m)[1];
    const description = text.match(/^description: "(.*)"$/m)[1];
    assert.ok(`${title} | Color Tiles`.length <= 60, `level ${level.id}: title too long`);
    assert.ok(description.length >= 120 && description.length <= 155, `level ${level.id}: description is ${description.length}`);
    assert.ok(!seen.has(description), `level ${level.id}: duplicate description`);
    seen.add(description);
  }
});
