import { linePlacements } from "./line-domains.js";
import { humanLineMoves, TECHNIQUES } from "./human.js";

const UNKNOWN = 0;
const FILL = 1;
const CROSS = 2;

function result(status, title, details = {}) {
  const reasonSteps = details.reasonSteps ?? [];
  return {
    status, title, axis: null, lineIndex: null, index: null, mark: null,
    highlights: [], placements: [], placementCount: 0, changes: [],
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
  return inspectMarks(line, marksFrom(line, board));
}

function inspectMarks(line, marks) {
  let filled = 0;
  let crossed = 0;
  marks.forEach((mark, offset) => {
    if (mark === FILL) filled |= 1 << offset;
    if (mark === CROSS) crossed |= 1 << offset;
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

function hintTier(move) {
  if (move.technique === "solver-fallback") return 4;
  if (move.constrained) return 3;
  if (["empty-line", "completed-line", "short-gap", "packed-line"].includes(move.technique) ||
      move.longest || move.merged) return 0;
  return move.technique === "run-fitting" ? 2 : 1;
}

function hintComplexity(move) {
  return move.packing ? move.runs.length + move.packing.anchors.length +
    [...move.packing.left, ...move.packing.right].reduce((sum, run) => sum + run.blockers.length, 0) : 0;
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

function verifiedGroups(line, marks, evidence, moves) {
  const groups = new Map();
  for (const move of moves) {
    const targets = verifiedTargets(move, evidence);
    if (!targets) continue;
    const key = move.group ?? move;
    const group = groups.get(key) ?? { line, move, marks, evidence, changes: [] };
    line.cells.forEach((index, offset) => {
      if (targets & (1 << offset)) group.changes.push({ index, mark: move.mark });
    });
    groups.set(key, group);
  }
  for (const group of groups.values()) group.changes.sort((a, b) => a.index - b.index);
  return [...groups.values()];
}

function humanGroups(line, marks, evidence) {
  return verifiedGroups(line, marks, evidence, humanLineMoves(line.clue, marks, { includeRunEdges: true }));
}

const directHint = move => hintTier(move) <= 1;

function selectHint(candidates, baseline, rowLines, columnLines, board, remaining) {
  if (!candidates.length) return null;
  const tier = Math.min(...candidates.map(candidate => hintTier(candidate.move)));
  const unique = new Map();
  const width = columnLines.length;
  for (const candidate of candidates) {
    if (hintTier(candidate.move) !== tier) continue;
    const key = candidate.changes.map(({ index, mark }) => `${index}:${mark}`).join(",");
    const duplicate = unique.get(key);
    if (!duplicate || hintComplexity(candidate.move) < hintComplexity(duplicate.move)) unique.set(key, candidate);
  }
  const ranked = [...unique.values()];
  const finishing = ranked.filter(candidate => candidate.changes.filter(change => change.mark === FILL).length === remaining);
  if (finishing.length) return finishing.sort((a, b) =>
    b.changes.length - a.changes.length || hintComplexity(a.move) - hintComplexity(b.move))[0];

  const directCache = new Map();
  function directCells(line, marks) {
    const key = `${line.axis}:${line.lineIndex}:${marks.join("")}`;
    if (!directCache.has(key)) {
      const evidence = inspectMarks(line, marks);
      const groups = evidence.placements.length ? humanGroups(line, marks, evidence) : [];
      directCache.set(key, new Set(groups.filter(group => directHint(group.move))
        .flatMap(group => group.changes.map(change => change.index))));
    }
    return directCache.get(key);
  }

  for (const candidate of ranked) {
    const own = new Set(candidate.changes.map(change => change.index));
    const neighbours = new Map();
    for (const { index, mark } of candidate.changes) {
      const row = Math.floor(index / width);
      const column = index % width;
      const acrossRow = candidate.line.axis === "row";
      const line = acrossRow ? columnLines[column] : rowLines[row];
      const marks = neighbours.get(line) ?? marksFrom(line, board);
      marks[acrossRow ? row : column] = mark;
      neighbours.set(line, marks);
    }
    const unlocked = new Set();
    let lines = 0;
    for (const [line, marks] of neighbours) {
      const fresh = [...directCells(line, marks)].filter(index => !own.has(index) && !baseline.has(index));
      if (!fresh.length) continue;
      lines += 1;
      fresh.forEach(index => unlocked.add(index));
    }
    candidate.gain = { unlocked: unlocked.size, lines };
  }
  return ranked.sort((a, b) =>
    b.gain.unlocked - a.gain.unlocked || b.gain.lines - a.gain.lines ||
    b.changes.length - a.changes.length || hintComplexity(a.move) - hintComplexity(b.move))[0];
}

const labelRange = (kind, label, from, to = from) => ({ kind, label, from, to });

function runsIn(mask, length) {
  const runs = [];
  let offset = 0;
  while (offset < length) {
    if (!(mask & (1 << offset))) {
      offset += 1;
      continue;
    }
    const start = offset;
    while (offset < length && mask & (1 << offset)) offset += 1;
    runs.push({ length: offset - start, minStart: start, maxStart: start });
  }
  return runs;
}

function candidatesFor(placements, length, focusRun) {
  if (focusRun === null) return [];
  const starts = new Map();
  for (const mask of placements) {
    const runs = runsIn(mask, length);
    const start = runs[focusRun].minStart;
    if (!starts.has(start)) starts.set(start, { start, runs });
  }
  return [...starts.values()].sort((a, b) => a.start - b.start);
}

function packingAnnotations(runs, indices, fromLeft, blockers, marks) {
  const labels = [];
  for (const [order, index] of indices.entries()) {
    const { length, minStart } = runs[index];
    labels.push(labelRange("run", `${length} 格`, minStart, minStart + length - 1));
    if (order === 0) continue;
    const previous = runs[indices[order - 1]];
    const previousEnd = previous.minStart + previous.length;
    if (previousEnd < minStart) {
      const mandatory = fromLeft ? previousEnd : minStart - 1;
      labels.push(labelRange("gap", "留一格", mandatory));
    }
  }
  for (const offset of blockers) {
    const caption = marks[offset] === CROSS ? "避开叉号" : "避免连长";
    const last = labels.at(-1);
    if (last?.label === caption && offset === last.to + 1) last.to = offset;
    else labels.push(labelRange("blocked", caption, offset));
  }
  return labels;
}

function explainExcludedStart(clue, marks, ordinal, start) {
  const end = start + clue[ordinal];
  for (let offset = start; offset < end; offset += 1) {
    if (marks[offset] === CROSS) return { reason: "这段会盖住叉号。", blockedOffsets: [offset] };
  }
  for (const offset of [start - 1, end]) {
    if (marks[offset] === FILL) return { reason: "会连上旁边的填色，让这一段超长。", blockedOffsets: [offset] };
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
    const needed = side.clues.reduce((sum, size) => sum + size, 0);
    const filled = section.filter(mark => mark === FILL).length;
    if (filled > needed) return {
      reason: `${side.name}已经填得比剩余线索允许的多。`,
      blockedOffsets, annotations: [labelRange("bound", `已填 ${filled} / 需要 ${needed}`, side.from, side.to - 1)],
    };
    return {
      reason: `留出间隔后，${side.name}的剩余线索没法按顺序放进去。`,
      blockedOffsets,
      annotations: section.length && side.clues.length ?
        [labelRange("bound", `剩余线索 ${side.clues.join("、")}`, side.from, side.to - 1)] : [],
    };
  }
  return null;
}

function packedWidth(clue) {
  return clue.reduce((sum, size) => sum + size, Math.max(0, clue.length - 1));
}

function forcedTrial(clue, length, marks, focusRun, start, runs) {
  const focusLength = clue[focusRun];
  const before = clue.slice(0, focusRun);
  const after = clue.slice(focusRun + 1);
  const afterStart = start + focusLength + 1;
  const prefixTight = before.length > 0 && start - 1 === packedWidth(before);
  const suffixTight = after.length > 0 && length - afterStart === packedWidth(after);
  const tried = runs.map(run => ({ ...run }));
  const visible = [];
  const provedEmpty = [];
  const add = (ordinal, position) => {
    tried[ordinal] = { length: clue[ordinal], minStart: position, maxStart: position };
    visible.push(ordinal);
  };
  const fillSide = (first, sizes, position) => {
    sizes.forEach((size, i) => {
      add(first + i, position);
      position += size + 1;
      if (i + 1 < sizes.length) provedEmpty.push(position - 1);
    });
  };
  if (prefixTight) fillSide(0, before, 0);
  add(focusRun, start);
  if (suffixTight) fillSide(focusRun + 1, after, afterStart);
  if (start) provedEmpty.push(start - 1);
  if (start + focusLength < length) provedEmpty.push(start + focusLength);
  const blocked = [];
  for (const ordinal of visible) {
    const run = tried[ordinal];
    for (let i = run.minStart; i < run.minStart + run.length; i += 1) {
      if (marks[i] === CROSS) blocked.push({ offset: i, ordinal });
    }
  }
  const filledGap = provedEmpty.find(offset => marks[offset] === FILL);
  const conflict = blocked[0] ?? (filledGap === undefined ? null : { offset: filledGap, ordinal: null });
  if (!conflict) return null;
  return { tried, visible, prefixTight, suffixTight, conflict };
}

// On a nearly full line the clue lengths give a short list of possible starts.
// An alternative is disproved visually only when it forces a specific clash.
function fixedStartSteps(line, move, marks) {
  const { clue, length, cells } = line;
  const { focusRun, runs } = move;
  if (focusRun === null) return null;
  const run = runs[focusRun];
  const minimum = packedWidth(clue);
  const spare = length - minimum;
  if (run.minStart !== run.maxStart || spare < 1 || spare > 2) return null;

  const before = clue.slice(0, focusRun);
  const first = before.length ? packedWidth(before) + 1 : 0;
  const last = first + spare;
  const alternatives = [];
  for (let start = first; start <= last; start += 1) {
    if (start === run.minStart) continue;
    const trial = forcedTrial(clue, length, marks, focusRun, start, runs);
    if (!trial) return null;
    alternatives.push({ start, ...trial });
  }
  if (!alternatives.length) return null;

  const total = clue.reduce((sum, size) => sum + size, 0);
  const gaps = clue.length - 1;
  const reserve = before.length ? `前面的段与间隔至少占 ${first} 格。` : "这段在最前面。";
  const base = [
    {
      text: `各段共 ${total} 格，再留 ${gaps} 个间隔，需要 ${minimum} 格。全线只多 ${spare} 格。`,
      highlights: cells, diagram: { view: "marks", focusRun },
    },
    {
      text: `${reserve}算上余量，这段只能从第 ${first + 1} 至 ${last + 1} 格起。`,
      highlights: cells.slice(first, last + 1),
      diagram: {
        view: "marks", focusRun,
        annotations: [
          ...(first ? [labelRange("bound", "给前段和间隔预留", 0, first - 1)] : []),
          labelRange("bound", "起点范围", first, last),
        ],
      },
    },
  ];
  const cases = alternatives.flatMap(({ start, tried, visible, prefixTight, suffixTight, conflict }) => {
    const { offset, ordinal } = conflict;
    const front = ordinal !== null && ordinal < focusRun && prefixTight;
    const tail = ordinal !== null && ordinal > focusRun && suffixTight;
    const collision = ordinal === null ?
      `第 ${offset + 1} 格本应留空，却已有填色。` :
      `第 ${ordinal + 1} 段会盖住第 ${offset + 1} 格的叉号。`;
    const side = front ? before : tail ? clue.slice(focusRun + 1) : [];
    const sideWidth = packedWidth(side);
    const gap = front ? start - 1 : start + run.length;
    const sideName = front ? "前面" : "后面";
    const steps = [];
    if (side.length) {
      steps.push({
        text: `试从第 ${start + 1} 格起。给这一段留一个间隔后，${sideName}只剩 ${sideWidth} 格。`,
        highlights: cells.slice(start, start + run.length),
        diagram: {
          view: "hypothesis", runs: tried, runIndices: [focusRun], focusRun, starts: [start], blockedOffsets: [],
          annotations: [
            labelRange("run", `试摆 ${run.length} 格`, start, start + run.length - 1),
            labelRange("gap", "留一格", gap),
            labelRange("bound", `余 ${sideWidth} 格`, front ? 0 : gap + 1, front ? gap - 1 : length - 1),
          ],
        },
      });
    }
    const annotations = packingAnnotations(tried, visible, true, [], marks);
    annotations.push(labelRange("bound", "试放起点", start), labelRange("blocked", ordinal === null ? "撞到填色" : "撞到叉号", offset));
    const setup = side.length ? `${sideName}的段和间隔恰好也要 ${sideWidth} 格，只能紧排。` : `试从第 ${start + 1} 格起。`;
    steps.push({
      text: `${setup}${collision}因此排除。`,
      highlights: [cells[offset]],
      diagram: {
        view: "hypothesis", runs: tried, runIndices: visible, focusRun, starts: [start],
        blockedOffsets: [offset], annotations,
      },
    });
    return steps;
  });
  const fixed = {
    text: `其余起点都被排除，所以第 ${focusRun + 1} 段只能从第 ${run.minStart + 1} 格开始。`,
    highlights: cells.slice(run.minStart, run.minStart + run.length),
    diagram: {
      view: "fixed", runs, runIndices: [focusRun], focusRun,
      annotations: [labelRange("run", "唯一位置", run.minStart, run.minStart + run.length - 1)],
    },
  };
  return [...base, ...cases, fixed];
}

function boundsSteps(line, move, marks, targetOffsets) {
  const { packing, runs, focusRun, constrained } = move;
  if (!packing) return [];
  if (move.technique !== "separate-runs") {
    const fixedProof = fixedStartSteps(line, move, marks);
    if (fixedProof) return fixedProof;
  }
  const { left, right, relaxed } = packing;
  const { cells, axis } = line;
  const ordinals = focusRun === null ? runs.map((_, index) => index) :
    move.technique === "separate-runs" ? [focusRun, focusRun + 1] : [focusRun];
  const anchors = packing.anchors.filter(anchor => ordinals.some(i =>
    (anchor.ordinal <= i && runs[i].minStart > relaxed[i].minStart) ||
    (anchor.ordinal >= i && runs[i].maxStart < relaxed[i].maxStart)));
  const steps = [];

  const fixedByPacking = ordinals.every(ordinal =>
    left[ordinal].minStart === right[ordinal].maxStart && runs[ordinal].minStart === runs[ordinal].maxStart);
  for (const [packed, fromLeft] of [[left, true], [right, false]]) {
    const direction = axis === "row" ? fromLeft ? "左端" : "右端" : fromLeft ? "上端" : "下端";
    const runIndices = fromLeft ? packed.map((_, index) => index).slice(0, Math.max(...ordinals) + 1) :
      packed.map((_, index) => index).slice(Math.min(...ordinals));
    const blockers = [...new Set(runIndices.flatMap(index => packed[index].blockers))].sort((a, b) => a - b);
    const bound = fromLeft ? "最早" : "最晚";
    const placement = ordinals.length === 1 ?
      `第 ${ordinals[0] + 1} 段${bound}从第 ${packed[ordinals[0]].minStart + 1} 格起。` :
      `图中标出各段的${bound}起点。`;
    let text = `从${direction}依次紧排，段间留一格。${placement}`;
    if (blockers.length) {
      const crosses = blockers.some(offset => marks[offset] === CROSS);
      const fills = blockers.some(offset => marks[offset] === FILL);
      const why = crosses && fills ? "避开叉号，也别连上相邻的填色" :
        crosses ? "避开叉号" : "别连上相邻的填色";
      text = `从${direction}紧排并留间隔，${why}。${placement}`;
    }
    steps.push({
      text, highlights: blockers.length ? blockers.map(index => cells[index]) : cells,
      diagram: {
        view: fromLeft ? "left" : "right", runs: packed, focusRun, blockedOffsets: blockers,
        runIndices, reservedRunIndices: fixedByPacking ? runIndices.filter(index => !ordinals.includes(index)) : [],
        annotations: packingAnnotations(packed, runIndices, fromLeft, blockers, marks),
      },
    });
  }
  if (fixedByPacking) {
    const position = runs[ordinals[0]].minStart + 1;
    steps.push({
      text: ordinals.length === 1 ?
        `起点不能早于第 ${position} 格，也不能晚于第 ${position} 格，所以这段只有图中的位置。` :
        "每段的最早和最晚起点都重合，所以这些段的位置已经确定。",
      highlights: ordinals.flatMap(index => cells.slice(runs[index].minStart, runs[index].minStart + runs[index].length)),
      diagram: {
        view: "fixed", runs, focusRun, runIndices: ordinals,
        annotations: ordinals.map(index => {
          const run = runs[index];
          return labelRange("run", "唯一位置", run.minStart, run.minStart + run.length - 1);
        }),
      },
    });
    return steps;
  }
  if (anchors.length && !constrained) {
    for (const anchor of anchors) {
      const { first, end, ordinal } = anchor;
      const reason = anchor.lengthOnly ? "只有这一段的长度足够" : "其他连续段的起点范围无法完整覆盖它";
      const size = runs[ordinal].length;
      steps.push({
        text: `${reason}，所以它必须盖住整块已填区域。相邻的段还要各留一格。`,
        highlights: cells.slice(first, end),
        diagram: {
          view: "marks", focusRun: ordinal,
          annotations: [
            labelRange("run", `已填 ${end - first} 格`, first, end - 1),
            labelRange("bound", `这段长 ${size} 格，起点范围`, Math.max(0, end - size), first),
          ],
        },
      });
    }
    const fixed = ordinals.every(i => runs[i].minStart === runs[i].maxStart);
    steps.push({
      text: fixed ? "把这些限制与两端的边界合起来，就只剩图中的位置。" :
        "合并已填区域和两端的限制，起点只能落在图中标出的范围内。",
      highlights: anchors.flatMap(anchor => cells.slice(anchor.first, anchor.end)),
      diagram: {
        view: fixed ? "fixed" : "marks", runs, focusRun,
        annotations: ordinals.map(i => labelRange("bound", fixed ? "唯一位置" : "起点范围",
          runs[i].minStart, runs[i].maxStart)),
      },
    });
  }
  if (constrained) {
    for (const ordinal of ordinals) {
      const run = runs[ordinal];
      const grouped = new Map();
      for (let start = relaxed[ordinal].minStart; start <= relaxed[ordinal].maxStart; start += 1) {
        if (start >= run.minStart && start <= run.maxStart) continue;
        if (focusRun === null && !targetOffsets.some(offset => start <= offset && offset < start + run.length)) continue;
        const proof = explainExcludedStart(line.clue, marks, ordinal, start);
        if (!proof) continue;
        const key = JSON.stringify([proof.reason, proof.annotations]);
        const group = grouped.get(key) ?? [];
        group.push({ start, ...proof });
        grouped.set(key, group);
      }
      for (const group of grouped.values()) {
        const starts = group.map(item => item.start);
        const blockedOffsets = [...new Set(group.flatMap(item => item.blockedOffsets))];
        steps.push({
          text: `试放图中的位置。${group[0].reason}`,
          highlights: blockedOffsets.map(index => cells[index]),
          diagram: {
            view: "exclude", focusRun: ordinal, starts, blockedOffsets,
            annotations: [...(group[0].annotations ?? []), ...starts.map(start => labelRange("bound", "这里起不行", start))],
          },
        });
      }
      if (run.minStart === run.maxStart && focusRun !== null) {
        steps.push({
          text: "排除这些试放位置后，这一段只剩图中的起点。",
          highlights: cells.slice(run.minStart, run.minStart + run.length),
          diagram: { view: "fixed", runs, focusRun: ordinal },
        });
      }
    }
  }
  return steps;
}

function stepFor({ line, move, marks, evidence, changes, gain }, columnCount) {
  const { axis, lineIndex, cells, name, total, length } = line;
  const { technique, runs, focusRun } = move;
  const { index: target, mark } = changes[0];
  const offsets = changes.map(change => cells.indexOf(change.index));
  const title = TECHNIQUES[technique].title;
  const placementCount = evidence.placements.length;
  const samples = placementCount <= 3 ? evidence.placements : [
    evidence.placements[0], evidence.placements[Math.floor(placementCount / 2)], evidence.placements.at(-1),
  ];
  const labels = mask => cells.filter((_, index) => mask & (1 << index));
  const run = runs[focusRun];
  const row = Math.floor(target / columnCount) + 1;
  const column = target % columnCount + 1;
  const action = mark === FILL ? "填充" : "标叉";
  const filled = changes.filter(change => change.mark === FILL).length;
  const crossed = changes.length - filled;
  const conclusion = changes.length === 1 ? `第 ${row} 行第 ${column} 列应当${action}。` :
    technique === "packed-line" && filled && crossed ? "按紧排的位置填色，段间的空位标叉。" :
    filled && crossed ? "在确定的段内填色，两侧需要留空的格子标叉。" :
    `高亮格都符合这条推理，可以一起${action}。`;
  let proof;
  let reasoning = [];
  let proofDiagram;
  let candidates = [];

  switch (technique) {
    case "empty-line":
      proof = "线索为 0，整条线都要留空。填一格就会多出一段。";
      proofDiagram = { view: "marks", annotations: [labelRange("gap", "整条线留空", 0, length - 1)] };
      break;
    case "completed-line": {
      proof = `这条线需要的 ${total} 个格子已填齐。再填一格就会超过总数。`;
      const filled = marks.reduce((mask, value, i) => value === FILL ? mask | (1 << i) : mask, 0);
      proofDiagram = { view: "marks", annotations: runsIn(filled, length).map(run =>
        labelRange("run", `已填 ${run.length} 格`, run.minStart, run.minStart + run.length - 1)) };
      break;
    }
    case "packed-line":
      if (move.anchor) {
        const { first, end, ordinal } = move.anchor;
        const side = axis === "row" ? move.before ? "左边" : "右边" : move.before ? "上方" : "下方";
        const blockedOffsets = [move.before ? first - 1 : end];
        reasoning.push({
          text: "只有图中这个线索够长，能盖住整块已填区域。这一段已经填满。",
          highlights: cells.slice(first, end),
          diagram: {
            view: "fixed", runs, focusRun: ordinal, runIndices: [ordinal],
            annotations: [labelRange("run", `${end - first} 格`, first, end - 1)],
          },
        }, {
          text: `${side}先留一格分开两段，剩下的空间用来摆这一侧的线索。`,
          highlights: blockedOffsets.map(index => cells[index]),
          diagram: {
            view: "marks", blockedOffsets,
            annotations: [labelRange("gap", "留一格", blockedOffsets[0]), labelRange("bound", "剩余空间", move.start, move.stop - 1)],
          },
        });
        proof = "连续段和间隔正好占满剩余空间，只能这样摆。";
        const fixed = [runs[ordinal], ...move.packedRuns].sort((a, b) => a.minStart - b.minStart);
        proofDiagram = { view: "fixed", runs: fixed, focusRun: null,
          annotations: packingAnnotations(fixed, fixed.map((_, i) => i), true, [], marks) };
      } else {
        proof = "连续段加上段间空格刚好排满整条线，两端都没有空余。";
        proofDiagram = { view: "fixed", runs, focusRun: null,
          annotations: packingAnnotations(runs, runs.map((_, i) => i), true, [], marks) };
      }
      break;
    case "run-overlap":
    case "extend-run": {
      const fixed = run.minStart === run.maxStart;
      candidates = candidatesFor(evidence.placements, length, focusRun);
      reasoning = boundsSteps(line, move, marks, offsets);
      if (fixed) {
        proof = reasoning.some(step => step.diagram?.view === "fixed") ? null :
          "起点只能落在图中的位置。";
        if (crossed) {
          proof = "这段已有唯一位置。紧邻这一段的格子必须留空，否则会把这一段连长。";
        }
      } else {
        proof = "无论这段往哪边移，都会盖住图中的重叠部分。";
      }
      proofDiagram = {
        view: fixed ? "fixed" : "overlap", runs, focusRun, runIndices: [focusRun], candidates,
        annotations: [labelRange(fixed ? "run" : "overlap", fixed ? "唯一位置" : "每种摆法都覆盖",
          run.maxStart, run.minStart + run.length - 1)],
      };
      break;
    }
    case "short-gap":
      proof = "叉号或边界把这片空位隔开，连最短的一段也放不下。";
      proofDiagram = { view: "marks", annotations: [
        labelRange("bound", `空位 ${move.end - move.start} 格 / 最短段 ${move.shortest} 格`, move.start, move.end - 1),
      ] };
      break;
    case "seal-run": {
      if (!move.longest) reasoning = boundsSteps(line, move, marks, offsets);
      proof = move.longest ? "这块已达到最长线索的长度。两侧再填，都会让它超长。" :
        "这一段已经填够，再填相邻格就会超长。";
      const first = 31 - Math.clz32(move.evidence & -move.evidence);
      const last = 31 - Math.clz32(move.evidence);
      const ends = [first - 1, last + 1].filter(index => marks[index] === UNKNOWN);
      proofDiagram = { view: "marks", annotations: [
        labelRange("run", "这一段已填满", first, last),
        ...ends.map(index => labelRange("gap", "留空", index)),
      ] };
      break;
    }
    case "separate-runs":
      if (move.merged) {
        proof = "如果填上空隙，两块就会连成比最长线索还长的一段。";
        proofDiagram = { view: "marks", annotations: [
          labelRange("bound", `连起来 ${move.merged} 格 / 最长段 ${move.longest} 格`,
            31 - Math.clz32(move.evidence & -move.evidence), 31 - Math.clz32(move.evidence)),
        ] };
      } else {
        reasoning = boundsSteps(line, move, marks, offsets);
        proof = "两段中间只留得出一格，必须用它来分隔。";
      }
      break;
    case "run-fitting": {
      reasoning = boundsSteps(line, move, marks, offsets);
      proof = "连续段只能落在图中标出的范围内。没有任何一段能覆盖范围外的格子。";
      proofDiagram = { view: "marks", annotations: runs.map((candidate, index) =>
        labelRange("bound", `第 ${index + 1} 段可覆盖`, candidate.minStart, candidate.maxStart + candidate.length - 1)) };
      break;
    }
    default:
      proof = changes.length === 1 ? `改用求解器核对了 ${placementCount} 种合法摆法。这个格子若用相反标记，就一种也摆不成。` :
        `改用求解器核对了 ${placementCount} 种合法摆法。这些格子中，任何一格用相反标记都会让整条线无解。`;
  }

  return result("step", title, {
    axis, lineIndex, index: target, mark, technique, highlights: cells, changes,
    ...(gain?.unlocked ? { gain } : {}),
    placements: samples, placementCount,
    forcedOffsets: offsets,
    diagram: { type: technique, cells, marks, runs, focusRun, candidates },
    reasonSteps: [
      { text: `看${name}的线索。`, highlights: cells, diagram: { view: "marks" } },
      ...reasoning,
      ...(proof ? [{ text: proof, highlights: labels(move.evidence), diagram: proofDiagram ?? { view: "marks" } }] : []),
      { text: conclusion, highlights: changes.map(change => change.index) },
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
  const human = [];
  const fallback = [];
  const baseline = new Set();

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
        for (const group of humanGroups(line, marks, evidence)) {
          human.push(group);
          if (directHint(group.move)) {
            for (const change of group.changes) baseline.add(change.index);
          }
        }
        fallback.push(...verifiedGroups(line, marks, evidence, solverMoves(line, marks, evidence)));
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
  const remaining = rowTotal - board.filter(mark => mark === FILL).length;
  if (!remaining) {
    return result("solved", "棋盘已解出", { explanation: "现有的填充已经满足所有行列线索。" });
  }
  const next = selectHint(human.length ? human : fallback, baseline, rowLines, columnLines, board, remaining);
  if (next) return stepFor(next, width);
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
