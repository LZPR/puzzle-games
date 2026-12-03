import assert from "node:assert/strict";
import test from "node:test";

import { findHint, ratePuzzle } from "./hints.js";
import { humanLineMoves } from "./human.js";
import { linePlacements } from "./line-domains.js";
import { runs } from "./puzzles.js";

test("explains a forced fill with all compatible placements and a final target", () => {
  const clues = { rows: [[2], [1]], columns: [[1], [1], [1]] };
  const board = Array(6).fill(0);
  const hint = findHint(clues, board);
  assert.equal(hint.status, "step");
  assert.equal(hint.technique, "run-overlap");
  assert.equal(hint.index, 1);
  assert.equal(hint.mark, 1);
  assert.equal(hint.placementCount, 2);
  assert.deepEqual(hint.placements, [0b011, 0b110]);
  assert.deepEqual(hint.reasonSteps[0].highlights, [0, 1, 2]);
  assert.deepEqual(hint.reasonSteps.at(-1).highlights, [1]);
  assert.deepEqual(hint.diagram.runs, [{ length: 2, minStart: 0, maxStart: 1 }]);
  assert.deepEqual(board, Array(6).fill(0));
});

test("explains crossing the rest of a completed line", () => {
  const clues = { rows: [[1], [1]], columns: [[1], [1]] };
  const hint = findHint(clues, [1, 0, 0, 0]);
  assert.equal(hint.status, "step");
  assert.equal(hint.mark, 2);
  assert.equal(hint.index, 1);
  assert.match(hint.reasonSteps[1].text, /超过总数/);
});

test("completed-line annotations cover each filled run without crossing its gaps", () => {
  const clues = {
    rows: [[1, 2], [1], [1], [1], [1]],
    columns: [[2], [1], [1], [1, 1], [1]],
  };
  const board = [1, 0, 0, 1, 1, ...Array(20).fill(0)];
  for (let row = 1; row < 5; row += 1) board[row * 5 + 4] = 2;
  const hint = findHint(clues, board);
  assert.equal(hint.technique, "completed-line");
  assert.deepEqual(hint.reasonSteps[1].diagram.annotations, [
    { kind: "run", label: "已填 1 格", from: 0, to: 0 },
    { kind: "run", label: "已填 2 格", from: 3, to: 4 },
  ]);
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
  const overlap = hint.reasonSteps.find(step => step.diagram?.view === "overlap");
  assert.deepEqual(overlap.diagram.annotations, [{ kind: "overlap", label: "每种摆法都覆盖", from: 3, to: 4 }]);
  assert.deepEqual(overlap.diagram.candidates.map(candidate => candidate.start), [0, 1, 2, 3]);
  assert.ok(hint.reasonSteps.find(step => step.diagram?.view === "right").diagram.annotations
    .some(annotation => annotation.kind === "run" && annotation.label === "5 格"));
});

test("the scrubber skips infeasible starts and shows full compatible witnesses", () => {
  const clues = {
    rows: [[3, 1, 1], [1], [1], [1], [1], [1]],
    columns: Array.from({ length: 10 }, () => [1]),
  };
  const board = Array(60).fill(0);
  board[4] = 1;
  board[5] = 2;
  for (let row = 1; row < 6; row += 1) board[row * 10 + 4] = 2;
  const hint = findHint(clues, board);
  const { candidates, focusRun, marks } = hint.diagram;
  const overlap = hint.reasonSteps.find(step => step.diagram?.view === "overlap");
  assert.deepEqual(overlap.diagram.candidates, candidates);
  assert.deepEqual(candidates.map(candidate => candidate.start), [0, 2]);
  for (const candidate of candidates) {
    const placement = Array(marks.length).fill(0);
    assert.equal(candidate.runs[focusRun].minStart, candidate.start);
    candidate.runs.forEach(run => {
      assert.equal(run.minStart, run.maxStart);
      placement.fill(1, run.minStart, run.minStart + run.length);
    });
    assert.deepEqual(runs(placement), clues.rows[hint.lineIndex]);
    assert.ok(marks.every((mark, offset) => mark === 0 || placement[offset] === Number(mark === 1)));
  }
});

test("prioritizes the direct cross from a zero clue over a less obvious fill", () => {
  const clues = { rows: [[0], [2], [1]], columns: [[1], [1], [1]] };
  const hint = findHint(clues, Array(9).fill(0));
  assert.equal(hint.status, "step");
  assert.equal(hint.index, 0);
  assert.equal(hint.mark, 2);
  assert.equal(hint.technique, "empty-line");
});

