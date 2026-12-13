'use strict';

/* =====================================================================
   СУПЕР МЕДВЕДЬ: Медовый лабиринт
   Фанатская Pac-Man-игра по мотивам Super Bear Adventure.
   ===================================================================== */

/* ---------- Размеры, сложность и лабиринт ---------- */

const TILE = 24;
const DPR = Math.min(2, window.devicePixelRatio || 1);
const TAU = Math.PI * 2;

// # — стена, . — мёд, o — золотая банка, - — ворота дома проказников
// Классический лабиринт 28×31 — сложный уровень.
const HARD_MAZE = [
  '############################',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#o####.#####.##.#####.####o#',
  '#.####.#####.##.#####.####.#',
  '#..........................#',
  '#.####.##.########.##.####.#',
  '#.####.##.########.##.####.#',
  '#......##....##....##......#',
  '######.##### ## #####.######',
  '     #.##### ## #####.#     ',
  '     #.##          ##.#     ',
  '     #.## ###--### ##.#     ',
  '######.## #      # ##.######',
  '      .   #      #   .      ',
  '######.## #      # ##.######',
  '     #.## ######## ##.#     ',
  '     #.##          ##.#     ',
  '     #.## ######## ##.#     ',
  '######.## ######## ##.######',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#.####.#####.##.#####.####.#',
  '#o..##.......  .......##..o#',
  '###.##.##.########.##.##.###',
  '###.##.##.########.##.##.###',
  '#......##....##....##......#',
  '#.##########.##.##########.#',
  '#.##########.##.##########.#',
  '#..........................#',
  '############################'
];

const DIFFICULTIES = {
  easy: {
    key: 'easy', label: 'Лёгкий', size: '19 × 21',
    cols: 19, rows: 21, lives: 5, ghostBase: 5.75, fright: 10, seed: 1901, generated: true
  },
  medium: {
    key: 'medium', label: 'Средний', size: '23 × 27',
    cols: 23, rows: 27, lives: 4, ghostBase: 5.95, fright: 9.5, seed: 2311, generated: true
  },
  hard: {
    key: 'hard', label: 'Сложный', size: '28 × 31',
    cols: 28, rows: 31, lives: 3, ghostBase: 6.05, fright: 8.5, seed: 0, generated: false
  }
};

let difficultyKey = loadText('sba-pacman-difficulty', 'hard');
if (!DIFFICULTIES[difficultyKey]) difficultyKey = 'hard';
let difficulty = DIFFICULTIES[difficultyKey];

/* Текущая карта. Значения ниже пересобираются в applyDifficulty(). */
let COLS = 28;
let ROWS = 31;
let W = COLS * TILE;
let H = ROWS * TILE;
let MAZE = HARD_MAZE;
let TUNNEL_ROW = 14;
let HOUSE_DOOR = { x: 13.5, y: 11.5 };
let HOUSE_CENTER = { x: 13.5, y: 14.5 };
let FRUIT_POS = { x: 13.5, y: 17.5 };
let PLAYER_START = { x: 14.5, y: 23.5 };
let PLAYER_START_DIR = { x: -1, y: 0 };
let GATE = { x: 13 * TILE + 4, y: 12.5 * TILE - 2.5, w: 2 * TILE - 8 };
let GHOST_DEFS = [];

const DIRS = {
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  down: { x: 0, y: 1 },
  right: { x: 1, y: 0 }
};
const DIR_ORDER = [DIRS.up, DIRS.left, DIRS.down, DIRS.right];

function tileAt(c, r) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return ' ';
  return MAZE[r][c];
}

function canWalk(c, r) {
  if (r < 0 || r >= ROWS) return false;
  if (c < 0 || c >= COLS) return r === TUNNEL_ROW;
  const t = MAZE[r][c];
  return t !== '#' && t !== '-';
}

function isWallTile(c, r) {
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
  return MAZE[r][c] === '#';
}

function isTunnelTile(c, r) {
  return r === TUNNEL_ROW && (c < 6 || c >= COLS - 6);
}

/* ---------- Генерация карт разного размера ---------- */

function hardLayout() {
  return {
    cols: 28,
    rows: 31,
    maze: HARD_MAZE,
    tunnelRow: 14,
    houseDoor: { x: 13.5, y: 11.5 },
    houseCenter: { x: 13.5, y: 14.5 },
    fruitPos: { x: 13.5, y: 17.5 },
    playerStart: { x: 14.5, y: 23.5 },
    playerDir: { x: -1, y: 0 },
    homeSpread: 2,
    gate: { x: 13 * TILE + 4, y: 12.5 * TILE - 2.5, w: 2 * TILE - 8 }
  };
}

// Симметричный лабиринт с петлями, домом проказников и тоннелем.
// Размеры всегда нечётные: (cols - 1) / 2 — ось симметрии.
function generateLayout(cfg) {
  const cols = cfg.cols;
  const rows = cfg.rows;
  const axis = (cols - 1) / 2;
  const rnd = mulberry32(cfg.seed);
  const grid = Array.from({ length: rows }, () => Array(cols).fill('#'));
  const key = (c, r) => c + ',' + r;
  const visited = new Set();

  // 1. Случайный «идеальный» лабиринт по нечётным клеткам левой половины.
  const stack = [[1, 1]];
  visited.add(key(1, 1));
  grid[1][1] = ' ';

  while (stack.length) {
    const [c, r] = stack[stack.length - 1];
    const options = [];
    for (const [dc, dr] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 1 || nc > axis || nr < 1 || nr > rows - 2) continue;
      if (visited.has(key(nc, nr))) continue;
      options.push([nc, nr, dc, dr]);
    }
    if (!options.length) {
      stack.pop();
      continue;
    }
    const [nc, nr, dc, dr] = options[(rnd() * options.length) | 0];
    grid[r + dr / 2][c + dc / 2] = ' ';
    grid[nr][nc] = ' ';
    visited.add(key(nc, nr));
    stack.push([nc, nr]);
  }

  // 2. Убираем тупики — появляются петли, как в классическом Pac-Man.
  const dirs4 = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let r = 1; r < rows - 1; r += 2) {
      for (let c = 1; c <= axis; c += 2) {
        if (grid[r][c] !== ' ') continue;
        let opens = 0;
        for (const [dc, dr] of dirs4) {
          const row = grid[r + dr];
          if (row && row[c + dc] === ' ') opens++;
        }
        if (opens > 1) continue;

        const walls = [];
        for (const [dc, dr] of dirs4) {
          const wc = c + dc;
          const wr = r + dr;
          const tc = c + dc * 2;
          const tr = r + dr * 2;
          if (tc < 1 || tc > axis || tr < 1 || tr > rows - 2) continue;
          if (grid[wr] && grid[wr][wc] === '#') walls.push([wc, wr]);
        }
        if (!walls.length) continue;
        const [wc, wr] = walls[(rnd() * walls.length) | 0];
        grid[wr][wc] = ' ';
        changed = true;
      }
    }
    if (!changed) break;
  }

  // 3. Зеркалим левую половину на правую.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < axis; c++) {
      grid[r][cols - 1 - c] = grid[r][c];
    }
  }

  // 4. Дом проказников — по центру, над ним выход, вокруг кольцевой двор.
  let houseRow = Math.round(rows * 0.4);
  if (houseRow % 2 === 0) houseRow++;
  houseRow = clamp(houseRow, 5, rows - 9);

  for (let r = houseRow; r <= houseRow + 4; r++) {
    for (let c = axis - 2; c <= axis + 2; c++) grid[r][c] = '#';
  }
  for (let r = houseRow + 1; r <= houseRow + 3; r++) {
    for (let c = axis - 1; c <= axis + 1; c++) grid[r][c] = ' ';
  }
  grid[houseRow][axis] = '-';

  for (let c = axis - 3; c <= axis + 3; c++) {
    grid[houseRow - 1][c] = ' ';
    grid[houseRow + 5][c] = ' ';
  }
  for (let r = houseRow - 1; r <= houseRow + 5; r++) {
    grid[r][axis - 3] = ' ';
    grid[r][axis + 3] = ' ';
  }

  // 5. Тоннель проходит на уровне центра дома.
  const tunnelRow = houseRow + 2;
  for (let c = 1; c <= axis - 3; c++) grid[tunnelRow][c] = ' ';
  for (let c = axis + 3; c <= cols - 2; c++) grid[tunnelRow][c] = ' ';
  grid[tunnelRow][0] = ' ';
  grid[tunnelRow][cols - 1] = ' ';

  // 6. Мёд на всех проходах, кроме тоннеля и внутренностей дома.
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] !== ' ') continue;
      const inHouse = r >= houseRow + 1 && r <= houseRow + 3 && c >= axis - 1 && c <= axis + 1;
      if (inHouse || r === tunnelRow) continue;
      grid[r][c] = '.';
    }
  }

  const powerSpots = [
    [1, 3], [cols - 2, 3],
    [1, rows - 4], [cols - 2, rows - 4]
  ];
  for (const [c, r] of powerSpots) {
    if (!grid[r]) continue;
    if (grid[r][c] === '.') grid[r][c] = 'o';
    else if (grid[r][c] === ' ') grid[r][c] = 'o';
  }

  const playerStart = { x: axis - 2 + 0.5, y: houseRow + 5 + 0.5 };
  const startCol = Math.floor(playerStart.x);
  const startRow = Math.floor(playerStart.y);

  // 7. Проверка достижимости: всё, до чего нельзя дойти, убираем.
  const reach = Array.from({ length: rows }, () => Array(cols).fill(false));
  const queue = [[startCol, startRow]];
  reach[startRow][startCol] = true;
  while (queue.length) {
    const [c, r] = queue.shift();
    for (const [dc, dr] of dirs4) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      if (reach[nr][nc]) continue;
      const t = grid[nr][nc];
      if (t === '#' || t === '-') continue;
      reach[nr][nc] = true;
      queue.push([nc, nr]);
    }
  }
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] === '#' || grid[r][c] === '-') continue;
      const inHouse = r >= houseRow + 1 && r <= houseRow + 3 && c >= axis - 1 && c <= axis + 1;
      if (inHouse) continue;
      if (!reach[r][c]) grid[r][c] = '#';
    }
  }

  return {
    cols,
    rows,
    maze: grid.map((row) => row.join('')),
    tunnelRow,
    houseDoor: { x: axis + 0.5, y: houseRow - 0.5 },
    houseCenter: { x: axis + 0.5, y: houseRow + 2.5 },
    fruitPos: { x: axis + 0.5, y: houseRow + 5.5 },
    playerStart,
    playerDir: { x: 1, y: 0 },
    homeSpread: 1,
    gate: { x: axis * TILE + 4, y: (houseRow + 0.5) * TILE - 2.5, w: TILE - 8 }
  };
}

function makeGhostDefs(layout) {
  const h = layout.houseCenter;
  const d = layout.houseDoor;
  const s = layout.homeSpread;
  return [
    {
      kind: 'penguin', name: 'Пингвин', color: '#7ed7ff',
      start: { x: d.x, y: d.y }, home: { x: h.x - s, y: h.y },
      scatter: { x: COLS - 2, y: 1 }, delay: 0, outside: true
    },
    {
      kind: 'croc', name: 'Крокодил', color: '#86e07a',
      start: { x: h.x - s, y: h.y }, home: { x: h.x - s, y: h.y },
      scatter: { x: 1, y: 1 }, delay: 2.2
    },
    {
      kind: 'bat', name: 'Мышь', color: '#d28bff',
      start: { x: h.x, y: h.y }, home: { x: h.x, y: h.y },
      scatter: { x: COLS - 2, y: ROWS - 2 }, delay: 4.4
    },
    {
      kind: 'snowman', name: 'Снеговик', color: '#e6f5ff',
      start: { x: h.x + s, y: h.y }, home: { x: h.x + s, y: h.y },
      scatter: { x: 1, y: ROWS - 2 }, delay: 6.6
    }
  ];
}

function highScoreKey() {
  return 'sba-pacman-highscore-' + difficultyKey;
}

function loadHighScore() {
  const perMap = loadNumber(highScoreKey(), NaN);
  if (Number.isFinite(perMap)) return perMap;
  // Совместимость со старым единым рекордом.
  if (difficultyKey === 'hard') return loadNumber('sba-pacman-highscore', 0);
  return 0;
}

