import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailySeed, utcDay } from '../assets/games/color-tiles/js/engine.js';
import {
  EMOJI, addDays, bumpStreak, countdown, gridText, liveStreak, msUntilReset, prettyDay, shareText,
} from '../assets/games/color-tiles/js/daily.js';

test('addDays crosses month, year and leap-day boundaries (UTC)', () => {
  assert.equal(addDays('20261129', 1), '20261130');
  assert.equal(addDays('20261130', 1), '20261201');
  assert.equal(addDays('20261231', 1), '20270101');
  assert.equal(addDays('20270101', -1), '20261231');
  assert.equal(addDays('20240228', 1), '20240229');
  assert.equal(addDays('20240229', 1), '20240301');
  assert.equal(addDays('20250228', 1), '20250301');
  assert.equal(addDays('20261129', 0), '20261129');
  assert.equal(prettyDay('20261129'), '2026-11-29');
});

test('the Daily seed changes exactly at 00:00 UTC', () => {
  const before = new Date('2026-11-29T23:59:59.999Z');
  const after = new Date('2026-11-30T00:00:00.000Z');
  assert.equal(utcDay(before), '20261129');
  assert.equal(utcDay(after), '20261130');
  assert.notEqual(dailySeed(utcDay(before)), dailySeed(utcDay(after)));
  // a UTC+7 clock (Indonesia) still on the 29th local time but already the 30th in UTC
  assert.equal(utcDay(new Date('2026-11-29T18:00:00Z')), '20261129');
  assert.equal(utcDay(new Date('2026-11-29T17:00:01+07:00')), '20261129');
  assert.equal(utcDay(new Date('2026-11-30T07:00:00+07:00')), '20261130');
});

test('msUntilReset counts down to the next 00:00 UTC', () => {
  assert.equal(msUntilReset(new Date('2026-11-29T23:59:59.000Z')), 1000);
  assert.equal(msUntilReset(new Date('2026-11-30T00:00:00.000Z')), 86400000);
  assert.equal(msUntilReset(new Date('2026-11-29T12:00:00.000Z')), 12 * 3600 * 1000);
});

test('countdown formats H:MM:SS and rounds up', () => {
  assert.equal(countdown(86400000), '24:00:00');
  assert.equal(countdown(3661000), '1:01:01');
  assert.equal(countdown(1), '0:00:01');
  assert.equal(countdown(0), '0:00:00');
  assert.equal(countdown(-5), '0:00:00');
});

test('streak: first play, same day, next day, a gap, and a clock set back', () => {
  const none = { current: 0, best: 0, lastDate: null };
  const d1 = bumpStreak(none, '20261127');
  assert.deepEqual(d1, { current: 1, best: 1, lastDate: '20261127' });
  assert.equal(bumpStreak(d1, '20261127'), d1, 'second play on the same day changes nothing');
  const d2 = bumpStreak(d1, '20261128');
  assert.deepEqual(d2, { current: 2, best: 2, lastDate: '20261128' });
  const d3 = bumpStreak(d2, '20261129');
  assert.equal(d3.current, 3);
  const gap = bumpStreak(d3, '20261201');
  assert.deepEqual(gap, { current: 1, best: 3, lastDate: '20261201' }, 'a missed day restarts, best is kept');
  assert.equal(bumpStreak(gap, '20261125'), gap, 'a date before the last play is ignored');
  assert.equal(bumpStreak({ current: 5, best: 9, lastDate: '20261231' }, '20270101').current, 6, 'new year');
});

test('liveStreak stays alive through the day after the last play', () => {
  const s = { current: 4, best: 7, lastDate: '20261128' };
  assert.equal(liveStreak(s, '20261128'), 4);
  assert.equal(liveStreak(s, '20261129'), 4, 'not played yet today, still alive');
  assert.equal(liveStreak(s, '20261130'), 0, 'a full day was missed');
  assert.equal(liveStreak({ current: 0, best: 0, lastDate: null }, '20261129'), 0);
});

test('gridText draws the board with one emoji per cell', () => {
  const cells = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 0]);
  assert.equal(gridText(cells, 4, 2), `${EMOJI[0]}${EMOJI[1]}${EMOJI[2]}${EMOJI[3]}\n${EMOJI[4]}${EMOJI[5]}${EMOJI[6]}${EMOJI[0]}`);
  assert.equal(new Set(EMOJI).size, 7, 'every color has its own emoji');
});

test('shareText has title, stars, grouped score, accuracy, grid and link', () => {
  const text = shareText({
    title: 'Color Tiles Daily 2026-11-29', score: 12345, stars: 2, hasStars: true, accuracy: 92, bestChain: 5,
    cells: new Uint8Array(80), cols: 8, rows: 10, url: 'https://colortilesgame.github.io/?utm_source=share',
  });
  const lines = text.split('\n');
  assert.equal(lines[0], 'Color Tiles Daily 2026-11-29');
  assert.equal(lines[1], '★★☆ 12,345 points');
  assert.equal(lines[2], '92% accuracy · best chain 5');
  assert.equal(lines.length, 5 + 9, 'title, 2 stat lines, 10 grid rows, link');
  assert.equal(lines[3], EMOJI[0].repeat(8));
  assert.equal(lines.at(-1), 'https://colortilesgame.github.io/?utm_source=share');
  const plain = shareText({ title: 'T', score: 999, stars: 0, hasStars: false, accuracy: 0, bestChain: 0, cells: new Uint8Array(4), cols: 2, rows: 2, url: 'u' });
  assert.equal(plain.split('\n')[1], '999 points', 'no stars for modes without them');
});
