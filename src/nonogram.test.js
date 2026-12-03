import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};
let NonogramGame;
globalThis.customElements = { define(name, game) {
  if (name === "nonogram-game") NonogramGame = game;
} };
await import("./nonogram.js");

function setup() {
  const game = new NonogramGame();
  Object.assign(game, {
    puzzle: { size: 2, solution: [1, 0, 0, 1] },
    board: [0, 0, 0, 1], moves: 0, past: [], future: [], mistakes: new Set(),
    activeHint: { status: "step", changes: [{ index: 0, mark: 1 }, { index: 1, mark: 2 }] },
    dismissHint() { this.activeHint = null; },
    paint() {}, publish() {}, focusCell() {},
  });
  return game;
}

test("a mixed hint completes the board in one reversible move", () => {
  const game = setup();
  game.applyHint();
  assert.deepEqual(game.board, [1, 2, 0, 1]);
  assert.equal(game.moves, 1);
  assert.equal(game.past.length, 1);
  assert.equal(game.won, true);
  game.command("undo");
  assert.deepEqual(game.board, [0, 0, 0, 1]);
  assert.equal(game.won, false);
  game.command("redo");
  assert.deepEqual(game.board, [1, 2, 0, 1]);
  assert.equal(game.won, true);
});

test("a stale target cancels the entire hint without touching history", () => {
  const game = setup();
  game.board[1] = 1;
  game.applyHint();
  assert.deepEqual(game.board, [0, 1, 0, 1]);
  assert.equal(game.moves, 0);
  assert.deepEqual(game.past, []);
});