test("selects the most useful clear deduction equally across rows, columns and mark types", () => {
  const rows = [[0], [1, 1], [1]];
  const columns = [[1], [1], [1]];
  const board = Array(9).fill(0);
  const horizontal = findHint({ rows, columns }, board);
  const vertical = findHint({ rows: columns, columns: rows }, board);

  assert.equal(horizontal.technique, "packed-line");
  assert.equal(horizontal.axis, "row");
  assert.equal(vertical.axis, "column");
  assert.deepEqual(horizontal.changes, [{ index: 3, mark: 1 }, { index: 4, mark: 2 }, { index: 5, mark: 1 }]);
  assert.deepEqual(vertical.changes, [{ index: 1, mark: 1 }, { index: 4, mark: 2 }, { index: 7, mark: 1 }]);
  assert.deepEqual(horizontal.reasonSteps.at(-1).highlights, [3, 4, 5]);
  assert.deepEqual({ index: horizontal.index, mark: horizontal.mark }, horizontal.changes[0]);
  // The top row already has a direct zero-clue deduction; those crosses are
  // not new when the middle row gives each column its first marked cell.
  assert.deepEqual(horizontal.gain, { unlocked: 2, lines: 2 });
  assert.deepEqual(vertical.gain, horizontal.gain);
  assert.doesNotMatch(horizontal.reasonSteps.at(-1).text, /\d+ 格/);
});

test("a column of crosses can outrank an equally direct packed row by opening new cells", () => {
  const clues = {
    rows: [[2], [2, 1], [0], [0]],
    columns: [[2], [2], [0], [1]],
  };
  const hint = findHint(clues, Array(16).fill(0));
  assert.equal(hint.technique, "empty-line");
  assert.equal(hint.axis, "column");
  assert.deepEqual(hint.changes, [2, 6, 10, 14].map(index => ({ index, mark: 2 })));
  assert.deepEqual(hint.gain, { unlocked: 3, lines: 1 });
});

test("a fixed run groups unknown fills with its required empty neighbours", () => {
  const clues = { rows: [[2], [1], [1], [1]], columns: [[1], [1], [1], [1], [1]] };
  const board = Array(20).fill(0);
  board[0] = 1;
  for (let row = 1; row < 4; row += 1) board[row * 5] = 2;
  const hint = findHint(clues, board);
  assert.equal(hint.technique, "extend-run");
  assert.deepEqual(hint.changes, [{ index: 1, mark: 1 }, { index: 2, mark: 2 }]);
  assert.match(hint.reasonSteps.at(-1).text, /旁|两侧/);
});

test("a finishing deduction wins within its tier and omits follow-up gains", () => {
  const clues = { rows: [[0], [2]], columns: [[1], [1]] };
  const hint = findHint(clues, [0, 0, 1, 0]);
  assert.equal(hint.technique, "packed-line");
  assert.deepEqual(hint.changes, [{ index: 3, mark: 1 }]);
  assert.equal(hint.gain, undefined);
});

test("an obstacle-derived fixed placement appears once with its blockers", () => {
  const clues = { rows: [[1], [1], [1]], columns: [[1], [1], [1]] };
  const hint = findHint(clues, [0, 2, 2, 0, 0, 0, 0, 0, 0]);
  const fixed = hint.reasonSteps.filter(step => step.diagram?.view === "fixed");
  const trials = hint.reasonSteps.filter(step => step.diagram?.view === "hypothesis");
  assert.equal(hint.technique, "run-overlap");
  assert.equal(fixed.length, 1);
  assert.deepEqual(trials.map(step => step.diagram.blockedOffsets), [[1], [2]]);
  assert.match(fixed[0].text, /只能从第 1 格开始/);
  assert.doesNotMatch(hint.explanation, /两种极限/);
  assert.equal(hint.index, 0);
});