function applyDifficulty(key, opts = {}) {
  if (!DIFFICULTIES[key]) key = 'hard';
  difficultyKey = key;
  difficulty = DIFFICULTIES[key];

  const layout = key === 'hard' ? hardLayout() : generateLayout(difficulty);
  COLS = layout.cols;
  ROWS = layout.rows;
  W = COLS * TILE;
  H = ROWS * TILE;
  MAZE = layout.maze;
  TUNNEL_ROW = layout.tunnelRow;
  HOUSE_DOOR = layout.houseDoor;
  HOUSE_CENTER = layout.houseCenter;
  FRUIT_POS = layout.fruitPos;
  PLAYER_START = layout.playerStart;
  PLAYER_START_DIR = layout.playerDir;
  GATE = layout.gate;
  GHOST_DEFS = makeGhostDefs(layout);

  canvas.width = W * DPR;
  canvas.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  if (el.stage) {
    el.stage.style.setProperty('--stage-aspect', (W / H).toFixed(4));
  }

  highScore = loadHighScore();
  saveNumber('sba-pacman-difficulty', key);

  if (opts.rebuild !== false) {
    buildPellets();
    resetActors();
    buildArt();
  }

  fruit = null;
  fruitSpawned = 0;
  frightTimer = 0;
  ghostCombo = 0;
  particles = [];
  floaters = [];

  lastLivesRendered = -1;
  updateDifficultyUI();
  updateHUD();
}

function updateDifficultyUI() {
  document.querySelectorAll('[data-difficulty]').forEach((btn) => {
    const on = btn.dataset.difficulty === difficultyKey;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const badge = document.getElementById('diffBadge');
  if (badge) {
    badge.textContent = `${difficulty.label} · ${difficulty.size}`;
  }
}

function selectDifficulty(key) {
  if (!DIFFICULTIES[key] || key === difficultyKey) return;
  if (state !== 'menu' && state !== 'gameover') return;
  applyDifficulty(key);
  if (state === 'menu') {
    score = 0;
    level = 1;
    themeIndex = 0;
    lives = difficulty.lives;
    updateHUD();
  }
  sfx.click();
}

function showStartMenu() {
  state = 'menu';
  score = 0;
  level = 1;
  themeIndex = 0;
  lives = difficulty.lives;
  applyDifficulty(difficultyKey);
  updateHUD();
  showOverlay('start');
  sfx.click();
}

/* ---------- DOM ---------- */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

const el = {
  overlay: document.getElementById('overlay'),
  panelStart: document.getElementById('panelStart'),
  panelPause: document.getElementById('panelPause'),
  panelOver: document.getElementById('panelOver'),
  startBtn: document.getElementById('startBtn'),
  resumeBtn: document.getElementById('resumeBtn'),
  restartBtn: document.getElementById('restartBtn'),
  againBtn: document.getElementById('againBtn'),
  score: document.getElementById('score'),
  highScore: document.getElementById('highScore'),
  level: document.getElementById('level'),
  coins: document.getElementById('coins'),
  lives: document.getElementById('lives'),
  honeyBar: document.getElementById('honeyBar'),
  honeyPct: document.getElementById('honeyPct'),
  modeBadge: document.getElementById('modeBadge'),
  soundBtn: document.getElementById('soundBtn'),
  pauseBtn: document.getElementById('pauseBtn'),
  finalScore: document.getElementById('finalScore'),
  finalHigh: document.getElementById('finalHigh'),
  finalLevel: document.getElementById('finalLevel'),
  finalCoins: document.getElementById('finalCoins'),
  overText: document.getElementById('overText'),
  panelBoard: document.getElementById('panelBoard'),
  boardList: document.getElementById('boardList'),
  boardEmpty: document.getElementById('boardEmpty'),
  boardError: document.getElementById('boardError'),
  boardBtn: document.getElementById('boardBtn'),
  boardBackBtn: document.getElementById('boardBackBtn'),
  boardSubmit: document.getElementById('boardSubmit'),
  nickname: document.getElementById('nickname'),
  saveScoreBtn: document.getElementById('saveScoreBtn'),
  boardStatus: document.getElementById('boardStatus'),
  stage: document.getElementById('stage')
};

/* ---------- Темы миров ---------- */

const THEMES = [
  {
    name: 'Деревня медведей',
    hint: 'Лесная деревня',
    bg: ['#061b14', '#0b2a1e', '#03100b'],
    wall: ['#2f8a63', '#104430'],
    rim: '#66dba6',
    glow: 'rgba(70, 235, 165, 0.55)',
    fog: 'rgba(36, 160, 110, 0.22)',
    ambient: 'firefly',
    accent: '#ffd166'
  },
  {
    name: 'Снежная долина',
    hint: 'Снежные вершины',
    bg: ['#071a2b', '#0b2b45', '#040e18'],
    wall: ['#3a7ea8', '#123d5b'],
    rim: '#a7e6ff',
    glow: 'rgba(130, 220, 255, 0.5)',
    fog: 'rgba(80, 170, 220, 0.18)',
    ambient: 'snow',
    accent: '#cdefff'
  },
  {
    name: 'Пустыня Бимотепа',
    hint: 'Золотые пески',
    bg: ['#251307', '#3b1f08', '#120801'],
    wall: ['#b06a2c', '#5e300f'],
    rim: '#ffc169',
    glow: 'rgba(255, 175, 80, 0.48)',
    fog: 'rgba(210, 140, 50, 0.16)',
    ambient: 'dust',
    accent: '#ffd27a'
  },
  {
    name: 'Улей',
    hint: 'Королевство пчёл',
    bg: ['#1b0b26', '#2d1139', '#0c0412'],
    wall: ['#8646ab', '#421f58'],
    rim: '#e0a6ff',
    glow: 'rgba(215, 130, 255, 0.5)',
    fog: 'rgba(140, 70, 190, 0.18)',
    ambient: 'hive',
    accent: '#ffcf6b'
  },
  {
    name: 'Дом великана',
    hint: 'Большой дом',
    bg: ['#071d22', '#0d333b', '#031013'],
    wall: ['#328b8c', '#0f4a4c'],
    rim: '#8df0e5',
    glow: 'rgba(120, 240, 225, 0.45)',
    fog: 'rgba(50, 150, 150, 0.15)',
    ambient: 'bubble',
    accent: '#ffe09a'
  },
  {
    name: 'Аркадный мир',
    hint: 'Пиксельная зона',
    bg: ['#130b2e', '#24124f', '#080315'],
    wall: ['#6243d0', '#2b1970'],
    rim: '#a990ff',
    glow: 'rgba(160, 130, 255, 0.55)',
    fog: 'rgba(100, 70, 220, 0.2)',
    ambient: 'pixel',
    accent: '#8dffe0'
  }
];

function theme() {
  return THEMES[themeIndex % THEMES.length];
}

/* ---------- Утилиты ---------- */

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function formatNumber(n) {
  return Math.round(n).toLocaleString('ru-RU');
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

function loadNumber(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return fallback;
    const v = Number(raw);
    return Number.isFinite(v) ? v : fallback;
  } catch (e) {
    return fallback;
  }
}

function loadText(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null || raw === '' ? fallback : raw;
  } catch (e) {
    return fallback;
  }
}

function saveNumber(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch (e) {
    /* localStorage может быть недоступен */
  }
}

/* ---------- Звук ---------- */

let audioCtx = null;
let muted = loadNumber('sba-pacman-muted', 0) === 1;
let chompFlip = false;

function ensureAudio() {
  if (muted) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
    } catch (e) {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration, options = {}) {
  const ac = ensureAudio();
  if (!ac) return;
  const {
    type = 'square',
    volume = 0.028,
    delay = 0,
    slide = null,
    attack = 0.006,
    release = 0.05
  } = options;
  try {
    const t0 = ac.currentTime + Math.max(0, delay);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + attack);
    gain.gain.setValueAtTime(volume, t0 + Math.max(attack, duration - release));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  } catch (e) {
    /* звук не критичен */
  }
}

function melody(notes, spacing, options = {}) {
  notes.forEach((freq, i) => {
    tone(freq, options.duration || spacing * 1.5, {
      type: options.type || 'triangle',
      volume: options.volume || 0.03,
      delay: i * spacing,
      slide: options.slide || null
    });
  });
}

const sfx = {
  chomp() {
    chompFlip = !chompFlip;
    tone(chompFlip ? 520 : 410, 0.055, { type: 'square', volume: 0.018 });
  },
  power() {
    melody([392, 523, 659, 784], 0.055, { type: 'triangle', volume: 0.035 });
  },
  eatGhost() {
    tone(330, 0.16, { type: 'sawtooth', volume: 0.03, slide: 1040 });
    tone(660, 0.12, { type: 'square', volume: 0.018, delay: 0.1, slide: 1320 });
  },
  bounce() {
    tone(520, 0.13, { type: 'triangle', volume: 0.03, slide: 260 });
    tone(880, 0.1, { type: 'triangle', volume: 0.02, delay: 0.06, slide: 1180 });
  },
  fruit() {
    melody([660, 880], 0.075, { type: 'triangle', volume: 0.032 });
  },
  extraLife() {
    melody([523, 659, 784, 1047], 0.08, { type: 'triangle', volume: 0.035 });
  },
  death() {
    melody([392, 349, 294, 247, 196], 0.12, { type: 'sawtooth', volume: 0.028, duration: 0.2 });
  },
  levelClear() {
    melody([523, 659, 784, 1047, 1319], 0.09, { type: 'triangle', volume: 0.034 });
  },
  gameOver() {
    melody([392, 330, 262, 196], 0.17, { type: 'sawtooth', volume: 0.03, duration: 0.3 });
  },
  start() {
    melody([392, 523, 659, 784], 0.09, { type: 'triangle', volume: 0.03 });
  },
  click() {
    tone(660, 0.04, { type: 'triangle', volume: 0.02 });
  }
};

/* ---------- Состояние игры ---------- */

const HUNT_PHASES = [7, 20, 7, 20, 5, 20, 5, Infinity];

let state = 'menu';
let visualTime = 0;
let lastFrame = 0;

let score = 0;
let highScore = loadNumber('sba-pacman-highscore', 0);
let lives = 3;
let level = 1;
// монеты: заработано за текущую игру; рекорд очков на старте игры
let coinsEarned = 0;
let sessionHigh = 0;
let themeIndex = 0;
let safeMode = loadNumber('sba-pacman-safe', 1) === 1;
let nextExtraLife = 10000;

let player = null;
let ghosts = [];
let pellets = [];
let pelletGrid = [];
let totalPellets = 0;
let pelletsLeft = 0;
let pelletsEaten = 0;

let frightTimer = 0;
let frightDuration = 8;
let ghostCombo = 0;
let phaseIndex = 0;
let phaseTimer = HUNT_PHASES[0];
let phaseMode = 'scatter';

let readyTimer = 0;
let deathTimer = 0;
let levelClearTimer = 0;
let fruit = null;
let fruitSpawned = 0;

let particles = [];
let floaters = [];
let ambientSeeds = [];
let elapsedSinceStart = 0;

let mazeCanvas = null;
let bgCanvas = null;
let dotSprite = null;
let jarSprite = null;

/* ---------- Движение по сетке ---------- */

function nextCenter(v, dir) {
  if (dir > 0) {
    const k = Math.floor(v / TILE - 0.5);
    return (k + 1.5) * TILE;
  }
  const k = Math.ceil(v / TILE - 0.5);
  return (k - 0.5) * TILE;
}

function advanceEntity(e, distance, onCenter) {
  let guard = 0;
  while (distance > 1e-4 && guard++ < 16) {
    const col = Math.floor(e.x / TILE);
    const row = Math.floor(e.y / TILE);
    const cx = (col + 0.5) * TILE;
    const cy = (row + 0.5) * TILE;
    const atCenter = Math.abs(e.x - cx) < 0.02 && Math.abs(e.y - cy) < 0.02;

    if (atCenter) {
      e.x = cx;
      e.y = cy;
      onCenter(e, col, row);
      if ((!e.dir.x && !e.dir.y) || !canWalk(col + e.dir.x, row + e.dir.y)) {
        e.dir = { x: 0, y: 0 };
        break;
      }
      const step = Math.min(distance, TILE);
      e.x += e.dir.x * step;
      e.y += e.dir.y * step;
      distance -= step;
      if (step < TILE - 1e-6) break;
      continue;
    }

    let toCenter;
    if (e.dir.x) toCenter = Math.abs(nextCenter(e.x, e.dir.x) - e.x);
    else if (e.dir.y) toCenter = Math.abs(nextCenter(e.y, e.dir.y) - e.y);
    else break;

    const step = Math.min(distance, toCenter);
    e.x += e.dir.x * step;
    e.y += e.dir.y * step;
    distance -= step;

    if (step >= toCenter - 1e-4) {
      if (e.dir.x) e.x = (Math.round(e.x / TILE - 0.5) + 0.5) * TILE;
      else e.y = (Math.round(e.y / TILE - 0.5) + 0.5) * TILE;
    }
  }

  if (e.x < 0) e.x += W;
  if (e.x >= W) e.x -= W;
}

