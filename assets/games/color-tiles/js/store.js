// Local storage under one key (rencana 10.1 H). Never throws: the game works without storage.
// Writes are scheduled for idle time, never inside an input handler; `flush` writes at once (page hide).
import { bumpStreak, liveStreak } from './daily.js';

const KEY = 'tn:color-tiles:v1';
const KEEP_DAYS = 120; // Daily history older than this is dropped

const blank = () => ({
  v: 1,
  bestScore: {},
  levelProgress: {},
  dailyHistory: {}, // { YYYYMMDD: { score, stars, done } }
  streak: { current: 0, best: 0, lastDate: null },
  settings: {}, // { sound, haptic, colorblind, tutorialDone, mode }
});

let data = blank();
let usable = true;
let pending = false;

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function load() {
  usable = true;
  data = blank();
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    usable = false; // storage is blocked: the game runs without saving
    return data;
  }
  let saved = null;
  try { saved = raw ? JSON.parse(raw) : null; } catch { saved = null; } // damaged data: start fresh
  if (isObject(saved)) {
    data = { ...blank(), ...saved };
    for (const key of ['bestScore', 'levelProgress', 'dailyHistory', 'settings']) if (!isObject(data[key])) data[key] = {};
    const s = data.streak;
    if (!isObject(s) || !Number.isFinite(s.current) || !Number.isFinite(s.best) || (s.lastDate !== null && typeof s.lastDate !== 'string')) {
      data.streak = blank().streak;
    }
  }
  return data;
}

export const available = () => usable;

function writeNow() {
  pending = false;
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { usable = false; }
}

function save() {
  if (pending) return;
  pending = true;
  if ('requestIdleCallback' in window) requestIdleCallback(writeNow, { timeout: 2000 });
  else setTimeout(writeNow, 0);
}

/** Writes any scheduled save right now. Call when the page is hidden. */
export function flush() {
  if (pending) writeNow();
}

/** Forgets everything this game saved (settings, scores, Daily history, streak). */
export function clearAll() {
  data = blank();
  pending = false;
  try { localStorage.removeItem(KEY); } catch { usable = false; }
}

/* ---------- settings ---------- */

export function setting(key, fallback) {
  const value = data.settings[key];
  return typeof value === typeof fallback ? value : fallback;
}

export function setSetting(key, value) {
  if (data.settings[key] === value) return;
  data.settings[key] = value;
  save();
}

/* ---------- scores ---------- */

export function bestScore(mode) {
  const n = data.bestScore[mode];
  return Number.isFinite(n) ? n : 0;
}

/** Saves a new best. Returns true when `score` beat the old one. */
export function recordScore(mode, score) {
  if (score <= bestScore(mode)) return false;
  data.bestScore[mode] = score;
  save();
  return true;
}

/* ---------- Slide levels ---------- */

/** Saved progress of one Slide level: { stars, bestMoves } or null when it was never solved. */
export function levelEntry(id) {
  const e = data.levelProgress[id];
  return isObject(e) && Number.isFinite(e.stars) && Number.isFinite(e.bestMoves) ? e : null;
}

/**
 * Records a solved level. Keeps the best star count and the fewest slides.
 * Returns { improved } (true when stars or slides got better) so the result can say "New best".
 */
export function recordLevel(id, stars, moves) {
  const old = levelEntry(id);
  const better = !old || stars > old.stars || moves < old.bestMoves;
  if (better) {
    data.levelProgress[id] = { stars: Math.max(stars, old?.stars ?? 0), bestMoves: Math.min(moves, old?.bestMoves ?? Infinity) };
    save();
  }
  return { improved: better };
}

/** How many of the levels have at least one star, and the star total. */
export function levelTotals() {
  let solved = 0;
  let stars = 0;
  for (const id of Object.keys(data.levelProgress)) {
    const e = levelEntry(id);
    if (e) { solved++; stars += e.stars; }
  }
  return { solved, stars };
}

/* ---------- Daily ---------- */

/** The official result for a UTC day, or null when that day's official attempt is not used yet. */
export function dailyEntry(day) {
  const e = data.dailyHistory[day];
  return isObject(e) ? e : null;
}

/**
 * Uses the official attempt for `day` (called at the first accepted tap) and counts the day for the streak.
 * Returns false when the attempt was already used. A round that is abandoned keeps the score saved so far.
 */
export function startDaily(day) {
  if (dailyEntry(day)) return false;
  data.dailyHistory[day] = { score: 0, stars: 0, done: false };
  data.streak = bumpStreak(data.streak, day);
  const days = Object.keys(data.dailyHistory).sort();
  for (const old of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) delete data.dailyHistory[old];
  save();
  return true;
}

export function updateDaily(day, score, stars, done) {
  const e = dailyEntry(day);
  if (!e) return;
  e.score = score;
  e.stars = stars;
  e.done = done;
  save();
}

/** Streak to show on `day` (0 once a full day was missed) and the best streak ever. */
export const streak = (day) => ({ current: liveStreak(data.streak, day), best: data.streak.best });
