import assert from "node:assert/strict";
import test from "node:test";
import { besideLine, filledRuns } from "./line-counts.js";

test("counts each player-filled run, split by blanks and crosses, including both edges", () => {
  const line = [1, 1, 0, 1, 2, 1, 1];
  const board = [...line, ...Array(42).fill(0)];
  assert.deepEqual(filledRuns(board, 7, "row", 0), [
    { first: 0, last: 1, length: 2 },
    { first: 3, last: 3, length: 1 },
    { first: 5, last: 6, length: 2 },
  ]);
  assert.deepEqual(filledRuns(board, 7, "row", 1), []);
  const vertical = Array(49).fill(0);
  line.forEach((mark, offset) => { vertical[offset * 7 + 6] = mark; });
  assert.deepEqual(filledRuns(vertical, 7, "column", 6), [
    { first: 6, last: 13, length: 2 },
    { first: 27, last: 27, length: 1 },
    { first: 41, last: 48, length: 2 },
  ]);
  assert.deepEqual(filledRuns(Array(25).fill(1), 5, "column", 0), [
    { first: 0, last: 20, length: 5 },
  ]);
});

test("badges sit outside the selected row or column and flip at viewport edges", () => {
  const viewport = { left: 0, top: 0, right: 320, bottom: 600 };
  const badge = { width: 28, height: 20 };
  const rect = { left: 100, top: 100, right: 160, bottom: 120 };
  assert.deepEqual(besideLine(rect, badge, "row", viewport), { x: 116, y: 75 });
  assert.deepEqual(besideLine(rect, badge, "column", viewport), { x: 165, y: 100 });
  assert.deepEqual(besideLine({ ...rect, top: 4, bottom: 24 }, badge, "row", viewport), { x: 116, y: 29 });
  assert.deepEqual(besideLine({ ...rect, left: 290, right: 310 }, badge, "column", viewport), { x: 257, y: 100 });
  const zoomed = { left: 50, top: 70, right: 250, bottom: 400 };
  const position = besideLine({ left: 52, right: 72, top: 72, bottom: 92 }, badge, "row", zoomed);
  assert.deepEqual(position, { x: 54, y: 97 });
});
