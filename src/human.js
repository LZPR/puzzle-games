export const TECHNIQUES = {
  "empty-line": { title: "空线索", weight: 1 },
  "completed-line": { title: "填充数已达线索总数", weight: 1 },
  "packed-line": { title: "连续段刚好排满", weight: 1 },
  "run-overlap": { title: "同一连续段的重叠", weight: 2 },
  "short-gap": { title: "空段放不下线索", weight: 2 },
  "seal-run": { title: "封住已完成的连续段", weight: 2 },
  "extend-run": { title: "延长已有的连续段", weight: 3 },
  "separate-runs": { title: "连续段之间必须分隔", weight: 3 },
  "run-fitting": { title: "排除连续段到不了的位置", weight: 4 },
  "solver-fallback": { title: "求解器验证", weight: 9 },
};

function interval(start, end) {
  return ((1 << end) - 1) ^ ((1 << start) - 1);
}

function pack(clue, marks, fromRight = false) {
  const lengths = fromRight ? [...clue].reverse() : clue;
  const line = fromRight ? [...marks].reverse() : marks;
  const length = line.length;
  const records = [];
  let cursor = 0;
  for (const size of lengths) {
    const blockers = new Set();
    const exclusions = [];
    const position = offset => fromRight ? length - 1 - offset : offset;
    const blocked = offset => {
      blockers.add(offset);
      exclusions.push({
        first: position(fromRight ? start + size - 1 : start),
        last: position(fromRight ? start : start + size - 1),
        obstacle: position(offset),
      });
    };
    let start = cursor;
    for (; start + size <= length; start += 1) {
      const cross = line.indexOf(2, start);
      if (cross >= start && cross < start + size) {
        blocked(cross);
        start = cross;
      } else if (line[start - 1] === 1) {
        blocked(start - 1);
      } else if (line[start + size] === 1) {
        blocked(start + size);
      } else break;
    }
    if (start + size > length) return null;
    const actual = fromRight ? length - start - size : start;
    records.push({
      length: size, minStart: actual, maxStart: actual,
      blockers: [...blockers].map(position), exclusions,
    });
    cursor = start + size + 1;
  }
  return fromRight ? records.reverse() : records;
}

function blockAnchors(clue, marks, runs) {
  const anchors = [];
  for (let first = 0; first < marks.length; first += 1) {
    if (marks[first] !== 1) continue;
    let end = first + 1;
    while (marks[end] === 1) end += 1;
    const owners = runs.flatMap((run, ordinal) =>
      run.length >= end - first && run.minStart <= first && run.maxStart + run.length >= end ? [ordinal] : []);
    if (owners.length === 1) {
      anchors.push({ first, end, ordinal: owners[0], lengthOnly: clue.filter(size => size >= end - first).length === 1 });
    }
    first = end - 1;
  }
  return anchors;
}

function tighten(runs, anchors) {
  const bounds = runs.map(run => ({ ...run }));
  for (const { first, end, ordinal } of anchors) {
    const run = bounds[ordinal];
    run.minStart = Math.max(run.minStart, end - run.length);
    run.maxStart = Math.min(run.maxStart, first);
  }
  for (let i = 1; i < bounds.length; i += 1) {
    const previous = bounds[i - 1];
    bounds[i].minStart = Math.max(bounds[i].minStart, previous.minStart + previous.length + 1);
  }
  for (let i = bounds.length - 2; i >= 0; i -= 1) {
    const next = bounds[i + 1];
    bounds[i].maxStart = Math.min(bounds[i].maxStart, next.maxStart - bounds[i].length - 1);
  }
  return bounds;
}