function playerOnCenter(p, col, row) {
  if (p.want && canWalk(col + p.want.x, row + p.want.y)) {
    p.dir = p.want;
    p.want = null;
  }
  if (!canWalk(col + p.dir.x, row + p.dir.y)) {
    p.dir = { x: 0, y: 0 };
  }
}

/* ---------- ИИ проказников ---------- */

function ghostTarget(g) {
  const pc = {
    x: Math.floor(player.x / TILE),
    y: Math.floor(player.y / TILE)
  };
  const pd = player.dir;
  const ahead = (n) => ({ x: pc.x + pd.x * n, y: pc.y + pd.y * n });

  if (phaseMode === 'scatter') {
    return g.def.scatter;
  }

  switch (g.kind) {
    case 'penguin':
      return pc;
    case 'croc':
      return ahead(4);
    case 'bat': {
      const p2 = ahead(2);
      const blinky = ghosts[0];
      const bx = Math.floor(blinky.x / TILE);
      const by = Math.floor(blinky.y / TILE);
      return { x: p2.x * 2 - bx, y: p2.y * 2 - by };
    }
    case 'snowman': {
      const gx = Math.floor(g.x / TILE);
      const gy = Math.floor(g.y / TILE);
      const d = Math.hypot(gx - pc.x, gy - pc.y);
      return d > 8 ? pc : g.def.scatter;
    }
    default:
      return pc;
  }
}

function ghostOnCenter(g, col, row) {
  const back = { x: -g.dir.x, y: -g.dir.y };
  let options = [];
  for (const d of DIR_ORDER) {
    if (d.x === back.x && d.y === back.y) continue;
    if (canWalk(col + d.x, row + d.y)) options.push(d);
  }
  if (!options.length) {
    options = DIR_ORDER.filter((d) => canWalk(col + d.x, row + d.y));
  }
  if (!options.length) {
    g.dir = { x: 0, y: 0 };
    return;
  }

  if (frightTimer > 0) {
    g.dir = options[Math.floor(Math.random() * options.length)];
    return;
  }

  const target = ghostTarget(g);
  let best = options[0];
  let bestDist = Infinity;
  for (const d of options) {
    const dd = dist2(col + d.x, row + d.y, target.x, target.y);
    if (dd < bestDist - 1e-9) {
      bestDist = dd;
      best = d;
    }
  }
  g.dir = best;
}

function reverseGhosts() {
  for (const g of ghosts) {
    if (g.state === 'normal' && (g.dir.x || g.dir.y)) {
      g.dir = { x: -g.dir.x, y: -g.dir.y };
    }
  }
}

function ghostSpeed(g) {
  const playerSpd = playerSpeed();
  const base = difficulty.ghostBase + Math.min(1.75, (level - 1) * 0.13);
  if (g.state === 'eaten') return 14;
  if (frightTimer > 0 && g.state === 'normal') return base * 0.58;
  const col = Math.floor(g.x / TILE);
  const row = Math.floor(g.y / TILE);
  const speed = base * (isTunnelTile(col, row) ? 0.82 : 1);
  // В спокойном режиме проказники всегда чуть медленнее Баарена.
  return safeMode ? Math.min(speed, playerSpd * 0.9) : speed;
}

function playerSpeed() {
  return 7.0 + Math.min(1.1, (level - 1) * 0.11);
}

/* ---------- Создание уровня ---------- */

function makePellet(c, r, type) {
  return {
    c,
    r,
    type,
    x: (c + 0.5) * TILE,
    y: (r + 0.5) * TILE,
    eaten: false
  };
}

function buildPellets() {
  pellets = [];
  pelletGrid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  totalPellets = 0;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = MAZE[r][c];
      if (t === '.' || t === 'o') {
        const p = makePellet(c, r, t === 'o' ? 'power' : 'dot');
        pellets.push(p);
        pelletGrid[r][c] = p;
        totalPellets++;
      }
    }
  }
  pelletsLeft = totalPellets;
  pelletsEaten = 0;
}

function resetActors() {
  player = {
    x: PLAYER_START.x * TILE,
    y: PLAYER_START.y * TILE,
    dir: { x: PLAYER_START_DIR.x, y: PLAYER_START_DIR.y },
    want: null,
    anim: 0
  };

  ghosts = GHOST_DEFS.map((def, i) => {
    const delayScale = Math.max(0.42, 1 - (level - 1) * 0.07);
    return {
      def,
      kind: def.kind,
      name: def.name,
      x: def.start.x * TILE,
      y: def.start.y * TILE,
      homeX: def.home.x * TILE,
      homeY: def.home.y * TILE,
      dir: i === 0 ? { x: -1, y: 0 } : { x: 0, y: -1 },
      state: def.outside ? 'normal' : 'house',
      houseTimer: def.outside ? 0 : Math.max(0.8, def.delay * delayScale),
      eatTimer: 0,
      phase: i * 1.73
    };
  });
}

function setupLevel() {
  themeIndex = (level - 1) % THEMES.length;
  buildPellets();
  resetActors();

  frightTimer = 0;
  frightDuration = Math.max(3.4, difficulty.fright - (level - 1) * 0.55);
  ghostCombo = 0;
  phaseIndex = 0;
  phaseMode = 'scatter';
  phaseTimer = HUNT_PHASES[0];

  fruit = null;
  fruitSpawned = 0;
  particles = [];
  floaters = [];

  buildArt();
  updateHUD();
  state = 'ready';
  readyTimer = 2.2;
}

/* ---------- HUD ---------- */

let lastLivesRendered = -1;

function updateHUD() {
  el.score.textContent = formatNumber(score);
  el.highScore.textContent = formatNumber(Math.max(score, highScore));
  el.level.textContent = String(level);
  if (el.coins) el.coins.textContent = formatNumber(window.SBA ? SBA.coins() : 0);

  const collected = totalPellets - pelletsLeft;
  const pct = totalPellets ? Math.round((collected / totalPellets) * 100) : 0;
  el.honeyBar.style.width = pct + '%';
  el.honeyPct.textContent = pct + '%';

  if (lives !== lastLivesRendered) {
    lastLivesRendered = lives;
    renderLives();
  }
}

function renderLives() {
  el.lives.innerHTML = '';
  for (let i = 0; i < lives; i++) {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const g = c.getContext('2d');
    drawBaaren(g, 24, 25, 42, { x: 1, y: 0 }, 0.2, 0, { mini: true });
    el.lives.appendChild(c);
  }
}

function updateSoundButton() {
  el.soundBtn.classList.toggle('muted', muted);
  el.soundBtn.setAttribute('aria-label', muted ? 'Включить звук' : 'Выключить звук');
  el.soundBtn.title = muted ? 'Звук выключен (M)' : 'Звук (M)';
}

function updateSafeModeUI() {
  document.querySelectorAll('[data-safe-mode]').forEach((cb) => {
    cb.checked = safeMode;
  });
  if (el.modeBadge) el.modeBadge.hidden = !safeMode;
}

function setSafeMode(value) {
  safeMode = !!value;
  saveNumber('sba-pacman-safe', safeMode ? 1 : 0);
  updateSafeModeUI();
  sfx.click();
}

/* ---------- Очки и эффекты ---------- */

function addScore(points, x = null, y = null, color = '#ffd166') {
  score += points;
  if (score > highScore) highScore = score;

  if (x !== null) {
    addFloater(x, y, '+' + formatNumber(points), color);
  }

  while (score >= nextExtraLife) {
    nextExtraLife += 10000;
    if (lives < 5) {
      lives++;
      sfx.extraLife();
      addFloater(player.x, player.y - TILE * 0.9, '+1 жизнь', '#ff9a9a');
    }
  }
  updateHUD();
}

function addFloater(x, y, text, color = '#ffd166') {
  floaters.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
}

function spawnParticles(x, y, color, count = 8, options = {}) {
  const {
    speed = 70,
    size = 2.6,
    gravity = 30,
    life = 0.6,
    spread = TAU
  } = options;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * spread;
    const v = speed * (0.35 + Math.random() * 0.9);
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      size: size * (0.5 + Math.random() * 0.9),
      color,
      life: life * (0.6 + Math.random() * 0.7),
      maxLife: life,
      gravity
    });
  }
}

function updateEffects(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.life -= dt;
    f.y -= 22 * dt;
    if (f.life <= 0) floaters.splice(i, 1);
  }
}

/* ---------- Игровой цикл и правила ---------- */

let powerFlash = 0;

function update(dt) {
  visualTime += dt;

  if (state === 'ready') {
    readyTimer -= dt;
    updateEffects(dt);
    if (readyTimer <= 0) {
      state = 'playing';
      elapsedSinceStart = 0;
    }
    return;
  }

  if (state === 'playing') {
    updatePlaying(dt);
    return;
  }

  if (state === 'dying') {
    deathTimer -= dt;
    updateEffects(dt);
    if (deathTimer <= 0) afterDeath();
    return;
  }

  if (state === 'levelclear') {
    levelClearTimer -= dt;
    updateEffects(dt);
    if (levelClearTimer <= 0) {
      level++;
      setupLevel();
    }
  }
}

function updatePlaying(dt) {
  elapsedSinceStart += dt;
  if (powerFlash > 0) powerFlash = Math.max(0, powerFlash - dt * 2.4);

  if (frightTimer > 0) {
    frightTimer -= dt;
    if (frightTimer <= 0) {
      frightTimer = 0;
      ghostCombo = 0;
    }
  } else {
    phaseTimer -= dt;
    if (phaseTimer <= 0) advancePhase();
  }

  // Игрок
  if (player.want) {
    const w = player.want;
    if (w.x === player.dir.x && w.y === player.dir.y) {
      player.want = null;
    } else if ((player.dir.x || player.dir.y) && w.x === -player.dir.x && w.y === -player.dir.y) {
      player.dir = w;
      player.want = null;
    } else if (!player.dir.x && !player.dir.y) {
      const c = Math.floor(player.x / TILE);
      const r = Math.floor(player.y / TILE);
      if (canWalk(c + w.x, r + w.y)) {
        player.dir = w;
        player.want = null;
      }
    }
  }

  if (player.dir.x || player.dir.y) {
    player.anim += dt * 11;
    advanceEntity(player, playerSpeed() * TILE * dt, playerOnCenter);
    if (eatPelletUnderPlayer()) return;
    checkFruitCollision();
  }

  spawnFruitIfNeeded();

  if (fruit) {
    fruit.life -= dt;
    fruit.t += dt;
    if (fruit.life <= 0) fruit = null;
  }

  // Проказники
  for (const g of ghosts) {
    if (g.state === 'house') {
      g.houseTimer -= dt;
      if (g.houseTimer <= 0) releaseGhost(g);
    } else if (g.state === 'eaten') {
      g.eatTimer -= dt;
      const k = Math.min(1, dt * 3.4);
      g.x = lerp(g.x, HOUSE_CENTER.x * TILE, k);
      g.y = lerp(g.y, HOUSE_CENTER.y * TILE, k);
      if (g.eatTimer <= 0) {
        g.state = 'house';
        g.x = g.homeX;
        g.y = g.homeY;
        g.houseTimer = 1.25;
      }
    } else {
      advanceEntity(g, ghostSpeed(g) * TILE * dt, ghostOnCenter);
    }
  }

  if (checkGhostCollisions()) return;

  updateEffects(dt);
}

function advancePhase() {
  phaseIndex = Math.min(phaseIndex + 1, HUNT_PHASES.length - 1);
  phaseMode = phaseIndex % 2 === 0 ? 'scatter' : 'chase';
  phaseTimer = HUNT_PHASES[phaseIndex];
  reverseGhosts();
}

function releaseGhost(g) {
  g.state = 'normal';
  g.x = HOUSE_DOOR.x * TILE;
  g.y = HOUSE_DOOR.y * TILE;
  g.dir = { x: Math.random() < 0.5 ? -1 : 1, y: 0 };
}

