import { GridGame, MARK_NAMES, MARKS } from "./grid-game.js";
import { cluesFor, matches, PUZZLES } from "./puzzles.js";
import { findHint, ratePuzzle } from "./hints.js";
import { besideLine, filledRuns } from "./line-counts.js";

const SAVE_KEY = "nonogram-progress-v1";
const DEFAULT_SIZE = 10;
const DEFAULT_DIFFICULTY = "easy";
const SIZES = [5, 10, 15];
const DIFFICULTIES = ["easy", "medium", "hard"];

function readProgress() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

function validBoard(board, size) {
  return Array.isArray(board) && board.length === size ** 2 &&
    board.every(mark => mark === 0 || mark === 1 || mark === 2);
}

function validPuzzle(puzzle) {
  return puzzle && typeof puzzle.id === "string" && puzzle.id.length > 0 &&
    SIZES.includes(puzzle.size) && DIFFICULTIES.includes(puzzle.difficulty) &&
    validBoard(puzzle.solution, puzzle.size) && puzzle.solution.every(mark => mark !== 2) &&
    puzzle.solution.includes(1) && puzzle.solution.includes(0);
}

class NonogramGame extends GridGame {
  pointerOptions = { mouseHold: true, floatingCount: true };

  connectedCallback() {
    if (!this.initialized) {
      this.initialized = true;
      const saved = readProgress();
      this.tool = Object.hasOwn(MARKS, saved?.tool) ? saved.tool : "fill";
      const legacyIndex = PUZZLES.findIndex(puzzle => puzzle.id === saved?.puzzle);
      if (saved?.puzzle === saved?.definition?.id && validPuzzle(saved?.definition)) {
        const index = Number.isSafeInteger(saved.index) && saved.index >= 0 ? saved.index : 0;
        this.load(saved.definition, index, saved);
      } else if (legacyIndex >= 0) {
        this.load({ ...PUZZLES[legacyIndex], difficulty: DEFAULT_DIFFICULTY }, legacyIndex, saved);
      }
      this.listenForGridInput();
    }
    this.tick = setInterval(() => {
      if (this.startedAt) this.publish();
    }, 1000);
    queueMicrotask(() => {
      if (!this.isConnected) return;
      if (!this.puzzle && !this.request) this.newPuzzle(DEFAULT_SIZE, DEFAULT_DIFFICULTY);
      else this.publish();
    });
  }

  disconnectedCallback() {
    this.hideClueSum();
    clearInterval(this.tick);
    if (this.request) this.message = "";
    this.stopGeneration(true);
    this.finishStroke();
    if (this.puzzle) this.publish();
  }

  load(puzzle, puzzleIndex, saved) {
    this.dismissHint(true);
    this.puzzleIndex = puzzleIndex;
    // Regrade saved boards from their original clues, including pre-rating saves.
    if (saved) {
      const { difficulty, score } = ratePuzzle(cluesFor(puzzle));
      this.puzzle = { ...puzzle, difficulty, score };
    } else {
      this.puzzle = puzzle;
    }
    const { size, id } = this.puzzle;
    const resume = saved?.puzzle === id ? saved : null;
    this.board = validBoard(resume?.board, size) ? resume.board : Array(size ** 2).fill(0);
    this.past = Array.isArray(resume?.past) ? resume.past.filter(board => validBoard(board, size)) : [];
    this.future = Array.isArray(resume?.future) ? resume.future.filter(board => validBoard(board, size)) : [];
    this.moves = Number.isSafeInteger(resume?.moves) && resume.moves >= 0 ? resume.moves : 0;
    this.elapsed = Number.isSafeInteger(resume?.elapsed) && resume.elapsed >= 0 ? resume.elapsed : 0;
    this.won = matches(this.board, this.puzzle.solution);
    this.startedAt = this.moves && !this.won ? Date.now() : null;
    this.mistakes = new Set();
    this.message = this.won ? "恭喜过关！" : "";
    this.draw();
  }

