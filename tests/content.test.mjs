// Checks the Markdown sources against plan 2A.4 and 7.1 without needing Hugo:
// word counts, FAQ size, title and description lengths, dates and guide count.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const dir = new URL('../content/', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, dir), 'utf8');

function parse(source) {
  const m = source.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  assert.ok(m, 'front matter missing');
  const meta = {};
  const faq = [];
  for (const line of m[1].split('\n')) {
    const item = line.match(/^ {2}- q: "(.*)"$/);
    const answer = line.match(/^ {4}a: "(.*)"$/);
    const kv = line.match(/^([A-Za-z]+): (.*)$/);
    if (item) faq.push({ q: item[1] });
    else if (answer) faq.at(-1).a = answer[1];
    else if (kv) meta[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1');
  }
  return { meta, faq, body: m[2] };
}
const words = (s) => (s.replace(/\{\{<[^>]*>\}\}/g, ' ').replace(/[#*|`>_-]/g, ' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’×.,]*/gu) ?? []).length;

const files = [];
const walk = (rel) => {
  for (const e of readdirSync(new URL(rel, dir), { withFileTypes: true })) {
    if (e.isDirectory()) walk(`${rel}${e.name}/`);
    else if (e.name.endsWith('.md')) files.push(`${rel}${e.name}`);
  }
};
walk('');

test('every page has a unique description of the right length and a date that is not in the future', () => {
  const seen = new Set();
  for (const f of files) {
    const { meta } = parse(read(f));
    assert.ok(meta.description, `${f}: description missing`);
    assert.ok(meta.description.length >= 120 && meta.description.length <= 155, `${f}: description is ${meta.description.length} characters`);
    assert.ok(!seen.has(meta.description), `${f}: duplicate description`);
    seen.add(meta.description);
    assert.ok(new Date(`${meta.date}T00:00:00Z`) <= new Date(), `${f}: date ${meta.date} is in the future, Hugo would skip it`);
    assert.ok(meta.lastmod >= meta.date, `${f}: lastmod is before date`);
  }
});

test('guide titles fit in 60 characters once " | Color Tiles" is added', () => {
  for (const f of files.filter((n) => n.startsWith('guides/'))) {
    const { meta } = parse(read(f));
    assert.ok(`${meta.title} | Color Tiles`.length <= 60, `${f}: title too long`);
  }
});

test('homepage: 1,000+ words, 6 to 8 FAQ entries, 8+ tips, required sections', () => {
  const { meta, faq, body } = parse(read('_index.md'));
  const faqWords = faq.reduce((n, x) => n + words(`${x.q} ${x.a}`), 0);
  assert.ok(words(body) + faqWords >= 1000, `only ${words(body) + faqWords} words`);
  assert.ok(faq.length >= 6 && faq.length <= 8, `${faq.length} FAQ entries`);
  assert.ok(faq.every((x) => x.q && x.a), 'FAQ entry without a question or an answer');
  assert.equal(meta.title, 'Color Tiles Game – Free Online Tile Matching Puzzle');
  const h2 = [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  for (const need of ['How to play Color Tiles', 'Game modes explained', 'Tips and strategy', 'Scoring and combos', 'Controls', 'Frequently asked questions', 'Guides']) {
    assert.ok(h2.includes(need), `section missing: ${need}`);
  }
  const tips = body.split('## Tips and strategy')[1].split('\n## ')[0].match(/^\d+\. /gm) ?? [];
  assert.ok(tips.length >= 8, `${tips.length} tips`);
  assert.ok(body.includes('{{< faq >}}') && body.includes('{{< guide-cards >}}'));
});

test('three guides, each 600+ words, linking back to the home page and to another guide', () => {
  const guides = files.filter((n) => /^guides\/(?!_index)/.test(n));
  assert.ok(guides.length >= 3, `${guides.length} guides`);
  for (const f of guides) {
    const { meta, body } = parse(read(f));
    assert.ok(words(body) >= 600, `${f}: ${words(body)} words`);
    assert.ok(/\]\(\/\)/.test(body), `${f}: no link to the home page`);
    assert.ok(/\]\(\/guides\/[^)]+\/\)/.test(body), `${f}: no link to another guide`);
    assert.ok(meta.weight, `${f}: weight missing, the guide list would be unordered`);
  }
});

test('rules quoted in the content match engine.js', () => {
  const engine = readFileSync(new URL('../assets/games/color-tiles/js/engine.js', import.meta.url), 'utf8');
  assert.match(engine, /MULT = \[10, 12, 15, 20\]/);
  assert.match(engine, /COMBO_WINDOW_MS = 2500/);
  assert.match(engine, /COLOR_CLEAR_BONUS = 100/);
  assert.match(engine, /BOARD_CLEAR_BONUS = 500/);
  assert.match(engine, /MIN_ATTEMPTS_FOR_BONUS = 10/);
});

test('star targets quoted in the content match modes.js', async () => {
  const { MODES } = await import('../assets/games/color-tiles/js/modes.js');
  const fmt = (n) => n.toLocaleString('en-US');
  const guide = read('guides/color-tiles-high-score-guide.md');
  const home = read('_index.md');
  const row = { classic: 'Classic', sprint: 'Sprint 60', endless: 'Endless', daily: 'Daily' };
  for (const [mode, label] of Object.entries(row)) {
    const [a, b, c] = MODES[mode].stars.map(fmt);
    assert.ok(guide.includes(`| ${label} | ${a} | ${b} | ${c} |`), `high score guide: ${label} row does not match modes.js`);
    assert.ok(home.includes(a) && home.includes(c), `home page does not mention the ${label} thresholds`);
  }
});

test('the Sprint 60 and Endless numbers in the guide match modes.js', async () => {
  const { MODES } = await import('../assets/games/color-tiles/js/modes.js');
  const guide = read('guides/color-tiles-sprint-and-endless-guide.md');
  assert.ok(guide.includes(`costs ${MODES.sprint.wrongPoints} points`));
  assert.ok(guide.includes(`${MODES.endless.tapBonusMs / 1000} seconds each`) || guide.includes('1.5 seconds each'));
  assert.equal(MODES.endless.tapBonusMs, 1500);
  assert.equal(MODES.endless.tapBonusStepMs, 100);
  assert.equal(MODES.endless.tapBonusTiles, 30);
  assert.equal(MODES.sprint.limitMs, 60000);
});

test('every level and guide is reachable: the level list and the Slide guide exist', () => {
  assert.ok(files.includes('levels/_index.md'));
  assert.ok(files.includes('guides/color-tiles-slide-mode-guide.md'));
  assert.equal(files.filter((f) => /^levels\/level-\d+\.md$/.test(f)).length, 30);
});