function eatPelletUnderPlayer() {
  const c = Math.floor(player.x / TILE);
  const r = Math.floor(player.y / TILE);
  const p = pelletGrid[r] && pelletGrid[r][c];
  if (!p || p.eaten) return false;

  const d = Math.hypot(player.x - p.x, player.y - p.y);
  if (d > TILE * 0.62) return false;

  p.eaten = true;
  pelletGrid[r][c] = null;
  pelletsLeft--;
  pelletsEaten++;
  spawnFruitIfNeeded();

  if (p.type === 'power') {
    addScore(50, p.x, p.y - 10, '#ffe28a');
    frightTimer = frightDuration;
    ghostCombo = 0;
    powerFlash = 0.4;
    reverseGhosts();
    sfx.power();
    spawnParticles(p.x, p.y, '#ffd166', 18, { speed: 120, size: 3.2, life: 0.75 });
    spawnParticles(p.x, p.y, '#c48bff', 10, { speed: 90, size: 2.6, life: 0.6 });
  } else {
    addScore(10);
    sfx.chomp();
    spawnParticles(p.x, p.y, '#ffce54', 3, { speed: 48, size: 2, life: 0.32, gravity: 10 });
  }

  updateHUD();

  if (pelletsLeft <= 0) {
    completeLevel();
    return true;
  }
  return false;
}

function spawnFruitIfNeeded() {
  const first = Math.max(24, Math.round(totalPellets * 0.29));
  const second = Math.max(first + 18, Math.round(totalPellets * 0.7));
  if (fruitSpawned === 0 && pelletsEaten >= first) spawnFruit();
  else if (fruitSpawned === 1 && pelletsEaten >= second) spawnFruit();
}

function spawnFruit() {
  fruitSpawned++;
  fruit = {
    x: FRUIT_POS.x * TILE,
    y: FRUIT_POS.y * TILE,
    t: 0,
    life: 9.5,
    points: 100 + level * 50
  };
}

function checkFruitCollision() {
  if (!fruit) return;
  const d = Math.hypot(player.x - fruit.x, player.y - fruit.y);
  if (d < TILE * 0.78) {
    addScore(fruit.points, fruit.x, fruit.y - 12, '#ffdf8a');
    spawnParticles(fruit.x, fruit.y, '#ffd166', 16, { speed: 110, size: 3, life: 0.7 });
    sfx.fruit();
    fruit = null;
  }
}

function checkGhostCollisions() {
  const tunnelY = (TUNNEL_ROW + 0.5) * TILE;
  for (const g of ghosts) {
    if (g.state !== 'normal') continue;

    let dx = Math.abs(player.x - g.x);
    if (Math.abs(player.y - tunnelY) < TILE * 0.7 && Math.abs(g.y - tunnelY) < TILE * 0.7) {
      dx = Math.min(dx, W - dx);
    }
    const dy = Math.abs(player.y - g.y);
    if (Math.hypot(dx, dy) > TILE * 0.82) continue;

    if (frightTimer > 0) {
      eatGhost(g);
    } else if (safeMode) {
      bumpGhost(g);
    } else {
      killPlayer();
      return true;
    }
  }
  return false;
}

function bumpGhost(g) {
  // Спокойный режим: проказник догоняет, но в последний момент пугается и убегает.
  g.state = 'eaten';
  g.eatTimer = 0.85;
  g.dir = { x: 0, y: 0 };
  addFloater(player.x, player.y - TILE * 0.85, 'Уф!', '#9df4c8');
  spawnParticles(g.x, g.y, '#ffd166', 12, { speed: 105, size: 2.8, life: 0.6 });
  spawnParticles(g.x, g.y, '#9df4c8', 8, { speed: 80, size: 2.2, life: 0.5 });
  sfx.bounce();
  if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
    navigator.vibrate(40);
  }
}

function eatGhost(g) {
  const points = 200 * Math.pow(2, Math.min(ghostCombo, 3));
  ghostCombo++;
  addScore(points, g.x, g.y - 14, '#d8a8ff');
  g.state = 'eaten';
  g.eatTimer = 1.15;
  g.dir = { x: 0, y: 0 };
  sfx.eatGhost();
  spawnParticles(g.x, g.y, '#c48bff', 20, { speed: 135, size: 3.4, life: 0.8 });
  spawnParticles(g.x, g.y, '#ffd166', 10, { speed: 90, size: 2.4, life: 0.55 });
}

function killPlayer() {
  if (state !== 'playing') return;
  state = 'dying';
  deathTimer = 1.75;
  frightTimer = 0;
  ghostCombo = 0;
  player.want = null;
  player.dir = { x: 0, y: 0 };
  sfx.death();
  spawnParticles(player.x, player.y, '#ffd166', 22, { speed: 140, size: 3.2, life: 1.1 });
  if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
    navigator.vibrate(140);
  }
}

function afterDeath() {
  lives--;
  updateHUD();

  if (lives <= 0) {
    gameOver();
    return;
  }

  resetActors();
  fruit = null;
  frightTimer = 0;
  ghostCombo = 0;
  phaseIndex = 0;
  phaseMode = 'scatter';
  phaseTimer = HUNT_PHASES[0];
  particles = [];
  state = 'ready';
  readyTimer = 1.9;
}

function completeLevel() {
  state = 'levelclear';
  levelClearTimer = 2.9;
  const bonus = 300 + level * 100;
  addScore(bonus);
  saveNumber(highScoreKey(), highScore);
  // монетки за пройденный уровень — копятся игроку между сессиями
  if (window.SBA) {
    const gain = SBA.awardLevel(level);
    if (gain > 0) {
      coinsEarned += gain;
      addFloater(W / 2, H * 0.62, '+' + gain + ' 🪙', '#ffd166');
      spawnParticles(W / 2, H * 0.62, '#ffd166', 14, { speed: 130, size: 2.6, life: 0.9, gravity: 30 });
    }
  }
  sfx.levelClear();
  addFloater(W / 2, H * 0.46, '+' + formatNumber(bonus), '#ffe28a');
  spawnParticles(W / 2, H * 0.53, '#ffd166', 40, { speed: 190, size: 3.4, life: 1.2, gravity: 20 });
  updateHUD();
}

function gameOver() {
  state = 'gameover';
  saveNumber(highScoreKey(), highScore);
  // фиксируем результат игрока: игры, рекорд, бонусные монетки за рекорд
  if (window.SBA) {
    const res = SBA.finishGame(score, level);
    if (res.added > 0) coinsEarned += res.added;
  }
  el.finalScore.textContent = formatNumber(score);
  el.finalHigh.textContent = formatNumber(highScore);
  el.finalLevel.textContent = String(level);
  if (el.finalCoins) el.finalCoins.textContent = '🪙 ' + formatNumber(coinsEarned);
  const who = window.SBA && SBA.currentPlayer() ? SBA.currentPlayer().label : null;
  el.overText.textContent = score > 0
    ? (who
      ? `${who}: Баарен собрал ${formatNumber(score)} очков и добрался до уровня ${level}. Папа и Ариша гордятся!`
      : `Баарен собрал ${formatNumber(score)} очков и добрался до уровня ${level}. Папа и Ариша гордятся!`)
    : 'Проказники оказались быстрее. Но Папа и Ариша верят в тебя — мёд всё ещё ждёт!';
  showOverlay('over');
  resetBoardSubmit();
  sfx.gameOver();
}

function startGame() {
  ensureAudio();
  score = 0;
  lives = difficulty.lives;
  level = 1;
  coinsEarned = 0;
  sessionHigh = highScore;
  nextExtraLife = 10000;
  lastLivesRendered = -1;
  stateBoardOpen = false;
  hideOverlay();
  setupLevel();
  sfx.start();
  updateHUD();
}

/* ---------- Лидерборд (Cloudflare Worker + D1) ---------- */

const LEADERBOARD_API = 'https://medovyy-labirint.workers.dev';
const DIFF_LABELS = { easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный' };

let stateBoardOpen = false;
let boardMyRow = null;
let scoreSubmitDone = false;
let pendingGameResult = null;

function apiGetScores() {
  return fetch(LEADERBOARD_API + '/scores', {
    headers: { 'X-Client-Origin': location.origin + location.pathname }
  }).then((res) => {
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  });
}

function apiPostScore(entry) {
  return fetch(LEADERBOARD_API + '/scores', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Origin': location.origin + location.pathname
    },
    body: JSON.stringify(entry)
  }).then((res) => {
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  });
}

function boardLabel(row) {
  return `${DIFF_LABELS[row.level] || row.level} · ${row.levelNum || '?'} ур.`;
}

function renderBoard(rows, highlightNickname) {
  boardMyRow = null;
  el.boardList.innerHTML = '';
  el.boardEmpty.hidden = rows.length > 0;
  rows.forEach((row, i) => {
    const li = document.createElement('li');
    li.className = 'board-row' + (highlightNickname && row.nickname === highlightNickname ? ' me' : '');
    if (highlightNickname && row.nickname === highlightNickname) boardMyRow = li;
    const pos = document.createElement('span');
    pos.className = 'board-pos';
    pos.textContent = String(i + 1);
    const name = document.createElement('span');
    name.className = 'board-name';
    name.textContent = row.nickname || 'Без имени';
    name.title = name.textContent;
    const sc = document.createElement('span');
    sc.className = 'board-score';
    sc.textContent = formatNumber(row.score);
    const meta = document.createElement('span');
    meta.className = 'board-meta';
    meta.textContent = boardLabel(row);
    li.append(pos, name, sc, meta);
    el.boardList.appendChild(li);
  });
}

function loadLeaderboard(highlightNickname) {
  el.boardError.hidden = true;
  apiGetScores()
    .then((data) => renderBoard(data.scores || [], highlightNickname))
    .catch(() => {
      el.boardEmpty.hidden = true;
      el.boardError.hidden = false;
    });
}

function showLeaderboard() {
  stateBoardOpen = true;
  showOverlay('board');
  loadLeaderboard();
  sfx.click();
}

function hideLeaderboard() {
  stateBoardOpen = false;
  showStartMenu();
}

function resetBoardSubmit() {
  scoreSubmitDone = false;
  pendingGameResult = { score, level, difficulty: difficultyKey };
  el.boardSubmit.hidden = score <= 0;
  el.boardStatus.textContent = '';
  el.boardStatus.className = 'board-status';
  const savedName = loadText('sba-pacman-nickname', '');
  el.nickname.value = savedName;
}

function setBoardStatus(text, cls) {
  el.boardStatus.textContent = text;
  el.boardStatus.className = 'board-status' + (cls ? ' ' + cls : '');
}

function submitScore() {
  if (scoreSubmitDone) return;
  const nickname = el.nickname.value.trim().slice(0, 20) || 'Без имени';
  saveText('sba-pacman-nickname', nickname);
  const entry = {
    nickname,
    score: pendingGameResult.score,
    level: pendingGameResult.difficulty,
    levelNum: pendingGameResult.level
  };
  scoreSubmitDone = true;
  el.saveScoreBtn.disabled = true;
  setBoardStatus('Записываем…', '');
  apiPostScore(entry)
    .then((res) => {
      const inTop = !!(res && res.rank && res.rank >= 1);
      setBoardStatus(inTop
        ? `Готово! Ты на ${res.rank}-м месте 🏆`
        : 'Записано! Попробуй побить свой счёт.', 'ok');
      loadLeaderboard(nickname);
      setTimeout(() => {
        el.boardSubmit.hidden = true;
        if (boardMyRow) boardMyRow.scrollIntoView({ block: 'nearest' });
      }, 700);
    })
    .catch(() => {
      scoreSubmitDone = false;
      el.saveScoreBtn.disabled = false;
      setBoardStatus('Не удалось записать результат. Попробуй ещё раз.', 'err');
    });
}

/* ---------- Оверлеи и управление ---------- */

function showOverlay(which) {
  el.overlay.classList.add('show');
  el.panelStart.hidden = which !== 'start';
  el.panelPause.hidden = which !== 'pause';
  el.panelOver.hidden = which !== 'over';
  el.panelBoard.hidden = which !== 'board';
}

function hideOverlay() {
  el.overlay.classList.remove('show');
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    showOverlay('pause');
    sfx.click();
  } else if (state === 'paused') {
    hideOverlay();
    state = 'playing';
    sfx.click();
  }
}

function toggleMute() {
  muted = !muted;
  saveNumber('sba-pacman-muted', muted ? 1 : 0);
  updateSoundButton();
  if (!muted) {
    ensureAudio();
    sfx.click();
  }
}

function setDirection(name) {
  const d = DIRS[name];
  if (!d || !player) return;
  if (state === 'menu' || state === 'gameover' || state === 'paused' || state === 'dying' || state === 'levelclear') {
    return;
  }

  player.want = { x: d.x, y: d.y };

  if ((player.dir.x || player.dir.y) && d.x === -player.dir.x && d.y === -player.dir.y) {
    player.dir = { x: d.x, y: d.y };
    player.want = null;
  } else if (!player.dir.x && !player.dir.y) {
    const c = Math.floor(player.x / TILE);
    const r = Math.floor(player.y / TILE);
    if (canWalk(c + d.x, r + d.y)) {
      player.dir = { x: d.x, y: d.y };
      player.want = null;
    }
  }
}

