/* Супер Медведь: Медовая память — игра на поиск пар.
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

function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return m + ':' + String(s).padStart(2, '0');
}

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/* ---------- Звук (как в лабиринте, общий ключ «без звука») ---------- */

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
  flip() {
    beep(520, 0.08, 0, 'triangle', 0.08);
  },
  match() {
    beep(660, 0.1, 0, 'triangle', 0.1);
    beep(880, 0.14, 0.09, 'triangle', 0.1);
  },
  miss() {
    beep(220, 0.16, 0, 'sawtooth', 0.05);
  },
  win() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => beep(f, 0.16, i * 0.11, 'triangle', 0.11));
  },
  click() {
    beep(440, 0.05, 0, 'triangle', 0.06);
  }
};

/* ---------- Персонажи и поля ---------- */

const FACES = [
  { emoji: '🐻', name: 'Баарен' },
  { emoji: '🐧', name: 'Пингвин' },
  { emoji: '🐊', name: 'Крокодил' },
  { emoji: '🐭', name: 'Мышь' },
  { emoji: '⛄', name: 'Снеговик' },
  { emoji: '🍯', name: 'Мёд' },
  { emoji: '🐝', name: 'Пчела' },
  { emoji: '🌰', name: 'Жёлудь' },
  { emoji: '🌼', name: 'Цветок' },
  { emoji: '🎈', name: 'Шарик' },
  { emoji: '⭐', name: 'Звезда' },
  { emoji: '🦴', name: 'Кость' }
];

const LEVELS = {
  easy:   { cols: 4, rows: 3, pairs: 6,  label: 'Лёгкий · 4 × 3' },
  medium: { cols: 4, rows: 4, pairs: 8,  label: 'Средний · 4 × 4' },
  hard:   { cols: 6, rows: 4, pairs: 12, label: 'Сложный · 6 × 4' }
};

const DIFF_KEY = 'sba-memory-difficulty';
const BEST_KEY = 'sba-memory-best-';

/* ---------- Состояние ---------- */

function loadDifficulty() {
  try {
    const raw = localStorage.getItem(DIFF_KEY);
    if (raw && LEVELS[raw]) return raw;
  } catch (err) {
    /* localStorage может быть недоступен */
  }
  return 'hard';
}

let difficultyKey = loadDifficulty();
let deck = [];
let firstCard = null;
let lockBoard = false;
let moves = 0;
let matchedPairs = 0;
let started = false;
let finished = false;
let startStamp = 0;
let timerInterval = null;
let paused = false;
let pausedAt = 0;

function saveDifficulty() {
  try {
    localStorage.setItem(DIFF_KEY, difficultyKey);
  } catch (err) {
    /* localStorage может быть недоступен */
  }
}

if (!LEVELS[difficultyKey]) difficultyKey = 'hard';

/* ---------- Элементы ---------- */

const el = {
  board: $('memBoard'),
  overlay: $('overlay'),
  panelStart: $('panelStart'),
  panelWin: $('panelWin'),
  panelBoard: $('panelBoard'),
  startBtn: $('startBtn'),
  againBtn: $('againBtn'),
  menuBtn: $('menuBtn'),
  hubBtn: $('hubBtn'),
  restartBtn: $('restartBtn'),
  soundBtn: $('soundBtn'),
  pairsCount: $('pairsCount'),
  movesCount: $('movesCount'),
  timeCount: $('timeCount'),
  bestCount: $('bestCount'),
  finalMoves: $('finalMoves'),
  finalTime: $('finalTime'),
  finalBest: $('finalBest'),
  winText: $('winText'),
  boardBtn: $('boardBtn'),
  boardBackBtn: $('boardBackBtn'),
  boardList: $('boardList'),
  boardEmpty: $('boardEmpty'),
  boardError: $('boardError'),
  boardSubmit: $('boardSubmit'),
  nickname: $('nickname'),
  saveScoreBtn: $('saveScoreBtn'),
  boardStatus: $('boardStatus'),
  pauseBtn: $('pauseBtn'),
  resumeBtn: $('resumeBtn'),
  pauseRestartBtn: $('pauseRestartBtn'),
  panelPause: $('panelPause')
};

/* ---------- Рекорды ---------- */

function bestKey() {
  return BEST_KEY + difficultyKey;
}

function getBest() {
  return loadJSON(bestKey(), null);
}

