import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { boardHash, createBoard } from '../assets/games/color-tiles/js/engine.js';

const golden = JSON.parse(readFileSync(new URL('./golden/board-hashes.json', import.meta.url), 'utf8'));

test('boards still match the golden hashes (changing rules changes every Daily)', () => {
  assert.ok(golden.boards.length >= 20);
  for (const { cols, rows, seed, hash } of golden.boards) {
    assert.equal(boardHash(createBoard(seed, { cols, rows })), hash, `${cols}x${rows} seed ${seed}`);
  }
});