function bindInput() {
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'ArrowUp' || code === 'KeyW') setDirection('up');
    else if (code === 'ArrowDown' || code === 'KeyS') setDirection('down');
    else if (code === 'ArrowLeft' || code === 'KeyA') setDirection('left');
    else if (code === 'ArrowRight' || code === 'KeyD') setDirection('right');
    else if (code === 'KeyP' || code === 'Escape') {
      if (state === 'playing' || state === 'paused') togglePause();
    } else if (code === 'KeyM') {
      toggleMute();
    } else if (code === 'Enter' || code === 'Space') {
      if (!stateBoardOpen && (state === 'menu' || state === 'gameover')) startGame();
      else if (state === 'paused') togglePause();
    }
  }, { passive: false });

  el.startBtn.addEventListener('click', startGame);
  el.againBtn.addEventListener('click', startGame);
  el.resumeBtn.addEventListener('click', togglePause);
  el.restartBtn.addEventListener('click', () => {
    hideOverlay();
    startGame();
  });
  el.soundBtn.addEventListener('click', toggleMute);
  el.pauseBtn.addEventListener('click', togglePause);

  document.querySelectorAll('[data-safe-mode]').forEach((cb) => {
    cb.addEventListener('change', (e) => setSafeMode(e.target.checked));
  });

  document.querySelectorAll('[data-difficulty]').forEach((btn) => {
    btn.addEventListener('click', () => selectDifficulty(btn.dataset.difficulty));
  });

  const menuBtn = document.getElementById('menuBtn');
  if (menuBtn) menuBtn.addEventListener('click', showStartMenu);

  if (el.boardBtn) el.boardBtn.addEventListener('click', showLeaderboard);
  if (el.boardBackBtn) el.boardBackBtn.addEventListener('click', hideLeaderboard);
  if (el.saveScoreBtn) el.saveScoreBtn.addEventListener('click', submitScore);
  if (el.nickname) {
    el.nickname.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') {
        e.preventDefault();
        submitScore();
      }
    });
  }

  document.querySelectorAll('.dpad').forEach((btn) => {
    const dir = btn.dataset.dir;
    const down = (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      setDirection(dir);
    };
    const up = () => btn.classList.remove('pressed');
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  let swipe = null;
  el.stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    swipe = { x: e.clientX, y: e.clientY };
  });
  el.stage.addEventListener('pointermove', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    if (Math.hypot(dx, dy) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) setDirection(dx > 0 ? 'right' : 'left');
    else setDirection(dy > 0 ? 'down' : 'up');
    swipe = { x: e.clientX, y: e.clientY };
  });
  const endSwipe = () => { swipe = null; };
  el.stage.addEventListener('pointerup', endSwipe);
  el.stage.addEventListener('pointercancel', endSwipe);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') togglePause();
  });

  // Игрок: спрашиваем, если ещё не выбран; монеты в HUD обновляем сами
  if (window.SBA) {
    SBA.requirePlayer(() => updateHUD());
    document.addEventListener('sba:player', () => updateHUD());
    document.addEventListener('sba:coins', () => updateHUD());
  }
}

/* =====================================================================
   Отрисовка
   ===================================================================== */

function makeLayer() {
  const c = document.createElement('canvas');
  c.width = W * DPR;
  c.height = H * DPR;
  const g = c.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  return { c, g };
}

function buildArt() {
  bgCanvas = makeBackground();
  mazeCanvas = makeMazeLayer();
  if (!dotSprite) dotSprite = makeDotSprite();
  if (!jarSprite) jarSprite = makeJarSprite();
  buildAmbient();
}

function makeBackground() {
  const { c, g } = makeLayer();
  const th = theme();

  const grad = g.createLinearGradient(0, 0, W * 0.35, H);
  grad.addColorStop(0, th.bg[0]);
  grad.addColorStop(0.55, th.bg[1]);
  grad.addColorStop(1, th.bg[2]);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const glow = g.createRadialGradient(W * 0.18, H * 0.08, 10, W * 0.18, H * 0.08, W * 0.85);
  glow.addColorStop(0, th.fog);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  const glow2 = g.createRadialGradient(W * 0.9, H * 0.96, 10, W * 0.9, H * 0.96, W * 0.7);
  glow2.addColorStop(0, th.fog);
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow2;
  g.fillRect(0, 0, W, H);

  const vignette = g.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.75);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.46)');
  g.fillStyle = vignette;
  g.fillRect(0, 0, W, H);

  return c;
}

function makeMazeLayer() {
  const { c, g } = makeLayer();
  const th = theme();

  const wallGrad = g.createLinearGradient(0, 0, 0, H);
  wallGrad.addColorStop(0, th.wall[0]);
  wallGrad.addColorStop(0.55, th.wall[1]);
  wallGrad.addColorStop(1, th.wall[0]);

  g.fillStyle = wallGrad;
  for (let r = 0; r < ROWS; r++) {
    for (let col = 0; col < COLS; col++) {
      if (MAZE[r][col] === '#') {
        g.fillRect(col * TILE - 0.6, r * TILE - 0.6, TILE + 1.2, TILE + 1.2);
      }
    }
  }

  // Мягкие блики сверху и тень снизу — стены выглядят объёмнее.
  for (let r = 0; r < ROWS; r++) {
    for (let col = 0; col < COLS; col++) {
      if (MAZE[r][col] !== '#') continue;
      if (!isWallTile(col, r - 1)) {
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(col * TILE - 0.5, r * TILE, TILE + 1, 2);
      }
      if (!isWallTile(col, r + 1)) {
        g.fillStyle = 'rgba(0,0,0,0.20)';
        g.fillRect(col * TILE - 0.5, (r + 1) * TILE - 2.5, TILE + 1, 2.5);
      }
    }
  }

  // Контур стен.
  const path = new Path2D();
  for (let r = 0; r < ROWS; r++) {
    for (let col = 0; col < COLS; col++) {
      if (MAZE[r][col] !== '#') continue;
      const x = col * TILE;
      const y = r * TILE;
      if (!isWallTile(col, r - 1)) { path.moveTo(x, y); path.lineTo(x + TILE, y); }
      if (!isWallTile(col, r + 1)) { path.moveTo(x, y + TILE); path.lineTo(x + TILE, y + TILE); }
      if (!isWallTile(col - 1, r)) { path.moveTo(x, y); path.lineTo(x, y + TILE); }
      if (!isWallTile(col + 1, r)) { path.moveTo(x + TILE, y); path.lineTo(x + TILE, y + TILE); }
    }
  }

  g.save();
  g.lineCap = 'round';
  g.strokeStyle = th.rim;
  g.globalAlpha = 0.16;
  g.lineWidth = 7;
  g.shadowColor = th.glow;
  g.shadowBlur = 16;
  g.stroke(path);
  g.globalAlpha = 1;
  g.lineWidth = 2.2;
  g.shadowBlur = 7;
  g.stroke(path);
  g.restore();

  // Ворота дома проказников.
  g.save();
  g.fillStyle = 'rgba(255, 174, 224, 0.9)';
  g.shadowColor = 'rgba(255, 120, 210, 0.9)';
  g.shadowBlur = 12;
  roundRect(g, GATE.x, GATE.y, GATE.w, 5, 2.5);
  g.fill();
  g.restore();

  return c;
}

function makeDotSprite() {
  const size = 24;
  const { c, g } = makeLayerFor(size, size);
  const cx = size / 2;
  const cy = size / 2;
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 10);
  glow.addColorStop(0, 'rgba(255, 209, 102, 0.55)');
  glow.addColorStop(0.45, 'rgba(255, 167, 38, 0.18)');
  glow.addColorStop(1, 'rgba(255, 167, 38, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#ffce54';
  g.beginPath();
  g.arc(cx, cy, 3.1, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.arc(cx - 1, cy - 1.1, 1.05, 0, TAU);
  g.fill();
  return c;
}

function makeJarSprite() {
  const size = 48;
  const { c, g } = makeLayerFor(size, size);
  drawHoneyJar(g, size / 2, size / 2 + 1, 26, 0);
  return c;
}

function makeLayerFor(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * DPR));
  c.height = Math.max(1, Math.round(h * DPR));
  const g = c.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  return { c, g };
}

function drawHoneyJar(g, x, y, s, t) {
  const pulse = 1 + Math.sin(t * 4) * 0.03;
  g.save();
  g.translate(x, y);
  g.scale(pulse, pulse);
  g.shadowColor = 'rgba(255, 190, 60, 0.85)';
  g.shadowBlur = s * 0.5;

  // крышка
  g.fillStyle = '#8c5a2a';
  roundRect(g, -s * 0.34, -s * 0.52, s * 0.68, s * 0.17, s * 0.06);
  g.fill();
  g.fillStyle = '#b97d3c';
  roundRect(g, -s * 0.3, -s * 0.5, s * 0.6, s * 0.06, s * 0.03);
  g.fill();

  // банка
  const body = g.createLinearGradient(0, -s * 0.38, 0, s * 0.47);
  body.addColorStop(0, '#ffdf8a');
  body.addColorStop(0.45, '#ffb62e');
  body.addColorStop(1, '#e07b00');
  g.fillStyle = body;
  roundRect(g, -s * 0.38, -s * 0.38, s * 0.76, s * 0.84, s * 0.2);
  g.fill();

  // блик
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,0.38)';
  g.beginPath();
  g.ellipse(-s * 0.16, s * 0.02, s * 0.075, s * 0.23, 0.15, 0, TAU);
  g.fill();

  // этикетка с каплей
  g.fillStyle = 'rgba(255, 248, 218, 0.92)';
  roundRect(g, -s * 0.27, -s * 0.02, s * 0.54, s * 0.34, s * 0.08);
  g.fill();
  g.fillStyle = '#d97a00';
  g.beginPath();
  g.moveTo(0, s * 0.015);
  g.bezierCurveTo(s * 0.12, s * 0.13, s * 0.1, s * 0.26, 0, s * 0.27);
  g.bezierCurveTo(-s * 0.1, s * 0.26, -s * 0.12, s * 0.13, 0, s * 0.015);
  g.fill();

  g.restore();
}

function buildAmbient() {
  const rnd = mulberry32(9137 + themeIndex * 131);
  ambientSeeds = [];
  for (let i = 0; i < 42; i++) {
    ambientSeeds.push({
      x: rnd(),
      y: rnd(),
      s: 0.55 + rnd() * 1.5,
      p: rnd() * TAU,
      sp: 0.1 + rnd() * 0.75,
      drift: (rnd() - 0.5) * 0.7
    });
  }
}

function wrapValue(v, size) {
  return ((v % size) + size) % size;
}

function drawAmbient(g, t) {
  const th = theme();
  g.save();
  if (th.ambient === 'firefly') {
    for (const p of ambientSeeds) {
      const x = wrapValue(p.x * W + Math.sin(t * p.sp + p.p) * 26 + t * 5 * p.drift, W);
      const y = wrapValue(p.y * H + Math.cos(t * p.sp * 0.8 + p.p) * 20, H);
      const a = 0.18 + 0.3 * (0.5 + 0.5 * Math.sin(t * 2.2 + p.p));
      g.fillStyle = `rgba(255, 226, 130, ${a * 0.35})`;
      g.beginPath();
      g.arc(x, y, p.s * 2.6, 0, TAU);
      g.fill();
      g.fillStyle = `rgba(255, 246, 190, ${a})`;
      g.beginPath();
      g.arc(x, y, p.s * 0.65, 0, TAU);
      g.fill();
    }
  } else if (th.ambient === 'snow') {
    for (const p of ambientSeeds) {
      const x = wrapValue(p.x * W + Math.sin(t * 0.5 + p.p) * 24, W);
      const y = wrapValue(p.y * H + t * (10 + p.sp * 26), H);
      g.fillStyle = `rgba(220, 245, 255, ${0.12 + p.s * 0.12})`;
      g.beginPath();
      g.arc(x, y, p.s * 0.9, 0, TAU);
      g.fill();
    }
  } else if (th.ambient === 'dust') {
    for (const p of ambientSeeds) {
      const x = wrapValue(p.x * W + t * (16 + p.sp * 30), W);
      const y = wrapValue(p.y * H + Math.sin(t * 0.7 + p.p) * 16, H);
      g.fillStyle = `rgba(255, 209, 130, ${0.08 + p.s * 0.07})`;
      g.beginPath();
      g.arc(x, y, p.s * 0.8, 0, TAU);
      g.fill();
    }
  } else if (th.ambient === 'hive') {
    for (const p of ambientSeeds) {
      const x = wrapValue(p.x * W + Math.sin(t * 0.8 + p.p) * 18, W);
      const y = wrapValue(p.y * H - t * (8 + p.sp * 18), H);
      const a = 0.12 + p.s * 0.1;
      g.fillStyle = p.s > 1.2 ? `rgba(255, 209, 100, ${a})` : `rgba(205, 140, 255, ${a})`;
      g.beginPath();
      g.arc(x, y, p.s * 1.1, 0, TAU);
      g.fill();
    }
  } else if (th.ambient === 'bubble') {
    for (const p of ambientSeeds) {
      const x = wrapValue(p.x * W + Math.sin(t * 0.6 + p.p) * 12, W);
      const y = wrapValue(p.y * H - t * (12 + p.sp * 22), H);
      g.strokeStyle = `rgba(150, 240, 235, ${0.1 + p.s * 0.07})`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, p.s * 1.7, 0, TAU);
      g.stroke();
    }
  } else {
    for (const p of ambientSeeds) {
      const x = wrapValue(p.x * W + t * (18 + p.sp * 40) * (p.drift > 0 ? 1 : -1), W);
      const y = wrapValue(p.y * H + Math.sin(t + p.p) * 10, H);
      g.fillStyle = p.s > 1.2 ? `rgba(141, 255, 224, ${0.12 + p.s * 0.09})` : `rgba(169, 144, 255, ${0.12 + p.s * 0.09})`;
      g.fillRect(x, y, p.s * 1.3, p.s * 1.3);
    }
  }
  g.restore();
}

