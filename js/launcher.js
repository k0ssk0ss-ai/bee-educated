// Launcher page (index.html): builds the chat prompt from PROMPT_CHAT.md with the chosen settings,
// imports the AI's reply in the browser (js/importer.js) and lists the tests.
// Static host (GitHub Pages): the test is kept in this browser (js/store.js), public packages come from
// packages/index.json. Under tools/serve.py the parsed test is written to packages/ (POST /api/store).
import { importReply as parseReply } from './importer.js';
import { saveLocal, listLocal, hasLocal, removeLocal, KEEP } from './store.js';
import { hasBridge } from './bridge.js';
import { copyText } from './copy.js';
import { buildPrompt, partsFor } from './prompt.js';
import { loadJournal, tagList } from './mistakes.js';
import { cellSvg, shareStrip, strip, verdictKind, homeArt, beeFly, snap, ready } from './cells.js';
import { confLevel } from './blocks-extra.js';

export { buildPrompt, partsFor };  // tests/unit.js imports them from here

const $ = (id) => document.getElementById(id);
const LEVELS = {
  'базовый': 'Вспомнить, узнать, объяснить своими словами, решить по образцу.',
  'экзамен': 'Как вторая часть ЕГЭ/ОГЭ: несколько шагов, обоснование, ловушки в неверных вариантах.',
  'олимпиадный': 'Нестандартные задачи: метод нужно выбрать самому, много заданий на перенос.',
};
let promptText = null;
// ?prompt=v1 builds the previous prompt version (docs/PROMPT_CHAT.v1.md) for side-by-side trials
const PROMPT_FILE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('prompt') === 'v1'
  ? 'docs/PROMPT_CHAT.v1.md' : 'PROMPT_CHAT.md';

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function num(id, lo, hi) {
  const v = Math.round(Number($(id).value));
  return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
}

function settings() {
  const tasks = num('tasks', 5, 40);
  return { pages: num('pages', 2, 10), tasks, level: levelValue(), hard: Math.min(num('hard', 0, 20), tasks),
    plot: $('plot').value, subject: $('subject').value, topic: $('topic').value };
}

async function copy(text, statusEl, done) {
  statusEl.textContent = (await copyText(text)) ? done : 'Не удалось скопировать. Выделите текст вручную.';
}

async function copyPrompt() {
  const st = $('promptStatus');
  if (!$('topic').value.trim()) { st.textContent = 'Сначала напишите тему.'; $('topic').focus(); return; }
  if (promptText === null) {
    const r = await fetch(PROMPT_FILE).catch(() => null);
    if (!r?.ok) { st.textContent = 'Запрос не загрузился. Обновите страницу.'; return; }
    promptText = await r.text();
  }
  const text = buildPrompt(promptText, { ...settings(), ideas: tagList(loadJournal()).slice(0, 40).map(t => t.tag) });
  copy(text, st, `Скопировано (${Math.round(text.length / 100) / 10} тыс. знаков). Вставьте в чат с ИИ.`);
}

export function slug(topic) {
  const map = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
    м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
  const words = topic.toLowerCase().split(/[^a-zа-яё0-9]+/).filter(Boolean).slice(0, 3);
  return words.map((w) => [...w].map((c) => map[c] ?? c).join('')).join('-').slice(0, 40);
}

