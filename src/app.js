import './nonogram.js';
import './lits.js';
import { techniques } from './nonogram-techniques.js';
import { TECHNIQUES } from './human.js';
import { MARKS } from './grid-game.js';

const games = new Map([
  ['nonogram', {
    title: '数织',
    english: 'NONOGRAM',
    element: 'nonogram-game',
    sizes: [5, 10, 15],
    difficulties: { easy: '简单', medium: '中等', hard: '困难' },
    defaultSize: 10,
    description: '用行列提示找出藏在棋盘里的像素图案。',
    sprite: [
      '..X....X..',
      '...X..X...',
      '..XXXXXX..',
      '.XX.XX.XX.',
      'XXXXXXXXXX',
      'X.XXXXXX.X',
      'X.X....X.X',
      '...XX.XX..',
    ],
    help: [
      '每组数字代表同行或同列中一段连续方块的长度。数字按从左到右、从上到下排列。',
      '两段方块之间至少空一格。用「填充」涂色方格，用「标叉」标记空格。',
      '拖动会锁定在同一行或列。指针旁显示描边范围内的格数，包括两端和已有标记的格子。往回拖可以缩短线段。',
      '鼠标可用左键长按或右键标叉。左键长按后拖动可连续标叉。',
      '松手后，连续填充段与整行或整列的提示吻合时，提示数字会跳动并变绿。只对照填充段长度和顺序，空白与叉号都用来隔开填充段。',
      '卡住时可打开棋盘旁的「提示」，逐步查看推理并选择是否把最后一步应用到棋盘。',
    ],
  }],
  ['lits', {
    title: '四格拼图',
    english: 'LITS',
    lobbyTitle: 'LITS 四格拼图',
    element: 'lits-game',
    sizes: [6, 8],
    difficulties: { normal: '普通', hard: '困难' },
    defaultSize: 6,
    description: '在每个区域拼出四格形状，把所有填色格连在一起。',
    sprite: [
      '.LL.....',
      '.L..YYY.',
      '.L...Y..',
      '........',
      '.MMMM...',
      '.....XX.',
      '....XX..',
    ],
    help: [
      '每个粗线围成的区域恰好填四格，四格须共边相连，组成 L、I、T、S 之一。可以旋转或翻转。',
      '所有填色格必须共边连成一片，且任何 2 × 2 方块都不能填满。',
      '不同区域中，同一种形状的填色格不能共边。旋转或翻转后仍算同一种形状。',
      '点击或拖动绘制，右键标叉。用 Tab 进入棋盘，按方向键移动、空格使用当前工具。',
      '拖动沿起始方向锁定为横线或竖线。棋盘上方显示从起点到当前端点的格数，两端都计入。往回拖可以缩短线段。',
    ],
    shapes: [
      ['L', ['X.', 'X.', 'XX']],
      ['I', ['XXXX']],
      ['T', ['XXX', '.X.']],
      ['S', ['.XX', 'XX.']],
    ],
    shapeHelp: '区域内的填色格拼成四格形状时，会显示对应颜色。其余填色格显示为灰色。',
  }],
]);

const icons = {
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3z"/><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  moves: '<path d="M4 16l5-5 4 3 7-8m-5 0h5v5"/>',
  gamepad: '<path d="M7 7h10c3 0 4 2 5 7l.2 2a2.5 2.5 0 0 1-4 2L15 15H9l-3.2 3a2.5 2.5 0 0 1-4-2l.2-2c1-5 2-7 5-7zM6 11h4m-2-2v4m8-1h.01m3-2h.01"/>',
  fill: '<rect x="5" y="5" width="14" height="14" fill="currentColor"/>',
  cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  erase: '<path d="m4 14 9-9a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-7 7H9l-5-3a1 1 0 0 1 0-2zm5-5 7 7m-3 3h8"/>',
  undo: '<path d="m9 6-5 5 5 5m-5-5h11a5 5 0 0 1 0 10"/>',
  redo: '<path d="m15 6 5 5-5 5m5-5H9a5 5 0 0 0 0 10"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  next: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
};

const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

function sprite(pixels, className) {
  return `<span class="${className}" aria-hidden="true" style="--pixels:${pixels[0].length}">${pixels.flatMap(row => [...row].map(pixel => `<i data-pixel="${pixel}"></i>`)).join('')}</span>`;
}

const logo = sprite(['.LL.', 'LLLL', '.LMY', 'MMYY'], 'brand-pixels');

const button = (command, label, style = '') =>
  `<button type="button" class="button ${style}" data-command="${command}">${icon(command, 18)}<span>${label}</span></button>`;

const toolButton = (command, label, style = '') =>
  `<button type="button" class="button tool-button ${style}" data-command="${command}" aria-pressed="${command === 'fill'}">${icon(command, 22)}<span>${label}</span></button>`;

const diagramNames = { '#': '关注的连续段', n: '相邻段', g: '段间必须留空', x: '已标叉', '.': '待定', p: '试摆范围' };
const diagramAttributes = { '#': ' data-filled', n: ' data-adjacent', g: ' data-gap', x: ' data-crossed', p: ' data-candidate' };

