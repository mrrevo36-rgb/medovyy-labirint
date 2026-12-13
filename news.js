/* Лента новостей «Медовой поляны».
   Собирает RSS-ленты технологических и научных изданий, склеивает их в
   вертикальную ленту (свайп вверх — следующая новость) и учится на интересах:
   чем чаще пользователь открывает статьи источника, тем выше тот в ленте. */
(function () {
  'use strict';

  // --- Источники (русскоязычные RSS) ---
  // N+1 пробовали: оба CORS-прокси его стабильно не отдают — убран.
  const SOURCES = [
    { id: 'habr',   name: 'Хабр',   url: 'https://habr.com/ru/rss/news/?fl=ru' },
    { id: '3dnews', name: '3DNews', url: 'https://www.3dnews.ru/news/rss/' },
    { id: 'ixbt',   name: 'iXBT',   url: 'https://www.ixbt.com/export/news.rss' }
  ];

  const CACHE_TTL = 20 * 60 * 1000;   // кэш ленты на 20 минут
  const LS_CACHE = 'news-cache-v1';
  const LS_WEIGHTS = 'news-weights-v1';
  const LS_FAVS = 'news-favs-v1';
  const LS_READ = 'news-read-v1';

  // --- Прочитанное: открытые статьи не показываем повторно ---
  function loadRead() {
    try { return JSON.parse(localStorage.getItem(LS_READ)) || {}; }
    catch { return {}; }
  }
  function isRead(link) { return !!loadRead()[link]; }
  function markRead(link) {
    if (!link) return;
    const read = loadRead();
    if (read[link]) return;
    read[link] = Date.now();
    // храним максимум 400 отметок, самые старые выкидываем
    const keys = Object.keys(read);
    if (keys.length > 400) {
      keys.sort((a, b) => read[a] - read[b]).slice(0, keys.length - 400)
        .forEach(k => delete read[k]);
    }
    try { localStorage.setItem(LS_READ, JSON.stringify(read)); } catch {}
  }

  const feed = document.getElementById('feed');
  const feedStatus = document.getElementById('feedStatus');
  const feedInfo = document.getElementById('feedInfo');
  const reader = document.getElementById('reader');

  // --- Личные веса источников: «алгоритм рекомендаций» ---
  function loadWeights() {
    try { return JSON.parse(localStorage.getItem(LS_WEIGHTS)) || {}; }
    catch { return {}; }
  }
  function bumpWeight(sourceId) {
    const w = loadWeights();
    w[sourceId] = Math.min((w[sourceId] || 0) + 1, 10);
    localStorage.setItem(LS_WEIGHTS, JSON.stringify(w));
  }

  // --- Избранное: «нравится» + список для повторного прочтения ---
  const favsBtn = document.getElementById('favBtn');
  const favsCount = document.getElementById('favCount');
  const favsOverlay = document.getElementById('favs');
  const favsList = document.getElementById('favsList');

  function loadFavs() {
    try { return JSON.parse(localStorage.getItem(LS_FAVS)) || {}; }
    catch { return {}; }
  }
  function saveFavs(favs) {
    try { localStorage.setItem(LS_FAVS, JSON.stringify(favs)); } catch {}
  }
  function isFav(link) { return !!loadFavs()[link]; }

  function toggleFav(item) {
    const favs = loadFavs();
    const nowFav = !favs[item.link];
    if (nowFav) {
      // сохраняем копию статьи целиком: избранное живёт, даже когда
      // статья улетела из свежих сборок news.json
      favs[item.link] = { item, ts: Date.now() };
      bumpWeight(item.source);
      // ограничиваем список сотней свежих отметок
      const keys = Object.keys(favs);
      if (keys.length > 100) {
        keys.sort((a, b) => favs[a].ts - favs[b].ts).slice(0, keys.length - 100)
          .forEach(k => delete favs[k]);
      }
    } else {
      delete favs[item.link];
    }
    saveFavs(favs);
    refreshFavMarks();
    return nowFav;
  }

  function refreshFavMarks() {
    const favs = loadFavs();
    const n = Object.keys(favs).length;
    favsCount.textContent = n;
    favsBtn.hidden = n === 0;
    // сердечки на карточках
    feed.querySelectorAll('.news-like').forEach(btn => {
      btn.classList.toggle('liked', !!favs[btn.dataset.link]);
      btn.textContent = favs[btn.dataset.link] ? '♥' : '♡';
    });
    // сердечко в читалке
    const rl = document.getElementById('readerLike');
    const current = readerIndex >= 0 ? orderedItems[readerIndex] : null;
    rl.classList.toggle('liked', !!(current && favs[current.link]));
    rl.textContent = current && favs[current.link] ? '♥' : '♡';
  }

  function renderFavs() {
    favsList.textContent = '';
    const favs = loadFavs();
    const entries = Object.entries(favs).sort((a, b) => b[1].ts - a[1].ts);
    if (!entries.length) {
      favsList.append(el('div', 'favs-empty', 'Пока пусто. Жми ♥ на статье, которая понравилась, — она сохранится здесь для повторного чтения.'));
      return;
    }
    for (const [link, { item, ts }] of entries) {
      const row = el('button', 'fav-row');
      row.type = 'button';
      const body = el('div', 'fav-row-body');
      body.append(el('div', 'fav-row-title', item.title));
      body.append(el('div', 'fav-row-meta', item.sourceName + ' · ' + timeAgo(item.date) + ' · сохранено ' + timeAgo(ts)));
      const remove = el('span', 'fav-row-remove', '✕');
      remove.title = 'Убрать из избранного';
      remove.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFav(item);
        renderFavs();
      });
      row.append(body, remove);
      row.addEventListener('click', () => {
        // закрываем список избранного и заменяем его запись в истории
        // записью читалки: «назад» вернёт в ленту
        favsOverlay.hidden = true;
        openReader(item, true);
      });
      favsList.append(row);
    }
  }

  function openFavs() {
    renderFavs();
    favsOverlay.hidden = false;
    document.body.style.overflow = 'hidden';
    enterModal('favs');
  }

  function closeFavs(fromPop) {
    favsOverlay.hidden = true;
    document.body.style.overflow = '';
    if (!fromPop) exitModal(false);
  }

  favsBtn.addEventListener('click', openFavs);
  document.getElementById('favsBack').addEventListener('click', () => closeFavs(false));
  document.getElementById('favsClear').addEventListener('click', () => {
    saveFavs({});
    refreshFavMarks();
    renderFavs();
  });

  // --- Загрузка RSS: сначала кэш, потом прокси с поддержкой CORS ---
  function loadCache() {
    try { return JSON.parse(localStorage.getItem(LS_CACHE)) || {}; }
    catch { return {}; }
  }
  function saveCache(cache) {
    try { localStorage.setItem(LS_CACHE, JSON.stringify(cache)); } catch {}
  }

  async function fetchWithTimeout(url, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      return await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchFeed(source) {
    const cache = loadCache();
    const hit = cache[source.id];
    if (hit && Date.now() - hit.ts < CACHE_TTL) return hit.items;

    const enc = encodeURIComponent(source.url);
    const attempts = [
      // 1: простой текстовый прокси
      async () => {
        const res = await fetchWithTimeout('https://api.allorigins.win/raw?url=' + enc, 12000);
        if (!res.ok) throw new Error('proxy ' + res.status);
        return parseRss(await res.text(), source);
      },
      // 2: JSON-прокси rss2json
      async () => {
        const res = await fetchWithTimeout('https://api.rss2json.com/v1/api.json?rss_url=' + enc, 12000);
        const data = await res.json();
        if (!data.items) throw new Error('rss2json fail');
        return data.items.map(it => normalize({
          title: it.title,
          link: it.link,
          date: it.pubDate,
          summary: it.description || '',
          thumb: it.thumbnail || (it.enclosure && it.enclosure.link) || ''
        }, source));
      }
    ];

    for (const attempt of attempts) {
      try {
        const items = await attempt();
        if (items.length) {
          cache[source.id] = { ts: Date.now(), items: items.slice(0, 30) };
          saveCache(cache);
          return items;
        }
      } catch { /* пробуем следующий способ */ }
    }
    return hit ? hit.items : [];
  }

  function parseRss(xmlText, source) {
    const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    const nodes = [...doc.querySelectorAll('item, entry')];
    return nodes.map(node => {
      const pick = (sel) => {
        const el = node.querySelector(sel);
        return el ? el.textContent.trim() : '';
      };
      let thumb = '';
      const media = node.querySelector('thumbnail, [url], enclosure');
      if (media) thumb = media.getAttribute('url') || '';
      return normalize({
        title: pick('title'),
        link: pick('link') || (node.querySelector('link') && node.querySelector('link').getAttribute('href')) || '',
        date: pick('pubDate') || pick('published') || pick('updated') || pick('dc\\:date'),
        summary: pick('description') || pick('summary') || pick('content'),
        thumb
      }, source);
    });
  }

  function stripHtml(html) {
    const div = document.createElement('div');
    div.innerHTML = html || '';
    // только текст: внешние вставки не выполняем
    return (div.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function firstImg(html) {
    const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html || '');
    return m ? m[1] : '';
  }

  function normalize(raw, source) {
    const summary = stripHtml(raw.summary).replace(/Читать далее\s*$/, '').trim();
    return {
      source: source.id,
      sourceName: source.name,
      title: (raw.title || 'Без заголовка').replace(/Читать далее\s*$/, '').trim(),
      link: raw.link,
      date: raw.date ? new Date(raw.date).getTime() || 0 : Date.now(),
      summary,
      img: raw.thumb || firstImg(raw.summary)
    };
  }

  // --- Сборка ленты: свежесть + личные веса + разнообразие источников ---
  function buildFeed(all) {
    const weights = loadWeights();
    const now = Date.now();
    // базовый балл: свежесть (час давности = −1) + вес источника (открытия)
    const scored = all.map(item => ({
      item,
      score: (item.date - now) / 3600000 + (weights[item.source] || 0) * 4
    })).sort((a, b) => b.score - a.score);

    // разнообразие: не больше двух карточек одного источника подряд
    const result = [];
    const deferred = [];
    let lastSource = null, sameStreak = 0;
    for (const { item } of scored) {
      if (item.source === lastSource && sameStreak >= 2) { deferred.push(item); continue; }
      result.push(item);
      if (item.source === lastSource) sameStreak++; else { lastSource = item.source; sameStreak = 1; }
    }
    return result.concat(deferred);
  }

  // --- Отрисовка ---
  function timeAgo(ts) {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'только что';
    if (m < 60) return m + ' мин назад';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' ч назад';
    return Math.round(h / 24) + ' дн назад';
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // --- «Прочитано» = карточку увидели на экране (больше половины) ---
  const seenIO = ('IntersectionObserver' in window)
    ? new IntersectionObserver((entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          markRead(en.target.dataset.link);
          seenIO.unobserve(en.target);
        }
      }, { root: feed, threshold: 0.55 })
    : null;

  function renderCard(item) {
    const card = el('article', 'news-card panel');
    card.setAttribute('role', 'button');
    card.dataset.link = item.link;
    if (seenIO) seenIO.observe(card);
    if (item.img) {
      const img = el('img', 'news-card-img');
      img.loading = 'lazy';
      img.alt = '';
      img.src = item.img;
      img.addEventListener('error', () => { img.remove(); card.querySelector('.news-card-veil')?.remove(); });
      const veil = el('div', 'news-card-veil');
      card.append(img, veil);
    }
    const content = el('div', 'news-card-content');
    const meta = el('p', 'news-meta');
    meta.append(el('b', null, item.sourceName), el('span', null, timeAgo(item.date)));
    content.append(meta, el('h3', 'news-title', item.title));
    const brief = item.summary || (item.text || '').slice(0, 280);
    if (brief) content.append(el('p', 'news-summary', brief.slice(0, 320)));
    content.append(el('p', 'news-hint', 'Нажми, чтобы читать · свайп вверх — следующая'));
    card.append(content);

    // сердечко «нравится»
    const like = el('button', 'news-like', isFav(item.link) ? '♥' : '♡');
    like.type = 'button';
    like.dataset.link = item.link;
    like.title = 'В избранное';
    like.classList.toggle('liked', isFav(item.link));
    like.setAttribute('aria-label', 'Нравится');
    like.addEventListener('click', (e) => {
      e.stopPropagation();
      const fav = toggleFav(item);
      like.classList.toggle('liked', fav);
      like.textContent = fav ? '♥' : '♡';
    });
    card.append(like);

    card.addEventListener('click', () => {
      bumpWeight(item.source);
      openReader(item);
    });
    return card;
  }

  // --- История браузера: свайп «назад» закрывает оверлей, а не страницу ---
  let histState = null; // 'reader' | 'favs'
  function enterModal(name) {
    histState = name;
    history.pushState({ modal: name }, '');
  }
  function exitModal(skipHistory) {
    const was = histState;
    histState = null;
    if (was && !skipHistory) history.back();
  }
  addEventListener('popstate', () => {
    const was = histState;
    histState = null;
    if (was === 'reader' && !reader.hidden) closeReader(true);
    if (was === 'favs' && !favsOverlay.hidden) closeFavs(true);
  });

  // --- Оверлей чтения + переходы между статьями ---
  let orderedItems = [];
  let readerIndex = -1;

  function fillReader(item) {
    document.getElementById('readerSource').textContent = item.sourceName;
    document.getElementById('readerTime').textContent = ' · ' + timeAgo(item.date);
    document.getElementById('readerTitle').textContent = item.title;

    const body = document.getElementById('readerBody');
    body.textContent = '';
    const text = item.text || item.summary || 'Краткого пересказа нет — открой статью в источнике.';
    // делим текст на абзацы по предложениям-блокам, чтобы читалось
    for (const para of chunkText(text)) body.append(el('p', null, para));

    const link = document.getElementById('readerLink');
    if (item.link) { link.href = item.link; link.hidden = false; }
    else link.hidden = true;

    // сердечко читалки
    const rl = document.getElementById('readerLike');
    rl.classList.toggle('liked', isFav(item.link));
    rl.textContent = isFav(item.link) ? '♥' : '♡';
  }

  function showReaderAt(index) {
    if (index < 0 || index >= orderedItems.length) return;
    readerIndex = index;
    fillReader(orderedItems[index]);
    document.getElementById('readerPrev').disabled = index === 0;
    document.getElementById('readerNext').disabled = index === orderedItems.length - 1;
    reader.hidden = false;
    document.body.style.overflow = 'hidden';
    reader.scrollTop = 0;
  }

  function openReader(item, fromModal) {
    let idx = orderedItems.indexOf(item);
    // статья из избранного могла уже улететь из свежей сборки — показываем всё равно
    if (idx === -1) { orderedItems.push(item); idx = orderedItems.length - 1; }
    markRead(item.link);
    const wasHidden = reader.hidden;
    showReaderAt(idx);
    if (fromModal) {
      // открыли из другого оверлея: заменяем его запись в истории своей
      histState = 'reader';
      history.replaceState({ modal: 'reader' }, '');
    } else if (wasHidden) {
      enterModal('reader');
    }
  }

  function closeReader(fromPop) {
    reader.hidden = true;
    document.body.style.overflow = '';
    if (!fromPop) exitModal(false);
    // возвращаемся в ленте к прочитанной карточке
    if (readerIndex >= 0) {
      const card = feed.querySelectorAll('.news-card')[readerIndex];
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function chunkText(text) {
    // без lookbehind: Safari до 16.4 не парсит такие регэкспы целиком
    const sentences = text.match(/[^.!?…]+[.!?…]*/g) || [text];
    const paras = [];
    let buf = '';
    for (const s of sentences) {
      if ((buf + ' ' + s).length > 240 && buf) { paras.push(buf.trim()); buf = s; }
      else buf = buf ? buf + ' ' + s : s;
    }
    if (buf.trim()) paras.push(buf.trim());
    return paras;
  }

  document.getElementById('readerBack').addEventListener('click', closeReader);
  document.getElementById('readerLike').addEventListener('click', () => {
    const item = orderedItems[readerIndex];
    if (!item) return;
    const fav = toggleFav(item);
    const rl = document.getElementById('readerLike');
    rl.classList.toggle('liked', fav);
    rl.textContent = fav ? '♥' : '♡';
  });
  document.getElementById('readerPrev').addEventListener('click', () => showReaderAt(readerIndex - 1));
  document.getElementById('readerNext').addEventListener('click', () => showReaderAt(readerIndex + 1));
  addEventListener('keydown', (e) => {
    if (!favsOverlay.hidden) {
      if (e.key === 'Escape') closeFavs(false);
      return;
    }
    if (!reader.hidden) {
      if (e.key === 'Escape') closeReader(false);
      else if (e.key === 'ArrowRight') showReaderAt(readerIndex + 1);
      else if (e.key === 'ArrowLeft') showReaderAt(readerIndex - 1);
      return;
    }
    // на десктопе — переходы по ленте стрелками
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const cards = [...feed.querySelectorAll('.news-card')];
    if (!cards.length) return;
    const current = cards.findIndex(c => Math.abs(c.getBoundingClientRect().top - feed.getBoundingClientRect().top) < feed.clientHeight / 2);
    const next = e.key === 'ArrowDown' ? Math.min(current + 1, cards.length - 1) : Math.max(current - 1, 0);
    cards[next === -1 ? 0 : next].scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // --- Основной источник: статичный news.json (его собирает GitHub Actions) ---
  let feedUpdated = null;
  let hiddenRead = 0;
  let requestRefresh = null;
  async function fetchStaticJson() {
    try {
      const res = await fetchWithTimeout('news.json?ts=' + Date.now(), 12000);
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data.items) ? { items: data.items, updated: data.updated || null } : null;
    } catch {
      return null;
    }
  }

  // --- Запуск ---
  (async function main() {
    try {
    feedStatus.textContent = 'Собираю свежие новости…';

    // 1) статичный news.json — быстро и без CORS
    const data = await fetchStaticJson();
    let all = data ? data.items : [];
    const staticOk = !!data;
    if (data && data.updated) feedUpdated = new Date(data.updated);

    // 2) запасной путь — RSS через CORS-прокси (если news.json пуст)
    if (!all.length) {
      const batches = await Promise.allSettled(SOURCES.map(fetchFeed));
      all = batches.flatMap(b => (b.status === 'fulfilled' ? b.value : []));
    }

    feedStatus.remove();
    if (!all.length) {
      feed.append(el('div', 'feed-status',
        'Новости не загрузились. ' +
        (staticOk ? 'Данные пришли, но не разобрались — обнови страницу.' : 'Файл news.json недоступен, а резервные источники не ответили. ') +
        'Проверь интернет и обнови страницу. Если не поможет — закрой приложение полностью и открой заново: обновится версия офлайн-кэша.'));
      return;
    }

    // прочитанное не показываем повторно — только незнакомые статьи
    const readMap = loadRead();
    orderedItems = buildFeed(all.filter(i => !readMap[i.link]));
    hiddenRead = all.length - orderedItems.length;
    // --- Бесконечная лента: карточки добавляются порциями у края экрана ---
    const BATCH = 12;
    let rendered = 0;
    const sentinel = el('div', 'feed-sentinel');
    feed.append(sentinel);
    let endMarker = null;

    // не восстанавливаем старую позицию скролла: при входе всегда показываем
    // первую карточку — иначе снап запирает вид на ещё не отрисованной глубине
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    feed.scrollTop = 0;

    function renderMore(n) {
      const frag = document.createDocumentFragment();
      const end = Math.min(rendered + n, orderedItems.length);
      for (; rendered < end; rendered++) frag.append(renderCard(orderedItems[rendered]));
      feed.insertBefore(frag, sentinel);
      refreshFavMarks();
      updateInfo();
    }

    let lastRefresh = 0;
    async function refreshAtEnd() {
      // все карточки кончились — тянем свежую сборку news.json
      const now = Date.now();
      if (now - lastRefresh < 90 * 1000) return;
      lastRefresh = now;
      if (!endMarker) { endMarker = el('div', 'feed-end', 'Пока всё прочитал — новые новости подтянутся сами…'); feed.insertBefore(endMarker, sentinel); }
      const data2 = await fetchStaticJson();
      const fresh = data2 ? data2.items : [];
      const known = new Set(orderedItems.map(i => i.link));
      const readMap = loadRead();
      const added = buildFeed(fresh.filter(i => !known.has(i.link) && !readMap[i.link]));
      if (added.length) {
        orderedItems.push(...added);
        if (endMarker) { endMarker.remove(); endMarker = null; }
        renderMore(BATCH);
      } else {
        endMarker.textContent = 'Ты прочитал всё из последней сборки · ' + new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' — новые появятся сами';
      }
    }

    new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      if (rendered < orderedItems.length) renderMore(BATCH);
      else refreshAtEnd();
    }, { root: feed, rootMargin: '800px 0px' }).observe(sentinel);

    // --- «Примагничивание» карточек: после остановки прокрутки мягко
    // дотягиваем до ближайшей карточки; любое касание мгновенно
    // отменяет анимацию — палец всегда главнее. ---
    let snapAnimating = false;
    ['touchstart', 'pointerdown', 'wheel'].forEach((ev) =>
      feed.addEventListener(ev, () => { snapAnimating = false; }, { passive: true }));
    // Текущая карточка = та, что перекрывает точку на 35% высоты экрана.
    // Одна логика и для магнита, и для кнопки «Следующая» — чтобы не тянули
    // в разные стороны.
    function currentCardIndex() {
      const cards = [...feed.querySelectorAll('.news-card')];
      if (!cards.length) return -1;
      const probe = feed.getBoundingClientRect().top + feed.clientHeight * 0.35;
      let cur = 0;
      for (let i = 0; i < cards.length; i++) {
        if (cards[i].getBoundingClientRect().top <= probe) cur = i;
        else break;
      }
      return cur;
    }
    // Плавно ставит карточку index верхней границей к верху ленты.
    // Единая анимация: во время неё магнит молчит (snapAnimating).
    function alignTo(index) {
      const cards = [...feed.querySelectorAll('.news-card')];
      const c = cards[index];
      if (!c) return false;
      const start = feed.scrollTop;
      const target = Math.max(start + c.getBoundingClientRect().top - feed.getBoundingClientRect().top - 6, 0);
      const delta = target - start;
      if (Math.abs(delta) < 4) return true;
      clearTimeout(snapTimer);
      snapAnimating = true;
      const t0 = performance.now(), dur = Math.min(220 + Math.abs(delta) * 0.25, 450);
      (function step(t) {
        if (!snapAnimating) return;
        const p = Math.min((t - t0) / dur, 1);
        feed.scrollTop = start + delta * (1 - Math.pow(1 - p, 3));
        if (p < 1) requestAnimationFrame(step);
        else snapAnimating = false;
      })(t0);
      return true;
    }
    function snapToCard() {
      if (currentCardIndex() < 0) return;
      const br = feed.querySelectorAll('.news-card')[currentCardIndex()].getBoundingClientRect();
      const target = feed.scrollTop + br.top - feed.getBoundingClientRect().top - 6;
      const start = feed.scrollTop, delta = target - start;
      // далеко от карточки — не дёргаем (шапка, конец ленты)
      if (Math.abs(delta) < 4 || Math.abs(delta) > feed.clientHeight * 0.6) return;
      const t0 = performance.now(), dur = 220;
      snapAnimating = true;
      (function step(t) {
        if (!snapAnimating) return;
        const p = Math.min((t - t0) / dur, 1);
        feed.scrollTop = start + delta * (1 - Math.pow(1 - p, 2));
        if (p < 1) requestAnimationFrame(step);
        else snapAnimating = false;
      })(t0);
    }
    let snapTimer = 0;
    feed.addEventListener('scroll', () => {
      if (snapAnimating) return;
      clearTimeout(snapTimer);
      snapTimer = setTimeout(() => { snapToCard(); updateNavPos(); }, 150);
    }, { passive: true });

    // --- Панель навигации: «↑ назад · 5/40 · Следующая ↓» — листает без свайпа ---
    const prevBtn = document.getElementById('prevCardBtn');
    const posLabel = document.getElementById('feedPos');
    function updateNavPos() {
      const cards = feed.querySelectorAll('.news-card').length;
      const cur = currentCardIndex();
      posLabel.textContent = cards ? (cur + 1) + ' / ' + cards : '';
      prevBtn.disabled = cur <= 0;
    }
    prevBtn.addEventListener('click', () => {
      const cur = currentCardIndex();
      if (cur > 0) alignTo(cur - 1);
      setTimeout(updateNavPos, 500);
    });
    document.getElementById('nextCardBtn').addEventListener('click', () => {
      const cur = currentCardIndex();
      if (cur < 0) return;
      if (alignTo(cur + 1)) { setTimeout(updateNavPos, 500); return; }
      // карточки кончились — докладываем порцию или тянем свежую сборку,
      // затем коротко ждём отрисовку и пробуем ещё раз
      if (rendered < orderedItems.length) renderMore(BATCH);
      else refreshAtEnd();
      requestAnimationFrame(() => requestAnimationFrame(() => { alignTo(currentCardIndex() + 1); updateNavPos(); }));
    });

    renderMore(BATCH);
    // если после первой порции лента не заполняет экран (высокий телефон) —
    // докладываем ещё, чтобы не было пустого пространства под первой карточкой
    while (rendered < orderedItems.length && feed.scrollHeight <= feed.clientHeight + 50) renderMore(BATCH);
    updateNavPos();

    function updateInfo() {
      const okSources = [...new Set(orderedItems.map(i => i.sourceName))];
      let info = okSources.length ? 'Источники: ' + okSources.join(' · ') + ' · ' : '';
      info += orderedItems.length + ' новых';
      if (hiddenRead > 0) info += ' · прочитано и скрыто: ' + hiddenRead;
      info += ' · скролл v7';
      if (feedUpdated) {
        const age = Math.round((Date.now() - feedUpdated.getTime()) / 60000);
        if (age >= 1) info += ' · сборка ' + (age < 60 ? age + ' мин назад' : Math.round(age / 60) + ' ч назад');
      }
      feedInfo.textContent = info;
    }
    updateInfo();
    refreshFavMarks();

    // --- Обновление ленты: кнопка ⟳ и автообновление раз в час ---
    const refreshBtn = document.getElementById('refreshBtn');
    let refreshing = false;
    async function refreshFeed(manual) {
      if (refreshing) return;
      refreshing = true;
      if (manual) {
        feedInfo.textContent = 'Обновляю ленту…';
        refreshBtn.textContent = '…';
      }
      try {
        const data3 = await fetchStaticJson();
        if (!data3 || !data3.items.length) throw new Error('нет данных');
        feedUpdated = data3.updated ? new Date(data3.updated) : feedUpdated;
        orderedItems = buildFeed(data3.items.filter(i => !loadRead()[i.link]));
        hiddenRead = data3.items.length - orderedItems.length;
        if (endMarker) { endMarker.remove(); endMarker = null; }
        feed.textContent = '';
        feed.append(sentinel);
        rendered = 0;
        feed.scrollTop = 0;
        renderMore(BATCH);
        while (rendered < orderedItems.length && feed.scrollHeight <= feed.clientHeight + 50) renderMore(BATCH);
        updateInfo();
        refreshFavMarks();
      } catch {
        if (manual) {
          feedInfo.textContent = 'Не удалось обновить — проверь интернет и попробуй ещё раз';
          setTimeout(updateInfo, 3000);
        }
      } finally {
        refreshing = false;
        refreshBtn.textContent = '⟳';
      }
    }
    requestRefresh = () => refreshFeed(true);
    refreshBtn.addEventListener('click', () => refreshFeed(true));

    // раз в час — сама; если приложение свёрнуто или читают статью,
    // обновление переносится на момент возврата
    let pendingRefresh = false;
    setInterval(() => {
      if (document.hidden || !reader.hidden) { pendingRefresh = true; return; }
      refreshFeed(false);
    }, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && pendingRefresh && reader.hidden) {
        pendingRefresh = false;
        refreshFeed(false);
      }
    });
    } catch (e) {
      // любая ошибка видна на странице — не молчаливая пустая лента
      const msg = 'Ошибка ленты: ' + (e && e.message ? e.message : e);
      if (feedStatus.isConnected) feedStatus.textContent = msg;
      else feed.append(el('div', 'feed-status', msg));
    }
  })();
})();