function updateBestBadge() {
  const best = getBest();
  if (best && Number.isFinite(best.moves)) {
    el.bestCount.textContent = best.moves;
    el.bestCount.title = 'Лучший результат: ' + best.moves + ' ходов за ' + formatTime(best.time || 0);
  } else {
    el.bestCount.textContent = '—';
    el.bestCount.title = '';
  }
}

/* ---------- Хронометр ---------- */

function elapsedSeconds() {
  return Math.floor((Date.now() - startStamp) / 1000);
}

function startTimer() {
  startStamp = Date.now();
  runTimer();
}

function runTimer() {
  timerInterval = setInterval(() => {
    el.timeCount.textContent = formatTime(elapsedSeconds());
  }, 500);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

/* ---------- Пауза: таймер стоит, карточки скрыты оверлеем ---------- */

function togglePause() {
  if (!started || finished) return;
  if (!paused) {
    paused = true;
    pausedAt = Date.now();
    stopTimer();
    showOverlay('pause');
  } else {
    paused = false;
    // сдвигаем старт так, чтобы время паузы не засчитывалось
    startStamp += Date.now() - pausedAt;
    el.timeCount.textContent = formatTime(elapsedSeconds());
    runTimer();
    el.panelPause.hidden = true;
    hideOverlay();
  }
}

/* ---------- Построение поля ---------- */

function buildDeck() {
  const level = LEVELS[difficultyKey];
  const chosen = shuffle(FACES).slice(0, level.pairs);
  const cards = [];
  chosen.forEach((face, index) => {
    cards.push({ face, pairId: index });
    cards.push({ face, pairId: index });
  });
  return shuffle(cards);
}

function renderBoard() {
  const level = LEVELS[difficultyKey];
  el.board.style.setProperty('--cols', String(level.cols));
  el.board.innerHTML = '';

  deck.forEach((card, index) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'mem-card';
    cell.dataset.index = String(index);
    cell.setAttribute('aria-label', 'Карточка ' + (index + 1));

    const inner = document.createElement('div');
    inner.className = 'mem-inner';

    const back = document.createElement('div');
    back.className = 'mem-face mem-back';

    const front = document.createElement('div');
    front.className = 'mem-face mem-front';
    const face = document.createElement('span');
    face.textContent = card.face.emoji;
    face.title = card.face.name;
    front.appendChild(face);

    inner.appendChild(back);
    inner.appendChild(front);
    cell.appendChild(inner);
    el.board.appendChild(cell);
  });

  el.pairsCount.textContent = '0 / ' + level.pairs;
}

/* ---------- Игровой цикл ---------- */

function newGame() {
  paused = false;
  stopTimer();
  deck = buildDeck();
  firstCard = null;
  lockBoard = false;
  moves = 0;
  matchedPairs = 0;
  started = false;
  finished = false;
  el.movesCount.textContent = '0';
  el.timeCount.textContent = '0:00';
  el.board.classList.remove('dimmed');
  renderBoard();
  updateBestBadge();
}

function showOverlay(panel) {
  el.panelStart.hidden = panel !== 'start';
  el.panelWin.hidden = panel !== 'win';
  el.panelBoard.hidden = panel !== 'board';
  if (el.panelPause) el.panelPause.hidden = panel !== 'pause';
  el.overlay.classList.add('show');
}

function hideOverlay() {
  el.overlay.classList.remove('show');
}

function onCardClick(event) {
  if (paused) return;
  const cell = event.target.closest('.mem-card');
  if (!cell || lockBoard || finished) return;
  if (cell.classList.contains('flipped') || cell.classList.contains('matched')) return;

  if (!started) {
    started = true;
    startTimer();
  }

  cell.classList.add('flipped');
  sfx.flip();

  if (!firstCard) {
    firstCard = cell;
    return;
  }

  moves += 1;
  el.movesCount.textContent = String(moves);
  el.movesCount.classList.remove('bump');
  void el.movesCount.offsetWidth;
  el.movesCount.classList.add('bump');

  const secondCard = cell;
  const first = deck[Number(firstCard.dataset.index)];
  const second = deck[Number(secondCard.dataset.index)];

  if (first.pairId === second.pairId) {
    firstCard.classList.add('matched');
    secondCard.classList.add('matched');
    firstCard.classList.remove('flipped');
    secondCard.classList.remove('flipped');
    firstCard = null;
    matchedPairs += 1;
    const level = LEVELS[difficultyKey];
    el.pairsCount.textContent = matchedPairs + ' / ' + level.pairs;
    sfx.match();
    if (matchedPairs === level.pairs) finishGame();
  } else {
    lockBoard = true;
    const a = firstCard;
    const b = secondCard;
    firstCard = null;
    a.classList.add('wrong');
    b.classList.add('wrong');
    sfx.miss();
    setTimeout(() => {
      a.classList.remove('flipped', 'wrong');
      b.classList.remove('flipped', 'wrong');
      lockBoard = false;
    }, 750);
  }
}