function drawPellets(g, t) {
  for (const p of pellets) {
    if (p.eaten) continue;
    if (p.type === 'dot') {
      g.drawImage(dotSprite, p.x - 10, p.y - 10, 20, 20);
    } else {
      const pulse = 1 + Math.sin(t * 4.2) * 0.08;
      const s = 34 * pulse;
      g.save();
      g.globalAlpha = 0.55 + 0.2 * Math.sin(t * 4.2);
      g.fillStyle = 'rgba(255, 190, 60, 0.18)';
      g.beginPath();
      g.arc(p.x, p.y, 14 * pulse, 0, TAU);
      g.fill();
      g.restore();
      g.drawImage(jarSprite, p.x - s / 2, p.y - s / 2, s, s);
    }
  }
}

function drawFruit(g, t) {
  if (!fruit) return;
  const bob = Math.sin(fruit.t * 3.2) * 2.4;
  const x = fruit.x;
  const y = fruit.y + bob;
  const alpha = fruit.life < 2 ? 0.45 + 0.45 * Math.sin(t * 12) : 1;
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = 'rgba(255, 209, 102, 0.16)';
  g.beginPath();
  g.arc(x, y, 20 + Math.sin(t * 4) * 2, 0, TAU);
  g.fill();
  drawHoneyJar(g, x, y, 34, t);
  g.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 3; i++) {
    const a = t * 1.5 + i * 2.1;
    const r = 21;
    g.globalAlpha = alpha * (0.35 + 0.35 * Math.sin(t * 4 + i));
    g.beginPath();
    g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, 1.3, 0, TAU);
    g.fill();
  }
  g.restore();
}

function drawEffects(g) {
  for (const p of particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    g.globalAlpha = a;
    g.fillStyle = p.color;
    g.beginPath();
    g.arc(p.x, p.y, p.size * (0.45 + a * 0.7), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const f of floaters) {
    const a = clamp(f.life / f.maxLife, 0, 1);
    g.globalAlpha = a;
    g.font = '800 14px "Trebuchet MS", sans-serif';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.strokeText(f.text, f.x, f.y);
    g.fillStyle = f.color;
    g.fillText(f.text, f.x, f.y);
  }
  g.globalAlpha = 1;
}

function drawBorderGlow(g, t) {
  if (frightTimer > 0) {
    const a = 0.12 + 0.09 * (0.5 + 0.5 * Math.sin(t * 9));
    g.save();
    g.strokeStyle = `rgba(190, 130, 255, ${a})`;
    g.lineWidth = 8;
    g.shadowColor = 'rgba(180, 110, 255, 0.8)';
    g.shadowBlur = 22;
    roundRect(g, 5, 5, W - 10, H - 10, 14);
    g.stroke();
    g.restore();
  }
  if (powerFlash > 0) {
    g.save();
    g.globalAlpha = powerFlash * 0.28;
    g.fillStyle = '#ffe9a8';
    g.fillRect(0, 0, W, H);
    g.restore();
  }
}

function drawBanners(g, t) {
  if (state === 'ready') {
    const title = readyTimer > 0.7 ? 'ПРИГОТОВЬСЯ!' : 'ВПЕРЁД!';
    const sub = `Уровень ${level} · ${theme().name}`;
    banner(g, title, sub, t, '#ffdf8a');
  } else if (state === 'levelclear') {
    const next = THEMES[level % THEMES.length].name;
    banner(g, 'УРОВЕНЬ ПРОЙДЕН!', 'Дальше: ' + next, t, '#b9ffcf');
  }
}

function banner(g, title, subtitle, t, color) {
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const cx = W / 2;
  const cy = H / 2;
  const w = Math.min(W - 64, 430);
  const h = 104;
  const y = cy - h / 2;

  g.fillStyle = 'rgba(4, 16, 11, 0.82)';
  g.strokeStyle = 'rgba(255, 209, 102, 0.28)';
  g.lineWidth = 1.5;
  roundRect(g, cx - w / 2, y, w, h, 20);
  g.fill();
  g.stroke();

  const glow = g.createRadialGradient(cx, cy, 10, cx, cy, w * 0.55);
  glow.addColorStop(0, 'rgba(255, 209, 102, 0.15)');
  glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
  g.fillStyle = glow;
  roundRect(g, cx - w / 2, y, w, h, 20);
  g.fill();

  const pulse = 1 + Math.sin(t * 5) * 0.025;
  g.save();
  g.translate(cx, cy - 12);
  g.scale(pulse, pulse);
  g.font = '900 30px "Trebuchet MS", sans-serif';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.strokeText(title, 0, 0);
  g.fillStyle = color;
  g.shadowColor = 'rgba(255, 200, 80, 0.45)';
  g.shadowBlur = 18;
  g.fillText(title, 0, 0);
  g.restore();

  g.font = '600 13px "Trebuchet MS", sans-serif';
  g.fillStyle = 'rgba(255, 243, 207, 0.7)';
  g.fillText(subtitle, cx, cy + 25);
  g.restore();
}

function drawEntities(g, t) {
  // Сначала проказники, затем Баарен — герой всегда сверху.
  for (const gh of ghosts) {
    drawGhost(g, gh, t);
  }
  drawPlayer(g, t);
}

function render(t) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);

  if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, W, H);
  drawAmbient(ctx, t);
  if (mazeCanvas) ctx.drawImage(mazeCanvas, 0, 0, W, H);

  drawPellets(ctx, t);
  drawFruit(ctx, t);
  drawEntities(ctx, t);
  drawEffects(ctx);
  drawBorderGlow(ctx, t);
  drawBanners(ctx, t);
}

/* ---------- Баарен ---------- */

function drawPlayer(g, t) {
  if (!player) return;

  if (state === 'dying') {
    const p = 1 - clamp(deathTimer / 1.75, 0, 1);
    const scale = 1 - p * 0.6;
    g.save();
    g.translate(player.x, player.y);
    g.rotate(p * Math.PI * 3.2);
    g.scale(scale, scale);
    drawBaaren(g, 0, 0, TILE * 1.55, { x: 0, y: 0 }, 0.1, t, { dead: true });
    g.restore();
    return;
  }

  const moving = player.dir.x || player.dir.y;
  const chomp = moving ? 0.48 + 0.42 * Math.sin(player.anim * 1.9) : 0.22 + 0.1 * Math.sin(t * 2.2);
  const bob = moving ? Math.sin(player.anim * 1.9) * 1.2 : Math.sin(t * 2.4) * 1.1;
  drawBaaren(g, player.x, player.y + bob, TILE * 1.62, player.dir, chomp, t, {});
}

function drawBaaren(g, x, y, s, dir, chomp, t, opts = {}) {
  const facing = dir && dir.x < 0 ? -1 : 1;
  const dead = !!opts.dead;
  const mini = !!opts.mini;
  const lookX = dir ? dir.x * facing : 0;
  const lookY = dir ? dir.y : 0;
  const mouth = dead ? 0.8 : clamp(chomp, 0, 1);

  g.save();
  g.translate(x, y);

  if (!mini) {
    // мягкое золотое сияние
    const aura = g.createRadialGradient(0, 0, s * 0.12, 0, 0, s * 0.8);
    aura.addColorStop(0, 'rgba(255, 205, 90, 0.16)');
    aura.addColorStop(1, 'rgba(255, 205, 90, 0)');
    g.fillStyle = aura;
    g.beginPath();
    g.arc(0, 0, s * 0.8, 0, TAU);
    g.fill();

    g.fillStyle = 'rgba(0,0,0,0.26)';
    g.beginPath();
    g.ellipse(0, s * 0.48, s * 0.35, s * 0.1, 0, 0, TAU);
    g.fill();
  }

  g.scale(facing, 1);

  // Рюкзак
  const pack = g.createLinearGradient(-s * 0.5, -s * 0.2, -s * 0.2, s * 0.3);
  pack.addColorStop(0, '#3fb8a2');
  pack.addColorStop(1, '#1d7b72');
  g.fillStyle = pack;
  roundRect(g, -s * 0.52, -s * 0.17, s * 0.3, s * 0.43, s * 0.1);
  g.fill();
  g.strokeStyle = 'rgba(6, 45, 40, 0.5)';
  g.lineWidth = s * 0.025;
  g.stroke();

  // Лапы
  const pawLift = Math.sin(t * 10) * s * 0.018;
  g.fillStyle = '#8d5a32';
  g.beginPath();
  g.ellipse(-s * 0.17, s * 0.47 - pawLift, s * 0.11, s * 0.06, 0, 0, TAU);
  g.ellipse(s * 0.17, s * 0.47 + pawLift, s * 0.11, s * 0.06, 0, 0, TAU);
  g.fill();

  // Уши
  g.fillStyle = '#9c6438';
  g.beginPath();
  g.arc(-s * 0.3, -s * 0.35, s * 0.145, 0, TAU);
  g.arc(s * 0.3, -s * 0.35, s * 0.145, 0, TAU);
  g.fill();
  g.fillStyle = '#e2ac78';
  g.beginPath();
  g.arc(-s * 0.3, -s * 0.35, s * 0.078, 0, TAU);
  g.arc(s * 0.3, -s * 0.35, s * 0.078, 0, TAU);
  g.fill();

  // Голова
  const fur = g.createRadialGradient(-s * 0.16, -s * 0.2, s * 0.04, 0, 0.02 * s, s * 0.5);
  fur.addColorStop(0, '#c98a55');
  fur.addColorStop(0.6, '#a86538');
  fur.addColorStop(1, '#7c4628');
  g.fillStyle = fur;
  g.beginPath();
  g.arc(0, -s * 0.02, s * 0.43, 0, TAU);
  g.fill();
  g.strokeStyle = '#5d321c';
  g.lineWidth = s * 0.032;
  g.stroke();

  // Мордочка
  const muzzle = g.createLinearGradient(0, s * 0.02, 0, s * 0.28);
  muzzle.addColorStop(0, '#ffe6c4');
  muzzle.addColorStop(1, '#e9bd8c');
  g.fillStyle = muzzle;
  g.beginPath();
  g.ellipse(0, s * 0.13, s * 0.22, s * 0.16, 0, 0, TAU);
  g.fill();

  // Щёчки
  g.fillStyle = 'rgba(240, 120, 100, 0.22)';
  g.beginPath();
  g.ellipse(-s * 0.25, s * 0.12, s * 0.07, s * 0.045, 0, 0, TAU);
  g.ellipse(s * 0.25, s * 0.12, s * 0.07, s * 0.045, 0, 0, TAU);
  g.fill();

  // Глаза
  g.fillStyle = '#fff6e6';
  g.beginPath();
  g.ellipse(-s * 0.145, -s * 0.09, s * 0.085, s * 0.1, 0, 0, TAU);
  g.ellipse(s * 0.145, -s * 0.09, s * 0.085, s * 0.1, 0, 0, TAU);
  g.fill();

  if (dead) {
    g.strokeStyle = '#3a2113';
    g.lineWidth = s * 0.038;
    g.lineCap = 'round';
    for (const ex of [-s * 0.145, s * 0.145]) {
      g.beginPath();
      g.moveTo(ex - s * 0.045, -s * 0.135);
      g.lineTo(ex + s * 0.045, -s * 0.045);
      g.moveTo(ex + s * 0.045, -s * 0.135);
      g.lineTo(ex - s * 0.045, -s * 0.045);
      g.stroke();
    }
  } else {
    g.fillStyle = '#2e1a0f';
    g.beginPath();
    g.arc(-s * 0.145 + lookX * s * 0.028, -s * 0.09 + lookY * s * 0.022, s * 0.046, 0, TAU);
    g.arc(s * 0.145 + lookX * s * 0.028, -s * 0.09 + lookY * s * 0.022, s * 0.046, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.arc(-s * 0.155 + lookX * s * 0.028, -s * 0.105 + lookY * s * 0.022, s * 0.015, 0, TAU);
    g.arc(s * 0.135 + lookX * s * 0.028, -s * 0.105 + lookY * s * 0.022, s * 0.015, 0, TAU);
    g.fill();
  }

  // Брови
  g.strokeStyle = '#5d321c';
  g.lineWidth = s * 0.028;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-s * 0.22, -s * 0.235);
  g.quadraticCurveTo(-s * 0.15, -s * 0.27, -s * 0.08, -s * 0.24);
  g.moveTo(s * 0.08, -s * 0.24);
  g.quadraticCurveTo(s * 0.15, -s * 0.27, s * 0.22, -s * 0.235);
  g.stroke();

  // Нос
  g.fillStyle = '#3c2415';
  g.beginPath();
  g.ellipse(0, s * 0.085, s * 0.062, s * 0.047, 0, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.4)';
  g.beginPath();
  g.arc(-s * 0.018, s * 0.07, s * 0.014, 0, TAU);
  g.fill();

  // Рот
  const mouthH = s * (0.012 + mouth * 0.048);
  g.fillStyle = '#4a2518';
  g.beginPath();
  g.ellipse(0, s * 0.2, s * 0.095, mouthH, 0, 0, TAU);
  g.fill();
  if (mouth > 0.3 && !dead) {
    g.fillStyle = '#e07a72';
    g.beginPath();
    g.ellipse(0, s * 0.2 + mouthH * 0.35, s * 0.05, mouthH * 0.35, 0, 0, TAU);
    g.fill();
  }

  // Шарф
  g.fillStyle = '#e2603c';
  roundRect(g, -s * 0.25, s * 0.31, s * 0.5, s * 0.085, s * 0.04);
  g.fill();
  g.fillStyle = '#c74a2b';
  roundRect(g, s * 0.1, s * 0.35, s * 0.12, s * 0.16, s * 0.04);
  g.fill();
  g.fillStyle = '#f08a5d';
  g.fillRect(-s * 0.23, s * 0.325, s * 0.46, s * 0.02);

  g.restore();
}