test("rejects a later start by showing how the tightly packed suffix collides", () => {
  const line = [2, 4, 1, 1, 2];
  const clues = { rows: [line, [1], [1], [1], [1], [1]], columns: Array.from({ length: 15 }, () => [1]) };
  const board = Array(90).fill(0);
  board[0] = board[1] = 1;
  board[2] = board[9] = 2;
  for (let row = 1; row < 6; row += 1) board[row * 15] = board[row * 15 + 1] = 2;

  const hint = findHint(clues, board);
  assert.equal(hint.diagram.focusRun, 1);
  assert.equal(hint.index, 3);
  const [, slack, range, assumption, clash, fixed] = hint.reasonSteps;
  assert.match(slack.text, /全线只多 1 格/);
  assert.match(range.text, /前面的段与间隔至少占 3 格/);
  assert.equal(assumption.diagram.view, "hypothesis");
  assert.deepEqual(assumption.diagram.starts, [4]);
  assert.deepEqual(assumption.diagram.runIndices, [1]);
  assert.deepEqual(assumption.diagram.blockedOffsets, []);
  assert.match(assumption.text, /后面只剩 6 格/);
  assert.equal(clash.diagram.view, "hypothesis");
  assert.deepEqual(clash.diagram.runIndices, [1, 2, 3, 4]);
  assert.deepEqual(clash.diagram.runs.slice(2).map(run => run.minStart), [9, 11, 13]);
  assert.deepEqual(clash.diagram.blockedOffsets, [9]);
  assert.match(clash.text, /恰好也要 6 格，只能紧排。第 3 段会盖住第 10 格的叉号/);
  assert.equal(fixed.diagram.view, "fixed");
  assert.deepEqual(fixed.diagram.runIndices, [1]);
  assert.match(fixed.text, /只能从第 4 格开始/);
});

test("shows opposite packing bounds separately before drawing only the fixed run", () => {
  const clues = {
    rows: Array.from({ length: 6 }, () => [1]),
    columns: [[1, 1], [1], [1], [1], [1]],
  };
  const board = Array(30).fill(0);
  for (const row of [1, 3, 4, 5]) board[row * 5] = 2;
  const hint = findHint(clues, board);
  const [, fromTop, fromBottom, fixed] = hint.reasonSteps;

  assert.equal(hint.axis, "column");
  assert.equal(hint.diagram.focusRun, 0);
  assert.deepEqual([fromTop, fromBottom, fixed].map(step => step.diagram.view), ["left", "right", "fixed"]);
  assert.match(fromTop.text, /从上端.*最早从第 1 格起/);
  assert.deepEqual(fromTop.diagram.runIndices, [0]);
  assert.deepEqual(fromTop.diagram.blockedOffsets, []);
  assert.match(fromBottom.text, /从下端.*避开叉号.*最晚从第 1 格起/);
  assert.deepEqual(fromBottom.diagram.runIndices, [0, 1]);
  assert.deepEqual(fromBottom.diagram.reservedRunIndices, [1]);
  assert.deepEqual(fromBottom.diagram.blockedOffsets, [3, 4, 5]);
  assert.match(fixed.text, /不能早于第 1 格，也不能晚于第 1 格/);
  assert.deepEqual(fixed.diagram.runIndices, [0]);
  assert.deepEqual(fixed.highlights, [0]);
  assert.deepEqual(hint.changes, [{ index: 0, mark: 1 }]);
});

test("seals a uniquely identifiable complete run and packs the remaining exact-length side", () => {
  const marks = Array(15).fill(0);
  for (const offset of [0, 8, 9, 10]) marks[offset] = 1;
  marks[1] = 2;
  const moves = humanLineMoves([1, 2, 3, 1, 1], marks);
  assert.ok(moves.some(move => move.technique === "seal-run" && move.targets & (1 << 11)));
  const suffix = moves.find(move => move.technique === "packed-line" && move.anchor && move.mark === 1);
  assert.deepEqual(suffix.anchor, { first: 8, end: 11, ordinal: 2, lengthOnly: true });
  assert.deepEqual(suffix.packedRuns.map(run => run.minStart), [12, 14]);
  assert.equal(suffix.targets, (1 << 12) | (1 << 14));
});

test("a constrained hint traces eliminated starts to the actual marked blockers", () => {
  const clues = {
    rows: [[2, 2, 1], [2, 1], [1, 1, 2, 1], [3, 1, 2], [5], [1, 3], [2, 1, 1], [1, 1, 2], [1, 2, 1, 1], [1, 1]],
    columns: [[3, 1], [2, 1, 3], [2, 1], [5, 1], [1, 1], [1, 2], [1, 1, 1, 4], [1, 1, 1], [1, 1, 2], [1, 2, 1, 1]],
  };
  const board = [...[
    "1120001021", "1120002202", "1221221121", "2111212211", "2211111222",
    "0020222111", "0000021202", "2122021000", "0001021200", "0002021200",
  ].join("")].map(Number);
  const hint = findHint(clues, board);
  const exclusions = hint.reasonSteps.filter(step => step.diagram?.view === "exclude");
  assert.equal(hint.technique, "run-fitting");
  assert.equal(hint.index, 3);
  assert.equal(hint.mark, 2);
  assert.ok(exclusions.some(step => step.diagram.blockedOffsets.includes(2) && /叉号/.test(step.text)));
  assert.ok(exclusions.some(step => step.diagram.annotations.some(annotation => annotation.label === "已填 2 / 需要 0")));
});

