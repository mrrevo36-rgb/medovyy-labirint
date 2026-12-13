/* Супер Медведь: Ловец мёда — аркада на ловкость.
   Самостоятельная страница: работает офлайн, без внешних ассетов. */

'use strict';

/* ---------- Утилиты ---------- */

function $(id) {
  return document.getElementById(id);
}

function loadNumber(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  } catch (err) {
    return fallback;
  }
}

function saveNumber(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch (err) {
    /* localStorage может быть недоступен */
  }
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    /* localStorage может быть недоступен */
  }
}

function loadText(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? raw : fallback;
  } catch (err) {
    return fallback;
  }
}

function saveText(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch (err) {
    /* localStorage может быть недоступен */
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/* ---------- Звук (общий ключ «без звука» с другими играми) ---------- */

let muted = loadNumber('sba-pacman-muted', 0) === 1;
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function beep(freq, duration, delay, type, volume) {
  if (muted) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + (delay || 0);
  osc.type = type || 'triangle';
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume || 0.12, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

const sfx = {
  jar() {
    beep(660, 0.09, 0, 'triangle', 0.1);
  },
  star() {
    beep(784, 0.1, 0, 'triangle', 0.1);
    beep(1047, 0.14, 0.08, 'triangle', 0.1);
  },
  hurt() {
    beep(200, 0.2, 0, 'sawtooth', 0.07);
  },
  over() {
    const notes = [392, 330, 262, 196];
    notes.forEach((f, i) => beep(f, 0.2, i * 0.14, 'triangle', 0.1));
  },
  click() {
    beep(440, 0.05, 0, 'triangle', 0.06);
  }
};

function buzz(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (err) {
    /* вибрация может быть недоступна */
  }
}

/* ---------- Персонажи и сложность ---------- */

const PRANKSTERS = ['🐧', '🐊', '🐭', '⛄'];

const LEVELS = {
  easy:   { fall: 120, spawn: 1100, pranksterChance: 0.16, starChance: 0.07, lives: 5, label: 'Лёгкий' },
  medium: { fall: 175, spawn: 900,  pranksterChance: 0.26, starChance: 0.06, lives: 3, label: 'Средний' },
  hard:   { fall: 235, spawn: 750,  pranksterChance: 0.36, starChance: 0.05, lives: 3, label: 'Сложный' }
};

const DIFF_KEY = 'sba-catcher-difficulty';
const BEST_KEY = 'sba-catcher-best-';

/* ---------- Состояние ---------- */

function loadDifficulty() {
  try {
    const raw = localStorage.getItem(DIFF_KEY);
    if (raw && LEVELS[raw]) return raw;
  } catch (err) {
    /* localStorage может быть недоступен */
  }
  return 'medium';
}

let difficultyKey = loadDifficulty();

let items = [];
let score = 0;
let lives = 0;
let playing = false;
let paused = false;
let spawnTimer = 0;
let shakeUntil = 0;

let bearX = 0.5;      // доля ширины поля
let targetX = 0.5;    // куда тянем палец/клавиши
let keysHeld = { left: false, right: false };

function saveDifficulty() {
  try {
    localStorage.setItem(DIFF_KEY, difficultyKey);
  } catch (err) {
    /* localStorage может быть недоступен */
  }
}

/* ---------- Элементы ---------- */

const el = {
  stage: $('catchStage'),
  field: $('catchField'),
  bear: $('catchBear'),
  overlay: $('overlay'),
  panelStart: $('panelStart'),
  panelOver: $('panelOver'),
  panelBoard: $('panelBoard'),
  startBtn: $('startBtn'),
  againBtn: $('againBtn'),
  menuBtn: $('menuBtn'),
  hubBtn: $('hubBtn'),
  restartBtn: $('restartBtn'),
  pauseBtn: $('pauseBtn'),
  soundBtn: $('soundBtn'),
  scoreCount: $('scoreCount'),
  levelCount: $('levelCount'),
  livesCount: $('livesCount'),
  bestCount: $('bestCount'),
  overEyebrow: $('overEyebrow'),
  overTitle: $('overTitle'),
  overText: $('overText'),
  finalScore: $('finalScore'),
  finalLevel: $('finalLevel'),
  finalBest: $('finalBest'),
  boardBtn: $('boardBtn'),
  boardBackBtn: $('boardBackBtn'),
  boardList: $('boardList'),
  boardEmpty: $('boardEmpty'),
  boardError: $('boardError'),
  boardSubmit: $('boardSubmit'),
  nickname: $('nickname'),
  saveScoreBtn: $('saveScoreBtn'),
  boardStatus: $('boardStatus')
};

/* ---------- Рекорды ---------- */

function bestKey() {
  return BEST_KEY + difficultyKey;
}

function getBest() {
  return loadNumber(bestKey(), 0);
}

function updateBestBadge() {
  const best = getBest();
  el.bestCount.textContent = best > 0 ? String(best) : '—';
}

function currentLevel() {
  return 1 + Math.floor(score / 10);
}

function updateHud() {
  el.scoreCount.textContent = String(score);
  el.levelCount.textContent = String(currentLevel());
  el.livesCount.textContent = lives > 0 ? '❤'.repeat(lives) : '—';
}

/* ---------- Размеры поля ---------- */

function stageSize() {
  const rect = el.field.getBoundingClientRect();
  return { w: rect.width, h: rect.height };
}

function itemSize() {
  return window.matchMedia('(max-width: 480px)').matches ? 26 : 30;
}

function bearWidth() {
  return window.matchMedia('(max-width: 480px)').matches ? 48 : 58;
}

/* ---------- Предметы ---------- */

function makeItem(type, emoji) {
  const size = stageSize();
  const span = document.createElement('span');
  span.className = 'catch-item' + (type === 'prankster' ? ' catch-item--prankster' : type === 'star' ? ' catch-item--star' : '');
  span.textContent = emoji;
  const item = {
    el: span,
    type,
    x: 0.06 + Math.random() * 0.88, // доля ширины
    y: -0.06,                        // доля высоты
    vx: (Math.random() - 0.5) * 0.06,
    sway: Math.random() * Math.PI * 2
  };
  el.field.appendChild(span);
  return item;
}

function spawnItem() {
  const level = LEVELS[difficultyKey];
  const roll = Math.random();
  if (roll < level.pranksterChance) {
    items.push(makeItem('prankster', PRANKSTERS[Math.floor(Math.random() * PRANKSTERS.length)]));
  } else if (roll < level.pranksterChance + level.starChance) {
    items.push(makeItem('star', '⭐'));
  } else {
    items.push(makeItem('jar', '🍯'));
  }
}

function removeItem(item) {
  item.el.remove();
  const index = items.indexOf(item);
  if (index !== -1) items.splice(index, 1);
}

function clearItems() {
  items.forEach((item) => item.el.remove());
  items = [];
}

function popText(x, y, text, bad) {
  const pop = document.createElement('span');
  pop.className = 'catch-pop' + (bad ? ' catch-pop--bad' : '');
  pop.textContent = text;
  const size = stageSize();
  pop.style.left = (x * size.w - 14) + 'px';
  pop.style.top = (y * size.h - 10) + 'px';
  el.field.appendChild(pop);
  setTimeout(() => pop.remove(), 720);
}

/* ---------- Игровой цикл ---------- */

let lastFrame = 0;

function tick(now) {
  requestAnimationFrame(tick);
  if (!lastFrame) {
    lastFrame = now;
    return;
  }
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  moveBear(dt);

  if (!playing || paused) return;

  const level = LEVELS[difficultyKey];
  const lvl = currentLevel();
  const speedMul = 1 + (lvl - 1) * 0.07;

  // спавн
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnItem();
    const interval = level.spawn / 1000 * Math.max(0.55, 1 - (lvl - 1) * 0.05);
    spawnTimer = interval * (0.8 + Math.random() * 0.4);
  }

  // падение
  const size = stageSize();
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    item.y += (level.fall * speedMul * dt) / size.h;
    if (item.type === 'jar' || item.type === 'star') {
      item.sway += dt * 3;
      item.x += Math.sin(item.sway) * 0.04 * dt;
    } else {
      item.x += item.vx * dt;
    }
    item.x = clamp(item.x, 0.05, 0.95);

    // ловля
    if (item.y >= catchY() - 0.02 && item.y <= catchY() + 0.07) {
      if (Math.abs(item.x - bearX) < (bearWidth() / size.w) / 2 + 0.035) {
        onCatch(item);
        removeItem(item);
        continue;
      }
    }

    // упал мимо
    if (item.y > 1.12) {
      removeItem(item);
    }
  }

  renderItems();
}

function catchY() {
  return 0.88;
}

function onCatch(item) {
  if (item.type === 'prankster') {
    lives -= 1;
    updateHud();
    sfx.hurt();
    buzz(120);
    popText(item.x, item.y, 'Ой!', true);
    el.bear.classList.remove('hurt');
    void el.bear.offsetWidth;
    el.bear.classList.add('hurt');
    if (lives <= 0) {
      finishGame();
    }
  } else if (item.type === 'star') {
    score += 5;
    updateHud();
    sfx.star();
    popText(item.x, item.y, '+5 ⭐');
  } else {
    score += 1;
    updateHud();
    sfx.jar();
    popText(item.x, item.y, '+1');
  }
}

function renderItems() {
  const size = stageSize();
  const s = itemSize();
  items.forEach((item) => {
    const px = item.x * size.w - s / 2;
    const py = item.y * size.h - s / 2;
    item.el.style.transform = 'translate(' + px + 'px, ' + py + 'px)';
  });
}

/* ---------- Баарен ---------- */

function renderBear() {
  const size = stageSize();
  const half = bearWidth() / 2;
  const px = clamp(bearX * size.w, half, size.w - half) - half;
  el.bear.style.setProperty('--bear-x', px + 'px');
  el.bear.style.transform = 'translateX(' + px + 'px)';
}

function moveBear(dt) {
  if (!playing || paused) return;
  const speed = 0.9; // долей ширины в секунду
  if (keysHeld.left) targetX -= speed * dt;
  if (keysHeld.right) targetX += speed * dt;
  targetX = clamp(targetX, 0.04, 0.96);
  // плавное следование за пальцем/клавишами
  bearX += (targetX - bearX) * Math.min(1, dt * 14);
  renderBear();
}

/* ---------- Управление ---------- */

function pointerToTarget(clientX) {
  const rect = el.field.getBoundingClientRect();
  targetX = clamp((clientX - rect.left) / rect.width, 0.04, 0.96);
}

el.stage.addEventListener('pointerdown', (event) => {
  if (!playing || paused) return;
  pointerToTarget(event.clientX);
  if (el.stage.setPointerCapture) {
    try { el.stage.setPointerCapture(event.pointerId); } catch (err) { /* не критично */ }
  }
});

el.stage.addEventListener('pointermove', (event) => {
  if (!playing || paused) return;
  if (event.pressure === 0 && event.pointerType === 'touch') return;
  pointerToTarget(event.clientX);
});

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'arrowleft' || key === 'a') {
    keysHeld.left = true;
    event.preventDefault();
  } else if (key === 'arrowright' || key === 'd') {
    keysHeld.right = true;
    event.preventDefault();
  } else if (key === 'p') {
    togglePause();
  } else if (key === 'm') {
    toggleMute();
  } else if (key === 'r') {
    restartGame();
  } else if (key === 'enter') {
    if (stateBoardOpen) {
      hideLeaderboard();
    } else if (event.target && event.target === el.nickname) {
      submitScore();
    } else if (!el.panelOver.hidden) {
      restartGame();
    } else if (!el.panelStart.hidden) {
      startGame();
    }
  }
});

