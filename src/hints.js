import { linePlacements } from "./line-domains.js";
import { humanLineMoves, TECHNIQUES } from "./human.js";

const UNKNOWN = 0;
const FILL = 1;
const CROSS = 2;

function result(status, title, details = {}) {
  const reasonSteps = details.reasonSteps ?? [];
  return {
    status, title, axis: null, lineIndex: null, index: null, mark: null,
    highlights: [], placements: [], placementCount: 0,
    explanation: reasonSteps.map(step => step.text).join(""),
    ...details, reasonSteps,
  };
}

function validClue(clue, length) {
  if (!Array.isArray(clue)) return false;
  if (!clue.length || (clue.length === 1 && clue[0] === 0)) return true;
  return [...clue].every(run => Number.isInteger(run) && run > 0 && run <= length) &&
    clue.reduce((sum, run) => sum + run, clue.length - 1) <= length;
}

function validClues(rows, columns) {
  return Array.isArray(rows) && Array.isArray(columns) &&
    rows.length > 0 && columns.length > 0 && rows.length <= 15 && columns.length <= 15 &&
    [...rows].every(clue => validClue(clue, columns.length)) &&
    [...columns].every(clue => validClue(clue, rows.length));
}

function buildLines(groups, axis, rowCount, columnCount) {
  const length = axis === "row" ? columnCount : rowCount;
  return groups.map((clue, lineIndex) => ({
    axis, lineIndex, clue, length,
    total: clue.reduce((sum, run) => sum + run, 0),
    name: `第 ${lineIndex + 1} ${axis === "row" ? "行" : "列"}`,
    cells: Array.from({ length }, (_, offset) =>
      axis === "row" ? lineIndex * columnCount + offset : offset * columnCount + lineIndex),
    placements: linePlacements(length, clue),
  }));
}

function inspect(line, board) {
  let filled = 0;
  let crossed = 0;
  line.cells.forEach((index, offset) => {
    if (board[index] === FILL) filled |= 1 << offset;
    if (board[index] === CROSS) crossed |= 1 << offset;
  });
  let all = (1 << line.length) - 1;
  let any = 0;
  const placements = line.placements.filter(mask => {
    if ((mask & filled) !== filled || (mask & crossed)) return false;
    all &= mask;
    any |= mask;
    return true;
  });
  return { all, any, placements };
}

function marksFrom(line, board) {
  return line.cells.map(index => board[index]);
}

function priority(move) {
  return TECHNIQUES[move.technique].weight + (move.mark === CROSS ? 5 : 0);
}

function verifiedTargets(move, evidence) {
  return move.targets & (move.mark === FILL ? evidence.all : ~evidence.any);
}

function solverMoves(line, marks, evidence) {
  const unknown = marks.reduce((mask, mark, offset) => mark === UNKNOWN ? mask | (1 << offset) : mask, 0);
  return [
    { technique: "solver-fallback", mark: FILL, targets: unknown & evidence.all },
    { technique: "solver-fallback", mark: CROSS, targets: unknown & ~evidence.any },
  ].filter(move => move.targets).map(move => ({
    ...move, evidence: (1 << line.length) - 1, runs: [], focusRun: null,
  }));
}