function finishGame() {
  finished = true;
  stopTimer();
  const time = elapsedSeconds();
  el.finalMoves.textContent = String(moves);
  el.finalTime.textContent = formatTime(time);

  const best = getBest();
  const isRecord = !best || moves < best.moves || (moves === best.moves && time < (best.time || Infinity));
  if (isRecord) {
    saveJSON(bestKey(), { moves, time });
    el.winText.textContent = 'Новый рекорд! Папа и Ариша аплодируют стоя!';
  } else {
    el.winText.textContent = 'Отличная память! Папа и Ариша гордятся. Рекорд: ' + best.moves + ' ходов — попробуй ещё быстрее.';
  }
  el.finalBest.textContent = String(getBest().moves);
  updateBestBadge();
  sfx.win();
  resetBoardSubmit();

  setTimeout(() => showOverlay('win'), 650);
}

/* ---------- Лидерборд (Cloudflare Worker + D1) ---------- */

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

function boardLabel(row) {
  const name = DIFF_LABELS[row.level] || row.level || '?';
  const detail = row.levelNum ? ' · ' + row.levelNum + ' ходов' : '';
  return name + detail;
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
    meta.textContent = boardLabel(row);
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
  showOverlay('win');
}

function resetBoardSubmit() {
  scoreSubmitDone = false;
  pendingGameResult = { score: moves, level: difficultyKey };
  el.boardSubmit.hidden = !pendingGameResult;
  el.boardStatus.textContent = '';
  el.boardStatus.className = 'board-status';
  el.nickname.value = loadText(NICK_KEY, '');
}

function setBoardStatus(text, cls) {
  el.boardStatus.textContent = text;
  el.boardStatus.className = 'board-status' + (cls ? ' ' + cls : '');
}

function submitScore() {
  if (scoreSubmitDone) return;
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
  newGame();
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
  if (!muted) sfx.flip();
}

/* ---------- События ---------- */

el.board.addEventListener('click', onCardClick);

document.querySelectorAll('.diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => setDifficulty(btn.dataset.difficulty));
});

el.startBtn.addEventListener('click', () => {
  hideOverlay();
  newGame();
});

el.againBtn.addEventListener('click', () => {
  newGame();
  hideOverlay();
});

el.menuBtn.addEventListener('click', () => {
  newGame();
  showOverlay('start');
});

el.hubBtn.addEventListener('click', () => {
  window.location.href = 'index.html';
});

el.boardBtn.addEventListener('click', showLeaderboard);
el.boardBackBtn.addEventListener('click', hideLeaderboard);
el.saveScoreBtn.addEventListener('click', submitScore);

el.restartBtn.addEventListener('click', () => {
  newGame();
  hideOverlay();
});

el.soundBtn.addEventListener('click', toggleMute);

if (el.pauseBtn) el.pauseBtn.addEventListener('click', togglePause);
if (el.resumeBtn) el.resumeBtn.addEventListener('click', togglePause);
if (el.pauseRestartBtn) el.pauseRestartBtn.addEventListener('click', () => {
  newGame();
  hideOverlay();
});

document.addEventListener('visibilitychange', () => {
  // свернули приложение — сама ставим паузу, время не бежит
  if (document.hidden && started && !finished && !paused) togglePause();
});

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') {
    toggleMute();
  } else if (key === 'p') {
    togglePause();
  } else if (key === 'r') {
    newGame();
    hideOverlay();
  } else if (key === 'enter') {
    if (stateBoardOpen) {
      hideLeaderboard();
    } else if (event.target && event.target === el.nickname) {
      submitScore();
    } else if (!el.panelWin.hidden) {
      newGame();
      hideOverlay();
    } else if (!el.panelStart.hidden) {
      hideOverlay();
      newGame();
    }
  }
});

/* ---------- Запуск ---------- */

syncDifficultyButtons();
syncSoundButton();
newGame();
showOverlay('start');