  newPuzzle(size, difficulty) {
    if (!this.isConnected || !SIZES.includes(size) || !DIFFICULTIES.includes(difficulty)) return;
    this.finishStroke();
    this.dismissHint(true);
    this.stopGeneration();

    const request = { size, difficulty };
    this.request = request;
    this.message = "正在生成谜题…";
    this.setAttribute("aria-busy", "true");
    if (!this.puzzle) {
      this.innerHTML = '<p class="ng-placeholder">正在生成谜题…</p>';
    }
    this.publish();
    if (this.request !== request) return;

    const fail = () => {
      if (this.request !== request) return;
      this.stopGeneration(true);
      this.message = "谜题生成失败，请重试。";
      if (!this.puzzle) this.querySelector(".ng-placeholder").textContent = this.message;
      this.publish();
    };
    try {
      this.worker ??= new Worker(new URL("./generation-worker.js", import.meta.url), { type: "module" });
      this.worker.onerror = fail;
      this.worker.onmessageerror = fail;
      this.worker.onmessage = ({ data }) => {
        if (this.request !== request) return;
        const puzzle = data?.puzzle;
        if (!validPuzzle(puzzle) || puzzle.size !== size || puzzle.difficulty !== difficulty) {
          fail();
          return;
        }
        this.request = null;
        this.removeAttribute("aria-busy");
        this.load(puzzle, this.puzzle ? this.puzzleIndex + 1 : 0);
        this.publish();
      };
      this.worker.postMessage({ size, difficulty, previousId: this.puzzle?.id });
    } catch {
      fail();
    }
  }

  stopGeneration(discardWorker = false) {
    if (this.request || discardWorker) {
      this.worker?.terminate();
      this.worker = null;
    }
    this.request = null;
    this.removeAttribute("aria-busy");
  }

  draw() {
    this.hideClueSum();
    const { rows, columns } = cluesFor(this.puzzle);
    this.clueGroups = { rows, columns };
    const { size } = this.puzzle;
    const header = Math.max(3, ...rows.map(clue => clue.length), ...columns.map(clue => clue.length));
    this.style.setProperty("--size", size);
    this.style.setProperty("--board-track", `${size}fr`);
    this.style.setProperty("--ng-header", `${header}fr`);
    this.style.setProperty("--ng-slot-count", size + header);
    const clues = (groups, axis) => groups.map((group, index) => `
      <div class="ng-clue ng-clue--${axis}" role="button" tabindex="0" data-axis="${axis}" data-line="${index}" data-sum="${group.reduce((sum, n) => sum + n, 0)}" aria-label="第 ${index + 1} ${axis === "row" ? "行" : "列"}提示：${group.join("、")}，总和 ${group.reduce((sum, n) => sum + n, 0)}">
        ${group.map(n => `<span>${n}</span>`).join("")}
      </div>`).join("");
    this.innerHTML = `
      <div class="ng-corner">
        <span class="ng-motif" aria-hidden="true">${"010111010".split("").map(pixel => `<i class="ng-pixel ng-pixel--${pixel}"></i>`).join("")}</span>
        <span class="ng-stroke-count" aria-hidden="true" hidden></span>
      </div>
      <div class="ng-columns">${clues(columns, "column")}</div>
      <div class="ng-rows">${clues(rows, "row")}</div>
      <div class="ng-cells" role="grid" aria-label="${size} × ${size} 数织棋盘">
        ${rows.map((_, row) => `<div class="ng-cell-row" role="row">${columns.map((_, column) => {
          const index = row * size + column;
          return `<div class="ng-cell" role="gridcell" tabindex="${index ? -1 : 0}" data-cell="${index}"></div>`;
        }).join("")}</div>`).join("")}
      </div>`;
    this.bindGrid();
    this.bindClueSums();
    this.paint(false);
  }

