import assert from "node:assert/strict";
import test from "node:test";

import { findHint } from "./hints.js";

test("explains a forced fill with all compatible placements and a final target", () => {
  const clues = { rows: [[2], [1], [1]], columns: [[1], [2], [1]] };
  const board = Array(9).fill(0);
  const hint = findHint(clues, board);
  assert.equal(hint.status, "step");
  assert.equal(hint.title, "可行摆法的重叠");
  assert.equal(hint.index, 1);
  assert.equal(hint.mark, 1);
  assert.equal(hint.placementCount, 2);
  assert.deepEqual(hint.placements, [0b011, 0b110]);
  assert.deepEqual(hint.reasonSteps[0].highlights, [0, 1, 2]);
  assert.deepEqual(hint.reasonSteps.at(-1).highlights, [1]);
  assert.deepEqual(board, Array(9).fill(0));
});

test("explains crossing the rest of a completed line", () => {
  const clues = { rows: [[1], [1]], columns: [[1], [1]] };
  const hint = findHint(clues, [1, 0, 0, 0]);
  assert.equal(hint.status, "step");
  assert.equal(hint.mark, 2);
  assert.equal(hint.index, 1);
  assert.match(hint.reasonSteps[1].text, /超过总数/);
});

test("finds contradictions in a line and in implications between lines", () => {
  const clues = { rows: [[1], [1]], columns: [[1], [1]] };
  const direct = findHint(clues, [1, 1, 0, 0]);
  assert.equal(direct.status, "contradiction");
  assert.deepEqual(direct.highlights, [0, 1]);
  const propagated = findHint(clues, [1, 0, 0, 2]);
  assert.equal(propagated.status, "contradiction");
  assert.match(propagated.explanation, /继续推导/);
  assert.equal(propagated.index, null);
  assert.equal(propagated.mark, null);
});

test("distinguishes malformed input, ambiguous clues, and solved fill patterns", () => {
  const clues = { rows: [[1], [1]], columns: [[1], [1]] };
  assert.equal(findHint(clues, [0, 0, 9, 0]).status, "invalid");
  assert.equal(findHint(clues, [0, 0, 0, 0]).status, "stuck");
  assert.equal(findHint(clues, [1, 0, 0, 1]).status, "solved");
  assert.equal(findHint({ rows: [[3]], columns: [[1]] }, [0]).status, "invalid");
});

test("limits diagrams to samples while reasoning over every possible placement", () => {
  const clues = {
    rows: [[5], [1], [1], [1], [1], [1], [1], [1]],
    columns: [[2], [2], [2], [2], [1], [1], [1], [1]],
  };
  const hint = findHint(clues, Array(64).fill(0));
  assert.equal(hint.status, "step");
  assert.equal(hint.placementCount, 4);
  assert.equal(hint.placements.length, 3);
  assert.deepEqual(hint.forcedOffsets, [3, 4]);
  assert.match(hint.reasonSteps[1].text, /第 4 至 5 列/);
});

test("prioritizes meaningful fill advice over crossing a zero-clue line", () => {
  const clues = { rows: [[0], [2], [1]], columns: [[1], [1], [1]] };
  const hint = findHint(clues, Array(9).fill(0));
  assert.equal(hint.status, "step");
  assert.equal(hint.index, 4);
  assert.equal(hint.mark, 1);
});

test("explains the required gaps when a line is fully packed", () => {
  const clues = { rows: [[1, 1], [1]], columns: [[1], [1], [1]] };
  const hint = findHint(clues, Array(6).fill(0));
  assert.equal(hint.status, "step");
  assert.match(hint.reasonSteps[1].text, /2 个填充格加上段间至少 1 个空格，正好占满 3 格/);
});
