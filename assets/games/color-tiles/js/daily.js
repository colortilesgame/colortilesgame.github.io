// Daily helpers: UTC days, the reset countdown, the streak and the share text.
// Pure: no DOM, no clock of its own. Rules: docs/aturan-color-tiles.md section 11.
import { utcDay } from './engine.js';

const DAY_MS = 86400000;

/** "YYYYMMDD" shifted by n days (UTC). */
export function addDays(ymd, n) {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6));
  const d = Number(ymd.slice(6, 8));
  return utcDay(new Date(Date.UTC(y, m - 1, d) + n * DAY_MS));
}

/** "YYYY-MM-DD" for display. */
export const prettyDay = (ymd) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;

/** Milliseconds from `date` until the next 00:00 UTC (always 1 to 86,400,000). */
export function msUntilReset(date) {
  const t = date.getTime();
  return DAY_MS - (((t % DAY_MS) + DAY_MS) % DAY_MS);
}

/** "H:MM:SS", rounded up so the display reads 0:00:01 until the reset really happens. */
export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/**
 * Streak after playing the official Daily on `day`.
 * Same day: unchanged. The day after lastDate: +1. Any other gap (or a clock set back): the old streak is
 * kept when lastDate is in the future, otherwise it starts again at 1.
 */
export function bumpStreak(streak, day) {
  if (streak.lastDate === day) return streak;
  if (streak.lastDate && streak.lastDate > day) return streak;
  const current = streak.lastDate === addDays(day, -1) ? streak.current + 1 : 1;
  return { current, best: Math.max(streak.best, current), lastDate: day };
}

/** Streak to show on `day`: it stays alive until the end of the day after the last play. */
export function liveStreak(streak, day) {
  const last = streak.lastDate;
  return last === day || (last && last === addDays(day, -1)) ? streak.current : 0;
}

/* ---------- share ---------- */

// Index = tile color; 0 = empty. Teal has no square of its own, so it uses brown.
export const EMOJI = ['⬜', '🟥', '🟦', '🟩', '🟨', '🟪', '🟫'];

const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** The board as emoji rows: what is left on it when the round ended. */
export function gridText(cells, cols, rows) {
  const lines = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) line += EMOJI[cells[r * cols + c]] ?? EMOJI[0];
    lines.push(line);
  }
  return lines.join('\n');
}

/**
 * Text for Web Share or the clipboard.
 * @param {{ title: string, score: number, stars: number, hasStars: boolean, accuracy: number,
 *   bestChain: number, cells: ArrayLike<number>, cols: number, rows: number, url: string }} r
 */
export function shareText(r) {
  const stars = r.hasStars ? `${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)} ` : '';
  return [
    r.title,
    `${stars}${group(r.score)} points`,
    `${r.accuracy}% accuracy · best chain ${r.bestChain}`,
    gridText(r.cells, r.cols, r.rows),
    r.url,
  ].join('\n');
}
