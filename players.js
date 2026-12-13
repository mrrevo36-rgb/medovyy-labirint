/* Игроки «Медовой поляны»: кто зашёл, монеты и рекорды каждого.
   Всё хранится в localStorage — результаты переживают закрытие
   приложения и обновления. Подключается перед game.js. */
(function () {
  'use strict';

  var LS_PLAYERS = 'sba-players-v1';       // монеты и рекорды по игрокам
  var LS_CURRENT = 'sba-current-player-v1'; // кто зашёл сейчас

  var PLAYERS = [
    { id: 'mama',   label: 'Мама',  emoji: '👩' },
    { id: 'papa',   label: 'Папа',  emoji: '👨' },
    { id: 'arisha', label: 'Ариша', emoji: '👧' }
  ];

  // Раньше Папа назывался «Пара» (id 'para') — переносим его монеты
  // и рекорды на новый id, чтобы ничего не потерялось.
  (function migrateParaToPapa() {
    try {
      var raw = localStorage.getItem(LS_PLAYERS);
      if (raw) {
        var all = JSON.parse(raw);
        if (all && all.para) {
          if (!all.papa) all.papa = all.para;
          delete all.para;
          localStorage.setItem(LS_PLAYERS, JSON.stringify(all));
        }
      }
      if (localStorage.getItem(LS_CURRENT) === 'para') {
        localStorage.setItem(LS_CURRENT, 'papa');
      }
    } catch (e) {}
  })();

  // Экономика: сколько монет даётся за что
  var ECONOMY = {
    coinsPerLevel: 10,  // за каждый пройденный уровень лабиринта
    recordBonus: 25     // за новый личный рекорд очков
  };

  function loadAll() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_PLAYERS));
      return (raw && typeof raw === 'object') ? raw : {};
    } catch (e) { return {}; }
  }

  function saveAll(all) {
    // пишем сразу при каждом изменении — очки не теряются даже если
    // вкладку закроют неожиданно
    try { localStorage.setItem(LS_PLAYERS, JSON.stringify(all)); } catch (e) {}
  }

  function blank() {
    return { coins: 0, best: 0, bestLevel: 0, levels: 0, games: 0, updated: 0 };
  }

  function statsOf(id) {
    var all = loadAll();
    if (!all[id] || typeof all[id] !== 'object') all[id] = blank();
    return all[id];
  }

  function publicOf(p, st) {
    return {
      id: p.id, label: p.label, emoji: p.emoji,
      coins: st.coins || 0, best: st.best || 0, bestLevel: st.bestLevel || 0
    };
  }

  function currentId() {
    try { return localStorage.getItem(LS_CURRENT) || null; } catch (e) { return null; }
  }

  function currentPlayer() {
    var id = currentId();
    if (!id) return null;
    for (var i = 0; i < PLAYERS.length; i++) {
      if (PLAYERS[i].id === id) return publicOf(PLAYERS[i], statsOf(id));
    }
    return null;
  }

  function emit(name, detail) {
    try { document.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {}
  }

  function choose(id) {
    for (var i = 0; i < PLAYERS.length; i++) {
      if (PLAYERS[i].id === id) {
        try { localStorage.setItem(LS_CURRENT, id); } catch (e) {}
        var pub = publicOf(PLAYERS[i], statsOf(id));
        emit('sba:player', pub);
        return pub;
      }
    }
    return null;
  }

  function addCoins(n, extraPatch) {
    var id = currentId();
    if (!id || !(n > 0)) return 0;
    var all = loadAll();
    var st = all[id] || blank();
    st.coins = (st.coins || 0) + n;
    if (extraPatch) for (var k in extraPatch) st[k] = extraPatch[k];
    st.updated = Date.now();
    all[id] = st;
    saveAll(all);
    emit('sba:coins', { id: id, coins: st.coins, delta: n });
    return n;
  }

  // За пройденный уровень лабиринта
  function awardLevel(levelNumber) {
    var id = currentId();
    if (!id) return 0;
    var all = loadAll();
    var st = all[id] || blank();
    st.levels = (st.levels || 0) + 1;
    st.bestLevel = Math.max(st.bestLevel || 0, levelNumber || 1);
    all[id] = st;
    saveAll(all);
    return addCoins(ECONOMY.coinsPerLevel);
  }

  // В конце игры: статистика + бонус за личный рекорд
  function finishGame(score, level) {
    var id = currentId();
    if (!id) return { record: false, added: 0, coins: 0 };
    var all = loadAll();
    var st = all[id] || blank();
    st.games = (st.games || 0) + 1;
    var record = score > (st.best || 0) && score > 0;
    if (score > (st.best || 0)) st.best = score;
    st.bestLevel = Math.max(st.bestLevel || 0, level || 0);
    all[id] = st;
    saveAll(all);
    var added = record ? addCoins(ECONOMY.recordBonus) : 0;
    return { record: record, added: added, coins: (loadAll()[id] || blank()).coins };
  }

  function coins() {
    var cur = currentPlayer();
    return cur ? cur.coins : 0;
  }

  // Экран «Кто сегодня играет?». force: true — показывать даже если
  // игрок уже выбран (запрос при каждом входе в приложение).
  function requirePlayer(onReady, opts) {
    opts = opts || {};
    var cur = currentPlayer();
    if (cur && !opts.force) {
      if (onReady) onReady(cur);
      return;
    }

    var overlay = document.createElement('div');
    overlay.className = 'overlay show player-gate';

    var panel = document.createElement('section');
    panel.className = 'panel panel-players';

    var eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = opts.title || 'Кто сегодня играет?';

    var h2 = document.createElement('h2');
    h2.innerHTML = 'Выбери <span>игрока</span>';

    var list = document.createElement('div');
    list.className = 'player-list';

    PLAYERS.forEach(function (p) {
      var st = statsOf(p.id);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'player-btn';
      btn.innerHTML =
        '<span class="player-emoji">' + p.emoji + '</span>' +
        '<b>' + p.label + '</b>' +
        '<small>🪙 ' + (st.coins || 0) + ' · рекорд ' + (st.best || 0) + '</small>';
      btn.addEventListener('click', function () {
        choose(p.id);
        overlay.classList.remove('show');
        setTimeout(function () { overlay.remove(); }, 280);
        if (onReady) onReady(currentPlayer());
      });
      list.appendChild(btn);
    });

    var note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Монеты и рекорды у каждого свои и сохраняются между играми.';

    panel.appendChild(eyebrow);
    panel.appendChild(h2);
    panel.appendChild(list);
    panel.appendChild(note);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
  }

  window.SBA = {
    PLAYERS: PLAYERS,
    ECONOMY: ECONOMY,
    currentPlayer: currentPlayer,
    choose: choose,
    coins: coins,
    addCoins: addCoins,
    awardLevel: awardLevel,
    finishGame: finishGame,
    requirePlayer: requirePlayer
  };
})();