document.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'arrowleft' || key === 'a') keysHeld.left = false;
  if (key === 'arrowright' || key === 'd') keysHeld.right = false;
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing && !paused) togglePause();
});

/* ---------- Пауза ---------- */

function togglePause() {
  if (!playing) return;
  paused = !paused;
  el.stage.classList.toggle('paused', paused);
  if (!paused) lastFrame = 0;
}

/* ---------- Жизненный цикл игры ---------- */

function startGame() {
  difficultyKey = loadDifficulty();
  const level = LEVELS[difficultyKey];
  score = 0;
  lives = level.lives;
  playing = true;
  paused = false;
  spawnTimer = 0.6;
  bearX = 0.5;
  targetX = 0.5;
  clearItems();
  updateHud();
  updateBestBadge();
  renderBear();
  hideOverlay();
  el.stage.classList.remove('paused');
  lastFrame = 0;
}

function restartGame() {
  if (!el.panelStart.hidden && !playing) {
    startGame();
    return;
  }
  startGame();
}

function finishGame() {
  playing = false;
  sfx.over();
  buzz([80, 60, 120]);

  const best = getBest();
  const isRecord = score > best;
  if (isRecord) {
    saveNumber(bestKey(), score);
    el.overEyebrow.textContent = 'Новый рекорд!';
    el.overTitle.innerHTML = 'Баарен<br><span>в восторге!</span>';
    el.overText.textContent = 'Столько мёда ещё никто не ловил! Папа и Ариша аплодируют стоя!';
  } else {
    el.overEyebrow.textContent = 'Игра окончена';
    el.overTitle.innerHTML = 'Проказники<br><span>победили…</span>';
    el.overText.textContent = 'Ничего, Баарен! Ещё разок — и рекорд ' + best + ' очков будет твоим.';
  }
  el.finalScore.textContent = String(score);
  el.finalLevel.textContent = String(currentLevel());
  el.finalBest.textContent = String(getBest());
  updateBestBadge();
  resetBoardSubmit();

  setTimeout(() => showOverlay('over'), 650);
}

