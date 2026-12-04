// DOM rendering for the Color Tiles board, HUD, controls and result dialog.
// Updates only the cells that changed, and animates with classes (transform and opacity only).

export const NAMES = ['', 'red', 'blue', 'green', 'amber', 'purple', 'teal'];

const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
// Thousands separators by hand: toLocaleString is slow, and this runs on every HUD tick.
export const number = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function createView(root) {
  const q = (name) => root.querySelector(`[data-ct="${name}"]`);
  const el = {};
  for (const name of [
    'board', 'time', 'score', 'combo', 'acc', 'bar', 'status', 'live', 'info', 'hint', 'wild', 'undo', 'pause',
    'newgame', 'sound', 'opts', 'overlay', 'resume', 'result', 'title', 'stars', 'final', 'best', 'stats', 'tip',
    'note', 'share', 'again', 'settings', 'opt-haptic', 'opt-cb', 'opt-tutorial', 'opt-clear', 'opt-close',
    'row-haptic', 'tut-board', 'pad', 'levelbar', 'level', 'prev', 'next', 'levels', 'level-grid', 'level-close',
    'extra', 'data', 'l-time', 'l-score', 'l-combo', 'l-acc',
  ]) el[name] = q(name);
  el.modes = [...root.querySelectorAll('[data-mode]')];
  el.dirs = [...root.querySelectorAll('[data-dir]')];

  let cells = [];
  let cols = 0;
  let rows = 0;
  let rover = 0;
  let timers = [];
  let hintCell = -1;
  const shown = {}; // last text written per field, so unchanged values cost nothing

  const text = (key, value) => {
    if (shown[key] !== value) { shown[key] = value; el[key].textContent = value; }
  };

  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };

  const label = (i, color) => {
    const r = Math.floor(i / cols) + 1;
    const c = (i % cols) + 1;
    return `Row ${r}, column ${c}, ${color ? `${NAMES[color]} tile` : 'empty'}`;
  };

  function paint(i, color) {
    const cell = cells[i];
    if (color) cell.dataset.t = color; else cell.removeAttribute('data-t');
    cell.setAttribute('aria-label', label(i, color));
  }

  function flash(list, add, ms, extra) {
    for (const i of list) { cells[i].classList.add(add); if (extra) extra(cells[i]); }
    later(() => {
      for (const i of list) { cells[i].classList.remove(add); cells[i].removeAttribute('data-o'); }
    }, ms);
  }

  function rove(i) {
    if (rover === i) return;
    cells[rover].tabIndex = -1;
    rover = i;
    cells[rover].tabIndex = 0;
  }

  const view = {
    el,
    dims: () => ({ cols, rows }),

    buildBoard(nextCols, nextRows) {
      timers.forEach(clearTimeout);
      timers = [];
      cols = nextCols;
      rows = nextRows;
      const board = el.board;
      board.style.setProperty('--cols', cols);
      board.style.setProperty('--rows', rows);
      board.setAttribute('role', 'grid');
      board.setAttribute('aria-label', 'Color Tiles board');
      board.removeAttribute('tabindex');
      board.classList.remove('slide');
      const frag = document.createDocumentFragment();
      cells = new Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        const row = document.createElement('div');
        row.className = 'ct-row';
        row.setAttribute('role', 'row');
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const cell = document.createElement('button');
          cell.type = 'button';
          cell.className = 'ct-cell';
          cell.setAttribute('role', 'gridcell');
          cell.dataset.i = i;
          cell.tabIndex = i === 0 ? 0 : -1;
          cells[i] = cell;
          row.append(cell);
        }
        frag.append(row);
      }
      board.replaceChildren(frag);
      rover = 0;
      hintCell = -1;
    },

    paintAll(state) {
      for (let i = 0; i < cells.length; i++) paint(i, state.cells[i]);
    },

    /* ---------- Slide board ---------- */

    /** A Slide board: plain cells (nothing to tap), the board itself takes focus and arrow keys. */
    buildSlideBoard(nextCols, nextRows, id) {
      timers.forEach(clearTimeout);
      timers = [];
      cols = nextCols;
      rows = nextRows;
      const board = el.board;
      board.style.setProperty('--cols', cols);
      board.style.setProperty('--rows', rows);
      board.setAttribute('role', 'group');
      board.setAttribute('aria-label', `Slide board, level ${id}. Use the arrow keys, WASD or the buttons to slide every tile.`);
      board.tabIndex = 0;
      board.classList.add('slide');
      const frag = document.createDocumentFragment();
      cells = new Array(cols * rows);
      for (let i = 0; i < cells.length; i++) {
        const cell = document.createElement('div');
        cell.className = 'ct-cell';
        cell.setAttribute('role', 'img');
        cells[i] = cell;
        frag.append(cell);
      }
      board.replaceChildren(frag);
      rover = 0;
      hintCell = -1;
    },

    /** Draws a Slide state: color, sticky ring and blockers. */
    paintSlide(state) {
      for (let i = 0; i < cells.length; i++) {
        const v = state.cells[i];
        const cell = cells[i];
        const r = Math.floor(i / cols) + 1;
        const c = (i % cols) + 1;
        const where = `Row ${r}, column ${c}`;
        cell.removeAttribute('data-t');
        cell.removeAttribute('data-s');
        cell.removeAttribute('data-w');
        if (v === 32) {
          cell.dataset.w = '';
          cell.setAttribute('aria-label', `${where}, blocker`);
        } else if (v) {
          cell.dataset.t = v & 7;
          if (v & 8) cell.dataset.s = '';
          cell.setAttribute('aria-label', `${where}, ${NAMES[v & 7]} ${v & 8 ? 'sticky ' : ''}tile`);
        } else {
          cell.setAttribute('aria-label', `${where}, empty`);
        }
      }
    },

    /**
     * Animates one slide: moved tiles glide from where they were, cleared groups shrink away.
     * The state must already be painted. Only transform and opacity change.
     */
    slideMotion(res) {
      const pitch = cells.length > 1 ? cells[1].offsetLeft - cells[0].offsetLeft : 0;
      const rowPitch = cols < cells.length ? cells[cols].offsetTop - cells[0].offsetTop : 0;
      const gliding = [];
      for (const { from, to } of res.moved) {
        const cell = cells[to.r * cols + to.c];
        cell.style.transition = 'none';
        cell.style.transform = `translate(${(from.c - to.c) * pitch}px,${(from.r - to.r) * rowPitch}px)`;
        gliding.push(cell);
      }
      if (gliding.length) {
        void el.board.offsetWidth; // one forced layout so the starting offsets are applied before the glide
        for (const cell of gliding) { cell.style.transition = 'transform .12s var(--ease)'; cell.style.transform = ''; }
        later(() => { for (const cell of gliding) cell.style.transition = ''; }, 160);
      }
      const ghosts = [];
      for (const group of res.groups) {
        for (const t of group) { const i = t.r * cols + t.c; cells[i].dataset.o = t.color; ghosts.push(i); }
      }
      if (ghosts.length) flash(ghosts, 'out', 220);
    },

    focusCell(i) {
      rove(i);
      cells[i].focus();
    },

    /** Animates the result of a tap or Wild tap and updates the changed cells. */
    apply(res) {
      view.clearHint();
      const origin = res.r * cols + res.c;
      if (!res.hit) {
        flash([origin], 'miss', 280);
        return;
      }
      const ghosts = [];
      const path = [];
      for (const t of res.removed) {
        const i = t.r * cols + t.c;
        paint(i, 0);
        ghosts.push(i);
        cells[i].dataset.o = t.color;
        const horizontal = t.r === res.r;
        const step = horizontal ? Math.sign(t.c - res.c) : Math.sign(t.r - res.r) * cols;
        for (let p = origin + step; p !== i; p += step) path.push([p, horizontal ? 'ray-h' : 'ray-v']);
      }
      flash(ghosts, 'out', 220);
      flash([origin], 'origin', 180);
      for (const [p, cls] of path) flash([p], cls, 180);
      if (res.refilled) {
        const added = [];
        for (const t of res.refilled) { const i = t.r * cols + t.c; paint(i, t.color); added.push(i); }
        flash(added, 'pop', 240);
      }
    },

    showHint(r, c) {
      view.clearHint();
      hintCell = r * cols + c;
      cells[hintCell].classList.add('hint');
      later(() => view.clearHint(), 2000);
    },

    clearHint() {
      if (hintCell >= 0) cells[hintCell].classList.remove('hint');
      hintCell = -1;
    },

    hud({ ms, score, mult, accuracy, ratio, low }) {
      text('time', ms === Infinity ? '∞' : clock(ms));
      text('score', number(score));
      text('combo', `×${(mult / 10).toFixed(1)}`);
      text('acc', accuracy === null ? '–' : `${accuracy}%`);
      const scale = String(Math.max(0, Math.min(1, ratio)).toFixed(3));
      if (shown.bar !== scale) { shown.bar = scale; el.bar.style.transform = `scaleX(${scale})`; }
      root.toggleAttribute('data-low', low);
    },

    status(message) { text('status', message); },

    /** One line above the HUD: mode rules, or the Daily countdown and streak. */
    info(message) { text('info', message); },

    /** Slide HUD: moves left, level, tiles left, stars of the best run. Labels are written once per switch. */
    slideHud({ moves, level, tiles, best, ratio, low }) {
      text('l-time', 'Moves');
      text('l-score', 'Level');
      text('l-combo', 'Tiles');
      text('l-acc', 'Best');
      text('time', String(Math.max(0, moves)));
      text('score', level);
      text('combo', String(tiles));
      text('acc', best);
      const scale = String(Math.max(0, Math.min(1, ratio)).toFixed(3));
      if (shown.bar !== scale) { shown.bar = scale; el.bar.style.transform = `scaleX(${scale})`; }
      root.toggleAttribute('data-low', low);
    },

    /** Puts the timed-mode HUD labels back. */
    timedLabels() {
      text('l-time', 'Time');
      text('l-score', 'Score');
      text('l-combo', 'Combo');
      text('l-acc', 'Accuracy');
    },

    /** Level bar and level list. `levels` is [{ id, stars }] (stars 0 = not solved). */
    levelBar(id, total, { prev, next }) {
      text('level', `Level ${id} of ${total}`);
      el.prev.disabled = !prev;
      el.next.disabled = !next;
    },

    buildLevelGrid(list, current) {
      const frag = document.createDocumentFragment();
      for (const { id, stars } of list) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn ct-lv';
        button.dataset.level = id;
        button.textContent = stars ? `${id} ${'★'.repeat(stars)}` : String(id);
        button.setAttribute('aria-label', `Level ${id}${stars ? `, ${stars} of 3 stars` : ', not solved'}`);
        if (id === current) button.setAttribute('aria-current', 'true');
        frag.append(button);
      }
      el['level-grid'].replaceChildren(frag);
    },

    /** Marks the active mode tab. `played` flags the Daily tab once today's official attempt is used. */
    modes(active, played) {
      for (const button of el.modes) {
        const mode = button.dataset.mode;
        button.setAttribute('aria-pressed', String(mode === active));
        if (mode === 'daily') {
          button.textContent = played ? 'Daily ✓' : 'Daily';
          if (played) button.setAttribute('aria-label', 'Daily, played today'); else button.removeAttribute('aria-label');
        }
      }
    },

    /** Color-blind symbols on the board and on the tutorial board. */
    symbols(on) {
      el.board.classList.toggle('cb', on);
      el['tut-board'].classList.toggle('cb', on);
    },

    /** A settings switch: aria-checked plus its On/Off text. */
    flip(name, on) {
      const button = el[name];
      button.setAttribute('aria-checked', String(on));
      button.textContent = on ? 'On' : 'Off';
    },

    shareLabel(label) { text('share', label); },

    /** Hidden live region for screen readers. */
    say(message) {
      el.live.textContent = '';
      requestAnimationFrame(() => { el.live.textContent = message; });
    },

    /** Shows the controls that belong to the mode: timed modes, or Slide (direction buttons, level bar, no clock). */
    layout(kind, { hint = true, wild = true } = {}) {
      const slide = kind === 'slide';
      el.pad.hidden = !slide;
      el.levelbar.hidden = !slide;
      el.hint.hidden = slide || !hint;
      el.wild.hidden = slide || !wild;
      el.pause.hidden = slide;
      text('newgame', slide ? 'Restart' : 'New game');
    },

    controls({ hintLeft, hintOn, wildLeft, wildOn, wildArmed, undoShown, undoOn, pauseOn, paused, confirmNew, soundOn }) {
      const hintText = hintLeft === Infinity ? 'Hint' : `Hint (${hintLeft})`;
      const wildText = wildLeft === Infinity ? 'Wild' : `Wild (${wildLeft})`;
      text('hint', hintText);
      text('wild', wildText);
      text('pause', paused ? 'Resume' : 'Pause');
      if (!el.pad.hidden) text('newgame', 'Restart');
      else text('newgame', confirmNew ? 'Sure?' : 'New game');
      el.undo.hidden = !undoShown;
      el.undo.disabled = !undoOn;
      el.sound.setAttribute('aria-pressed', String(soundOn));
      el.hint.disabled = !hintOn;
      el.wild.disabled = !wildOn;
      el.wild.setAttribute('aria-pressed', String(wildArmed));
      el.pause.disabled = !pauseOn;
      el.board.classList.toggle('wild', wildArmed);
    },

    setPaused(on) {
      el.overlay.hidden = !on;
      el.board.inert = on;
      if (on) el.resume.focus();
    },

    showResult(result, { bestText, title, note, canShare, again }) {
      text('title', title);
      const earned = result.stars;
      const hasStars = result.nextStar !== null || earned > 0; // Zen has no stars
      el.stars.hidden = !hasStars;
      el.stars.textContent = '★'.repeat(earned) + '☆'.repeat(hasStars ? 3 - earned : 0);
      el.stars.setAttribute('aria-label', `${earned} of 3 stars`);
      text('final', number(result.score));
      text('best', bestText);
      el.stats.replaceChildren(...[
        ['Accuracy', `${result.accuracy}%`],
        ['Best chain', String(result.bestChain)],
        result.mode === 'endless' ? ['Boards cleared', String(result.boards)] : ['Tiles cleared', String(result.cleared)],
      ].map(([k, v]) => {
        const item = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = k;
        dd.textContent = v;
        item.append(dt, dd);
        return item;
      }));
      const parts = [];
      if (result.accuracyBonus) parts.push('Accuracy bonus ×1.1 applied.');
      if (result.nextStar !== null) parts.push(`${number(result.nextStar - result.score)} more points for ${result.stars + 1} ${result.stars ? 'stars' : 'star'}.`);
      text('tip', parts.join(' '));
      text('again', again);
      el.note.hidden = !note;
      text('note', note || '');
      el.share.hidden = !canShare;
      view.shareLabel('Share');
      if (typeof el.result.showModal === 'function') el.result.showModal();
      else el.result.setAttribute('open', '');
    },

    /** The result dialog for Slide: stars, slides used against par, what to do next. */
    showSlideResult({ title, stars, won, final, best, stats, tip, again, extra, canShare }) {
      text('title', title);
      el.stars.hidden = !won;
      el.stars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      el.stars.setAttribute('aria-label', `${stars} of 3 stars`);
      text('final', final);
      text('best', best);
      el.stats.replaceChildren(...stats.map(([k, v]) => {
        const item = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = k;
        dd.textContent = v;
        item.append(dt, dd);
        return item;
      }));
      text('tip', tip);
      text('again', again);
      el.extra.hidden = !extra;
      if (extra) text('extra', extra);
      el.note.hidden = true;
      el.share.hidden = !canShare;
      view.shareLabel('Share');
      if (typeof el.result.showModal === 'function') el.result.showModal();
      else el.result.setAttribute('open', '');
    },

    closeResult() {
      el.extra.hidden = true;
      if (el.result.open) { if (el.result.close) el.result.close(); else el.result.removeAttribute('open'); }
    },
  };

  el.board.addEventListener('focusin', (event) => {
    const i = event.target instanceof Element && event.target.dataset ? Number(event.target.dataset.i) : NaN;
    if (Number.isInteger(i) && cells[i]) rove(i);
  });

  return view;
}
