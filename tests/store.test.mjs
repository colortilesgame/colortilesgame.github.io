import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

// A tiny localStorage and window, so the store can run in Node.
const disk = new Map();
globalThis.window = {}; // no requestIdleCallback: the store falls back to setTimeout
globalThis.localStorage = {
  getItem: (k) => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => { disk.set(k, String(v)); },
  removeItem: (k) => { disk.delete(k); },
};
const store = await import('../assets/games/color-tiles/js/store.js');
const KEY = 'tn:color-tiles:v1';
const saved = () => JSON.parse(disk.get(KEY));

beforeEach(() => { disk.clear(); store.clearAll(); store.load(); });

test('settings fall back to the default when missing or of the wrong type', () => {
  assert.equal(store.setting('haptic', true), true);
  store.setSetting('haptic', false);
  assert.equal(store.setting('haptic', true), false);
  store.setSetting('mode', 42);
  assert.equal(store.setting('mode', 'classic'), 'classic', 'a number is not a mode name');
});

test('flush writes at once; without it the write waits for idle time', async () => {
  store.setSetting('sound', true);
  assert.equal(disk.has(KEY), false);
  store.flush();
  assert.equal(saved().settings.sound, true);
  store.setSetting('colorblind', true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(saved().settings.colorblind, true);
});

test('the official Daily attempt can be used once per day and feeds the streak', () => {
  assert.equal(store.dailyEntry('20261129'), null);
  assert.equal(store.startDaily('20261129'), true);
  assert.deepEqual(store.dailyEntry('20261129'), { score: 0, stars: 0, done: false });
  assert.equal(store.startDaily('20261129'), false, 'second attempt is practice');
  store.updateDaily('20261129', 1120, 2, true);
  assert.deepEqual(store.dailyEntry('20261129'), { score: 1120, stars: 2, done: true });
  assert.deepEqual(store.streak('20261129'), { current: 1, best: 1 });
  assert.equal(store.startDaily('20261130'), true);
  assert.deepEqual(store.streak('20261130'), { current: 2, best: 2 });
  assert.deepEqual(store.streak('20261201'), { current: 2, best: 2 }, 'alive until the end of the next day');
  assert.deepEqual(store.streak('20261202'), { current: 0, best: 2 }, 'broken after a missed day');
});

test('scores keep the best only', () => {
  assert.equal(store.recordScore('classic', 500), true);
  assert.equal(store.recordScore('classic', 400), false);
  assert.equal(store.recordScore('classic', 500), false);
  assert.equal(store.bestScore('classic'), 500);
  assert.equal(store.bestScore('daily'), 0);
});

test('a saved game loads back, and damaged data is ignored without throwing', () => {
  store.startDaily('20261129');
  store.setSetting('tutorialDone', true);
  store.recordScore('classic', 900);
  store.flush();
  store.load();
  assert.equal(store.setting('tutorialDone', false), true);
  assert.equal(store.bestScore('classic'), 900);

  disk.set(KEY, '{not json');
  assert.doesNotThrow(() => store.load());
  assert.equal(store.available(), true, 'damaged text is not a blocked storage');
  assert.equal(store.bestScore('classic'), 0, 'it starts fresh');
});

test('blocked storage is reported and the game keeps working in memory', () => {
  const real = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  assert.doesNotThrow(() => store.load());
  assert.equal(store.available(), false);
  store.setSetting('sound', true);
  assert.doesNotThrow(() => store.flush());
  assert.equal(store.setting('sound', false), true, 'the value is still kept for this visit');
  globalThis.localStorage = real;
  store.load();
  assert.equal(store.available(), true);
});

test('a streak that is not valid data resets instead of breaking the game', () => {
  disk.set(KEY, JSON.stringify({ v: 1, streak: { current: 'x', best: null, lastDate: 5 }, dailyHistory: [], settings: 'oops' }));
  store.load();
  assert.deepEqual(store.streak('20261129'), { current: 0, best: 0 });
  assert.equal(store.dailyEntry('20261129'), null);
  assert.equal(store.setting('sound', false), false);
});

test('Daily history older than 120 days is dropped', () => {
  const start = new Date(Date.UTC(2026, 0, 1));
  const ymd = (i) => { const d = new Date(start.getTime() + i * 86400000); return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`; };
  for (let i = 0; i < 130; i++) store.startDaily(ymd(i));
  store.flush();
  const days = Object.keys(saved().dailyHistory);
  assert.equal(days.length, 120);
  assert.equal(store.dailyEntry(ymd(0)), null);
  assert.ok(store.dailyEntry(ymd(129)));
});

test('clearAll forgets everything, including the stored copy', () => {
  store.startDaily('20261129');
  store.flush();
  store.clearAll();
  assert.equal(disk.has(KEY), false);
  assert.equal(store.dailyEntry('20261129'), null);
  assert.deepEqual(store.streak('20261129'), { current: 0, best: 0 });
});

test('Slide levels: a solve is saved, and only a better result replaces it', () => {
  assert.equal(store.levelEntry(3), null);
  assert.deepEqual(store.recordLevel(3, 2, 12), { improved: true });
  assert.deepEqual(store.levelEntry(3), { stars: 2, bestMoves: 12 });
  assert.deepEqual(store.recordLevel(3, 1, 15), { improved: false }, 'worse on both counts');
  assert.deepEqual(store.levelEntry(3), { stars: 2, bestMoves: 12 });
  assert.deepEqual(store.recordLevel(3, 3, 9), { improved: true });
  assert.deepEqual(store.levelEntry(3), { stars: 3, bestMoves: 9 });
  assert.deepEqual(store.recordLevel(3, 2, 8), { improved: true }, 'fewer slides counts even with fewer stars');
  assert.deepEqual(store.levelEntry(3), { stars: 3, bestMoves: 8 }, 'the best of each is kept');
});

test('Slide levels: totals, persistence and damaged entries', () => {
  store.recordLevel(1, 3, 2);
  store.recordLevel(2, 1, 5);
  assert.deepEqual(store.levelTotals(), { solved: 2, stars: 4 });
  store.flush();
  assert.equal(saved().levelProgress[1].stars, 3);
  disk.set(KEY, JSON.stringify({ v: 1, levelProgress: { 1: 'junk', 2: { stars: 'x', bestMoves: 1 }, 3: { stars: 2, bestMoves: 4 } } }));
  store.load();
  assert.equal(store.levelEntry(1), null);
  assert.equal(store.levelEntry(2), null);
  assert.deepEqual(store.levelTotals(), { solved: 1, stars: 2 });
});