function list(items, cls) {
  return items.length ? `<ul class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
}

const RESERVED = new Set(['example', 'formats', 'pkg', 'key', 'index']);

// -> the import report; stores the test when it is clean (or, under serve.py, whatever the server accepts)
export async function addTest(text, name, { model = '?', topic = '?', overwrite = false } = {}) {
  const r = parseReply(text, name);
  if (await hasBridge()) {
    if (!r.test || !r.key) return { ...r, exists: false };
    const res = await fetch('api/store', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test: r.test, key: r.key, notes: r.notes, name, model, topic, overwrite }) });
    return res.json();
  }
  if (RESERVED.has(name) || (hasLocal(name) && !overwrite)) {
    return { ...r, ok: false, exists: true, errors: [`тест «${name}» уже есть. Выберите другое название${RESERVED.has(name) ? '' : ' или разрешите замену'}`] };
  }
  if (r.ok) {
    r.removed = saveLocal(r.test, r.key, { model, topic });
    r.link = `shell.html?local=${encodeURIComponent(name)}`;
  }
  return r;
}

async function importReply() {
  const st = $('importStatus');
  const box = $('importResult');
  const name = $('name').value.trim() || slug($('topic').value);
  if (!$('reply').value.trim()) { st.textContent = 'Вставьте ответ ИИ.'; return; }
  if (!/^[A-Za-z0-9-]{1,80}$/.test(name)) { st.textContent = 'В названии только латиница, цифры и дефис.'; $('name').focus(); return; }
  $('name').value = name;
  st.textContent = 'Проверяю…';
  const r = await addTest($('reply').value, name, { model: $('model').value, topic: $('topic').value.trim(), overwrite: $('overwrite').checked });
  st.textContent = '';
  let html = '';
  if (r.ok) {
    html += `<p class="ok">Тест добавлен: заданий ${r.tasks}. <a href="${esc(r.link)}">Пройти →</a></p>`;
    if (r.removed?.length) html += `<p class="hint">Чтобы хватило места, удалён старый тест: ${r.removed.map(t => `«${esc(t)}»`).join(', ')}. Его ошибки остались в «Мои ошибки».</p>`;
  } else if (r.exists) {
    html += `<p class="bad">${esc(r.errors[0])}</p>`;
  } else {
    html += `<p class="bad">Тест не загрузился, в нём есть ошибки (${r.errors.length}). Без исправления его не открыть.</p>${list(r.errors, 'bad')}` +
      '<div class="row"><button class="ghost" id="copyErr">Скопировать ошибки для ИИ</button><span class="status" id="errStatus"></span></div>' +
      '<p class="hint">Отправьте их в тот же чат, ИИ пришлёт исправленный тест. Затем вставьте его сюда, отметив «заменить».</p>';
  }
  if (r.warnings.length) {
    html += `<p>${r.ok ? 'Советы, как сделать тест точнее' : 'Ещё советы, как сделать тест точнее'} (${r.warnings.length}):</p>${list(r.warnings, '')}`;    if (r.ok) html += '<div class="row"><button class="ghost" id="copyWarn">Скопировать замечания для ИИ</button><span class="status" id="warnStatus"></span></div>' +
      '<p class="hint">Тест уже можно проходить. Если хотите исправленный, отправьте замечания в тот же чат и вставьте ответ сюда, отметив «заменить».</p>';
  }
  box.innerHTML = `<div class="res">${html}</div>`;
  $('copyErr')?.addEventListener('click', () => copy(
    'Программа проверки не приняла тест. Исправь эти ошибки и пришли весь тест заново одним блоком JSON, ответы — внутри заданий, как в образце записи из первого сообщения:\n' +
    [...r.errors, ...r.warnings].map((e) => `- ${e}`).join('\n'), $('errStatus'), 'Скопировано.'));
  $('copyWarn')?.addEventListener('click', () => copy(
    'Программа приняла тест, но нашла слабые места. Исправь их и пришли весь тест заново одним блоком JSON, в той же записи:\n' +
    r.warnings.map((e) => `- ${e}`).join('\n') +
    '\nЕсли верный вариант длиннее остальных — сократи его до той же формы, объяснение перенеси в "key"; неверные варианты — правдоподобные ошибки, а не нелепости.',
    $('warnStatus'), 'Скопировано.'));
  loadList();
}

const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);

// cells of a checked test: one per task from its saved review (answers live under testshell:<id>:<hash>)
function cellsOf(id) {
  try { id = JSON.parse(localStorage.getItem('testshell:folders') || '{}')[id] || id; } catch { /* keep the folder name */ }
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith(`testshell:${id}:`)) continue;
    let s; try { s = JSON.parse(localStorage.getItem(k) || 'null'); } catch { continue; }
    const items = s?.review?.data?.items;
    if (items) return Object.entries(items).map(([tid, it]) => verdictKind(it.verdict, confLevel(s.items?.[`${tid}:conf`]?.value)));
  }
  return null;
}

function row(p, href, meta, extra = '') {
  const ks = cellsOf(p.id), right = ks ? ks.filter(k => k === 'ok' || k === 'guess').length : 0;
  const m = ks ? `${right} из ${ks.length}` : meta;
  return `<div class="pk"><div><a class="title" href="${href}">${esc(p.title)}</a><span class="meta">${esc(m)}</span></div>` +
    (ks ? `<canvas class="px" data-share="${ks.join(',')}"></canvas>` : '<span></span>') +
    `<span class="pk-act">${ks ? `<a href="${href}">Итоги</a>` : p.answered ? `<a href="${href}">Продолжить</a>` : ''}${extra}</span></div>`;
}

async function loadList() {
  const box = $('list');
  const bridge = await hasBridge();
  let shared = [];
  try {
    const res = await fetch(bridge ? 'api/packages' : 'packages/index.json', { cache: 'no-store' });
    if (res.ok) shared = await res.json();
  } catch { /* offline file: only local tests */ }
  const local = bridge ? [] : listLocal();
  box.innerHTML = [
    ...local.map(p => row(p, `shell.html?local=${encodeURIComponent(p.id)}`, `заданий ${p.tasks}${p.model && p.model !== '?' ? ` · ${p.model}` : ''}`,
      `<button class="ghost small" data-del="${esc(p.id)}">удалить</button>`)),
    ...shared.map(p => row(p, `shell.html?pkg=packages/${encodeURIComponent(p.id)}`, `заданий ${p.tasks}${p.sample ? ' · образец' : ''}`)),
  ].join('') || '<p class="hint">Пока нет тестов.</p>';
  if (!bridge && local.length) box.insertAdjacentHTML('beforeend', `<p class="hint">Хранятся последние ${KEEP} проверенных тестов, только в этом браузере.</p>`);
  box.querySelectorAll('[data-del]').forEach(b => {
    b.onclick = () => {
      if (b.dataset.armed) { removeLocal(b.dataset.del); loadList(); return; }
      b.dataset.armed = '1';
      b.textContent = 'удалить вместе с ответами? ещё раз';
    };
  });
  mistakesTeaser();
  drawArt();
}

// «Мои ошибки» beside the list: how many, in how many ideas, and their cells
function mistakesTeaser() {
  const j = loadJournal(), rec = j.records, n = rec.length;
  $('mistLink').textContent = n ? `Мои ошибки (${n})` : 'Мои ошибки';
  if (!n) return;
  const ideas = tagList(j).length;
  const ks = rec.map(r => (r.kind === 'guess' ? 'guess' : 'wrong'));
  $('mistBox').innerHTML = `<p class="hint">${n} ${plural(n, 'ошибка', 'ошибки', 'ошибок')}${ideas ? ` в ${ideas} ${plural(ideas, 'теме', 'темах', 'темах')}` : ''}. ` +
    'Из них соберём тест на повторение.</p>' +
    `<canvas class="px" data-share="${ks.join(',')}"></canvas><p><a class="btn" href="mistakes.html">Открыть ошибки</a></p>`;
}

function drawArt() {
  ready.then(() => {
    document.querySelectorAll('canvas[data-art="home"]').forEach(homeArt);
    document.querySelectorAll('canvas[data-art="bee"]').forEach(beeFly);
    document.querySelectorAll('canvas[data-share]').forEach(cv => shareStrip(cv, cv.dataset.share.split(',')));
    snap();
  });
}

// the topic field shows example topics, typed and erased one after another; «О чём тест?» once focused
const TOPICS = ['кинематика', 'реформы 1860-х', 'квадратные уравнения', 'Present Perfect', 'строение клетки',
  'причастный оборот', 'закон Ома', 'Смутное время', 'логарифмы', 'химические связи', 'климат России',
  'производная', 'фотосинтез', 'тригонометрия', 'НН в суффиксах', 'законы Менделя', 'электролиз', 'векторы',
  'спрос и предложение', 'Серебряный век', 'неравенства с модулем', 'Пётр I', 'кислоты и основания'];
function carousel(inp) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { inp.placeholder = TOPICS[0]; return; }
  let i = 0, ch = 0, back = false;
  const tick = () => {
    if (document.activeElement === inp || inp.value) { inp.placeholder = 'О чём тест?'; ch = 0; back = false; return setTimeout(tick, 400); }
    ch += back ? -1 : 1;
    if (back && ch < 1) { back = false; i++; ch = 1; }
    const cur = TOPICS[i % TOPICS.length];
    inp.placeholder = cur.slice(0, Math.max(ch, 1));
    let wait = back ? 25 : 60;
    if (!back && ch >= cur.length) { back = true; wait = 1800; }
    setTimeout(tick, wait);
  };
  tick();
}

// the level picker is a radio group of honeycomb cells (#level is its fieldset; change bubbles up to it)
function levelValue() { return document.querySelector('input[name=level]:checked')?.value || 'экзамен'; }

function levelHint() {
  const v = levelValue();
  $('levelHint').textContent = `${v[0].toUpperCase()}${v.slice(1)}: ${LEVELS[v]}`;
}

// one line under «Настройки» so the folded block still says what the prompt will ask for
function settingsSummary() {
  const o = settings(), sub = $('subject').selectedOptions[0]?.textContent || '';
  $('setSum').textContent = `${o.level}, ${o.subject === 'any' ? 'любой предмет' : sub}, ${o.pages} стр., ${o.tasks} заданий`;
}

if (typeof document !== 'undefined' && $('copyPrompt')) {
  $('copyPrompt').addEventListener('click', copyPrompt);
  // fetched ahead: Safari copies only inside the tap itself, not after an await on the network
  fetch(PROMPT_FILE).then(r => (r.ok ? r.text() : null)).then(t => { if (t !== null && promptText === null) promptText = t; }).catch(() => {});
  $('import').addEventListener('click', importReply);
  $('level').addEventListener('change', levelHint);
  $('settings').open = matchMedia('(min-width: 700px)').matches; // a phone starts with the topic only
  $('settings').addEventListener('change', settingsSummary);
  $('settings').addEventListener('input', settingsSummary);
  settingsSummary();
  $('topic').addEventListener('input', () => { if (!$('name').dataset.touched) $('name').value = slug($('topic').value); });
  $('name').addEventListener('input', () => { $('name').dataset.touched = '1'; });
  levelHint();
  // level picker: its difficulty as filled cells
  document.querySelectorAll('.lv .comb').forEach(c => { c.innerHTML = [...c.children].map(i => cellSvg(i.classList.contains('e') ? 'none' : 'ok', 28)).join(''); });
  carousel($('topic'));
  $('topic').addEventListener('keydown', e => { if (e.key === 'Enter') copyPrompt(); });
  addEventListener('resize', () => snap());
  loadList();
}