function diagramStrip(marks, { accents = [], blockers = [], starts = [], annotations = [], knownMarks = [], label = '', variant = '', numbered = false } = {}) {
  const names = { ...diagramNames, '#': variant === 'coverage' ? '可能覆盖' : variant === 'position' ? '关注的连续段' : '填色' };
  const strip = `<div class="hint-strip${variant ? ` hint-strip--${variant}` : ''}${numbered ? ' hint-strip--numbered' : ''}" role="img" aria-label="${label}${marks.map((mark, index) => `${numbered ? `第 ${index + 1} 格` : ''}${names[mark]}${knownMarks[index] === 2 ? '，已有叉号' : knownMarks[index] === 1 ? '，已有填色' : ''}${blockers.includes(index) ? '，限制起点' : ''}`).join('、')}">
    ${marks.map((mark, index) => {
      const run = knownMarks[index] !== 2 &&
        annotations.find(item => item.kind === 'run' && index === Math.floor((item.from + item.to) / 2));
      const bound = annotations.some(item => item.kind === 'bound' && index >= item.from && index <= item.to);
      return `<i${diagramAttributes[mark] ?? ''}${knownMarks[index] ? ` data-known="${knownMarks[index]}"` : ''}${accents.includes(index) ? ' data-forced' : ''}${blockers.includes(index) ? ' data-blocker' : ''}${starts.includes(index) ? ' data-start' : ''}${bound ? ' data-bound' : ''}>${run ? `<b aria-hidden="true">${run.to - run.from + 1}</b>` : ''}</i>`;
    }).join('')}
  </div>`;
  return numbered ? `<div class="hint-counted"><div class="hint-grid-numbers" aria-hidden="true">${marks.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>${strip}</div>` : strip;
}

function diagramRow(label, marks, options = {}) {
  return `<div class="hint-diagram-row"><span>${label}</span>${diagramStrip(marks, { label: `${label}，`, numbered: true, ...options })}</div>`;
}

function diagramNotes(annotations) {
  const bounds = annotations.filter(item => item.kind === 'bound');
  const blockers = [...new Set(annotations.filter(item => item.kind === 'blocked').map(item => item.label))];
  if (!bounds.length && !blockers.length) return '';
  return `<div class="hint-diagram-notes">${bounds.map(({ label, from, to }) =>
    `<span data-note="bound">${from === to ? `第 ${from + 1} 格` : `第 ${from + 1}–${to + 1} 格`} · ${label}</span>`).join('')}
    ${blockers.map(label => `<span data-note="blocked">红框 · ${label}</span>`).join('')}</div>`;
}

function extremeStrip(marks, runs, focusRun, bound, demonstrated = null) {
  const pixels = marks.map(mark => mark === 2 || mark === 'x' ? 'x' : '.');
  const starts = runs.map(run => run[bound]);
  runs.forEach((run, i) => {
    if (demonstrated && !demonstrated.includes(i)) return;
    const start = starts[i];
    const end = start + run.length;
    pixels.fill(i === focusRun ? '#' : 'n', start, end);
    if (i < runs.length - 1 && (!demonstrated || demonstrated.includes(i + 1))) {
      const gap = bound === 'maxStart' ? starts[i + 1] - 1 : end;
      if (pixels[gap] === '.') pixels[gap] = 'g';
    }
  });
  return pixels;
}

function overlapGuideMarkup() {
  const marks = [...'x......#.......'];
  const runs = [
    { length: 2, minStart: 1, maxStart: 2 },
    { length: 6, minStart: 4, maxStart: 5 },
    { length: 3, minStart: 11, maxStart: 12 },
  ];
  const overlap = [5, 6, 7, 8, 9];
  return `<div class="technique-walkthrough">
    <h4>15 格例题 · 线索 2、6、3</h4>
    <p>只跟踪中间的六格段。浅绿是相邻段，带短线的是必须预留的间隔。</p>
    ${diagramRow('当前格子', marks, { blockers: [0, 7] })}
    <p>从左数起。第 1 格已经标叉，先用第 2、3 格放两格段，再留第 4 格做间隔。六格段最早从第 5 格起，可以盖住第 8 格的已有填色，右边也还放得下三格段。</p>
    ${diagramRow('最早起点 · 第 5 格', extremeStrip(marks, runs, 1, 'minStart'), { variant: 'position', starts: [4] })}
    <p>从右往回数。末尾三格段放在第 13 至 15 格，第 12 格预留为空。六格段只能到第 11 格或更早，因此最晚从第 6 格起。左边也放得下两格段和间隔。</p>
    ${diagramRow('最晚起点 · 第 6 格', extremeStrip(marks, runs, 1, 'maxStart'), { variant: 'position', starts: [5] })}
    <p>两种极限都盖住第 6 至 10 格，这些格必定填色。第 8 格原先已填，橙框标出其余可以补上的格。</p>
    ${diagramRow('重叠后的填色', [...'x....#####.....'], { accents: overlap.filter(i => i !== 7) })}
  </div>`;
}

