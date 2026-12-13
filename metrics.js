/* Супер Медведь: Метрики ПК — живые показатели компьютера.
   Данные берём с локального сервера (если он доступен),
   иначе из облака — туда их отправляет агент metrics-push.ps1. */

'use strict';

const WORKER_URL = null; // устарело: workers.dev недоступен в РФ, см. CLOUD_URL
// Облако — GitHub Gist (GitHub доступен из любых сетей).
// Нюанс: raw-гист кэшируется CDN до 5 минут, поэтому «вне дома» данные могут
// запаздывать — возраст всегда показываем на странице.
const CLOUD_URL = 'https://gist.githubusercontent.com/mrrevo36-rgb/157bd98550c67feca8f23d295997f994/raw/metrics.json?t=';
const STALE_SEC = 120;      // локально: старше этого — считаем данные устаревшими
const CLOUD_STALE_SEC = 420; // облако: кэш до 5 минут + интервал отправки
const CLOUD_POLL_SEC = 30;  // как часто опрашиваем облако

function $(id) {
  return document.getElementById(id);
}

let source = 'none'; // 'local' | 'cloud' | 'none'

const el = {
  sourceBadge: $('sourceBadge'),
  cpuV: $('cpu-v'),
  cpuB: $('cpu-b'),
  cpuInfo: $('cpu-info'),
  ramV: $('ram-v'),
  ramB: $('ram-b'),
  ramInfo: $('ram-info'),
  gpuBlock: $('gpu-block'),
  gpuV: $('gpu-v'),
  gpuB: $('gpu-b'),
  gpuInfo: $('gpu-info'),
  disks: $('disks'),
  rxV: $('rx-v'),
  txV: $('tx-v'),
  netInfo: $('net-info'),
  copyProcs: $('copy-procs'),
  updated: $('updated')
};

function bar(node, pct) {
  node.style.width = clamp(pct, 0, 100) + '%';
  node.className = 'metric-fill ' + (pct >= 85 ? 'hot' : pct >= 60 ? 'warn' : '');
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function ageSeconds(ts) {
  const t = Date.parse(ts);
  return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null;
}

function ageLabel(sec) {
  if (sec < 60) return sec + ' сек назад';
  return Math.round(sec / 60) + ' мин назад';
}

function setBadge(kind, text) {
  const cls = kind === 'local' ? 'dot-live' : kind === 'cloud' ? 'dot-cloud' : kind === 'stale' ? 'dot-stale' : 'dot-connecting';
  el.sourceBadge.innerHTML = '<span class="' + cls + '"></span>' + text;
}

function render(m) {
  el.cpuV.innerHTML = m.cpu + '<small> %</small>';
  bar(el.cpuB, m.cpu);
  el.cpuInfo.textContent = m.host
    ? m.host + ' · частота ' + m.clockGhz + ' ГГц'
    : 'частота ' + m.clockGhz + ' ГГц';

  const ramPct = Math.round(m.ramUsed / m.ramTotal * 100);
  el.ramV.innerHTML = m.ramUsed + '<small> / ' + m.ramTotal + ' ГБ</small>';
  bar(el.ramB, ramPct);
  el.ramInfo.textContent = 'занято ' + ramPct + '%';

  if (m.gpuUtil !== null && m.gpuUtil !== undefined && m.vramTotal) {
    el.gpuBlock.hidden = false;
    el.gpuV.innerHTML = m.gpuUtil + '<small> %</small>';
    bar(el.gpuB, m.gpuUtil);
    const vramPct = Math.round(m.vramUsed / m.vramTotal * 100);
    el.gpuInfo.textContent = 'VRAM ' + m.vramUsed + ' / ' + m.vramTotal + ' МБ (' + vramPct + '%) · ' + m.gpuTemp + '°C';
  } else {
    el.gpuBlock.hidden = true;
  }

  el.disks.innerHTML = '';
  (m.disks || []).forEach((d) => {
    const pct = d.totalGb ? Math.round(d.usedGb / d.totalGb * 100) : 0;
    const wr = (d.writeMb != null && d.writeMb > 0.01) ? ' · ' + d.writeMb + ' МБ/с запись' : '';
    const row = document.createElement('div');
    row.className = 'disk-row';
    row.innerHTML = '<span>' + d.drive + ' ' + d.usedGb + ' / ' + d.totalGb + ' ГБ' + wr + '</span><b>' + pct + '%</b>';
    el.disks.appendChild(row);
  });

  el.rxV.textContent = m.rxMbit;
  el.txV.textContent = m.txMbit;
  const netProcs = (m.netProcs || []).map((p) => p.name).slice(0, 3).join(', ');
  el.netInfo.textContent = netProcs ? 'активные соединения: ' + netProcs : '';

  el.copyProcs.innerHTML =
    (m.writeProcs || []).map((p) => '<b>' + p.name + '</b> ' + p.mbs + ' МБ/с').join(' · ') || 'нет активности';

  el.updated.textContent = 'обновлено ' + ageLabel(ageSeconds(m.ts) || 0) + ' · аптайм ' + m.uptimeH + ' ч';
}

function renderStale(m) {
  const age = ageSeconds(m.ts) || 0;
  el.updated.textContent = 'последние данные: ' + ageLabel(age) + ' · аптайм был ' + m.uptimeH + ' ч';
  setBadge('stale', 'Нет свежих данных — ПК спит или выключен?');
}

/* ---------- Опрос ---------- */

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function pollLocal() {
  try {
    const m = await fetchJson('/api/metrics', { cache: 'no-store' });
    source = 'local';
    render(m);
    setBadge('local', 'Дом · напрямую с ПК');
    return true;
  } catch (err) {
    return false;
  }
}

async function pollCloud() {
  try {
    const m = await fetchJson((WORKER_URL || CLOUD_URL) + Date.now(), { cache: 'no-store' });
    const age = ageSeconds(m.ts);
    if (source !== 'local') {
      if (age !== null && age > CLOUD_STALE_SEC) {
        renderStale(m);
      } else {
        source = 'cloud';
        render(m);
        setBadge('cloud', 'Через облако · вне дома данные запаздывают');
      }
    }
    return true;
  } catch (err) {
    if (source === 'none') {
      setBadge('none', 'Нет связи — ни локально, ни в облаке');
    }
    return false;
  }
}

let lastCloudPoll = 0;

async function poll() {
  const now = Date.now();
  if (source === 'local') {
    const ok = await pollLocal();
    if (!ok) {
      // локальный сервер пропал — переходим на облако
      source = 'none';
      await pollCloud();
    }
    return;
  }
  // сначала пробуем локальный сервер (живые данные)
  const localOk = await pollLocal();
  if (localOk) return;
  // облако опрашиваем реже — его ответы всё равно кэшируются на несколько минут
  if (now - lastCloudPoll >= CLOUD_POLL_SEC * 1000) {
    lastCloudPoll = now;
    await pollCloud();
  }
}

const TICK_MS = 5000;
poll();
setInterval(poll, TICK_MS);