/* ---------- Проказники ---------- */

function drawGhost(g, gh, t) {
  if (gh.state === 'eaten') {
    drawEatenEyes(g, gh, t);
    return;
  }

  const bob = Math.sin(t * 6 + gh.phase) * 1.2;
  const x = gh.x;
  const y = gh.y + bob;

  if (gh.state === 'house') {
    drawEnemy(g, gh, x, y, TILE * 1.45, t);
    return;
  }

  if (frightTimer > 0) {
    const flash = frightTimer < 2 && Math.floor(t * 10) % 2 === 0;
    drawScared(g, gh, x, y, TILE * 1.48, t, flash);
  } else {
    drawEnemy(g, gh, x, y, TILE * 1.45, t);
  }
}

function drawEnemy(g, gh, x, y, s, t) {
  const facing = gh.dir && gh.dir.x < 0 ? -1 : 1;
  const lookLocalX = gh.dir ? gh.dir.x * facing : 1;
  const lookY = gh.dir ? gh.dir.y : 0;
  const color = gh.def && gh.def.color ? gh.def.color : '#ffffff';

  g.save();
  g.translate(x, y);

  const aura = g.createRadialGradient(0, 0, s * 0.1, 0, 0, s * 0.62);
  aura.addColorStop(0, hexToRgba(color, 0.2));
  aura.addColorStop(1, hexToRgba(color, 0));
  g.fillStyle = aura;
  g.beginPath();
  g.arc(0, 0, s * 0.62, 0, TAU);
  g.fill();

  g.fillStyle = 'rgba(0,0,0,0.24)';
  g.beginPath();
  g.ellipse(0, s * 0.46, s * 0.3, s * 0.09, 0, 0, TAU);
  g.fill();

  g.scale(facing, 1);

  if (gh.kind === 'penguin') drawPenguin(g, s, t, gh, lookLocalX, lookY);
  else if (gh.kind === 'croc') drawCroc(g, s, t, gh, lookLocalX, lookY);
  else if (gh.kind === 'bat') drawBat(g, s, t, gh, lookLocalX, lookY);
  else drawSnowman(g, s, t, gh, lookLocalX, lookY);

  g.restore();
}

