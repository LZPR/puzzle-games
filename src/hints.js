import { linePlacements } from "./generator.js";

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

function openSections(cells, board) {
  const sections = [];
  cells.forEach((index, offset) => {
    if (board[index] === CROSS) return;
    const last = sections.at(-1);
    if (last && last[1] === offset) last[1] = offset + 1;
    else sections.push([offset + 1, offset + 1]);
  });
  return sections;
}

function stepFor(line, evidence, target, mark, board, columnCount) {
  const { axis, lineIndex, cells, name, clue, total, length } = line;
  const { placements } = evidence;
  const placementCount = placements.length;
  const clueText = clue.join("、") || "0";
  const row = Math.floor(target / columnCount) + 1;
  const column = target % columnCount + 1;
  const position = `第 ${row} 行第 ${column} 列`;
  const filled = cells.filter(index => board[index] === FILL);
  const action = mark === FILL ? "填充" : "标叉";
  let title;
  let proof;
  let priority;
  let evidenceCells = cells;
  const offset = cells.indexOf(target) + 1;
  const where = axis === "row" ? "列" : "行";
  const minimumWidth = total + clue.length - 1;

  if (filled.length === total) {
    title = total ? "填充数已达线索总数" : "空线索";
    proof = total ? `线索合计需要 ${total} 个填充格，现有的填充格已经达到这个数。再多填一格就会超过总数。` :
      "线索要求这条线上没有填充格。任何一格填充都会形成线索里没有的连续段。";
    evidenceCells = filled.length ? filled : cells;
    priority = 0;
  } else if (placementCount === 1) {
    title = "只有一种摆法";
    if (minimumWidth === length) {
      const gaps = clue.length - 1;
      proof = `${total} 个填充格加上段间至少 ${gaps} 个空格，正好占满 ${length} 格。这条线的首尾没有多余空格，各段之间只能留规定的最小间隔。改变这唯一摆法中的任何一格，都会打破线索要求。`;
    } else {
      const sections = openSections(cells, board).map(([start, end]) =>
        start === end ? `第 ${start} ${where}` : `第 ${start} 至 ${end} ${where}`).join("、");
      const filledSlots = filled.map(index => cells.indexOf(index) + 1).join("、");
      const needCover = filledSlots ? `，还必须覆盖第 ${filledSlots} ${where}已有的填充格` : "";
      proof = `连续段只能放在${sections}${needCover}。合乎线索的摆法只有 1 种。与唯一摆法相反的标记会使这条线无解。`;
    }
    priority = 1;
  } else if (mark === FILL) {
    title = "可行摆法的重叠";
    if (clue.length === 1) {
      const starts = placements.map(mask => 32 - Math.clz32(mask & -mask));
      const earliest = Math.min(...starts);
      const latest = Math.max(...starts);
      proof = `${total} 格连续段最早从第 ${earliest} ${where}开始，最晚从第 ${latest} ${where}开始。因此第 ${latest} 至 ${earliest + total - 1} ${where}是所有 ${placementCount} 种摆法的重叠处。重叠范围里有一格留空，就会排除全部摆法。`;
    } else {
      proof = `对比符合线索和现有标记的 ${placementCount} 种摆法，寻找连续段都覆盖的重叠范围。重叠范围里有一格留空，就会排除全部摆法。`;
    }
    priority = 2;
  } else {
    const [start, end] = openSections(cells, board).find(([first, last]) => first <= offset && offset <= last);
    const shortest = Math.min(...clue);
    if (end - start + 1 < shortest) {
      title = "空段放不下线索";
      proof = `叉号或边界把高亮的空段限制为 ${end - start + 1} 格，最短的线索也要求连续填充 ${shortest} 格。这段里填入任何一格，都无法组成线索要求的连续段。`;
      evidenceCells = cells.slice(start - 1, end);
    } else {
      title = "连续段无法到达";
      proof = `检查符合线索和现有标记的 ${placementCount} 种摆法。填充任何从未被连续段覆盖的格子，都会排除全部摆法。`;
    }
    priority = 3;
  }

  const samples = placementCount <= 3 ? placements : [
    placements[0], placements[Math.floor(placementCount / 2)], placements.at(-1),
  ];
  const forcedOffsets = cells.flatMap((index, i) => {
    if (board[index] !== UNKNOWN) return [];
    const bit = 1 << i;
    const forced = mark === FILL ? evidence.all & bit : !(evidence.any & bit);
    return forced ? [i] : [];
  });
  return {
    priority: priority + (mark === CROSS ? 10 : 0),
    hint: result("step", title, {
      axis, lineIndex, index: target, mark, highlights: cells, placementCount, placements: samples, forcedOffsets,
      reasonSteps: [
        { text: total ?
          `看${name}，线索是 ${clueText}。按顺序摆放连续段，并保留符合已有标记的摆法。` :
          `看${name}，线索是 0，表示这条线没有连续填充段。`, highlights: cells },
        { text: proof, highlights: evidenceCells },
        { text: `${position}应当${action}。`, highlights: [target] },
      ],
    }),
  };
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
  if (!Array.isArray(rows) || !Array.isArray(columns) ||
      !height || !width || height > 15 || width > 15 ||
      ![...rows].every(clue => validClue(clue, width)) ||
      ![...columns].every(clue => validClue(clue, height)) ||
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

  // Read all lines against the player marks before selecting a candidate.
  // Further passes rule out contradictions, without basing a hint on marks
  // that the player has not yet been shown how to derive.
  for (let pass = 0; ; pass += 1) {
    const next = [...known];
    let changed = false;
    for (const line of lines) {
      const evidence = inspect(line, known);
      if (!evidence.placements.length) return contradiction(line, pass > 0);
      for (const [offset, index] of line.cells.entries()) {
        if (known[index] !== UNKNOWN) continue;
        const bit = 1 << offset;
        const mark = evidence.all & bit ? FILL : evidence.any & bit ? UNKNOWN : CROSS;
        if (mark === UNKNOWN) continue;
        if (next[index] && next[index] !== mark) return contradiction(line, true);
        next[index] = mark;
        changed = true;
        if (pass === 0) {
          const candidate = stepFor(line, evidence, index, mark, board, width);
          if (!best || candidate.priority < best.priority) best = candidate;
        }
      }
    }
    if (!changed) break;
    known = next;
  }
  if (board.filter(mark => mark === FILL).length === rowTotal) {
    return result("solved", "棋盘已解出", { explanation: "现有的填充已经满足所有行列线索。" });
  }
  return best?.hint ?? result("stuck", "暂时没有直接提示", {
    explanation: "按当前标记逐行逐列检查，每个未标记格仍有两种可能。可以重新核对已有标记。",
  });
}