// Work left to right through the numbered runs. Cache whether the rest
// fit after each candidate start, then visit just the feasible boundaries.
// A numbered run's extreme starts are enough for the overlap and bounds rules.
function runBounds(clue, length, fills, crosses) {
  const width = length + 2;
  const visited = new Uint8Array(clue.length * width);
  const memo = new Int8Array((clue.length + 1) * width);
  const runs = clue.map(size => ({ length: size, minStart: length, maxStart: -1 }));

  function eachStart(run, from, visit) {
    const size = clue[run];
    for (let start = from; start + size <= length; start += 1) {
      if (fills & interval(from, start)) break;
      const end = start + size;
      if (crosses & interval(start, end)) continue;
      if (run < clue.length - 1 && (end === length || fills & (1 << end))) continue;
      if (visit(start, run === clue.length - 1 ? end : end + 1)) return true;
    }
    return false;
  }

  function fits(run, from) {
    const key = run * width + from;
    if (memo[key]) return memo[key] > 0;
    const ok = run === clue.length ?
      !(fills & interval(from, length)) :
      eachStart(run, from, (_, end) => fits(run + 1, end));
    memo[key] = ok ? 1 : -1;
    return ok;
  }

  function collect(run, from) {
    if (run === clue.length) return;
    const key = run * width + from;
    if (visited[key]) return;
    visited[key] = 1;
    eachStart(run, from, (start, end) => {
      if (!fits(run + 1, end)) return false;
      runs[run].minStart = Math.min(runs[run].minStart, start);
      runs[run].maxStart = Math.max(runs[run].maxStart, start);
      collect(run + 1, end);
      return false;
    });
  }

  if (!fits(0, 0)) return null;
  collect(0, 0);
  return runs;
}

const offsets = (mask, length) => Array.from({ length }, (_, index) => index)
  .filter(index => mask & (1 << index));