function stepFor(line, move, marks, evidence, columnCount) {
  const { axis, lineIndex, cells, name, clue, total, length } = line;
  const { technique, mark, runs, focusRun } = move;
  const offset = 31 - Math.clz32(move.targets & -move.targets);
  const target = cells[offset];
  const title = TECHNIQUES[technique].title;
  const placementCount = evidence.placements.length;
  const samples = placementCount <= 3 ? evidence.placements : [
    evidence.placements[0], evidence.placements[Math.floor(placementCount / 2)], evidence.placements.at(-1),
  ];
  const where = axis === "row" ? "列" : "行";
  const labels = mask => cells.filter((_, index) => mask & (1 << index));
  const run = runs[focusRun];
  const runName = run ? `第 ${focusRun + 1} 段长 ${run.length} 格` : "";
  const row = Math.floor(target / columnCount) + 1;
  const column = target % columnCount + 1;
  const action = mark === FILL ? "填充" : "标叉";
  let proof;

  switch (technique) {
    case "empty-line":
      proof = "线索为 0，整条线都要留空。填一格就会多出一段。";
      break;
    case "completed-line":
      proof = `线索合计需要 ${total} 个填充格，高亮的填充格已达到这个数。再填一格就会超过总数。`;
      break;
    case "packed-line":
      proof = `${total} 个填充格加上段间至少 ${move.gaps} 个空格，正好占满 ${length} 格。因此两端没有空余，每相邻两段之间恰好隔一格。`;
      break;
    case "run-overlap":
    case "extend-run": {
      const earliest = run.minStart + 1;
      const latest = run.maxStart + 1;
      const overlapEnd = run.minStart + run.length;
      const overlap = latest === overlapEnd ? `第 ${latest} ${where}` : `第 ${latest} 至 ${overlapEnd} ${where}`;
      const anchor = technique === "extend-run" ? "高亮的已有填充格只能归入这一段，连续段必须经过它们。" : "";
      proof = `${runName}。${anchor}保留线索顺序、段间空格及已有标记，最早从第 ${earliest} ${where}起，最晚从第 ${latest} ${where}起。两种极限位置都覆盖${overlap}，中间的位置也一样。`;
      break;
    }
    case "short-gap":
      proof = `叉号或边界把高亮的空段限制为 ${move.end - move.start} 格，最短的线索也要连续填充 ${move.shortest} 格。若在这里填充，连续段就放不下。`;
      break;
    case "seal-run":
      proof = move.longest ?
        `最长的线索是 ${move.longest} 格，高亮区域也已连续填满 ${move.longest} 格。再向任一侧延长，就会超过这条线上任何一段的长度。` :
        `${runName}，高亮区域已经连续填满这么多格。再向这段任一侧延长，就会超出该段线索。`;
      break;
    case "separate-runs":
      if (move.merged) {
        proof = `填满高亮区域里两块之间的空隙，会把它们连成 ${move.merged} 格。但最长的线索只有 ${move.longest} 格，因此中间必须分开。`;
      } else {
        const earliestEnd = run.minStart + run.length;
        const latestNext = runs[focusRun + 1].maxStart + 1;
        proof = `${runName}，最早在第 ${earliestEnd} ${where}结束。下一段最晚从第 ${latestNext} ${where}开始，中间只留得出一格，这一格必须用来分隔两段。`;
      }
      break;
    case "run-fitting": {
      const bounds = runs.map((candidate, index) =>
        `第 ${index + 1} 段只可能覆盖第 ${candidate.minStart + 1} 至 ${candidate.maxStart + candidate.length} ${where}`).join("，");
      proof = `${bounds}。这些范围外的格子无法属于任何连续段。`;
      break;
    }
    default:
      proof = `常用技法没有找到下一步，改用求解器。它核对了 ${placementCount} 种符合当前线索和标记的摆法；对将要指出的格子，采用相反标记会排除全部摆法。`;
  }

  return result("step", title, {
    axis, lineIndex, index: target, mark, technique, highlights: cells,
    placements: samples, placementCount,
    forcedOffsets: cells.flatMap((_, i) => move.targets & (1 << i) ? [i] : []),
    diagram: { type: technique, cells, marks, runs, focusRun },
    reasonSteps: [
      { text: total ? `看${name}，线索是 ${clue.join("、")}。连续段要保持这个顺序，相邻两段之间至少空一格。` :
        `看${name}，线索是 0。`, highlights: cells },
      { text: proof, highlights: labels(move.evidence) },
      { text: `第 ${row} 行第 ${column} 列应当${action}。`, highlights: [target] },
    ],
  });
}

function contradiction(line, propagated) {
  const prefix = propagated ? "沿着当前标记继续推导后，" : "";
  return result("contradiction", "标记与线索冲突", {
    axis: line.axis, lineIndex: line.lineIndex, highlights: line.cells,
    reasonSteps: [{
      text: `${prefix}${line.name}没有符合线索的摆法。检查已有的填充格和叉号，或撤销近期标记后再试。`,
      highlights: line.cells,
    }],
  });
}