function drawPenguin(g, s, t, gh, lookX, lookY) {
  const flap = Math.sin(t * 8 + gh.phase) * s * 0.05;
  const step = Math.sin(t * 9 + gh.phase) * s * 0.02;

  // лапки
  g.fillStyle = '#f0a13c';
  g.beginPath();
  g.ellipse(-s * 0.17, s * 0.43 + step, s * 0.12, s * 0.055, 0.15, 0, TAU);
  g.ellipse(s * 0.17, s * 0.43 - step, s * 0.12, s * 0.055, -0.15, 0, TAU);
  g.fill();

  // ласты
  g.fillStyle = '#16283a';
  g.beginPath();
  g.ellipse(-s * 0.39, s * 0.06 + flap, s * 0.1, s * 0.25, 0.32, 0, TAU);
  g.ellipse(s * 0.39, s * 0.06 - flap, s * 0.1, s * 0.25, -0.32, 0, TAU);
  g.fill();

  // тело
  const body = g.createRadialGradient(-s * 0.14, -s * 0.18, s * 0.05, 0, 0, s * 0.55);
  body.addColorStop(0, '#38546b');
  body.addColorStop(0.6, '#1d3347');
  body.addColorStop(1, '#101e2b');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(0, 0, s * 0.41, s * 0.46, 0, 0, TAU);
  g.fill();

  // животик
  g.fillStyle = '#f3fbff';
  g.beginPath();
  g.ellipse(0, s * 0.08, s * 0.28, s * 0.32, 0, 0, TAU);
  g.fill();

  // глазки
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(-s * 0.13, -s * 0.13, s * 0.09, s * 0.105, 0, 0, TAU);
  g.ellipse(s * 0.13, -s * 0.13, s * 0.09, s * 0.105, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#132433';
  g.beginPath();
  g.arc(-s * 0.13 + lookX * s * 0.022, -s * 0.13 + lookY * s * 0.018, s * 0.047, 0, TAU);
  g.arc(s * 0.13 + lookX * s * 0.022, -s * 0.13 + lookY * s * 0.018, s * 0.047, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.arc(-s * 0.145 + lookX * s * 0.022, -s * 0.15 + lookY * s * 0.018, s * 0.014, 0, TAU);
  g.arc(s * 0.115 + lookX * s * 0.022, -s * 0.15 + lookY * s * 0.018, s * 0.014, 0, TAU);
  g.fill();

  // клюв
  g.fillStyle = '#ffa62b';
  g.beginPath();
  g.moveTo(-s * 0.09, s * 0.03);
  g.quadraticCurveTo(0, -s * 0.01, s * 0.09, s * 0.03);
  g.lineTo(0, s * 0.15);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(140,70,0,0.35)';
  g.lineWidth = s * 0.02;
  g.stroke();

  // шарфик
  g.fillStyle = '#4bc8e6';
  roundRect(g, -s * 0.26, s * 0.25, s * 0.52, s * 0.09, s * 0.04);
  g.fill();
  g.fillStyle = '#2aa5c4';
  roundRect(g, s * 0.1, s * 0.3, s * 0.11, s * 0.16, s * 0.04);
  g.fill();

  // румянец
  g.fillStyle = 'rgba(255, 130, 150, 0.25)';
  g.beginPath();
  g.ellipse(-s * 0.26, s * 0.02, s * 0.055, s * 0.035, 0, 0, TAU);
  g.ellipse(s * 0.26, s * 0.02, s * 0.055, s * 0.035, 0, 0, TAU);
  g.fill();
}

function drawCroc(g, s, t, gh, lookX, lookY) {
  const step = Math.sin(t * 8 + gh.phase) * s * 0.018;

  // лапки
  g.fillStyle = '#2f7d3d';
  g.beginPath();
  g.ellipse(-s * 0.2, s * 0.42 + step, s * 0.12, s * 0.05, 0, 0, TAU);
  g.ellipse(s * 0.2, s * 0.42 - step, s * 0.12, s * 0.05, 0, 0, TAU);
  g.fill();

  // хвост
  g.fillStyle = '#3b9449';
  g.beginPath();
  g.moveTo(-s * 0.34, s * 0.14);
  g.quadraticCurveTo(-s * 0.63, s * 0.2 + Math.sin(t * 6 + gh.phase) * s * 0.04, -s * 0.48, s * 0.35);
  g.quadraticCurveTo(-s * 0.43, s * 0.2, -s * 0.24, s * 0.24);
  g.closePath();
  g.fill();

  // тело
  const body = g.createRadialGradient(-s * 0.15, -s * 0.2, s * 0.04, 0, 0, s * 0.55);
  body.addColorStop(0, '#82d86f');
  body.addColorStop(0.55, '#52a94a');
  body.addColorStop(1, '#2d7135');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(0, 0, s * 0.42, s * 0.37, 0, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(20,70,25,0.5)';
  g.lineWidth = s * 0.025;
  g.stroke();

  // морда
  g.fillStyle = '#9ce07c';
  g.beginPath();
  g.ellipse(s * 0.16, s * 0.14, s * 0.32, s * 0.17, 0.08, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(20,70,25,0.4)';
  g.stroke();

  // зубы
  g.fillStyle = '#fffdf2';
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const x = -s * 0.02 + i * s * 0.1;
    const y = s * 0.2;
    g.moveTo(x, y);
    g.lineTo(x + s * 0.045, y);
    g.lineTo(x + s * 0.022, y + s * 0.08);
    g.closePath();
  }
  g.fill();

  // ноздри
  g.fillStyle = '#2d7135';
  g.beginPath();
  g.arc(s * 0.4, s * 0.06, s * 0.022, 0, TAU);
  g.arc(s * 0.31, s * 0.055, s * 0.022, 0, TAU);
  g.fill();

  // глаза-бугорки
  g.fillStyle = '#52a94a';
  g.beginPath();
  g.arc(-s * 0.13, -s * 0.28, s * 0.15, 0, TAU);
  g.arc(s * 0.17, -s * 0.3, s * 0.15, 0, TAU);
  g.fill();
  g.fillStyle = '#fff7c9';
  g.beginPath();
  g.ellipse(-s * 0.13, -s * 0.29, s * 0.1, s * 0.11, 0, 0, TAU);
  g.ellipse(s * 0.17, -s * 0.31, s * 0.1, s * 0.11, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#1d3b1c';
  g.beginPath();
  g.arc(-s * 0.13 + lookX * s * 0.025, -s * 0.29 + lookY * s * 0.02, s * 0.042, 0, TAU);
  g.arc(s * 0.17 + lookX * s * 0.025, -s * 0.31 + lookY * s * 0.02, s * 0.042, 0, TAU);
  g.fill();

  // гребешки
  g.fillStyle = '#2d7135';
  for (let i = 0; i < 3; i++) {
    const x = -s * 0.32 + i * s * 0.13;
    g.beginPath();
    g.moveTo(x, -s * 0.3);
    g.lineTo(x + s * 0.05, -s * 0.43);
    g.lineTo(x + s * 0.1, -s * 0.3);
    g.closePath();
    g.fill();
  }
}

function drawBat(g, s, t, gh, lookX, lookY) {
  const flap = Math.sin(t * 10 + gh.phase) * s * 0.18;

  // крылья
  g.fillStyle = '#7137a0';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(side * s * 0.22, -s * 0.12);
    g.quadraticCurveTo(side * s * 0.52, -s * 0.4 - flap, side * s * 0.68, -s * 0.02 - flap);
    g.quadraticCurveTo(side * s * 0.52, s * 0.03, side * s * 0.46, s * 0.2);
    g.quadraticCurveTo(side * s * 0.36, s * 0.06, side * s * 0.24, s * 0.16);
    g.closePath();
    g.fill();
  }

  // ушки
  g.fillStyle = '#8147b5';
  g.beginPath();
  g.moveTo(-s * 0.27, -s * 0.24);
  g.lineTo(-s * 0.33, -s * 0.5);
  g.lineTo(-s * 0.09, -s * 0.32);
  g.closePath();
  g.moveTo(s * 0.27, -s * 0.24);
  g.lineTo(s * 0.33, -s * 0.5);
  g.lineTo(s * 0.09, -s * 0.32);
  g.closePath();
  g.fill();
  g.fillStyle = '#5b2b82';
  g.beginPath();
  g.moveTo(-s * 0.24, -s * 0.28);
  g.lineTo(-s * 0.28, -s * 0.43);
  g.lineTo(-s * 0.14, -s * 0.32);
  g.closePath();
  g.moveTo(s * 0.24, -s * 0.28);
  g.lineTo(s * 0.28, -s * 0.43);
  g.lineTo(s * 0.14, -s * 0.32);
  g.closePath();
  g.fill();

  // тело
  const body = g.createRadialGradient(-s * 0.13, -s * 0.18, s * 0.04, 0, 0, s * 0.52);
  body.addColorStop(0, '#b16fe8');
  body.addColorStop(0.55, '#8a4cc4');
  body.addColorStop(1, '#5e2c8e');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(0, s * 0.02, s * 0.38, s * 0.4, 0, 0, TAU);
  g.fill();

  // глазки
  g.fillStyle = '#ffe680';
  g.beginPath();
  g.ellipse(-s * 0.14, -s * 0.05, s * 0.085, s * 0.1, 0, 0, TAU);
  g.ellipse(s * 0.14, -s * 0.05, s * 0.085, s * 0.1, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#3a1250';
  g.beginPath();
  g.arc(-s * 0.14 + lookX * s * 0.024, -s * 0.05 + lookY * s * 0.02, s * 0.045, 0, TAU);
  g.arc(s * 0.14 + lookX * s * 0.024, -s * 0.05 + lookY * s * 0.02, s * 0.045, 0, TAU);
  g.fill();

  // носик
  g.fillStyle = '#4b1c6d';
  g.beginPath();
  g.moveTo(0, s * 0.08);
  g.lineTo(-s * 0.05, s * 0.14);
  g.lineTo(s * 0.05, s * 0.14);
  g.closePath();
  g.fill();

  // клычки
  g.fillStyle = '#fff8e7';
  g.beginPath();
  g.moveTo(-s * 0.09, s * 0.18);
  g.lineTo(-s * 0.06, s * 0.27);
  g.lineTo(-s * 0.03, s * 0.18);
  g.closePath();
  g.moveTo(s * 0.09, s * 0.18);
  g.lineTo(s * 0.06, s * 0.27);
  g.lineTo(s * 0.03, s * 0.18);
  g.closePath();
  g.fill();
}

function drawSnowman(g, s, t, gh, lookX, lookY) {
  const sway = Math.sin(t * 5 + gh.phase) * s * 0.03;

  // веточки-ручки
  g.strokeStyle = '#7a4a24';
  g.lineWidth = s * 0.035;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-s * 0.3, -s * 0.08);
  g.lineTo(-s * 0.48, -s * 0.24 + sway);
  g.moveTo(-s * 0.42, -s * 0.2);
  g.lineTo(-s * 0.49, -s * 0.13);
  g.moveTo(s * 0.3, -s * 0.08);
  g.lineTo(s * 0.48, -s * 0.24 - sway);
  g.moveTo(s * 0.42, -s * 0.2);
  g.lineTo(s * 0.49, -s * 0.13);
  g.stroke();

  // нижний шар
  const snow = g.createRadialGradient(-s * 0.1, -s * 0.15, s * 0.06, 0, 0, s * 0.56);
  snow.addColorStop(0, '#ffffff');
  snow.addColorStop(0.65, '#e8f4fb');
  snow.addColorStop(1, '#b9d4e2');
  g.fillStyle = snow;
  g.beginPath();
  g.arc(0, s * 0.19, s * 0.33, 0, TAU);
  g.arc(0, -s * 0.2, s * 0.27, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(120,160,180,0.35)';
  g.lineWidth = s * 0.022;
  g.stroke();

  // шарф
  g.fillStyle = '#4b8fd6';
  roundRect(g, -s * 0.23, -s * 0.01, s * 0.46, s * 0.085, s * 0.035);
  g.fill();
  g.fillStyle = '#3572b0';
  roundRect(g, s * 0.08, s * 0.04, s * 0.11, s * 0.17, s * 0.035);
  g.fill();

  // глазки-угольки
  g.fillStyle = '#26343d';
  g.beginPath();
  g.arc(-s * 0.09, -s * 0.25, s * 0.035, 0, TAU);
  g.arc(s * 0.09, -s * 0.25, s * 0.035, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.beginPath();
  g.arc(-s * 0.1, -s * 0.26, s * 0.01, 0, TAU);
  g.arc(s * 0.08, -s * 0.26, s * 0.01, 0, TAU);
  g.fill();

  // морковка
  g.fillStyle = '#ff8f2e';
  g.beginPath();
  g.moveTo(-s * 0.01 + lookX * s * 0.01, -s * 0.2 + lookY * s * 0.008);
  g.lineTo(s * 0.24, -s * 0.15);
  g.lineTo(-s * 0.01, -s * 0.13);
  g.closePath();
  g.fill();

  // пуговки
  g.fillStyle = '#26343d';
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.arc(0, s * (0.1 + i * 0.1), s * 0.025, 0, TAU);
    g.fill();
  }

  // улыбка
  g.strokeStyle = '#26343d';
  g.lineWidth = s * 0.022;
  g.beginPath();
  g.arc(0, -s * 0.17, s * 0.08, 0.25 * Math.PI, 0.75 * Math.PI);
  g.stroke();
}

function drawScared(g, gh, x, y, s, t, flash) {
  const bodyColor = flash ? '#f2f7ff' : '#b783ff';
  const shade = flash ? '#c9dcf2' : '#7c3bd6';

  g.save();
  g.translate(x, y);

  const aura = g.createRadialGradient(0, 0, s * 0.1, 0, 0, s * 0.7);
  aura.addColorStop(0, flash ? 'rgba(255,255,255,0.25)' : 'rgba(170, 100, 255, 0.3)');
  aura.addColorStop(1, 'rgba(170, 100, 255, 0)');
  g.fillStyle = aura;
  g.beginPath();
  g.arc(0, 0, s * 0.7, 0, TAU);
  g.fill();

  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath();
  g.ellipse(0, s * 0.5, s * 0.31, s * 0.09, 0, 0, TAU);
  g.fill();

  const wobble = Math.sin(t * 10 + gh.phase) * s * 0.02;
  const r = s * 0.42;

  const body = g.createLinearGradient(0, -r, 0, r * 1.2);
  body.addColorStop(0, bodyColor);
  body.addColorStop(1, shade);

  g.fillStyle = body;
  g.beginPath();
  g.arc(0, -s * 0.03, r, Math.PI, 0, false);
  g.lineTo(r, s * 0.2);
  const waves = 4;
  for (let i = 0; i < waves; i++) {
    const x0 = r - (r * 2 / waves) * i;
    const x1 = x0 - (r * 2 / waves);
    const waveY = s * 0.2 + (i % 2 === 0 ? s * 0.045 : -s * 0.02) + wobble;
    g.quadraticCurveTo((x0 + x1) / 2, s * 0.34 + (i % 2 === 0 ? 0 : s * 0.03), x1, waveY);
  }
  g.closePath();
  g.fill();
  g.strokeStyle = flash ? 'rgba(150, 180, 210, 0.55)' : 'rgba(80, 30, 140, 0.5)';
  g.lineWidth = s * 0.03;
  g.stroke();

  // глаза
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(-s * 0.14, -s * 0.06, s * 0.095, s * 0.12, 0, 0, TAU);
  g.ellipse(s * 0.14, -s * 0.06, s * 0.095, s * 0.12, 0, 0, TAU);
  g.fill();
  g.fillStyle = flash ? '#5a7290' : '#5b2a86';
  g.beginPath();
  g.arc(-s * 0.14 + Math.sin(t * 3) * s * 0.012, -s * 0.05, s * 0.042, 0, TAU);
  g.arc(s * 0.14 + Math.sin(t * 3) * s * 0.012, -s * 0.05, s * 0.042, 0, TAU);
  g.fill();

  // испуганные брови
  g.strokeStyle = flash ? '#6b8099' : '#4b1c73';
  g.lineWidth = s * 0.026;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-s * 0.22, -s * 0.24);
  g.lineTo(-s * 0.08, -s * 0.18);
  g.moveTo(s * 0.22, -s * 0.24);
  g.lineTo(s * 0.08, -s * 0.18);
  g.stroke();

  // волнистый рот
  g.strokeStyle = flash ? '#6b8099' : '#4b1c73';
  g.lineWidth = s * 0.03;
  g.beginPath();
  for (let i = 0; i <= 6; i++) {
    const px = -s * 0.16 + (s * 0.32 / 6) * i;
    const py = s * 0.21 + (i % 2 === 0 ? -s * 0.025 : s * 0.025);
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();

  // капельки пота
  g.fillStyle = 'rgba(130, 220, 255, 0.9)';
  g.beginPath();
  g.moveTo(-s * 0.34, -s * 0.28);
  g.quadraticCurveTo(-s * 0.29, -s * 0.2, -s * 0.34, -s * 0.16);
  g.quadraticCurveTo(-s * 0.39, -s * 0.2, -s * 0.34, -s * 0.28);
  g.fill();

  g.restore();
}

function drawEatenEyes(g, gh, t) {
  const dx = HOUSE_CENTER.x * TILE - gh.x;
  const dy = HOUSE_CENTER.y * TILE - gh.y;
  const a = Math.atan2(dy, dx);
  const lookX = Math.cos(a) * 2.4;
  const lookY = Math.sin(a) * 2.4;

  g.save();
  g.translate(gh.x, gh.y);
  g.fillStyle = 'rgba(120, 190, 255, 0.25)';
  g.beginPath();
  g.arc(0, 0, TILE * 0.5, 0, TAU);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(-5.4, -1, 5.2, 6.4, 0, 0, TAU);
  g.ellipse(5.4, -1, 5.2, 6.4, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#4b8fd6';
  g.beginPath();
  g.arc(-5.4 + lookX, -1 + lookY, 2.5, 0, TAU);
  g.arc(5.4 + lookX, -1 + lookY, 2.5, 0, TAU);
  g.fill();
  g.restore();
}

function hexToRgba(hex, alpha) {
  if (!hex || hex[0] !== '#') return `rgba(255,255,255,${alpha})`;
  const h = hex.slice(1);
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/* ---------- Портреты персонажей ---------- */

function renderPortraits() {
  document.querySelectorAll('[data-portrait]').forEach((c) => {
    const g = c.getContext('2d');
    const w = c.width;
    const h = c.height;
    g.clearRect(0, 0, w, h);
    const kind = c.dataset.portrait;

    if (kind === 'baaren') {
      drawBaaren(g, w / 2, h / 2 + 8, w * 0.78, { x: 1, y: 0 }, 0.42, 0.8);
      return;
    }

    const def = GHOST_DEFS.find((d) => d.kind === kind) || GHOST_DEFS[0];
    const fake = {
      kind,
      dir: { x: 1, y: 0 },
      phase: 0.7,
      def
    };
    drawEnemy(g, fake, w / 2, h / 2 + 4, w * 0.78, 0.8);
  });

  const brand = document.getElementById('brandPortrait');
  if (brand) {
    const g = brand.getContext('2d');
    g.clearRect(0, 0, brand.width, brand.height);
    drawBaaren(g, brand.width / 2, brand.height / 2 + 4, brand.width * 0.84, { x: 1, y: 0 }, 0.3, 0.6, { mini: true });
  }
}

/* ---------- Запуск ---------- */

function init() {
  score = 0;
  level = 1;
  themeIndex = 0;
  state = 'menu';
  lives = DIFFICULTIES[difficultyKey].lives;

  applyDifficulty(difficultyKey);
  updateSoundButton();
  updateSafeModeUI();
  renderPortraits();
  updateHUD();
  showOverlay('start');
  bindInput();

  lastFrame = performance.now();
  requestAnimationFrame(loop);
}

function loop(now) {
  const dt = Math.min((now - lastFrame) / 1000 || 0, 0.05);
  lastFrame = now;
  update(dt);
  render(visualTime);
  requestAnimationFrame(loop);
}

window.addEventListener('beforeunload', () => {
  saveNumber(highScoreKey(), highScore);
});

init();