  bindClueSums() {
    for (const clue of this.querySelectorAll(".ng-clue")) {
      clue.addEventListener("pointerenter", event => {
        if (event.pointerType !== "touch" && !event.buttons) this.showClueSum(clue);
      });
      clue.addEventListener("pointerleave", () => {
        if (!this.clueSumTimer) this.hideClueSum();
      });
      clue.addEventListener("focus", () => this.showClueSum(clue));
      clue.addEventListener("blur", () => this.hideClueSum());
      clue.addEventListener("click", () => this.showClueSum(clue, true));
      clue.addEventListener("keydown", event => {
        if (event.key === "Escape") this.hideClueSum();
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this.showClueSum(clue, true);
        }
      });
    }
    this.grid.addEventListener("pointerdown", () => this.hideClueSum());
  }

  showClueSum(clue, temporary = false) {
    this.hideClueSum();
    if (this.stroke) return;
    this.activeSumClue = clue;
    clue.setAttribute("data-show-sum", "");
    const { axis, line, sum } = clue.dataset;
    const doc = this.ownerDocument;
    this.lineCounts = doc.createElement("div");
    this.lineCounts.className = "ng-line-counts";
    this.lineCounts.setAttribute("role", "status");
    this.lineCounts.setAttribute("aria-label", `第 ${Number(line) + 1} ${axis === "row" ? "行" : "列"}`);
    doc.body.append(this.lineCounts);
    const addBadge = (text, first, last = first, isSum = false) => {
      const badge = doc.createElement("span");
      badge.className = `ng-stroke-count ng-floating-stroke-count${isSum ? " ng-clue-sum" : " ng-run-count"}`;
      badge.textContent = text;
      this.lineCounts.append(badge);
      return { badge, first, last, isSum };
    };
    this.lineBadges = [addBadge(`合计 ${sum}`, clue, clue, true)];
    for (const run of filledRuns(this.board, this.puzzle.size, axis, Number(line))) {
      const entry = addBadge(`${run.length}`, this.cells[run.first], this.cells[run.last]);
      entry.badge.setAttribute("aria-label", `连续填色 ${run.length} 格`);
      this.lineBadges.push(entry);
    }
    this.positionLineCounts();
    this.lineCountEvents = new AbortController();
    const options = { signal: this.lineCountEvents.signal, capture: true };
    doc.defaultView.addEventListener("scroll", this.positionLineCounts, options);
    doc.defaultView.addEventListener("resize", this.positionLineCounts, options);
    doc.defaultView.visualViewport?.addEventListener("resize", this.positionLineCounts, options);
    doc.defaultView.visualViewport?.addEventListener("scroll", this.positionLineCounts, options);
    doc.addEventListener("pointerdown", event => {
      if (!clue.contains(event.target)) this.hideClueSum();
    }, options);
    if (temporary) this.clueSumTimer = setTimeout(() => this.hideClueSum(), 3000);
  }

  positionLineCounts = () => {
    if (!this.activeSumClue) return;
    const { defaultView, documentElement } = this.ownerDocument;
    const view = defaultView.visualViewport;
    const left = view?.offsetLeft ?? 0;
    const top = view?.offsetTop ?? 0;
    const viewport = { left, top,
      right: left + (view?.width ?? documentElement.clientWidth),
      bottom: top + (view?.height ?? documentElement.clientHeight) };
    const { axis } = this.activeSumClue.dataset;
    for (const { badge, first, last, isSum } of this.lineBadges) {
      const start = first.getBoundingClientRect();
      const end = last.getBoundingClientRect();
      const rect = { left: start.left, top: start.top, right: end.right, bottom: end.bottom };
      // Keep the total near the clue numbers at the board-facing end of the header.
      if (isSum && axis === "row") rect.left = Math.max(rect.left, rect.right - 60);
      if (isSum && axis === "column") rect.top = Math.max(rect.top, rect.bottom - 30);
      const { x, y } = besideLine(rect, badge.getBoundingClientRect(), axis, viewport);
      badge.style.left = `${x}px`;
      badge.style.top = `${y}px`;
    }
  };

  hideClueSum() {
    clearTimeout(this.clueSumTimer);
    this.clueSumTimer = null;
    this.activeSumClue?.removeAttribute("data-show-sum");
    this.activeSumClue = null;
    this.lineCountEvents?.abort();
    this.lineCounts?.remove();
    this.lineCounts = null;
    this.lineBadges = [];
  }

  paintClues(animate) {
    const actual = cluesFor({
      size: this.puzzle.size,
      solution: this.board.map(mark => Number(mark === MARKS.fill)),
    });
    for (const [axis, name] of [["rows", "行"], ["columns", "列"]]) {
      this.querySelectorAll(`.ng-${axis} .ng-clue`).forEach((clue, index) => {
        const expected = this.clueGroups[axis][index];
        const runs = actual[axis][index];
        const matched = expected.length === runs.length && expected.every((run, i) => run === runs[i]);
        if (clue.hasAttribute("data-matched") === matched) return;
        clue.toggleAttribute("data-matched", matched);
        clue.toggleAttribute("data-animate-match", matched && animate);
        const label = `第 ${index + 1} ${name}提示：${expected.join("、")}，总和 ${expected.reduce((sum, n) => sum + n, 0)}`;
        clue.setAttribute("aria-label", matched ? `${label}，已匹配` : label);
      });
    }
  }

  paint(animateClues = true) {
    this.hideClueSum();
    const { size } = this.puzzle;
    const marks = this.displayedBoard();
    this.cells.forEach((cell, index) => {
      const row = Math.floor(index / size);
      const column = index % size;
      cell.dataset.mark = marks[index];
      cell.classList.toggle("ng-error", this.mistakes.has(index));
      cell.setAttribute("aria-label", `第 ${row + 1} 行，第 ${column + 1} 列，${MARK_NAMES[marks[index]]}`);
    });
    if (!this.stroke) this.paintClues(animateClues);
    this.toggleAttribute("data-won", this.won);
  }

  requestHint() {
    if (!this.puzzle || this.request || this.stroke) return null;
    this.activeHint = findHint(this.clueGroups, this.board);
    return this.activeHint;
  }

  hintChanges() {
    const hint = this.activeHint;
    if (hint?.status !== "step") return [];
    const changes = hint.changes ?? [{ index: hint.index, mark: hint.mark }];
    const valid = changes.every(({ index, mark }) => Number.isInteger(index) &&
      this.board[index] === MARKS.erase && (mark === MARKS.fill || mark === MARKS.cross));
    return valid && new Set(changes.map(({ index }) => index)).size === changes.length ? changes : [];
  }

  highlightHint(step, final) {
    this.clearPreview();
    for (const element of this.querySelectorAll("[data-hint]")) element.removeAttribute("data-hint");
    this.querySelector("[data-hint-run]")?.removeAttribute("data-hint-run");
    const hint = this.activeHint;
    if (!hint) return;
    const reason = hint.reasonSteps?.[step];
    const focus = reason?.diagram?.focusRun === undefined ? hint.diagram?.focusRun : reason.diagram.focusRun;
    if (hint.axis !== null && hint.lineIndex !== null) {
      const clue = this.querySelectorAll(`.ng-clue--${hint.axis}`)[hint.lineIndex];
      clue?.setAttribute("data-hint", "clue");
      if (Number.isInteger(focus)) clue?.children[focus]?.setAttribute("data-hint-run", "");
    }
    if ((step > 0 || hint.status !== "step") && (!final || hint.status !== "step")) {
      const highlights = reason?.highlights ?? hint.highlights;
      for (const index of highlights) this.cells[index]?.setAttribute("data-hint", "range");
    }
    if (reason?.diagram && hint.diagram && !final) {
      const { view, blockedOffsets = [], runs = hint.diagram?.runs, focusRun = hint.diagram?.focusRun } = reason.diagram;
      const cells = hint.diagram.cells;
      const run = runs?.[focusRun];
      if (run && ["left", "right", "fixed"].includes(view)) {
        const start = view === "right" ? run.maxStart : run.minStart;
        this.cells[cells[start]]?.setAttribute("data-hint", "start");
      }
      for (const offset of blockedOffsets) this.cells[cells[offset]]?.setAttribute("data-hint", "blocker");
    }
    if (final) {
      for (const { index } of this.hintChanges()) this.cells[index]?.setAttribute("data-hint", "target");
    }
  }

  clearPreview() {
    for (const overlay of this.querySelectorAll(".ng-preview")) {
      if (overlay.dataset.kind.startsWith("target-")) overlay.parentElement.removeAttribute("aria-description");
      overlay.remove();
    }
  }

  addPreview(index, kind, label = "") {
    const cell = this.cells[index];
    if (!cell) return;
    const overlay = document.createElement("span");
    overlay.className = "ng-preview";
    overlay.dataset.kind = kind;
    overlay.setAttribute("aria-hidden", "true");
    if (this.board[index] === MARKS.erase) overlay.textContent = label;
    cell.append(overlay);
  }

  previewHint(diagram, candidate, final) {
    this.clearPreview();
    if (final) {
      for (const { index, mark } of this.hintChanges()) {
        const fill = mark === MARKS.fill;
        this.addPreview(index, fill ? "target-fill" : "target-cross", fill ? "■" : "×");
        this.cells[index]?.setAttribute("aria-description", fill ? "提示建议填充" : "提示建议标叉");
      }
      return;
    }
    const base = this.activeHint?.diagram;
    if (!base || !diagram) return;
    const { cells, focusRun, view, runIndices, blockedOffsets = [], annotations = [] } = { ...base, ...diagram };
    const runs = candidate?.runs ?? diagram.runs ?? base.runs;
    const show = (offset, kind, label) => this.addPreview(cells[offset], kind, label);
    if (view === "marks" || view === "hypothesis") {
      for (const { kind, from, to } of annotations) {
        if (kind === "bound" || (kind === "gap" && (view === "marks" || runIndices?.length === 1))) {
          for (let i = from; i <= to; i++) show(i, kind, kind === "gap" ? "–" : "");
        }
      }
      if (view === "marks") return;
    }
    if (candidate) {
      this.querySelector('[data-hint="start"]')?.removeAttribute("data-hint");
      const start = this.cells[cells[candidate.start]];
      if (!start.hasAttribute("data-hint")) start.dataset.hint = "start";
    }
    if (view === "exclude") {
      // Multiple rejected starts are alternatives, never one combined placement.
      for (const start of diagram.starts) show(start, "bound");
      if (diagram.starts.length === 1) {
        for (let j = 0; j < runs[focusRun].length; j++) show(diagram.starts[0] + j, "focus");
      }
      return;
    }
    if (!candidate && !["left", "right", "fixed", "hypothesis"].includes(view)) return;
    const bound = !candidate && view === "right" ? "maxStart" : "minStart";
    const visible = candidate ? runs.map((_, i) => i) : runIndices ?? runs.flatMap((_, i) =>
      focusRun == null || i === focusRun || (view === "left" && i < focusRun) ||
        (view === "right" && i > focusRun) ? [i] : []);
    for (const i of visible) {
      const run = runs[i];
      const start = run[bound];
      for (let j = 0; j < run.length; j++) {
        show(start + j, focusRun == null || i === focusRun ? "focus" : "neighbor",
          j === Math.floor((run.length - 1) / 2) ? String(run.length) : "");
      }
      if (visible.includes(i + 1)) {
        show(bound === "maxStart" ? runs[i + 1][bound] - 1 : start + run.length, "gap", "–");
      }
    }
    for (const offset of blockedOffsets) this.cells[cells[offset]]?.setAttribute("data-hint", "blocker");
  }

  dismissHint(notify = false) {
    if (!this.activeHint) return;
    this.activeHint = null;
    this.highlightHint(0, false);
    if (notify) this.dispatchEvent(new CustomEvent("hint-dismissed", { bubbles: true }));
  }

  applyHint() {
    if (this.request || this.stroke || this.won) return;
    const changes = this.hintChanges();
    if (!changes.length) return;
    const before = this.board;
    const board = [...before];
    for (const { index, mark } of changes) board[index] = mark;
    this.board = board;
    this.mistakes.clear();
    this.message = "";
    this.commit(before);
    this.focusCell(changes[0].index);
  }

  finishMove() {
    this.dismissHint(true);
    this.won = matches(this.board, this.puzzle.solution);
    if (this.won) {
      this.elapsed = this.seconds();
      this.startedAt = null;
      this.message = "恭喜过关！";
    } else {
      this.startedAt ??= Date.now();
    }
    this.paint();
    this.publish();
  }

  command(action) {
    if (!this.puzzle || this.request) return;
    this.finishStroke();
    if (Object.hasOwn(MARKS, action)) {
      this.tool = action;
    } else if (action === "undo" || action === "redo") {
      const source = action === "undo" ? this.past : this.future;
      const target = action === "undo" ? this.future : this.past;
      if (!source.length) return;
      target.push(this.board);
      this.board = source.pop();
      this.mistakes.clear();
      this.message = "";
      this.finishMove();
      return;
    } else if (action === "reset") {
      this.load(this.puzzle, this.puzzleIndex);
      this.message = "棋盘已重置。";
    } else if (action === "next") {
      this.newPuzzle(this.puzzle.size, this.puzzle.difficulty);
      return;
    } else if (action === "check") {
      this.mistakes = new Set(this.board.flatMap((mark, index) => {
        const expected = this.puzzle.solution[index];
        return (mark === 1 && !expected) || (mark === 2 && expected) ? [index] : [];
      }));
      this.message = this.won ? "恭喜过关！" : this.mistakes.size ?
        `有 ${this.mistakes.size} 格需要调整。` : "目前标记正确，继续解谜吧！";
      this.paint();
    }
    this.publish();
  }

  publish() {
    const elapsed = this.seconds();
    const detail = {
      size: this.request?.size ?? this.puzzle?.size ?? DEFAULT_SIZE,
      difficulty: this.request?.difficulty ?? this.puzzle?.difficulty ?? DEFAULT_DIFFICULTY,
      score: this.request ? null : this.puzzle?.score ?? null,
      generating: Boolean(this.request),
      elapsed,
      moves: this.moves ?? 0,
      tool: this.tool,
      canUndo: Boolean(this.past?.length),
      canRedo: Boolean(this.future?.length),
      won: Boolean(this.won),
      filled: this.board?.filter(mark => mark === 1).length ?? 0,
      total: this.puzzle?.solution.filter(Boolean).length ?? 0,
      puzzleIndex: this.puzzleIndex ?? 0,
      message: this.message,
    };
    if (this.puzzle && !this.stroke) {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({
          puzzle: this.puzzle.id, board: this.board, past: this.past, future: this.future,
          definition: this.puzzle, index: this.puzzleIndex, moves: this.moves, elapsed, tool: this.tool,
        }));
      } catch {
        // Keep playing if persistent storage is unavailable.
      }
    }
    this.dispatchEvent(new CustomEvent("game-state", { bubbles: true, detail }));
  }
}

customElements.define("nonogram-game", NonogramGame);
