// First-visit tutorial: three steps on a small 5x5 board that uses the real engine rules.
// Opens on the first tap on the board (never at load, so it cannot compete with the H1 for LCP).
import { createBoard, tap } from './engine.js';

// '.' = empty, 1-6 = tile color. `at` is the empty square the player is asked to tap.
const STEPS = [
  {
    pic: ['.....', '..2..', '.....', '1...1', '.....'],
    at: [3, 2],
    before: 'Tap the glowing empty square. A red tile sits far to its left and another far to its right.',
    after: 'The nearest tile in each direction is checked. The two red tiles matched, so they cleared. The blue tile had no partner, so it stayed.',
  },
  {
    pic: ['..1..', '.....', '2...2', '.....', '..1..'],
    at: [2, 2],
    before: 'Tap the glowing square again. Red tiles are above and below it, blue tiles to its left and right.',
    after: 'Every color with two or more tiles in reach clears at once, and empty squares are skipped, so distance does not matter.',
  },
  {
    pic: ['..1..', '.....', '2...4', '.....', '..3..'],
    at: [2, 2],
    before: 'Tap the glowing square. This time its four nearest tiles are all different colors.',
    after: 'No match. In a real round a miss costs time and ends your combo. Chain correct taps within 2.5 seconds to raise your multiplier.',
  },
];

export function createTutorial(root, { onDone }) {
  const q = (name) => root.querySelector(`[data-ct="${name}"]`);
  const el = { dialog: q('tutorial'), step: q('tut-step'), board: q('tut-board'), text: q('tut-text'), skip: q('tut-skip'), next: q('tut-next') };
  let index = 0;
  let answered = false;

  function show() {
    const step = STEPS[index];
    answered = false;
    el.step.textContent = `Step ${index + 1} of ${STEPS.length}`;
    el.text.textContent = step.before;
    el.next.disabled = true;
    el.next.textContent = index === STEPS.length - 1 ? 'Start playing' : 'Next';

    const state = createBoard(1, { cols: 5, rows: 5, refill: false, minValid: 0 });
    state.cells.fill(0);
    state.counts.fill(0);
    step.pic.forEach((line, r) => [...line].forEach((ch, c) => {
      if (ch !== '.') { state.cells[r * 5 + c] = Number(ch); state.counts[Number(ch)]++; }
    }));

    const cells = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const target = r === step.at[0] && c === step.at[1];
        const cell = document.createElement(target ? 'button' : 'span');
        cell.className = 'ct-cell';
        const color = state.cells[r * 5 + c];
        if (color) cell.dataset.t = color;
        if (target) {
          cell.type = 'button';
          cell.classList.add('hint');
          cell.setAttribute('aria-label', 'Empty square, tap here');
        } else {
          cell.setAttribute('aria-hidden', 'true');
        }
        cells.push(cell);
      }
    }
    el.board.replaceChildren(...cells);
    el.board.style.setProperty('--cols', 5);
    el.board.style.setProperty('--rows', 5);

    cells[step.at[0] * 5 + step.at[1]].addEventListener('click', () => {
      if (answered) return;
      answered = true;
      const [r, c] = step.at;
      const res = tap(state, r, c, 0);
      const target = cells[r * 5 + c];
      target.classList.remove('hint');
      target.disabled = true;
      if (res.hit) {
        for (const t of res.removed) {
          const cell = cells[t.r * 5 + t.c];
          cell.removeAttribute('data-t');
        }
        target.classList.add('origin');
      } else {
        target.classList.add('miss');
      }
      el.text.textContent = step.after;
      el.next.disabled = false;
      el.next.focus();
    });
  }

  el.next.addEventListener('click', () => {
    if (index < STEPS.length - 1) { index++; show(); } else el.dialog.close();
  });
  el.skip.addEventListener('click', () => el.dialog.close());
  el.dialog.addEventListener('close', () => onDone());

  return {
    open() {
      index = 0;
      show();
      if (typeof el.dialog.showModal === 'function') el.dialog.showModal();
      else el.dialog.setAttribute('open', '');
    },
  };
}