test("explains the required gaps when a line is fully packed", () => {
  const clues = { rows: [[1, 1], [1]], columns: [[1], [1], [1]] };
  const hint = findHint(clues, Array(6).fill(0));
  assert.equal(hint.status, "step");
  assert.match(hint.reasonSteps[1].text, /刚好排满整条线/);
  assert.deepEqual(hint.reasonSteps[1].diagram.annotations.map(({ kind, from, to }) => [kind, from, to]),
    [["run", 0, 0], ["run", 2, 2], ["gap", 1, 1]]);
});

test("human line moves agree with every compatible placement on small lines", () => {
  const techniques = new Set();
  for (let size = 3; size <= 6; size += 1) {
    const limit = 1 << size;
    for (let actual = 0; actual < limit; actual += 1) {
      const cells = Array.from({ length: size }, (_, i) => (actual >> i) & 1);
      const clue = runs(cells);
      for (let shown = 0; shown < limit; shown += 1) {
        const marks = cells.map((bit, i) => shown & (1 << i) ? bit ? 1 : 2 : 0);
        const moves = humanLineMoves(clue, marks, { includeRunEdges: true });
        if (!moves.length) continue;
        const fills = actual & shown;
        const crosses = shown ^ fills;
        const compatible = linePlacements(size, clue).filter(mask => (mask & fills) === fills && !(mask & crosses));
        for (const move of moves) {
          techniques.add(move.technique);
          assert.equal(move.targets & shown, 0);
          assert.ok(compatible.every(mask => move.mark === 1 ?
            (mask & move.targets) === move.targets : !(mask & move.targets)));
        }
      }
    }
  }
  assert.deepEqual([...techniques].sort(), [
    "completed-line", "empty-line", "extend-run", "packed-line", "run-fitting",
    "run-overlap", "seal-run", "separate-runs", "short-gap",
  ]);
});

test("oversized merged blocks have an explicit separator deduction", () => {
  const moves = humanLineMoves([2, 1], [0, 1, 0, 1, 0]);
  const separator = moves.find(move => move.technique === "separate-runs" && move.merged);
  assert.equal(separator.targets, 0b00100);
  assert.equal(separator.mark, 2);
  assert.equal(separator.merged, 3);
  assert.equal(separator.longest, 2);
});

test("seals a block as long as the greatest clue even when its ordinal is unknown", () => {
  const moves = humanLineMoves([1, 1], [0, 0, 1, 0, 0]);
  const seal = moves.find(move => move.technique === "seal-run" && move.focusRun === null);
  assert.equal(seal.targets, 0b01010);
  assert.equal(seal.longest, 1);
});

test("a genuinely stalled human path uses a labeled fallback and rates deterministically", () => {
  const clues = {
    rows: [[1, 4], [1, 2, 2], [1, 1, 3], [1, 1, 2], [3, 1, 1], [1, 1, 2, 1], [1, 2, 1, 2], [4, 1], [1, 1, 2, 1], [1, 2, 1]],
    columns: [[2, 1], [2, 2], [2, 1], [2, 5], [2, 1, 1], [1, 1, 1, 1, 1], [1, 1, 5], [3, 2], [5, 1], [1, 4]],
  };
  const board = [...[
    "2221211112", "0021122112", "0022121112", "2212212211", "2111221212",
    "0021211221", "1211221211", "2221111221", "0021221121", "0022112122",
  ].join("")].map(Number);
  const hint = findHint(clues, board);
  assert.equal(hint.technique, "solver-fallback");
  assert.equal(hint.index, 51);
  assert.equal(hint.mark, 1);
  assert.match(hint.reasonSteps[1].text, /改用求解器/);
  const rating = ratePuzzle(clues);
  assert.deepEqual(ratePuzzle(clues), rating);
  assert.equal(rating.difficulty, "hard");
  assert.equal(rating.solved, true);
  assert.ok(rating.fallbacks > 0);
  assert.ok(rating.score >= 5.6);
  assert.ok(rating.techniques["run-overlap"] > 0);
  assert.equal(rating.score, Number(rating.score.toFixed(2)));
  const simple = ratePuzzle({ rows: [[2], [0]], columns: [[1], [1]] });
  assert.equal(simple.difficulty, "easy");
  assert.ok(simple.score < rating.score);
});
