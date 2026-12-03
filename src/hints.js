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
  if (["empty-line", "completed-line"].includes(move.technique)) return 0;
  if ((move.technique === "seal-run" && move.longest) || move.technique === "short-gap" || move.merged) return 1;
  const complexity = move.packing ? move.runs.length + move.packing.anchors.length +
    [...move.packing.left, ...move.packing.right].reduce((sum, run) => sum + run.blockers.length, 0) : 0;
  return (move.constrained ? 8 : TECHNIQUES[move.technique].weight + 1) + Math.min(complexity, 99) / 100;
}

function replayPriority(move) {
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

function explainExcludedStart(clue, marks, ordinal, start) {
  const end = start + clue[ordinal];
  for (let offset = start; offset < end; offset += 1) {
    if (marks[offset] === CROSS) return { reason: `会盖住线内第 ${offset + 1} 格的叉号。`, blockedOffsets: [offset] };
  }
  for (const offset of [start - 1, end]) {
    if (marks[offset] === FILL) return { reason: `紧邻的线内第 ${offset + 1} 格已经填充，会把这段拉长。`, blockedOffsets: [offset] };
  }
  const sides = [
    { name: "前方", from: 0, to: Math.max(0, start - 1), clues: clue.slice(0, ordinal) },
    { name: "后方", from: Math.min(marks.length, end + 1), to: marks.length, clues: clue.slice(ordinal + 1) },
  ];
  for (const side of sides) {
    const section = marks.slice(side.from, side.to);
    const blockedOffsets = section.flatMap((mark, offset) => mark ? [side.from + offset] : []);
    const fits = linePlacements(section.length, side.clues).some(mask => section.every((mark, offset) =>
      mark === UNKNOWN || Boolean(mask & (1 << offset)) === (mark === FILL)));
    if (fits) continue;
    const required = side.clues.length ? `线索 ${side.clues.join("、")} 所需的段和间隔` : "留空要求";
    const context = blockedOffsets.length ? `与线内第 ${blockedOffsets.map(offset => offset + 1).join("、")} 格的已有标记` : "";
    const range = section.length ? `线内第 ${side.from + 1} 至 ${side.to} 格` : "空范围";
    const needed = side.clues.reduce((sum, size) => sum + size, 0);
    const filled = section.filter(mark => mark === FILL).length;
    if (filled > needed) return {
      reason: `分隔格之外，${side.name}的${range}已有 ${filled} 个填充格，而剩余线索只允许 ${needed} 格。`,
      blockedOffsets,
    };
    return { reason: `留出分隔格后，${side.name}的${range}无法同时满足${required}${context}。`, blockedOffsets };
  }
  return null;
}

function boundsSteps(line, move, marks, targetOffset) {
  const { packing, runs, focusRun, constrained } = move;
  if (!packing) return [];
  const { left, right, relaxed } = packing;
  const { cells, axis } = line;
  const place = axis === "row" ? "列" : "行";
  const label = index => `第 ${index + 1} ${place}`;
  const positions = indices => indices.map(index => index + 1).join("、");
  const ordinals = focusRun === null ? runs.map((_, index) => index) :
    move.technique === "separate-runs" ? [focusRun, focusRun + 1] : [focusRun];
  const anchors = packing.anchors.filter(anchor => ordinals.some(i =>
    (anchor.ordinal <= i && runs[i].minStart > relaxed[i].minStart) ||
    (anchor.ordinal >= i && runs[i].maxStart < relaxed[i].maxStart)));
  const steps = [];

  function arithmetic(packed, fromLeft) {
    const bound = fromLeft ? "最早" : "最晚";
    return ordinals.map(i => {
      const before = fromLeft ? packed.slice(0, i) : packed.slice(i + 1);
      const skipped = [...before, packed[i]].some(record => record.blockers.length);
      const placement = `第 ${i + 1} 段${bound}从${label(packed[i].minStart)}起`;
      if (skipped) {
        const indices = fromLeft ? packed.map((_, index) => index).slice(0, i + 1) :
          packed.map((_, index) => index).slice(i).reverse();
        const trace = indices.map(index => {
          const run = packed[index];
          const range = run.length === 1 ? label(run.minStart) :
            `第 ${run.minStart + 1} 至 ${run.minStart + run.length} ${place}`;
          const obstacle = run.exclusions.map(({ first, last, obstacle }) => {
            const trial = first === last ? label(first) : `第 ${first + 1} 至 ${last + 1} ${place}`;
            return marks[obstacle] === CROSS
              ? `试放在${trial}会盖住叉号，必须跳过${label(obstacle)}再放。`
              : `试放在${trial}会连上${label(obstacle)}的填色，超过 ${run.length} 格，得再挪一格。`;
          }).join("");
          return `${obstacle}第 ${index + 1} 段占${range}`;
        }).join("。");
        return `${trace}，所以${placement}`;
      }
      const counts = before.map(run => run.length).join(" + ");
      if (fromLeft && before.length) return `前面的段占 ${counts} 格，再留 ${before.length} 个间隔，所以${placement}`;
      if (!fromLeft && before.length) return `从末端为后面的段留 ${counts} 格和 ${before.length} 个间隔，再向前量本段的 ${packed[i].length} 格，所以${placement}`;
      return fromLeft ? `前面没有别的段，所以${placement}` :
        `后面没有别的段，从末端向前量本段的 ${packed[i].length} 格，所以${placement}`;
    }).join("。");
  }

  const fixedByPacking = ordinals.every(ordinal =>
    left[ordinal].minStart === right[ordinal].maxStart && runs[ordinal].minStart === runs[ordinal].maxStart);
  for (const [packed, fromLeft] of [[left, true], [right, false]]) {
    const direction = axis === "row" ? fromLeft ? "左端" : "右端" : fromLeft ? "上端" : "下端";
    const relevant = focusRun === null ? packed : fromLeft ?
      packed.slice(0, Math.max(...ordinals) + 1) : packed.slice(Math.min(...ordinals));
    const proofRuns = fixedByPacking ? [...relevant, ...right.slice(Math.min(...ordinals))] : relevant;
    const blockers = [...new Set(proofRuns.flatMap(run => run.blockers))].sort((a, b) => a - b);
    let text = `从${direction}按顺序摆各段，段间至少留一格。${arithmetic(packed, fromLeft)}。`;
    let visualRuns = packed;
    let runIndices = fromLeft ? packed.map((_, index) => index).slice(0, Math.max(...ordinals) + 1) :
      packed.map((_, index) => index).slice(Math.min(...ordinals));
    let reservedRunIndices = [];
    if (fixedByPacking) {
      if (!fromLeft) break;
      text += `再从另一端倒推。${arithmetic(right, false)}。两边算出同一个起点，因此只剩这个位置。`;
      visualRuns = left.map((run, index) => index > Math.max(...ordinals) ? right[index] : run);
      runIndices = visualRuns.map((_, index) => index);
      reservedRunIndices = runIndices.filter(index => !ordinals.includes(index));
    }
    steps.push({
      text, highlights: blockers.length ? blockers.map(index => cells[index]) : cells,
      diagram: {
        view: fixedByPacking ? "fixed" : fromLeft ? "left" : "right", runs: visualRuns, focusRun, blockedOffsets: blockers,
        runIndices, reservedRunIndices,
      },
    });
  }
  if (anchors.length && !constrained) {
    for (const anchor of anchors) {
      const { first, end, ordinal } = anchor;
      const reason = anchor.lengthOnly ? "只有这一段的长度足够" : "其他连续段的起点范围无法完整覆盖它";
      const size = runs[ordinal].length;
      steps.push({
        text: `高亮的 ${end - first} 格已经相连。因为${reason}，它们必须归入第 ${ordinal + 1} 段。段长 ${size} 格，要盖住两端，起点不能早于${label(Math.max(0, end - size))}或晚于${label(first)}。相邻段也必须各让一格。`,
        highlights: cells.slice(first, end), diagram: { view: "marks", focusRun: ordinal },
      });
    }
    const locating = ordinals.map(i => runs[i].minStart === runs[i].maxStart ?
      `第 ${i + 1} 段只能从${label(runs[i].minStart)}起` :
      `第 ${i + 1} 段只能从${label(runs[i].minStart)}至${label(runs[i].maxStart)}之间起`).join("，");
    steps.push({
      text: `把这些限制与两端的边界合起来，${locating}。`,
      highlights: anchors.flatMap(anchor => cells.slice(anchor.first, anchor.end)),
      diagram: { view: ordinals.every(i => runs[i].minStart === runs[i].maxStart) ? "fixed" : "marks", runs, focusRun },
    });
  }
  if (constrained) {
    for (const ordinal of ordinals) {
      const run = runs[ordinal];
      const grouped = new Map();
      for (let start = relaxed[ordinal].minStart; start <= relaxed[ordinal].maxStart; start += 1) {
        if (start >= run.minStart && start <= run.maxStart) continue;
        if (focusRun === null && (start > targetOffset || start + run.length <= targetOffset)) continue;
        const proof = explainExcludedStart(line.clue, marks, ordinal, start);
        if (!proof) continue;
        const group = grouped.get(proof.reason) ?? [];
        group.push({ start, ...proof });
        grouped.set(proof.reason, group);
      }
      for (const [reason, group] of grouped) {
        const starts = group.map(item => item.start);
        const blockedOffsets = [...new Set(group.flatMap(item => item.blockedOffsets))];
        steps.push({
          text: `试放第 ${ordinal + 1} 段，从第 ${positions(starts)} ${place}起都不成立：${reason}`,
          highlights: blockedOffsets.map(index => cells[index]),
          diagram: { view: "exclude", focusRun: ordinal, starts, blockedOffsets },
        });
      }
      if (run.minStart === run.maxStart && focusRun !== null) {
        steps.push({
          text: `排除这些位置后，第 ${ordinal + 1} 段只剩${label(run.minStart)}这一个起点。`,
          highlights: cells.slice(run.minStart, run.minStart + run.length),
          diagram: { view: "fixed", runs, focusRun: ordinal },
        });
      }
    }
  }
  return steps;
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
  let reasoning = [];
  let proofDiagram;

  switch (technique) {
    case "empty-line":
      proof = "线索为 0，整条线都要留空。填一格就会多出一段。";
      break;
    case "completed-line":
      proof = `线索合计需要 ${total} 个填充格，高亮的填充格已达到这个数。再填一格就会超过总数。`;
      break;
    case "packed-line":
      if (move.anchor) {
        const { first, end, ordinal } = move.anchor;
        const side = axis === "row" ? move.before ? "左边" : "右边" : move.before ? "上方" : "下方";
        const blockedOffsets = [move.before ? first - 1 : end];
        reasoning.push({
          text: `高亮的 ${end - first} 格已经相连，只有第 ${ordinal + 1} 段的长度足够，因此这一段已经填满。`,
          highlights: cells.slice(first, end),
          diagram: { view: "fixed", runs, focusRun: ordinal, runIndices: [ordinal] },
        }, {
          text: `这一段的${side}先留一格作为段间隔。剩下第 ${move.start + 1} 至 ${move.stop} ${where}，用来摆这一侧的线索段。`,
          highlights: blockedOffsets.map(index => cells[index]),
          diagram: { view: "marks", blockedOffsets },
        });
        proof = `这一侧需要 ${move.total} 个填充格和 ${move.gaps} 个段间空格，正好占满剩余的 ${move.stop - move.start} 格。按顺序摆放，只有这一种位置。`;
        const fixed = [runs[ordinal], ...move.packedRuns].sort((a, b) => a.minStart - b.minStart);
        proofDiagram = { view: "fixed", runs: fixed, focusRun: null };
      } else {
        proof = `${total} 个填充格加上段间至少 ${move.gaps} 个空格，正好占满 ${length} 格。因此两端没有空余，每相邻两段之间恰好隔一格。`;
        proofDiagram = { view: "fixed", runs, focusRun: null };
      }
      break;
    case "run-overlap":
    case "extend-run": {
      const earliest = run.minStart + 1;
      const latest = run.maxStart + 1;
      const overlapEnd = run.minStart + run.length;
      const overlap = latest === overlapEnd ? `第 ${latest} ${where}` : `第 ${latest} 至 ${overlapEnd} ${where}`;
      reasoning = boundsSteps(line, move, marks, offset);
      if (earliest === latest) {
        proof = reasoning.some(step => step.diagram?.view === "fixed") ? null :
          `${runName}，只能从第 ${earliest} ${where}起。`;
      } else {
        proof = `起点在第 ${earliest} 至 ${latest} ${where}之间。${runName}，不论放在范围内哪个起点，都会覆盖${overlap}。`;
      }
      proofDiagram = { view: earliest === latest ? "fixed" : "overlap", runs, focusRun, runIndices: [focusRun] };
      break;
    }
    case "short-gap":
      proof = `叉号或边界把高亮的空段限制为 ${move.end - move.start} 格，最短的线索也要连续填充 ${move.shortest} 格。若在这里填充，连续段就放不下。`;
      break;
    case "seal-run":
      if (!move.longest) reasoning = boundsSteps(line, move, marks, offset);
      proof = move.longest ?
        `最长的线索是 ${move.longest} 格，高亮区域也已连续填满 ${move.longest} 格。再向任一侧延长，就会超过这条线上任何一段的长度。` :
        `${runName}，高亮区域已经连续填满这么多格。再向这段任一侧延长，就会超出该段线索。`;
      break;
    case "separate-runs":
      if (move.merged) {
        proof = `填满高亮区域里两块之间的空隙，会把它们连成 ${move.merged} 格。但最长的线索只有 ${move.longest} 格，因此中间必须分开。`;
      } else {
        reasoning = boundsSteps(line, move, marks, offset);
        const earliestEnd = run.minStart + run.length;
        const latestNext = runs[focusRun + 1].maxStart + 1;
        proof = `${runName}，最早在第 ${earliestEnd} ${where}结束。下一段最晚从第 ${latestNext} ${where}开始，中间只留得出一格，这一格必须用来分隔两段。`;
      }
      break;
    case "run-fitting": {
      reasoning = boundsSteps(line, move, marks, offset);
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
        `看${name}，线索是 0。`, highlights: cells, diagram: { view: "marks" } },
      ...reasoning,
      ...(proof ? [{ text: proof, highlights: labels(move.evidence), diagram: proofDiagram ?? { view: "marks" } }] : []),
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
        const rank = replayPriority(move);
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