function techniqueGuideMarkup() {
  return `<section class="technique-guide" aria-labelledby="technique-guide-title">
    <h3 id="technique-guide-title">数织技巧图鉴</h3>
    <p>例图中的紫色格是填色，叉号是留空，橙框标出新推出来的格子。</p>
    ${Object.entries(techniques).map(([id, technique]) => {
      const before = [...technique.before];
      const after = [...technique.after];
      const accents = after.flatMap((mark, i) => mark !== before[i] ? [i] : []);
      return `<details data-technique="${id}">
        <summary>${TECHNIQUES[id].title}</summary>
        <p class="technique-clue">线索 ${technique.clue}</p>
        <div class="technique-example">
          <span>推理前</span>${diagramStrip(before, { label: '推理前，' })}
          <span>推理后</span>${diagramStrip(after, { accents, label: '推理后，' })}
        </div>
        <p>${technique.explanation}</p>
        ${id === 'run-overlap' ? overlapGuideMarkup() : ''}
      </details>`;
    }).join('')}
  </section>`;
}

class PuzzleArcade extends HTMLElement {
  connectedCallback() {
    this.addEventListener('click', this.handleClick);
    this.addEventListener('game-state', this.updateState);
    this.addEventListener('hint-dismissed', this.handleHintDismissed);
    this.addEventListener('keydown', this.handleHintKey);
    this.addEventListener('input', this.handleHintInput);
    this.addEventListener('pointerdown', this.startHintDrag);
    this.addEventListener('pointermove', this.moveHintDrag);
    this.addEventListener('lostpointercapture', this.stopHintDrag);
    window.addEventListener('hashchange', this.route);
    window.addEventListener('resize', this.resizeHintPanel);
    this.route();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.handleClick);
    this.removeEventListener('game-state', this.updateState);
    this.removeEventListener('hint-dismissed', this.handleHintDismissed);
    this.removeEventListener('keydown', this.handleHintKey);
    this.removeEventListener('input', this.handleHintInput);
    this.removeEventListener('pointerdown', this.startHintDrag);
    this.removeEventListener('pointermove', this.moveHintDrag);
    this.removeEventListener('lostpointercapture', this.stopHintDrag);
    window.removeEventListener('hashchange', this.route);
    window.removeEventListener('resize', this.resizeHintPanel);
  }

  route = () => {
    const route = location.hash.slice(1);
    this.render(games.has(route) || route === 'lobby' ? route : 'nonogram');
  };

  render(route) {
    const game = games.get(route);
    this.closeHint();
    this.activeGame = game;
    this.activeSettings = null;
    this.previousMoves = undefined;
    document.title = game ? `${game.title} · 方块街机` : '游戏大厅 · 方块街机';
    this.innerHTML = `
      <header class="site-header">
        <div class="header-content">
          <a class="brand" href="#lobby">${logo}<span><strong>方块街机</strong><small>PUZZLE ARCADE</small></span></a>
          <nav aria-label="主导航">
            <a class="button lobby-button" href="#lobby">${icon('grid', 15)}<span>游戏大厅</span></a>
            <button class="button sound-button" type="button" data-action="sound" aria-label="声音" aria-pressed="${Boolean(this.soundEnabled)}">${icon(this.soundEnabled ? 'sound' : 'mute', 19)}</button>
          </nav>
        </div>
      </header>
      ${game ? this.gameMarkup(game, route) : this.lobbyMarkup()}
      <footer class="site-footer"><span>方块街机</span><i aria-hidden="true"></i><span>PUZZLE ARCADE</span></footer>
    `;
    this.board = game ? this.querySelector(game.element) : null;
    this.querySelector('dialog')?.addEventListener('close', this.returnFromHelp);
  }

  gameMarkup(game, route) {
    const hasHints = route === 'nonogram';
    return `
      <main class="shell" data-game="${route}">
        <div class="game-intro">
          <div class="game-identity">
            <div class="sprite-frame">${sprite(game.sprite, 'game-pixels')}</div>
            <div><h1>${game.title}</h1><p>${game.english}</p></div>
          </div>
          <button class="button help-button" type="button" data-action="help">${icon('help', 17)}<span>游戏玩法</span></button>
        </div>
        <div class="game-layout">
          <section class="panel game-panel" aria-labelledby="board-title">
            <div class="game-panel-header">
              <div class="panel-title"><span class="panel-lights" aria-hidden="true"><i></i><i></i><i></i></span><div><h2 id="board-title">${game.title}棋盘</h2>${hasHints ? '<p class="board-rating" data-status="board-rating"></p>' : ''}</div></div>
              <div class="board-header-actions">
                <span class="puzzle-label" data-status="puzzle">自由挑战</span>
                ${hasHints ? `<button type="button" class="button yellow hint-button" data-action="hint" aria-expanded="false" aria-controls="hint-card" disabled>${icon('help', 16)}<span>提示</span></button>` : ''}
              </div>
            </div>
            <div class="board-body"><${game.element}></${game.element}></div>
            <p class="touch-hint"><strong>轻点填充 · 长按标叉</strong><span>直接拖动填充，长按后拖动标叉。起点已有相同标记时，改为擦除。</span></p>
            <div class="board-footer">
              <span><i class="legend-square" aria-hidden="true"></i>填充</span>
              <span><i class="legend-cross" aria-hidden="true">×</i>标叉</span>
              <span><i class="legend-empty" aria-hidden="true"></i>空白</span>
            </div>
          </section>
          ${hasHints ? `<section class="hint-card" id="hint-card" aria-labelledby="hint-title" hidden inert>
            <div class="hint-heading">
              <div><p class="hint-step-label"></p><h3 id="hint-title" tabindex="-1"></h3></div>
              <button type="button" class="button hint-close" data-action="hint-close" aria-label="关闭提示">${icon('cross', 16)}</button>
            </div>
            <div class="hint-content">
              <p class="hint-text" aria-live="polite"></p><div class="hint-placements"></div>
              <p class="hint-board-key" hidden>棋盘斜纹是演示，实色和 × 是已有标记。</p>
              <div class="hint-batch" hidden>
                <div class="hint-batch-counts" role="group" aria-label="本步操作"></div>
                <p class="hint-gain"></p>
              </div>
            </div>
            <div class="hint-footer">
              <button type="button" class="hint-guide-link" data-action="hint-guide" hidden></button>
              <div class="hint-actions">
                <button type="button" class="button" data-action="hint-prev">上一步</button>
                <button type="button" class="button yellow" data-action="hint-next">下一步</button>
                <button type="button" class="button mint" data-action="hint-apply">应用这一步</button>
              </div>
            </div>
          </section>` : ''}
          <aside class="sidebar" aria-label="游戏状态与操作">
            <section class="panel sidebar-panel status-panel">
              <div class="aside-heading"><div class="status-dot" aria-hidden="true"></div><h2>游戏状态</h2><span data-status="size" class="size-label"></span></div>
              <div class="status-grid">
                <div class="metric"><span>${icon('clock', 16)}计时</span><strong data-status="time">00:00</strong></div>
                <div class="metric"><span>${icon('moves', 16)}步数</span><strong data-status="moves">0</strong></div>
              </div>
              <div class="progress-label"><span>填充进度</span><strong data-status="progress-label">0 / 0</strong></div>
              <progress data-status="progress" value="0" max="1" aria-label="填充进度"></progress>
            </section>
            <section class="panel sidebar-panel control-panel">
              <div class="aside-heading">${icon('gamepad', 21)}<h2>操作面板</h2></div>
              <p class="tool-input-hint">以下绘制工具适用于鼠标和键盘。</p>
              <div class="tool-row" role="group" aria-label="鼠标和键盘绘制工具">
                ${toolButton('fill', '填充', 'lavender')}
                ${toolButton('cross', '标叉', 'peach')}
                ${toolButton('erase', '擦除', 'yellow')}
              </div>
              <div class="history-row">
                ${button('undo', '撤销')}
                ${button('redo', '重做')}
              </div>
              <div class="play-actions">
                ${button('check', '检查答案', 'mint check-button')}
                <div class="history-row">
                  ${button('reset', '重置')}
                  ${button('next', '换一题', 'next-button')}
                </div>
              </div>
              <p class="board-message" data-status="message" role="status"></p>
            </section>
            <section class="panel sidebar-panel settings-panel" aria-labelledby="settings-title">
              <div class="aside-heading">${icon('grid', 19)}<h2 id="settings-title">新局设置</h2></div>
              <div class="settings-row">
                <label>棋盘尺寸
                  <select data-setting="size">
                    ${game.sizes.map(size => `<option value="${size}"${size === game.defaultSize ? ' selected' : ''}>${size} × ${size}</option>`).join('')}
                  </select>
                </label>
                <label>难度
                  <select data-setting="difficulty">
                    ${Object.entries(game.difficulties).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}
                  </select>
                </label>
              </div>
              <button type="button" class="button yellow new-game-button" data-action="new">${icon('add', 18)}<span>新开一局</span></button>
            </section>
          </aside>
        </div>
      </main>
      <dialog class="panel${hasHints ? ' nonogram-help' : ''}" aria-labelledby="help-title">
        ${hasHints ?
          '<div class="help-head"><h2 id="help-title">游戏玩法</h2><form method="dialog"><button class="button lavender" data-help-close>开始游戏</button></form></div>' :
          '<h2 id="help-title">游戏玩法</h2>'}
        <ol>
          ${game.help.map(step => `<li>${step}</li>`).join('')}
          <li>触屏轻点或直接拖动可填充，长按再松手或拖动可标叉。起点已有相同标记时，这次操作会擦除当前格或整条线段。操作面板里的绘制工具适用于鼠标和键盘。</li>
        </ol>
        ${hasHints ? `<p class="rating-help">难度系数来自从空盘开始的模拟推理。推理轮数和技巧权重按棋盘尺寸折算，使用求解器辅助会增加系数。低于 3.60 为简单，3.60 至 5.59 为中等，5.60 起为困难。</p>${techniqueGuideMarkup()}` : ''}
        ${game.shapes ? `<p class="shape-help">${game.shapeHelp}</p>
        <ul class="shape-guide" aria-label="四格形状">
          ${game.shapes.map(([label, pixels]) => `<li data-shape="${label}">${sprite(pixels, 'shape-pixels')}<strong>${label}</strong></li>`).join('')}
        </ul>` : ''}
        ${hasHints ? '' : '<form method="dialog"><button class="button lavender" data-help-close>开始游戏</button></form>'}
      </dialog>
    `;
  }

  lobbyMarkup() {
    return `
      <main class="shell lobby">
        <div class="game-intro"><div class="game-identity"><div class="sprite-frame lobby-frame">${logo}</div><div><h1>游戏大厅</h1><p>PUZZLE ARCADE</p></div></div></div>
        <div class="game-library">${Array.from(games, ([id, game]) => `
          <a href="#${id}" class="panel library-card">
            <div class="sprite-frame">${sprite(game.sprite, 'game-pixels')}</div>
            <div><h2>${game.lobbyTitle ?? game.title}</h2><p>${game.description}</p></div>${icon('next')}
          </a>
        `).join('')}</div>
      </main>
    `;
  }

  handleClick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { command, action } = button.dataset;
    if (action === 'hint') {
      if (this.hint) {
        this.closeHint(true);
      } else {
        this.hint = this.board.requestHint();
        this.hintStep = 0;
        if (this.hint) {
          this.renderHint();
          this.querySelector('#hint-title').focus({ preventScroll: true });
          this.alignHintPanel();
        }
      }
      return;
    }
    if (action === 'hint-close') this.closeHint(true);
    if (action === 'hint-prev' || action === 'hint-next') {
      this.hintStep += action === 'hint-next' ? 1 : -1;
      this.renderHint();
      if (button.hidden || button.disabled) this.querySelector('#hint-title').focus({ preventScroll: true });
      this.alignHintPanel();
    }
    if (action === 'hint-apply') this.board.applyHint();
    if (action === 'hint-guide') this.openHelp(button, this.hint?.technique);
    if (action === 'sound') {
      this.soundEnabled = !this.soundEnabled;
      button.innerHTML = icon(this.soundEnabled ? 'sound' : 'mute', 19);
      button.setAttribute('aria-pressed', this.soundEnabled);
      this.playSound();
    }
    if (action === 'help') this.openHelp(button);
    if (action === 'new') {
      const size = Number(this.querySelector('[data-setting="size"]').value);
      const difficulty = this.querySelector('[data-setting="difficulty"]').value;
      this.board.newPuzzle(size, difficulty);
      this.playSound(520);
    }
    if (command) {
      this.board?.command(command);
      this.playSound(command === 'check' ? 600 : 460);
    }
  };

  openHelp(opener, technique) {
    const dialog = this.querySelector('dialog');
    const entry = Array.from(dialog.querySelectorAll('[data-technique]')).find(item => item.dataset.technique === technique);
    this.helpOpener = opener;
    dialog.querySelector('[data-help-close]').textContent = entry ? '返回提示' : '开始游戏';
    dialog.showModal();
    dialog.scrollTop = 0;
    if (entry) {
      entry.open = true;
      const summary = entry.querySelector('summary');
      summary.focus({ preventScroll: true });
      summary.scrollIntoView({ block: 'start' });
    }
  }

  returnFromHelp = () => {
    if (this.helpOpener?.isConnected && !this.helpOpener.hidden) this.helpOpener.focus();
    this.helpOpener = null;
  };

  handleHintDismissed = () => this.closeHint();

  handleHintInput = (event) => {
    if (event.target.matches('[data-hint-scrubber]')) this.paintHintCandidate(Number(event.target.value));
  };

  startHintDrag = (event) => {
    const track = event.target.closest('[data-hint-drag]');
    if (!track || !this.hintScrub || this.hintDrag || event.button !== 0) return;
    const cell = event.target.closest('.hint-strip i');
    const { candidates, index } = this.hintScrub;
    const offset = cell?.hasAttribute('data-filled')
      ? Array.from(cell.parentElement.children).indexOf(cell) - candidates[index].start : 0;
    this.hintDrag = { offset, pointer: event.pointerId, track };
    track.setPointerCapture(event.pointerId);
    this.moveHintDrag(event);
  };

  moveHintDrag = (event) => {
    const drag = this.hintDrag;
    if (!drag || drag.pointer !== event.pointerId || !this.hintScrub) return;
    const first = drag.track.querySelector('.hint-strip i').getBoundingClientRect();
    const wanted = Math.floor((event.clientX - first.left) / first.width) - drag.offset;
    const { candidates } = this.hintScrub;
    const index = candidates.reduce((nearest, candidate, i) => (
      Math.abs(candidate.start - wanted) < Math.abs(candidates[nearest].start - wanted) ? i : nearest
    ), 0);
    this.paintHintCandidate(index);
  };

  stopHintDrag = (event) => {
    if (this.hintDrag?.pointer === event.pointerId) this.hintDrag = null;
  };

  resizeHintPanel = () => {
    if (this.hint) this.alignHintPanel();
  };

  alignHintPanel() {
    const card = this.querySelector('.hint-card');
    const board = this.querySelector('.game-panel').getBoundingClientRect();
    const mobile = window.matchMedia('(max-width: 760px)').matches;
    const limit = mobile ? Math.max(240, window.innerHeight - board.height - 38) : window.innerHeight - 28;
    card.style.setProperty('--hint-panel-limit', `${limit}px`);
    const bottom = Math.max(board.bottom, card.getBoundingClientRect().bottom);
    const offset = Math.min(board.top - 6, bottom - window.innerHeight + 14);
    if (offset > 0) window.scrollBy(0, offset);
  }

  handleHintKey = (event) => {
    if (event.defaultPrevented || event.key !== 'Escape' || !this.hint || this.querySelector('dialog').open) return;
    event.preventDefault();
    this.closeHint(true);
  };

  closeHint(restoreFocus = false) {
    if (!this.hint) return;
    this.hint = null;
    this.hintScrub = null;
    this.hintDrag = null;
    this.board?.dismissHint();
    const card = this.querySelector('.hint-card');
    card.inert = true;
    card.hidden = true;
    this.querySelector('.sidebar').inert = false;
    this.querySelector('.game-layout').removeAttribute('data-hint-open');
    const button = this.querySelector('[data-action="hint"]');
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) button.focus({ preventScroll: true });
  }

  renderHint() {
    const hint = this.hint;
    const steps = hint.reasonSteps?.length ? hint.reasonSteps : [{ text: hint.explanation }];
    const final = this.hintStep === steps.length - 1;
    const card = this.querySelector('.hint-card');
    this.querySelector('.game-layout').setAttribute('data-hint-open', '');
    this.querySelector('.sidebar').inert = true;
    this.querySelector('[data-action="hint"]').setAttribute('aria-expanded', 'true');
    card.querySelector('h3').textContent = hint.status === 'step' ? '解题提示' : hint.title;
    card.querySelector('.hint-step-label').textContent = steps.length > 1 ? `第 ${this.hintStep + 1} 步 / 共 ${steps.length} 步` : '';
    card.querySelector('.hint-text').textContent = steps[this.hintStep].text;
    const placements = card.querySelector('.hint-placements');
    placements.replaceChildren();
    this.hintScrub = null;
    this.hintDrag = null;
    const current = steps[this.hintStep];
    card.querySelector('.hint-board-key').hidden = final || !current.diagram || current.diagram.view === 'marks' && !current.diagram.annotations?.length;
    if ((current.diagram || this.hintStep > 0) && !final && hint.diagram && hint.technique !== 'solver-fallback') {
      placements.innerHTML = this.humanHintDiagram(hint, current);
    } else if (this.hintStep > 0 && !final && hint.placements?.length && hint.technique === 'solver-fallback') {
      const samples = hint.placements.slice(0, 4);
      const caption = document.createElement('p');
      caption.textContent = samples.length < hint.placementCount
        ? `共 ${hint.placementCount} 种摆法，以下为其中 ${samples.length} 种`
        : `全部 ${hint.placementCount} 种摆法`;
      placements.append(caption);
      const direction = hint.axis === 'column' ? '每条图从左到右对应棋盘从上到下。' : '';
      const showOverlap = hint.placementCount > 1;
      const guide = showOverlap ? '橙框标出每种摆法都得出相同结论的格子。' : '';
      caption.textContent += `。${direction}${guide}`;
      for (const mask of samples) {
        const strip = document.createElement('div');
        strip.className = 'hint-strip';
        strip.setAttribute('role', 'img');
        const description = [];
        for (let i = 0; i < this.board.puzzle.size; i += 1) {
          const square = document.createElement('i');
          const filled = Boolean(mask & (1 << i));
          square.toggleAttribute('data-filled', filled);
          const forced = showOverlap && hint.forcedOffsets?.includes(i);
          square.toggleAttribute('data-forced', forced);
          strip.append(square);
          description.push((forced ? '必须' : '') + (filled ? '填色' : '留空'));
        }
        strip.setAttribute('aria-label', description.join('、'));
        placements.append(strip);
      }
    }
    const guide = card.querySelector('[data-action="hint-guide"]');
    const technique = Object.hasOwn(techniques, hint.technique) ? TECHNIQUES[hint.technique] : null;
    guide.hidden = !technique;
    if (technique) guide.textContent = `图鉴 · ${technique.title}`;
    card.querySelector('[data-action="hint-prev"]').hidden = this.hintStep === 0;
    card.querySelector('[data-action="hint-next"]').hidden = final;
    const changes = final ? this.board.hintChanges() : [];
    card.querySelector('[data-action="hint-apply"]').hidden = !changes.length;
    const batch = card.querySelector('.hint-batch');
    batch.hidden = !changes.length;
    if (changes.length) {
      const fills = changes.filter(({ mark }) => mark === MARKS.fill).length;
      const crosses = changes.length - fills;
      batch.querySelector('.hint-batch-counts').innerHTML =
        `${fills ? `<span data-batch-mark="fill"><i aria-hidden="true">■</i>填充 ${fills} 格</span>` : ''}
        ${crosses ? `<span data-batch-mark="cross"><i aria-hidden="true">×</i>标叉 ${crosses} 格</span>` : ''}`;
      const { unlocked = 0, lines = 0 } = hint.gain ?? {};
      const axis = hint.axis === 'row' ? '列' : '行';
      batch.querySelector('.hint-gain').textContent = unlocked > 0 && lines > 0
        ? `接下来，预计能从 ${lines} ${axis}再确定 ${unlocked} 格。` : '';
    }
    card.inert = false;
    card.hidden = false;
    card.querySelector('.hint-content').scrollTop = 0;
    this.board.highlightHint(this.hintStep, final);
    this.board.previewHint(current.diagram, null, final);
    if (this.hintScrub) this.paintHintCandidate(0);
  }

  hintScrubber(hint, step, focusRun, candidates) {
    const { cells, marks } = hint.diagram;
    const run = candidates[0].runs[focusRun];
    const annotations = step.diagram?.annotations ?? [];
    const overlap = annotations.filter(item => item.kind === 'overlap');
    const blockers = annotations.filter(item => item.kind === 'blocked');
    const offsets = ranges => cells.flatMap((_, i) => ranges.some(item => i >= item.from && i <= item.to) ? [i] : []);
    const accents = overlap.length ? offsets(overlap) : cells.flatMap((_, i) =>
      i >= candidates.at(-1).start && i < candidates[0].start + run.length ? [i] : []);
    this.hintScrub = { candidates, focusRun, marks, accents, blockers: offsets(blockers), index: -1 };
    return `<div class="hint-scrubber">
      <label for="hint-run-start" class="hint-scrubber-label">拖动紫色连续段 <output data-hint-position></output></label>
      <div class="hint-scrubber-track" data-hint-drag></div>
      <input id="hint-run-start" type="range" min="0" max="${candidates.length - 1}" step="1" value="0" data-hint-scrubber>
      <div class="hint-scrubber-key">
        ${accents.length ? '<span data-key="overlap">必填</span>' : ''}
        <span data-key="adjacent">相邻段</span><span data-key="gap">留空</span>
      </div>
    </div>`;
  }

  paintHintCandidate(index) {
    const model = this.hintScrub;
    if (!model?.candidates[index] || index === model.index) return;
    const changed = model.index >= 0;
    model.index = index;
    const { start, runs } = model.candidates[index];
    const { marks, focusRun, accents, blockers } = model;
    const label = `起点 · 第 ${start + 1} 格`;
    const strip = extremeStrip(marks, runs, focusRun, 'minStart');
    const track = this.querySelector('[data-hint-drag]');
    track.toggleAttribute('data-hint-motion', changed);
    track.innerHTML = diagramStrip(strip, {
      label: `${label}，`, starts: [start], accents, blockers, knownMarks: marks, variant: 'position', numbered: true,
      annotations: runs.map(run => ({ kind: 'run', from: run.minStart, to: run.minStart + run.length - 1 })),
    });
    this.querySelector('[data-hint-position]').textContent = label;
    const slider = this.querySelector('[data-hint-scrubber]');
    slider.value = String(index);
    slider.setAttribute('aria-valuetext', `第 ${start + 1} 格起，${index + 1} / ${model.candidates.length} 种可行起点`);
    this.board.previewHint(this.hint.reasonSteps[this.hintStep].diagram, model.candidates[index], false);
  }

  humanHintDiagram(hint, step) {
    const { cells, marks } = hint.diagram;
    const { runs, focusRun, view, runIndices, annotations = [], blockedOffsets = [], starts = [] } = { ...hint.diagram, ...step.diagram };
    const labels = ['.', '#', 'x'];
    const highlights = step.highlights ?? [];
    const accents = cells.flatMap((cell, i) => highlights.includes(cell) ? [i] : []);
    const pixels = marks.map(mark => labels[mark]);
    const direction = hint.axis === 'column' ? '<p>图中从左到右对应棋盘从上到下。</p>' : '';
    const clueValues = this.board.clueGroups[hint.axis === 'row' ? 'rows' : 'columns'][hint.lineIndex];
    const clue = `<p class="hint-diagram-clues">线索 ${clueValues.map((length, index) => `<span${index === focusRun ? ' data-focus-run' : ''}>${length}</span>`).join('')}</p>`;
    const existing = diagramRow('当前格子', pixels, { accents, blockers: blockedOffsets, annotations: view === 'marks' ? annotations : [] });
    const run = runs[focusRun];
    const extreme = (title, bound, selected = [], demonstrated = null) => diagramRow(
      run ? `${title} · 第 ${run[bound] + 1} 格起` : title,
      extremeStrip(marks, runs, focusRun, bound, demonstrated),
      { accents: selected, blockers: blockedOffsets, starts: run ? [run[bound]] : [], annotations, knownMarks: marks, variant: 'position' },
    );
    const walkthrough = content => `<div class="hint-bound-diagram" data-diagram-view="${view ?? 'marks'}">${direction}${clue}${content}${diagramNotes(annotations)}</div>`;
    if (view === 'marks') return walkthrough(existing);
    if (view === 'hypothesis') {
      const attempt = extremeStrip(marks, runs, focusRun, 'minStart', runIndices ?? null);
      for (const { kind, from } of annotations) {
        if (kind === 'gap' && attempt[from] === '.') attempt[from] = 'g';
      }
      return walkthrough(diagramRow(`假设从第 ${starts[0] + 1} 格起`, attempt, {
        blockers: blockedOffsets, starts, annotations, knownMarks: marks, variant: 'hypothesis',
      }));
    }
    const candidates = step.diagram?.candidates ?? (view === 'overlap' ? hint.diagram.candidates : undefined);
    if (run && ['left', 'right', 'overlap'].includes(view) && candidates?.length > 1) {
      return walkthrough(this.hintScrubber(hint, step, focusRun, candidates));
    }
    if (view === 'exclude') {
      const candidates = starts.slice(0, 3).map(start => {
        const outline = cells.flatMap((_, i) => run && i >= start && i < start + run.length ? [i] : []);
        const candidate = pixels.map((mark, i) => outline.includes(i) && mark === '.' ? 'p' : mark);
        return diagramRow(`从第 ${start + 1} 格试摆 · 排除`, candidate, { accents: outline, blockers: blockedOffsets, starts: [start], annotations, knownMarks: marks, variant: 'hypothesis' });
      });
      return walkthrough(existing + candidates.join(''));
    }
    if (view === 'left' || view === 'right') {
      const fromLeft = view === 'left';
      const side = runs.flatMap((_, i) => (fromLeft ? i <= focusRun : i >= focusRun) ? [i] : []);
      const shown = runIndices ?? (run ? side : null);
      const key = (shown ?? runs).length > 1
        ? '<p class="hint-diagram-key">浅绿表示给相邻段预留的位置，短横表示间隔。</p>' : '';
      const edge = hint.axis === 'column' ? (fromLeft ? '上' : '下') : (fromLeft ? '左' : '右');
      return walkthrough(extreme(`从${edge}端数`, fromLeft ? 'minStart' : 'maxStart', [], shown) + key);
    }
    if (view === 'fixed') {
      const shown = runIndices ?? (run ? [focusRun] : null);
      const key = run && shown.length > 1
        ? '<p class="hint-diagram-key">浅绿表示两侧预留的位置。紫色段的起点已经确定。</p>' : '';
      return walkthrough(extreme(run ? '固定起点' : '固定摆法', 'minStart', [], shown) + key);
    }
    if ((view === 'overlap' || (!view && ['run-overlap', 'extend-run'].includes(hint.technique))) && run) {
      const shared = cells.flatMap((_, i) => i >= run.maxStart && i < run.minStart + run.length ? [i] : []);
      const extremes = run.minStart === run.maxStart ? extreme('固定起点', 'minStart', shared, [focusRun]) :
        extreme('最早起点', 'minStart', shared, [focusRun]) + extreme('最晚起点', 'maxStart', shared, [focusRun]);
      return walkthrough(extremes);
    }
    if (hint.technique === 'packed-line') {
      return walkthrough(existing + extreme('排满后的段与间隔', 'minStart'));
    }
    if (hint.technique === 'run-fitting' || hint.technique === 'separate-runs') {
      const range = (group, index) => {
        const coverage = cells.map((_, i) => i >= group.minStart && i < group.maxStart + group.length ? '#' : '.');
        return diagramRow(`第 ${index + 1} 段可能覆盖的范围`, coverage, { variant: 'coverage' });
      };
      const ranges = hint.technique === 'separate-runs' && run
        ? runs.slice(focusRun, focusRun + 2).map((group, i) => range(group, focusRun + i))
        : runs.map(range);
      return walkthrough(existing + ranges.join(''));
    }
    return walkthrough(existing);
  }

  updateState = ({ detail }) => {
    const status = name => this.querySelector(`[data-status="${name}"]`);
    const game = this.activeGame;
    if (!game || !status('time')) return;
    const { elapsed = 0, moves = 0, size, difficulty, score, generating, tool, canUndo, canRedo, won, filled = 0, total = 0, message = '' } = detail;
    const time = Math.max(0, Math.floor(elapsed));
    const pad = value => String(value).padStart(2, '0');
    if (this.previousMoves !== undefined && this.previousMoves !== moves && moves > 0) this.playSound(420);
    this.previousMoves = moves;
    status('time').textContent = `${pad(Math.floor(time / 60))}:${pad(time % 60)}`;
    status('moves').textContent = moves;
    const difficultyName = game.difficulties[difficulty];
    status('size').textContent = size ? `${size} × ${size}${difficultyName ? ` · ${difficultyName}` : ''}` : '';
    const rating = status('board-rating');
    if (rating) rating.textContent = generating || !difficultyName || !total ? '' :
      `${difficultyName} · 系数 ${Number.isFinite(score) ? score.toFixed(2) : '—'}`;
    status('puzzle').textContent = generating ? '生成中…' : won ? '解题成功' : '自由挑战';
    this.querySelector('.game-panel').toggleAttribute('data-solved', won);
    status('progress-label').textContent = `${filled} / ${total}`;
    status('progress').max = total || 1;
    status('progress').value = filled;
    const announcement = generating ? '正在生成新棋盘…' : message;
    if (status('message').textContent !== announcement) status('message').textContent = announcement;
    for (const button of this.querySelectorAll('.tool-button')) button.setAttribute('aria-pressed', button.dataset.command === tool);
    this.querySelector('[data-command="undo"]').disabled = !canUndo;
    this.querySelector('[data-command="redo"]').disabled = !canRedo;
    this.querySelector('[data-command="next"]').disabled = Boolean(generating);
    this.querySelector('[data-action="new"]').disabled = Boolean(generating);
    const hintButton = this.querySelector('[data-action="hint"]');
    if (hintButton) hintButton.disabled = Boolean(generating) || !total;
    const settings = {
      size: String(size ?? game.defaultSize),
      difficulty: difficultyName ? difficulty : Object.keys(game.difficulties)[0],
    };
    for (const input of this.querySelectorAll('[data-setting]')) {
      const key = input.dataset.setting;
      if (!generating && (!this.activeSettings || input.value === this.activeSettings[key])) input.value = settings[key];
      input.disabled = Boolean(generating);
    }
    if (!generating) this.activeSettings = settings;
  };

  playSound(frequency = 480) {
    if (!this.soundEnabled || !window.AudioContext) return;
    this.audio ??= new AudioContext();
    if (this.audio.state === 'suspended') this.audio.resume().catch(() => {});
    const tone = this.audio.createOscillator();
    const volume = this.audio.createGain();
    const now = this.audio.currentTime;
    tone.type = 'square';
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.025, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    tone.connect(volume).connect(this.audio.destination);
    tone.start();
    tone.stop(now + 0.07);
  }
}

customElements.define('puzzle-arcade', PuzzleArcade);