/* ---------- Оверлеи ---------- */

function showOverlay(panel) {
  el.panelStart.hidden = panel !== 'start';
  el.panelOver.hidden = panel !== 'over';
  el.panelBoard.hidden = panel !== 'board';
  el.overlay.classList.add('show');
}

function hideOverlay() {
  el.overlay.classList.remove('show');
}

/* ---------- Лидерборд (общий Worker, как в «Медовой памяти») ---------- */

const LEADERBOARD_API = 'https://medovyy-labirint.workers.dev';
const DIFF_LABELS = { easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный' };
const NICK_KEY = 'sba-memory-nickname';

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

function renderLeaderboard(rows, highlightNickname) {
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
    sc.textContent = String(row.score);
    const meta = document.createElement('span');
    meta.className = 'board-meta';
    meta.textContent = DIFF_LABELS[row.level] || row.level || '?';
    li.append(pos, name, sc, meta);
    el.boardList.appendChild(li);
  });
}

function loadLeaderboard(highlightNickname) {
  el.boardError.hidden = true;
  el.boardList.innerHTML = '';
  apiGetScores()
    .then((data) => renderLeaderboard(data.scores || [], highlightNickname))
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
  if (playing) {
    showOverlay('start');
  } else {
    showOverlay('over');
  }
}

