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

  function renderCard(item) {
    const card = el('article', 'news-card panel');
    card.setAttribute('role', 'button');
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

    card.addEventListener('click', () => {
      bumpWeight(item.source);
      openReader(item);
    });
    return card;
  }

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

  function openReader(item) {
    showReaderAt(orderedItems.indexOf(item));
  }

  function closeReader() {
    reader.hidden = true;
    document.body.style.overflow = '';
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
  document.getElementById('readerPrev').addEventListener('click', () => showReaderAt(readerIndex - 1));
  document.getElementById('readerNext').addEventListener('click', () => showReaderAt(readerIndex + 1));
  addEventListener('keydown', (e) => {
    if (!reader.hidden) {
      if (e.key === 'Escape') closeReader();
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
  async function fetchStaticJson() {
    try {
      const res = await fetchWithTimeout('news.json?ts=' + Date.now(), 12000);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.items) ? data.items : [];
    } catch {
      return [];
    }
  }

  // --- Запуск ---
  (async function main() {
    try {
    feedStatus.textContent = 'Собираю свежие новости…';

    // 1) статичный news.json — быстро и без CORS
    let all = await fetchStaticJson();
    const staticOk = all.length > 0;
    let updated = null;
    try {
      const meta = all.length ? await fetch('news.json', { cache: 'no-store' }).then(r => r.json()).catch(() => null) : null;
      if (meta && meta.updated) updated = new Date(meta.updated);
    } catch {}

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

    orderedItems = buildFeed(all);
    for (const item of orderedItems.slice(0, 60)) feed.append(renderCard(item));

    const okSources = [...new Set(all.map(i => i.sourceName))];
    let info = 'Источники: ' + okSources.join(' · ') + ' · ' + orderedItems.length + ' новостей';
    if (updated) {
      const age = Math.round((Date.now() - updated.getTime()) / 60000);
      if (age >= 1) info += ' · сборка ' + (age < 60 ? age + ' мин назад' : Math.round(age / 60) + ' ч назад');
    }
    feedInfo.textContent = info;
    } catch (e) {
      // любая ошибка видна на странице — не молчаливая пустая лента
      const msg = 'Ошибка ленты: ' + (e && e.message ? e.message : e);
      if (feedStatus.isConnected) feedStatus.textContent = msg;
      else feed.append(el('div', 'feed-status', msg));
    }
  })();
})();
