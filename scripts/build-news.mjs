// Сборка news.json: читает RSS-ленты, склеивает и пишет статичный файл
// в корень сайта. Запускается GitHub Actions по расписанию и вручную
// (`node scripts/build-news.mjs`), чтобы страница ленты обходилась
// без CORS-прокси.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const SOURCES = [
  { id: 'habr',   name: 'Хабр',   url: 'https://habr.com/ru/rss/news/?fl=ru' },
  { id: '3dnews', name: '3DNews', url: 'https://www.3dnews.ru/news/rss/' },
  { id: 'ixbt',   name: 'iXBT',   url: 'https://www.ixbt.com/export/news.rss' }
];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

function field(block, tag) {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
  if (!m) return '';
  return decodeEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim();
}

function stripTags(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function firstImg(block) {
  const enclosure = /<enclosure[^>]*url="([^"]+)"/i.exec(block);
  if (enclosure) return enclosure[1];
  const media = /<media:\w+[^>]*url="([^"]+)"/i.exec(block);
  if (media) return media[1];
  const img = /<img[^>]+src=["']([^"']+)["']/i.exec(block);
  return img ? img[1] : '';
}

function parseRss(xml, source) {
  const items = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) || xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
  for (const block of blocks.slice(0, 40)) {
    const title = field(block, 'title');
    const link = field(block, 'link') || /<link[^>]*href="([^"]+)"/i.exec(block)?.[1] || '';
    const dateRaw = field(block, 'pubDate') || field(block, 'published') || field(block, 'updated');
    const date = dateRaw ? new Date(dateRaw).getTime() : 0;
    if (!title || !link || !date) continue;
    items.push({
      source: source.id,
      sourceName: source.name,
      title: title.replace(/Читать далее\s*$/, '').trim(),
      link,
      date,
      summary: stripTags(field(block, 'description') || field(block, 'summary') || field(block, 'content')).replace(/Читать далее\s*$/, '').trim().slice(0, 500),
      img: firstImg(block)
    });
  }
  return items;
}

// --- Полный текст статьи: качаем страницу и вытаскиваем абзацы ---
function extractArticleText(html) {
  // убираем всё заведомо не-текстовое
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<form[\s\S]*?<\/form>/gi, ' ');
  const paras = [];
  for (const m of cleaned.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)) {
    const text = stripTags(m[1]);
    // мусор: короткие строки, подписи, реклама
    if (text.length < 60 || /^(реклама|подпис|читайте|смотрите|фото|источник)/i.test(text)) continue;
    paras.push(text);
    if (paras.join(' ').length > 6000) break;
  }
  return paras.join('\n\n').slice(0, 6000).trim();
}

async function fetchArticleText(link) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(link, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8'
      },
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (!res.ok) return '';
    return extractArticleText(await res.text());
  } catch {
    return '';
  }
}

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let i = 0;
  async function worker() {
    while (i < list.length) {
      const idx = i++;
      out[idx] = await fn(list[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

async function main() {
  const batches = await Promise.allSettled(
    SOURCES.map(async (source) => {
      const res = await fetch(source.url, { headers: { 'User-Agent': 'Mozilla/5.0 (news-bot; medovyy-labirint)' } });
      if (!res.ok) throw new Error(`${source.id}: HTTP ${res.status}`);
      return parseRss(await res.text(), source);
    })
  );

  const all = batches.flatMap(b => (b.status === 'fulfilled' ? b.value : []));
  const failed = batches.map((b, i) => b.status === 'rejected' ? SOURCES[i].id : null).filter(Boolean);
  if (failed.length) console.warn('не удалось получить:', failed.join(', '));
  if (!all.length) {
    console.error('ни один источник не отвечает — news.json не трогаем');
    process.exit(1);
  }

  // дедупликация по заголовку, свежие сверху
  const seen = new Set();
  const items = all
    .sort((a, b) => b.date - a.date)
    .filter(it => { const k = it.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 120);

  // докачиваем полные тексты свежих 60 статей (6 параллельно, с таймаутом)
  const top = items.slice(0, 60);
  const texts = await mapLimit(top, 6, (it) => fetchArticleText(it.link));
  top.forEach((it, i) => { it.text = texts[i] || ''; });
  console.log(`полные тексты: ${texts.filter(Boolean).length} из ${top.length}`);

  const out = { updated: new Date().toISOString(), items };
  writeFileSync(join(ROOT, 'news.json'), JSON.stringify(out, null, 1), 'utf8');
  console.log(`news.json: ${items.length} новостей, обновлено ${out.updated}`);
}

main().catch(e => { console.error(e); process.exit(1); });
