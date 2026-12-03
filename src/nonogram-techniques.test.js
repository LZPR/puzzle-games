import assert from "node:assert/strict";
import test from "node:test";
import { humanLineMoves, TECHNIQUES } from "./human.js";
import { linePlacements } from "./line-domains.js";
import { techniques } from "./nonogram-techniques.js";

test("every hint links to an example whose new marks follow from its clues", () => {
  assert.deepEqual(Object.keys(techniques).sort(), Object.keys(TECHNIQUES).sort());
  for (const [id, { clue, before, after }] of Object.entries(techniques)) {
    assert.equal(before.length, after.length, id);
    assert.notEqual(before, after, id);
    const fits = (mask, pattern) => [...pattern].every((mark, i) =>
      mark === "." || mark === (mask & (1 << i) ? "#" : "x"));
    const runs = clue.split("、").map(Number);
    const possible = linePlacements(before.length, runs)
      .filter(mask => fits(mask, before));
    assert.ok(possible.length, id);
    assert.ok(possible.every(mask => fits(mask, after)), id);
    assert.ok([...before].every((mark, i) => mark === "." || after[i] === mark), id);
    const marks = [...before].map(mark => ".#x".indexOf(mark));
    const moves = humanLineMoves(runs, marks);
    if (id === "solver-fallback") {
      assert.equal(moves.length, 0);
      continue;
    }
    for (const [i, mark] of [...after].entries()) {
      if (mark === before[i]) continue;
      assert.ok(moves.some(move => move.technique === id &&
        move.mark === ".#x".indexOf(mark) && (move.targets & (1 << i))), id);
    }
  }
});