function resetBoardSubmit() {
  scoreSubmitDone = false;
  pendingGameResult = { score, level: difficultyKey };
  el.boardSubmit.hidden = score <= 0;
  el.boardStatus.textContent = '';
  el.boardStatus.className = 'board-status';
  el.nickname.value = loadText(NICK_KEY, '');
}

function setBoardStatus(text, cls) {
  el.boardStatus.textContent = text;
  el.boardStatus.className = 'board-status' + (cls ? ' ' + cls : '');
}

function submitScore() {
  if (scoreSubmitDone || !pendingGameResult) return;
  const nickname = el.nickname.value.trim().slice(0, 20) || 'Без имени';
  saveText(NICK_KEY, nickname);
  const entry = {
    nickname,
    score: pendingGameResult.score,
    level: pendingGameResult.level
  };
  scoreSubmitDone = true;
  el.saveScoreBtn.disabled = true;
  setBoardStatus('Записываем…', '');
  apiPostScore(entry)
    .then((res) => {
      const inTop = !!(res && res.rank && res.rank >= 1);
      setBoardStatus(inTop
        ? 'Готово! Ты на ' + res.rank + '-м месте 🏆'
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

/* ---------- Сложность ---------- */

function syncDifficultyButtons() {
  document.querySelectorAll('.diff-btn').forEach((btn) => {
    const active = btn.dataset.difficulty === difficultyKey;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
}

function setDifficulty(key) {
  if (!LEVELS[key]) return;
  difficultyKey = key;
  saveDifficulty();
  syncDifficultyButtons();
  updateBestBadge();
  sfx.click();
}

/* ---------- Звук ---------- */

function syncSoundButton() {
  el.soundBtn.classList.toggle('muted', muted);
  el.soundBtn.setAttribute('aria-label', muted ? 'Включить звук' : 'Выключить звук');
  el.soundBtn.title = muted ? 'Звук выключен (M)' : 'Звук (M)';
}

function toggleMute() {
  muted = !muted;
  saveNumber('sba-pacman-muted', muted ? 1 : 0);
  syncSoundButton();
  if (!muted) sfx.click();
}

/* ---------- События ---------- */

document.querySelectorAll('.diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => setDifficulty(btn.dataset.difficulty));
});

el.startBtn.addEventListener('click', startGame);
el.againBtn.addEventListener('click', startGame);

el.menuBtn.addEventListener('click', () => {
  playing = false;
  paused = false;
  clearItems();
  updateHud();
  showOverlay('start');
});

el.hubBtn.addEventListener('click', () => {
  window.location.href = 'index.html';
});

el.boardBtn.addEventListener('click', showLeaderboard);
el.boardBackBtn.addEventListener('click', hideLeaderboard);
el.saveScoreBtn.addEventListener('click', submitScore);

el.restartBtn.addEventListener('click', restartGame);
if (el.pauseBtn) el.pauseBtn.addEventListener('click', togglePause);
el.soundBtn.addEventListener('click', toggleMute);

window.addEventListener('resize', () => {
  renderBear();
  renderItems();
});

/* ---------- Запуск ---------- */

syncDifficultyButtons();
syncSoundButton();
updateHud();
updateBestBadge();
renderBear();
requestAnimationFrame(tick);
showOverlay('start');
