import { clueKey, domainsFor } from "./line-domains.js";
import { ratePuzzle } from "./hints.js";
import { cluesFor } from "./puzzles.js";

const SIZES = [5, 10, 15];
const DIFFICULTIES = ["easy", "medium", "hard"];
const ATTEMPT_LIMIT = 400;
const RECENT_LIMIT = 128;
const recentPuzzles = new Map();

function transpose(rows, size) {
  const columns = Array(size).fill(0);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      columns[column] |= ((rows[row] >>> column) & 1) << row;
    }
  }
  return columns;
}

function deductionRounds(rows, size, domains) {
  const full = (1 << size) - 1;
  const rowDomains = rows.map(mask => domains.get(clueKey(mask)));
  const columnDomains = transpose(rows, size).map(mask => domains.get(clueKey(mask)));
  let rowFills = Array(size).fill(0);
  let rowBlanks = Array(size).fill(0);

  // One round applies all row and column deductions against the same board.
  // A cell becomes known only when every compatible line placement agrees.
  for (let round = 1; ; round += 1) {
    const nextFills = rowFills.slice();
    const nextBlanks = rowBlanks.slice();
    const columnFills = transpose(rowFills, size);
    const columnBlanks = transpose(rowBlanks, size);
    for (let index = 0; index < size; index += 1) {
      let allFills = full;
      let anyFill = 0;
      for (const mask of rowDomains[index]) {
        if ((mask & rowFills[index]) !== rowFills[index] || (mask & rowBlanks[index])) continue;
        allFills &= mask;
        anyFill |= mask;
      }
      nextFills[index] |= allFills;
      nextBlanks[index] |= full ^ anyFill;

      allFills = full;
      anyFill = 0;
      for (const mask of columnDomains[index]) {
        if ((mask & columnFills[index]) !== columnFills[index] || (mask & columnBlanks[index])) continue;
        allFills &= mask;
        anyFill |= mask;
      }
      for (let row = 0; row < size; row += 1) {
        nextFills[row] |= ((allFills >>> row) & 1) << index;
        nextBlanks[row] |= (((full ^ anyFill) >>> row) & 1) << index;
      }
    }
    // The sampled solution is always in the domains. If deductions settle
    // every cell, any solution to the clues must agree with that sample.
    if (nextFills.every((mask, row) => (mask | nextBlanks[row]) === full)) return round;
    if (nextFills.every((mask, row) => mask === rowFills[row] && nextBlanks[row] === rowBlanks[row])) return null;
    rowFills = nextFills;
    rowBlanks = nextBlanks;
  }
}

function randomRows(size, random) {
  const density = 0.41 + random() * 0.39;
  let filled = 0;
  const rows = [];
  for (let row = 0; row < size; row += 1) {
    let mask = 0;
    for (let column = 0; column < size; column += 1) {
      if (random() < density) {
        mask |= 1 << column;
        filled += 1;
      }
    }
    rows.push(mask);
  }
  return filled < size || filled > size * (size - 1) ? null : rows;
}

export function generatePuzzle(size, difficulty, random = Math.random) {
  if (!SIZES.includes(size) || !DIFFICULTIES.includes(difficulty)) {
    throw new RangeError("Unsupported nonogram size or difficulty");
  }
  const domains = domainsFor(size);
  const group = `${size}-${difficulty}`;
  const recent = recentPuzzles.get(group) ?? [];
  recentPuzzles.set(group, recent);
  for (let attempt = 0; attempt < ATTEMPT_LIMIT; attempt += 1) {
    const rows = randomRows(size, random);
    if (!rows) continue;
    const rounds = deductionRounds(rows, size, domains);
    if (rounds === null) continue;
    const id = `random-${size}-${rows.map(mask => mask.toString(36)).join("-")}`;
    if (recent.includes(id)) continue;
    const solution = rows.flatMap(mask => Array.from({ length: size }, (_, column) => (mask >>> column) & 1));
    const rating = ratePuzzle(cluesFor({ size, solution }));
    if (!rating.solved || rating.difficulty !== difficulty) continue;
    recent.push(id);
    if (recent.length > RECENT_LIMIT) recent.shift();
    return { id, size, difficulty, score: rating.score, rounds, solution };
  }
  throw new Error("Could not generate a nonogram within the attempt limit");
}
