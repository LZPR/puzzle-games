export const techniques = {
  'empty-line': {
    clue: '0',
    before: '.....',
    after: 'xxxxx',
    explanation: '这一行没有任何填色段，五个待定格都可以标叉。',
  },
  'completed-line': {
    clue: '2',
    before: '.##..',
    after: 'x##xx',
    explanation: '线索总共需要两格，已有的两格达到了总数。剩余的格都留空。',
  },
  'packed-line': {
    clue: '2、1',
    before: '....',
    after: '##x#',
    explanation: '两格、一格和中间必留的一格共占四格，所以摆法固定。',
  },
  'run-overlap': {
    clue: '4',
    before: '......',
    after: '..##..',
    explanation: '把四格段推到最左时覆盖第 1 至 4 格，推到最右时覆盖第 3 至 6 格。第 3、4 格始终会被覆盖。',
  },
  'short-gap': {
    clue: '3',
    before: '.x....',
    after: 'xx....',
    explanation: '左侧被叉号隔出的空段只有一格，容不下任何三格段，因此第 1 格留空。',
  },
  'seal-run': {
    clue: '3、1',
    before: '.###....',
    after: 'x###x...',
    explanation: '相连的三格只能属于第一段。第一段长度已经足够，两端相邻格必须留空。',
  },
  'extend-run': {
    clue: '3、1',
    before: 'x#......',
    after: 'x###....',
    explanation: '现有填色是第一段的起点，左边不能再填。要连成三格，必须向右延长两格。',
  },
  'separate-runs': {
    clue: '1、1',
    before: 'x...',
    after: 'x.x.',
    explanation: '第 1 格已有叉号，两段只能用最后三格。第 3 格必须作为间隔留空。',
  },
  'run-fitting': {
    clue: '2',
    before: '#...',
    after: '#.xx',
    explanation: '唯一的两格段必须覆盖最左一格，所以它到不了第 3、4 格。这两格可以标叉。',
  },
  'solver-fallback': {
    clue: '2、1',
    before: '...#..',
    after: '...#x.',
    explanation: '第 4 格可能是单独的一段，也可能是两格段的末尾。前一种情况要在它后面留空，后一种情况要隔一格才能放最后一段。因此第 5 格都要标叉。',
  },
};