export function humanLineMoves(clue, marks, { includeRunEdges = false } = {}) {
  const length = marks.length;
  const full = (1 << length) - 1;
  const numbered = clue.filter(Boolean);
  const total = numbered.reduce((sum, size) => sum + size, 0);
  let fills = 0;
  let crosses = 0;
  marks.forEach((mark, offset) => {
    if (mark === 1) fills |= 1 << offset;
    if (mark === 2) crosses |= 1 << offset;
  });
  const unknown = full & ~(fills | crosses);
  if (!unknown) return [];

  const moves = [];
  let runs = [];
  const emit = (technique, mask, mark, evidence = full, focusRun = null, details = {}) => {
    const targets = mask & unknown;
    if (targets) moves.push({ technique, targets, mark, evidence, focusRun, runs, ...details });
  };
  const fillCount = offsets(fills, length).length;
  if (fillCount === total) {
    emit(total ? "completed-line" : "empty-line", unknown, 2, fills || full);
    return moves;
  }
  runs = runBounds(numbered, length, fills, crosses);
  if (!runs) return [];

  const gaps = numbered.length - 1;
  if (total + gaps === length) {
    const packed = runs.reduce((mask, run) => mask | interval(run.minStart, run.minStart + run.length), 0);
    const details = { total, gaps, group: {} };
    emit("packed-line", packed, 1, full, null, details);
    emit("packed-line", full ^ packed, 2, full, null, details);
    return moves;
  }

  const longest = Math.max(...numbered);
  for (let first = 0; first < length; first += 1) {
    if (marks[first] !== 1) continue;
    let end = first + 1;
    while (marks[end] === 1) end += 1;
    if (end - first === longest) {
      const edges = (1 << end) | (first ? 1 << (first - 1) : 0);
      emit("seal-run", edges, 2, interval(first, end), null, { longest });
    }
    first = end - 1;
  }
  for (let offset = 1; offset < length - 1; offset += 1) {
    if (marks[offset] || marks[offset - 1] !== 1 || marks[offset + 1] !== 1) continue;
    let first = offset - 1;
    let last = offset + 1;
    while (first > 0 && marks[first - 1] === 1) first -= 1;
    while (last < length - 1 && marks[last + 1] === 1) last += 1;
    const merged = last - first + 1;
    if (merged > longest) {
      emit("separate-runs", 1 << offset, 2, interval(first, last + 1), null, { longest, merged });
    }
  }

  let start = 0;
  const shortest = Math.min(...numbered);
  for (let offset = 0; offset <= length; offset += 1) {
    if (offset !== length && !(crosses & (1 << offset))) continue;
    if (offset - start < shortest) {
      emit("short-gap", interval(start, offset), 2, interval(start, offset), null,
        { start, end: offset, shortest });
    }
    start = offset + 1;
  }

  const left = pack(numbered, marks);
  const right = pack(numbered, marks, true);
  const relaxed = left.map((record, ordinal) => ({
    length: record.length, minStart: record.minStart, maxStart: right[ordinal].maxStart,
  }));
  const anchors = blockAnchors(numbered, marks, relaxed);
  const simple = tighten(relaxed, anchors);
  const packing = { left, right, anchors, relaxed };

  for (const anchor of anchors) {
    const { first, end, ordinal } = anchor;
    if (!anchor.lengthOnly || end - first !== numbered[ordinal]) continue;
    for (const before of [true, false]) {
      const side = before ? numbered.slice(0, ordinal) : numbered.slice(ordinal + 1);
      const start = before ? 0 : end + 1;
      const stop = before ? first - 1 : length;
      const sideTotal = side.reduce((sum, size) => sum + size, 0);
      const gaps = side.length - 1;
      if (!side.length || sideTotal + gaps !== stop - start) continue;
      let cursor = start;
      const packedRuns = side.map(size => {
        const range = { length: size, minStart: cursor, maxStart: cursor };
        cursor += size + 1;
        return range;
      });
      const packed = packedRuns.reduce((mask, run) => mask | interval(run.minStart, run.minStart + run.length), 0);
      const context = interval(first, end) | interval(start, stop);
      const details = { total: sideTotal, gaps, anchor, packedRuns, before, start, stop, group: {} };
      emit("packed-line", packed, 1, context, ordinal, details);
      emit("packed-line", interval(start, stop) ^ packed, 2, context, ordinal, details);
    }
  }

  const envelopes = runs.map(run => interval(run.minStart, run.maxStart + run.length));
  const simpleEnvelopes = simple.map(run => interval(run.minStart, run.maxStart + run.length));
  runs.forEach((run, ordinal) => {
    const finish = run.minStart + run.length;
    const envelope = envelopes[ordinal];
    const otherRuns = envelopes.reduce((mask, other, index) => index === ordinal ? mask : mask | other, 0);
    const anchored = fills & envelope & ~otherRuns;
    if (run.maxStart < finish) {
      const overlap = interval(run.maxStart, finish);
      const easier = simple[ordinal];
      const simpleFinish = easier.minStart + easier.length;
      const simpleOverlap = easier.maxStart < simpleFinish ? interval(easier.maxStart, simpleFinish) : 0;
      const easyAnchored = anchors.some(anchor => anchor.ordinal === ordinal);
      const easyTechnique = easyAnchored ? "extend-run" : "run-overlap";
      const difficultTechnique = anchored ? "extend-run" : "run-overlap";
      const easy = { runs: simple, packing, group: {} };
      const difficult = { constrained: true, packing, group: {} };
      emit(easyTechnique, simpleOverlap, 1, simpleOverlap | anchored, ordinal, easy);
      const extra = overlap & ~simpleOverlap;
      const fixedByConstraints = includeRunEdges && run.minStart === run.maxStart && Boolean(extra & unknown);
      emit(difficultTechnique, fixedByConstraints ? overlap : extra, 1, overlap | anchored, ordinal, difficult);
      if (includeRunEdges && (overlap & unknown)) {
        if (easier.minStart === easier.maxStart) {
          const edges = (1 << simpleFinish) | (easier.minStart ? 1 << (easier.minStart - 1) : 0);
          emit(easyTechnique, edges, 2, simpleOverlap | anchored, ordinal, easy);
        } else if (fixedByConstraints) {
          const edges = (1 << finish) | (run.minStart ? 1 << (run.minStart - 1) : 0);
          emit(difficultTechnique, edges, 2, overlap | anchored, ordinal, difficult);
        }
      }
    }
    if (run.minStart === run.maxStart && (fills & envelope) === envelope) {
      const edges = (1 << finish) | (run.minStart ? 1 << (run.minStart - 1) : 0);
      const simpleSeal = simple[ordinal].minStart === simple[ordinal].maxStart;
      emit("seal-run", edges, 2, envelope, ordinal, { constrained: !simpleSeal, packing });
    }
    const next = runs[ordinal + 1];
    if (next && run.minStart + run.length + 1 === next.maxStart) {
      emit("separate-runs", 1 << finish, 2, envelopes[ordinal] | envelopes[ordinal + 1], ordinal,
        { constrained: simple[ordinal].minStart + run.length + 1 !== simple[ordinal + 1].maxStart, packing });
    }
  });
  const covered = envelopes.reduce((mask, envelope) => mask | envelope, 0);
  const simpleCovered = simpleEnvelopes.reduce((mask, envelope) => mask | envelope, 0);
  emit("run-fitting", full ^ simpleCovered, 2, simpleCovered, null, { runs: simple, packing });
  emit("run-fitting", simpleCovered & ~covered, 2, covered, null, { constrained: true, packing });
  return moves;
}
