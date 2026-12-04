// Color Tiles: wires the session, view, input, storage, sound and tutorial together.
// Classic, Zen (Undo), Daily, Sprint 60 and Endless all run on the same Session with a different mode key.
// Slide has no clock and its own rules, so it runs in slide-game.js and this file only routes to it.
import { dailySeed, nextMultiplier, summarize, utcDay } from './engine.js';
import { countdown, msUntilReset, prettyDay, shareText } from './daily.js';
import { createFx } from './fx.js';
import { bindInput, bindSwipe, keyDirection } from './input.js';
import { MODES, Session } from './modes.js';
import { createView, number } from './render.js';
import { createSlideGame } from './slide-game.js';
import * as store from './store.js';
import { createTutorial } from './tutorial.js';

const LOW_MS = 10000;
const INFO = {
  classic: '120 seconds · a miss costs 5 s · 2 Hints, 1 Wild',
  zen: 'No clock, no penalty · Undo and Hint are free',
  sprint: '60 seconds · a miss costs 50 points · 1 Wild',
  endless: 'Hits give time back, less over time · miss −5 s',
};
const TITLES = { time: "Time's up!", cleared: 'Board cleared!', stuck: 'No moves left', quit: 'Round over' };

const root = document.getElementById('game');
// Boot after the first paint and in small tasks, so the page never shows a long task (TBT, INP).
const pause = () => new Promise((resolve) => setTimeout(resolve));
if (root && root.querySelector('[data-ct="board"]')) requestAnimationFrame(() => setTimeout(() => boot(root)));

