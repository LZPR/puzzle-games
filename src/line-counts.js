// Runs refer to the player's filled cells, not to the puzzle's solution.
export function filledRuns(board, size, axis, line) {
  const indexAt = offset => axis === "row" ? line * size + offset : offset * size + line;
  const runs = [];
  for (let offset = 0; offset < size;) {
    if (board[indexAt(offset)] !== 1) {
      offset++;
      continue;
    }
    const start = offset;
    while (offset < size && board[indexAt(offset)] === 1) offset++;
    runs.push({ first: indexAt(start), last: indexAt(offset - 1), length: offset - start });
  }
  return runs;
}

export function besideLine(rect, badge, axis, viewport) {
  const gap = 5;
  const margin = 4;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  let x, y;
  if (axis === "row") {
    x = (rect.left + rect.right - badge.width) / 2;
    y = rect.top - badge.height - gap;
    if (y < viewport.top + margin) y = rect.bottom + gap;
  } else {
    x = rect.right + gap;
    if (x + badge.width > viewport.right - margin) x = rect.left - badge.width - gap;
    y = (rect.top + rect.bottom - badge.height) / 2;
  }
  return {
    x: clamp(x, viewport.left + margin, viewport.right - badge.width - margin),
    y: clamp(y, viewport.top + margin, viewport.bottom - badge.height - margin),
  };
}
