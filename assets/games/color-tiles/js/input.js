// Pointer and keyboard input for the board. One set of listeners on the board (event delegation).
// Mouse and pen act on pointerdown. Touch acts on pointerup so a scroll or drag never counts as a tap.
// Keyboard activation arrives as a click with detail 0; real clicks (detail > 0) are ignored to avoid double taps.

const MOVES = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
  w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1],
};

/**
 * @param {HTMLElement} board
 * @param {{ onCell: (i: number) => void, dims: () => { cols: number, rows: number }, focusCell: (i: number) => void }} api
 */
export function bindInput(board, { onCell, dims, focusCell }) {
  let touch = null;
  const indexOf = (event) => {
    const cell = event.target instanceof Element ? event.target.closest('.ct-cell') : null;
    return cell ? Number(cell.dataset.i) : -1;
  };

  board.addEventListener('pointerdown', (event) => {
    const i = indexOf(event);
    if (i < 0) return;
    if (event.pointerType === 'touch') {
      touch = { id: event.pointerId, i, x: event.clientX, y: event.clientY };
    } else if (event.button === 0) {
      onCell(i);
    }
  });

  board.addEventListener('pointerup', (event) => {
    if (!touch || touch.id !== event.pointerId) return;
    const start = touch;
    touch = null;
    if (Math.abs(event.clientX - start.x) <= 10 && Math.abs(event.clientY - start.y) <= 10) onCell(start.i);
  });

  board.addEventListener('pointercancel', () => { touch = null; });

  board.addEventListener('click', (event) => {
    if (event.detail !== 0) return;
    const i = indexOf(event);
    if (i >= 0) onCell(i);
  });

  board.addEventListener('keydown', (event) => {
    const i = indexOf(event);
    if (i < 0) return;
    const { cols, rows } = dims();
    const r = Math.floor(i / cols);
    const c = i % cols;
    let next = -1;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (!event.ctrlKey && !event.metaKey && !event.altKey && MOVES[key]) {
      const [dr, dc] = MOVES[key];
      next = Math.min(rows - 1, Math.max(0, r + dr)) * cols + Math.min(cols - 1, Math.max(0, c + dc));
    } else if (event.key === 'Home') {
      next = event.ctrlKey ? 0 : r * cols;
    } else if (event.key === 'End') {
      next = event.ctrlKey ? cols * rows - 1 : r * cols + cols - 1;
    }
    if (next >= 0) {
      event.preventDefault();
      focusCell(next);
    }
  });
}

/**
 * Swipe on the board for Slide mode: a drag of at least 24 px picks the dominant direction ('U', 'D', 'L', 'R').
 * Works for touch, pen and mouse. `enabled` lets the caller turn it off outside Slide mode.
 */
export function bindSwipe(board, { onDir, enabled }) {
  let start = null;
  board.addEventListener('pointerdown', (event) => {
    if (!enabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    try { board.setPointerCapture(event.pointerId); } catch { /* the pointer is already gone */ }
  });
  board.addEventListener('pointerup', (event) => {
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    if (!enabled()) return;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < 24) return;
    onDir(ax > ay ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'));
  });
  board.addEventListener('pointercancel', () => { start = null; });
}

/** Direction for an arrow key or WASD, or null. */
export function keyDirection(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R' }[key] ?? null;
}