async function boot(root) {
  const view = createView(root);
  const wideQuery = matchMedia('(min-width: 600px)');
  const now = () => performance.now();
  const today = () => utcDay(new Date());
  const newSeed = () => {
    try { return crypto.getRandomValues(new Uint32Array(1))[0]; } catch { return (Date.now() ^ (now() * 1000)) >>> 0; }
  };

  let mode = 'classic';
  let session = null;
  let slide = null;
  let wantedLevel = 0; // set by a /?mode=slide&level=N link
  let fx = createFx({ sound: false, haptic: true });
  let tutorialDone = false;
  let tutorial = null;
  let official = false; // this Daily round holds today's official attempt
  let wildArmed = false;
  let confirmNew = false;
  let pendingMode = null;
  let confirmClear = false;
  let confirmTimer = 0;
  let modeTimer = 0;
  let clearTimer = 0;
  let shareTimer = 0;
  let infoTimer = 0;
  let timer = 0;
  let warned = false;
  let shareData = '';

  /* ---------- drawing ---------- */

  function draw() {
    const s = session;
    const st = s.state;
    const ms = s.remaining();
    const limit = s.cfg.limitMs;
    const attempts = st.correct + st.wrong;
    view.hud({
      ms,
      score: st.score,
      mult: nextMultiplier(st, s.elapsed()),
      accuracy: attempts ? Math.floor((st.correct * 100) / attempts) : null,
      ratio: limit ? ms / limit : 1,
      low: s.timed && s.status === 'running' && ms <= LOW_MS,
    });
    if (s.timed && s.status === 'running' && ms <= LOW_MS && !warned) {
      warned = true;
      view.say('10 seconds left');
    }
  }

  function controls() {
    const st = session.state;
    const running = session.status === 'running';
    const paused = session.status === 'paused';
    view.controls({
      hintLeft: st.hintsLeft,
      hintOn: running && st.hintsLeft > 0,
      wildLeft: st.wildLeft,
      wildOn: running && st.wildLeft > 0,
      wildArmed,
      undoShown: Boolean(session.cfg.undo),
      undoOn: session.canUndo,
      pauseOn: running || paused,
      paused,
      confirmNew,
      soundOn: fx.sound,
    });
  }

  const dailyPlayed = () => Boolean(store.dailyEntry(today()));

  function updateInfo() {
    if (mode === 'slide') return; // the Slide controller writes its own line
    if (mode !== 'daily') { view.info(INFO[mode]); return; }
    const { current } = store.streak(today());
    view.info(`New puzzle in ${countdown(msUntilReset(new Date()))} · Streak ${current}`);
  }

  /** The Daily changes at 00:00 UTC. A board nobody has touched yet is swapped for the new day's. */
  function rolloverDaily() {
    if (mode === 'daily' && session.status === 'ready' && session.day !== today()) {
      startRound('daily');
      view.status('A new Daily puzzle is ready.');
      return true;
    }
    return false;
  }

  /* ---------- clock ---------- */

  function startTimer() {
    if (!timer) timer = setInterval(tick, 100);
  }
  function stopTimer() {
    clearInterval(timer);
    timer = 0;
  }
  function tick() {
    if (session.status !== 'running') { stopTimer(); return; }
    if (session.tick()) { endRound(); return; }
    draw();
  }

  /* ---------- round ---------- */

  function startMessage() {
    const saveNote = store.available() ? '' : ' Scores cannot be saved in this browser.';
    if (mode === 'zen') return 'Tap any empty square. Take your time.';
    if (mode === 'daily') {
      const entry = store.dailyEntry(session.day);
      if (session.practice && entry) return `Practice run. Your official score today is ${number(entry.score)}.`;
      return `Same board for everyone today. Your first tap uses your one official attempt.${saveNote}`;
    }
    return `Tap any empty square to start the clock.${saveNote}`;
  }

  function startRound(next = mode) {
    stopTimer();
    clearInterval(infoTimer);
    clearTimeout(shareTimer);
    view.closeResult();
    view.setPaused(false);
    clearTimeout(confirmTimer);
    clearTimeout(modeTimer);
    confirmNew = false;
    pendingMode = null;
    wildArmed = false;
    warned = false;
    official = false;
    mode = next;
    if (mode === 'slide') { const id = wantedLevel; wantedLevel = 0; startSlide(id); return; }
    slide?.leave();
    view.timedLabels();
    let seed;
    const opts = {};
    if (mode === 'daily') {
      const day = today();
      seed = dailySeed(day);
      opts.day = day;
      opts.practice = Boolean(store.dailyEntry(day));
    } else {
      seed = newSeed();
    }
    session = new Session(mode, seed, wideQuery.matches, now, opts);
    view.layout('timed', { hint: session.cfg.hints > 0 });
    view.buildBoard(session.state.cols, session.state.rows);
    view.paintAll(session.state);
    view.modes(mode, dailyPlayed());
    updateInfo();
    if (mode === 'daily') infoTimer = setInterval(() => { if (!rolloverDaily()) updateInfo(); }, 1000);
    view.status(startMessage());
    draw();
    controls();
  }

  /** Slide has no clock: the timed round (if any) is closed and the controller takes over. */
  async function startSlide(id = 0) {
    if (session && session.status !== 'over') session.finish('quit');
    view.modes('slide', dailyPlayed());
    const ok = await slide.start(id);
    if (mode !== 'slide') return; // the player moved on while the levels were loading
    if (!ok) {
      // Could not load the levels: go back to the last timed mode rather than leave a dead screen.
      const back = MODES[store.setting('mode', 'classic')] ? store.setting('mode', 'classic') : 'classic';
      startRound(back === 'slide' ? 'classic' : back);
      view.status('The Slide levels could not be loaded. Check your connection and try again.');
    }
  }

  function saveProgress() {
    if (!official || !session) return;
    const r = summarize(session.state);
    store.updateDaily(session.day, r.score, r.stars, session.status === 'over');
  }

  function endRound() {
    stopTimer();
    wildArmed = false;
    view.clearHint();
    const result = session.result;
    const title = TITLES[result.reason];
    let bestText;
    let note = '';
    let again = 'Play again';
    const canShare = mode !== 'zen' && result.score > 0;

    if (mode === 'classic' || mode === 'sprint' || mode === 'endless') {
      const before = store.bestScore(mode);
      const isBest = result.score > 0 && store.recordScore(mode, result.score);
      bestText = isBest ? 'New best score!' : `Best ${number(before)}`;
    } else if (mode === 'daily') {
      again = 'Practice again';
      if (official) {
        const before = store.bestScore('daily');
        const isBest = result.score > 0 && store.recordScore('daily', result.score);
        store.updateDaily(session.day, result.score, result.stars, true);
        bestText = isBest ? 'New best Daily score!' : `Best Daily ${number(before)}`;
        note = `New puzzle in ${countdown(msUntilReset(new Date()))} · Streak ${store.streak(session.day).current}`;
      } else {
        const entry = store.dailyEntry(session.day);
        bestText = entry ? `Official score ${number(entry.score)}` : '';
        note = 'Practice run: this score is not saved.';
      }
      view.modes(mode, true);
    } else {
      bestText = 'Zen scores are not saved.';
    }

    shareData = shareText({
      title: mode === 'daily'
        ? `Color Tiles Daily ${prettyDay(session.day)}${official ? '' : ' (practice)'}`
        : `Color Tiles ${MODES[mode].label}`,
      score: result.score,
      stars: result.stars,
      hasStars: Boolean(session.cfg.stars),
      accuracy: result.accuracy,
      bestChain: result.bestChain,
      cells: session.state.cells,
      cols: session.state.cols,
      rows: session.state.rows,
      url: `${location.origin}${location.pathname}?utm_source=share&utm_medium=${mode}`,
    });

    fx.play('end');
    draw();
    controls();
    updateInfo();
    view.status('');
    view.say(`${title} Final score ${result.score}.`);
    view.showResult(result, { bestText, title, note, canShare, again });
  }

  /* ---------- actions ---------- */

  function onCell(i) {
    if (mode === 'slide') return;
    if (!session || session.status === 'over' || session.status === 'paused') return;
    if (!tutorialDone) { tutorial.open(); return; } // the first tap opens the tutorial instead of starting a round
    if (rolloverDaily()) return;
    const { cols } = session.state;
    const wild = wildArmed;
    const res = session.tap(Math.floor(i / cols), i % cols, wild);
    if (!res.ok) {
      if (res.reason === 'tile') view.say('Tiles cannot be tapped. Choose an empty square.');
      else if (res.reason === 'wild-needs-two') view.status('Wild Tap needs two tiles in reach.');
      return;
    }
    if (wild) wildArmed = false;
    view.apply(res);

    if (mode === 'daily' && !session.practice && !official) {
      official = store.startDaily(session.day); // the first accepted tap uses the official attempt
      if (official) { view.modes(mode, true); updateInfo(); }
    }

    if (!res.hit) {
      fx.play('miss');
      fx.buzz('miss');
      view.status(res.timeDelta ? `No match. ${res.timeDelta / 1000} seconds.` : 'No match.');
      view.say(res.timeDelta ? `No match. Minus ${-res.timeDelta / 1000} seconds.` : 'No match.');
    } else {
      fx.play(res.boardCleared ? 'clear' : 'hit');
      fx.buzz('hit');
      const notes = [];
      if (res.boardCleared) notes.push(res.timeDelta ? `Board cleared! +${res.timeDelta / 1000} s` : 'Board cleared!');
      if (res.refilled && !res.boardCleared) notes.push('No moves left. Board refilled.');
      else if (res.refilled) notes.push('New tiles added.');
      view.status(notes.join(' '));
      view.say(`Cleared ${res.removed.length} tiles, plus ${res.points} points. ${notes.join(' ')}`.trim());
    }

    if (session.status === 'running') startTimer();
    if (session.status === 'over') { endRound(); return; }
    draw();
    controls();
  }

  function onHint() {
    if (session.status !== 'running') return;
    const res = session.hint();
    if (!res) { view.status('No valid move to suggest.'); return; }
    view.showHint(res.r, res.c);
    const cost = res.timeDelta ? ` ${res.timeDelta / 1000} seconds.` : '';
    view.status(`Hint: try the highlighted square.${cost}`);
    view.say(`Hint: row ${res.r + 1}, column ${res.c + 1}.${cost}`);
    if (session.status === 'over') { endRound(); return; }
    draw();
    controls();
  }

  function onWild() {
    if (session.status !== 'running' || session.state.wildLeft <= 0) return;
    wildArmed = !wildArmed;
    view.status(wildArmed ? 'Wild Tap ready. Choose an empty square.' : '');
    controls();
  }

  function onUndo() {
    if (mode === 'slide') { slide.undo(); return; }
    if (!session.undo()) return;
    wildArmed = false;
    view.clearHint();
    view.paintAll(session.state);
    view.status('Undone.');
    view.say('Last move undone.');
    draw();
    controls();
  }

  function setPause(on) {
    if (on ? !session.pause() : !session.resume()) return;
    if (on) stopTimer(); else startTimer();
    view.setPaused(on);
    if (!on && !document.activeElement?.closest('.ct-controls')) view.el.pause.focus();
    view.status(on ? 'Paused. The clock is stopped.' : '');
    draw();
    controls();
  }

  function onNewGame() {
    if (mode === 'slide') { slide.restart(); return; }
    const risky = session.status === 'running' || session.status === 'paused';
    if (risky && !confirmNew) {
      confirmNew = true;
      controls();
      confirmTimer = setTimeout(() => { confirmNew = false; controls(); }, 3000);
      return;
    }
    startRound();
  }

  /** Switching mode is a leave: ask once when a round is in progress. */
  function switchMode(next) {
    if (next === mode) return;
    const risky = mode !== 'slide' && (session.status === 'running' || session.status === 'paused');
    if (risky && pendingMode !== next) {
      pendingMode = next;
      view.status('Tap the mode again to leave this round.');
      clearTimeout(modeTimer);
      modeTimer = setTimeout(() => { if (pendingMode) { pendingMode = null; view.status(''); } }, 3000);
      return;
    }
    store.setSetting('mode', next);
    startRound(next);
  }

  /** Slide offers more than a restart: the level bar, the level list and the direction buttons. */
  const onDir = (d) => { if (mode === 'slide') slide.dir(d); };

  /* ---------- share ---------- */

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch { /* fall through to the old way */ }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    view.el.result.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }

  async function onShare() {
    let label = 'Copied!';
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ text: shareData });
        label = 'Shared';
      } else if (!(await copyText(shareData))) {
        label = 'Copy failed';
      }
    } catch (error) {
      if (error && error.name === 'AbortError') return; // the person closed the share sheet
      label = (await copyText(shareData)) ? 'Copied!' : 'Copy failed';
    }
    view.shareLabel(label);
    view.say(label === 'Copied!' ? 'Result copied to the clipboard.' : label);
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => view.shareLabel('Share'), 2500);
  }

  /* ---------- settings ---------- */

  function openDialog(dialog) {
    if (mode !== 'slide' && session.status === 'running') setPause(true); // a dialog always stops the clock
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  }

  function setSound(on) {
    fx.sound = on;
    store.setSetting('sound', on);
    if (on) fx.play('hit'); // first sound happens inside this tap, which unlocks audio on iOS
    controls();
    view.say(on ? 'Sound on.' : 'Sound off.');
  }

  function setHaptic(on) {
    fx.haptic = on;
    store.setSetting('haptic', on);
    view.flip('opt-haptic', on);
    if (on) fx.buzz('hit');
  }

  function setSymbols(on) {
    store.setSetting('colorblind', on);
    view.symbols(on);
    view.flip('opt-cb', on);
  }

  function resetClearButton() {
    confirmClear = false;
    clearTimeout(clearTimer);
    view.el['opt-clear'].textContent = 'Clear saved data';
  }

  function onClear() {
    if (!confirmClear) {
      confirmClear = true;
      view.el['opt-clear'].textContent = 'Sure? Tap again';
      clearTimer = setTimeout(resetClearButton, 3000);
      return;
    }
    resetClearButton();
    store.clearAll();
    tutorialDone = false;
    fx.sound = false;
    setHaptic(true);
    setSymbols(false);
    view.modes(mode, false);
    updateInfo();
    if (mode === 'slide') slide.refresh(); else controls();
    view.el['opt-clear'].textContent = 'Cleared';
    clearTimer = setTimeout(resetClearButton, 1500);
  }

  /* ---------- events ---------- */

  bindInput(view.el.board, { onCell, dims: view.dims, focusCell: view.focusCell });
  bindSwipe(view.el.board, { onDir, enabled: () => mode === 'slide' });
  for (const button of view.el.dirs) button.addEventListener('click', () => onDir(button.dataset.dir));
  view.el.prev.addEventListener('click', () => slide.go(-1));
  view.el.next.addEventListener('click', () => slide.go(1));
  view.el.level.addEventListener('click', () => { if (mode === 'slide') slide.openLevels(view.el.levels); });
  view.el['level-close'].addEventListener('click', () => view.el.levels.close());
  view.el['level-grid'].addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-level]') : null;
    if (!button) return;
    view.el.levels.close();
    slide.start(Number(button.dataset.level));
  });
  view.el.extra.addEventListener('click', () => { if (mode === 'slide') slide.extra(); });
  for (const button of view.el.modes) button.addEventListener('click', () => switchMode(button.dataset.mode));
  view.el.hint.addEventListener('click', onHint);
  view.el.wild.addEventListener('click', onWild);
  view.el.undo.addEventListener('click', onUndo);
  view.el.pause.addEventListener('click', () => setPause(session.status === 'running'));
  view.el.resume.addEventListener('click', () => setPause(false));
  view.el.newgame.addEventListener('click', onNewGame);
  view.el.sound.addEventListener('click', () => setSound(!fx.sound));
  view.el.again.addEventListener('click', () => { if (mode === 'slide') slide.again(); else startRound(); });
  view.el.share.addEventListener('click', onShare);
  view.el.opts.addEventListener('click', () => openDialog(view.el.settings));
  view.el['opt-haptic'].addEventListener('click', () => setHaptic(!fx.haptic));
  view.el['opt-cb'].addEventListener('click', () => setSymbols(view.el['opt-cb'].getAttribute('aria-checked') !== 'true'));
  view.el['opt-clear'].addEventListener('click', onClear);
  view.el['opt-close'].addEventListener('click', () => view.el.settings.close());
  view.el.settings.addEventListener('close', resetClearButton);
  view.el['opt-tutorial'].addEventListener('click', () => { view.el.settings.close(); tutorial.open(); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (mode !== 'slide' && session.status === 'running') setPause(true);
      saveProgress();
      store.flush();
    } else {
      rolloverDaily();
      if (mode === 'daily') updateInfo();
    }
  });
  addEventListener('pagehide', () => { saveProgress(); store.flush(); });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (mode === 'slide') {
      // Arrow keys and WASD slide while focus is inside the game; elsewhere they keep scrolling the page.
      const d = keyDirection(event);
      if (d && root.contains(event.target)) { event.preventDefault(); onDir(d); return; }
      if (event.key === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey && slide.undo()) event.preventDefault();
      return;
    }
    if (event.key === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
      if (session.canUndo) { event.preventDefault(); onUndo(); }
      return;
    }
    if (event.key !== 'Escape') return;
    if (wildArmed) { wildArmed = false; view.status(''); controls(); }
    else if (session.status === 'running') setPause(true);
    else if (session.status === 'paused') setPause(false);
  });

  /* ---------- start ---------- */

  await pause();
  store.load();
  fx = createFx({ sound: store.setting('sound', false), haptic: store.setting('haptic', true) });
  tutorialDone = store.setting('tutorialDone', false);
  tutorial = createTutorial(root, {
    onDone() {
      tutorialDone = true;
      store.setSetting('tutorialDone', true);
      view.status(startMessage());
    },
  });
  view.symbols(store.setting('colorblind', false));
  view.flip('opt-cb', store.setting('colorblind', false));
  view.flip('opt-haptic', fx.haptic);
  view.el['row-haptic'].hidden = typeof navigator.vibrate !== 'function';
  slide = createSlideGame({ view, store, fx: () => fx, setShare: (text) => { shareData = text; } });
  await pause();
  // A link from a level page (/?mode=slide&level=12) opens that level; otherwise the last mode is restored.
  const query = new URLSearchParams(location.search);
  const linked = query.get('mode') === 'slide';
  const saved = store.setting('mode', 'classic');
  const wanted = linked ? 'slide' : saved;
  if (linked) wantedLevel = Number(query.get('level')) || 0;
  startRound(MODES[wanted] ? wanted : 'classic'); // a timed round always exists first; Slide sits on top of it
  if (wanted === 'slide') startRound('slide');
  if (linked) history.replaceState(null, '', location.pathname);
}