export function findHint(clues, board) {
  const { rows, columns } = clues ?? {};
  const height = rows?.length;
  const width = columns?.length;
  if (!validClues(rows, columns) ||
      !Array.isArray(board) || board.length !== height * width ||
      ![...board].every(mark => mark === UNKNOWN || mark === FILL || mark === CROSS)) {
    return result("invalid", "暂时无法提示", { explanation: "棋盘或线索数据无效。" });
  }
  const rowLines = buildLines(rows, "row", height, width);
  const columnLines = buildLines(columns, "column", height, width);
  const rowTotal = rowLines.reduce((sum, line) => sum + line.total, 0);
  const columnTotal = columnLines.reduce((sum, line) => sum + line.total, 0);
  if (rowTotal !== columnTotal) {
    return result("contradiction", "行列线索冲突", { explanation: "行与列要求的填充总数不同。" });
  }
  const lines = [...rowLines, ...columnLines];
  let known = [...board];
  let best = null;
  let fallback = null;

  // Read all lines against the player marks before selecting a candidate.
  // Further passes rule out contradictions, without basing a hint on marks
  // that the player has not yet been shown how to derive.
  for (let pass = 0; ; pass += 1) {
    const next = [...known];
    let changed = false;
    for (const line of lines) {
      const evidence = inspect(line, known);
      if (!evidence.placements.length) return contradiction(line, pass > 0);
      if (pass === 0) {
        const marks = marksFrom(line, board);
        for (const move of humanLineMoves(line.clue, marks)) {
          const targets = verifiedTargets(move, evidence);
          if (targets && (!best || priority(move) < priority(best.move))) {
            best = { line, move: { ...move, targets }, marks, evidence };
          }
        }
        for (const move of solverMoves(line, marks, evidence)) {
          if (!fallback || priority(move) < priority(fallback.move)) {
            fallback = { line, move, marks, evidence };
          }
        }
      }
      for (const [offset, index] of line.cells.entries()) {
        if (known[index] !== UNKNOWN) continue;
        const bit = 1 << offset;
        const mark = evidence.all & bit ? FILL : evidence.any & bit ? UNKNOWN : CROSS;
        if (mark === UNKNOWN) continue;
        if (next[index] && next[index] !== mark) return contradiction(line, true);
        next[index] = mark;
        changed = true;
      }
    }
    if (!changed) break;
    known = next;
  }
  if (board.filter(mark => mark === FILL).length === rowTotal) {
    return result("solved", "棋盘已解出", { explanation: "现有的填充已经满足所有行列线索。" });
  }
  const next = best ?? fallback;
  if (next) return stepFor(next.line, next.move, next.marks, next.evidence, width);
  return result("stuck", "暂时没有直接提示", {
    explanation: "按当前标记逐行逐列检查，每个未标记格仍有两种可能。可以重新核对已有标记。",
  });
}

export function ratePuzzle(clues) {
  if (!validClues(clues?.rows, clues?.columns)) throw new RangeError("Invalid nonogram clues");
  const height = clues.rows.length;
  const width = clues.columns.length;
  const lines = [
    ...buildLines(clues.rows, "row", height, width),
    ...buildLines(clues.columns, "column", height, width),
  ];
  const total = lines.slice(0, height).reduce((sum, line) => sum + line.total, 0);
  const board = Array(width * height).fill(UNKNOWN);
  const cached = Array(lines.length).fill(null);
  const techniques = {};
  let remaining = total;
  let rounds = 0;
  let steps = 0;
  let effort = 0;
  let maxWeight = 0;
  let fallbacks = 0;

  while (remaining) {
    let level = Infinity;
    let batch = [];
    for (const [lineNumber, line] of lines.entries()) {
      cached[lineNumber] ??= humanLineMoves(line.clue, marksFrom(line, board));
      for (const move of cached[lineNumber]) {
        const rank = priority(move);
        if (rank > level) continue;
        if (rank < level) batch = [];
        level = rank;
        batch.push({ line, move });
      }
    }
    if (!batch.length) {
      for (const line of lines) {
        const evidence = inspect(line, board);
        if (!evidence.placements.length) break;
        const move = solverMoves(line, marksFrom(line, board), evidence)[0];
        if (move) {
          batch.push({ line, move });
          break;
        }
      }
      if (!batch.length) break;
    }
    rounds += 1;
    for (const { line, move } of batch) {
      let applied = false;
      for (const [offset, index] of line.cells.entries()) {
        if (!(move.targets & (1 << offset)) || board[index] !== UNKNOWN) continue;
        board[index] = move.mark;
        if (move.mark === FILL) remaining -= 1;
        cached[Math.floor(index / width)] = null;
        cached[height + index % width] = null;
        applied = true;
      }
      if (!applied) continue;
      steps += 1;
      const weight = TECHNIQUES[move.technique].weight;
      maxWeight = Math.max(maxWeight, weight);
      effort += weight - 1;
      techniques[move.technique] = (techniques[move.technique] ?? 0) + 1;
      if (move.technique === "solver-fallback") fallbacks += 1;
    }
  }

  const solved = remaining === 0 && lines.every(line => inspect(line, board).placements.length > 0);
  // Normalize replay stages by the longest line and weighted technique uses
  // by cell count. Fallback or an incomplete replay cannot rate below hard.
  const unrounded = 1 + rounds / Math.max(width, height) + 7 * effort / board.length + 0.7 * fallbacks;
  const score = Math.round(Math.max(unrounded, solved && !fallbacks ? 1 : 5.6) * 100) / 100;
  return {
    difficulty: score >= 5.6 ? "hard" : score >= 3.6 ? "medium" : "easy",
    score, steps, rounds, fallbacks, techniques, maxWeight, solved,
  };
}
