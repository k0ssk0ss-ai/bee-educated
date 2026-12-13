// Launcher page (index.html): builds the chat prompt from PROMPT_CHAT.md with the chosen settings,
// imports the AI's reply in the browser (js/importer.js) and lists the tests.
// Static host (GitHub Pages): the test is kept in this browser (js/store.js), public packages come from
// packages/index.json. Under tools/serve.py the parsed test is written to packages/ (POST /api/store).
import { importReply as parseReply } from './importer.js';
import { saveLocal, listLocal, hasLocal, removeLocal } from './store.js';
import { hasBridge } from './bridge.js';
import { copyText } from './copy.js';

const $ = (id) => document.getElementById(id);
const LEVELS = {
  'базовый': 'Вспомнить, узнать, объяснить своими словами, решить по образцу.',
  'экзамен': 'Как вторая часть ЕГЭ/ОГЭ: несколько шагов, обоснование, ловушки в неверных вариантах.',
  'олимпиадный': 'Нестандартные задачи: метод нужно выбрать самому, много заданий на перенос.',
};
const SETTINGS_LINE = /^НАСТРОЙКИ:.*$/m;
const PART = /<!-- part:([\w-]+) -->\r?\n([\s\S]*?)<!-- \/part -->(?:\r?\n)?/g;
const SUBJECTS = { any: 'любой', math: 'математика, физика', chem: 'химия', bio: 'биология, география', hist: 'история',
  soc: 'обществознание, экономика', lit: 'литература', lang: 'языки' };

// which optional parts of PROMPT_CHAT.md this test needs: the AI is not told about what it won't use
export function partsFor(s) {
  const on = new Set([`level-${{ базовый: 'basic', экзамен: 'exam', олимпиадный: 'olymp' }[s.level]}`]);
  if (s.plot !== 'нет') on.add('plot');
  if (s.hard > 0) on.add('hard');
  for (const k of Object.keys(SUBJECTS)) if (s.subject === 'any' || s.subject === k) on.add(`subj-${k}`);
  return on;
}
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

export function buildPrompt(base, s) {
  const on = partsFor(s);
  base = base.replace(/\r\n/g, '\n').replace(PART, (m, name, body) => (on.has(name) ? body : ''));
  const line = `НАСТРОЙКИ: страниц ${s.pages}; заданий ${s.tasks}; уровень — ${s.level}; ` +
    `сложных заданий — ${s.hard}; сюжет — ${s.plot}; предмет — ${SUBJECTS[s.subject] || 'любой'}.`;
  const out = SETTINGS_LINE.test(base) ? base.replace(SETTINGS_LINE, line) : `${base.trimEnd()}\n\n${line}\n`;
  // topic and settings open the prompt (every rule is read knowing the topic) and are repeated at the end
  return `ТЕМА: ${s.topic.trim()}\n${line}\n\n${out.trimEnd()}\n${s.topic.trim()}\n`;
}

function settings() {
  const tasks = num('tasks', 5, 40);
  return { pages: num('pages', 2, 10), tasks, level: $('level').value, hard: Math.min(num('hard', 0, 20), tasks),
    plot: $('plot').value, subject: $('subject').value, topic: $('topic').value };
}

async function copy(text, statusEl, done) {
  statusEl.textContent = (await copyText(text)) ? done : 'Не удалось скопировать — выделите текст вручную.';
}

async function copyPrompt() {
  const st = $('promptStatus');
  if (!$('topic').value.trim()) { st.textContent = 'Сначала напишите тему.'; $('topic').focus(); return; }
  if (promptText === null) {
    const r = await fetch(PROMPT_FILE).catch(() => null);
    if (!r?.ok) { st.textContent = 'Не найден PROMPT_CHAT.md.'; return; }
    promptText = await r.text();
  }
  const text = buildPrompt(promptText, settings());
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
    return { ...r, ok: false, exists: true, errors: [`тест «${name}» уже есть — выберите другое название${RESERVED.has(name) ? '' : ' или разрешите замену'}`] };
  }
  if (r.ok) {
    saveLocal(r.test, r.key, { model, topic });
    r.link = `shell.html?local=${encodeURIComponent(name)}`;
  }
  return r;
}

async function importReply() {
  const st = $('importStatus');
  const box = $('importResult');
  const name = $('name').value.trim() || slug($('topic').value);
  if (!$('reply').value.trim()) { st.textContent = 'Вставьте ответ ИИ.'; return; }
  if (!/^[A-Za-z0-9-]{1,80}$/.test(name)) { st.textContent = 'Название — латиница, цифры и дефис.'; $('name').focus(); return; }
  $('name').value = name;
  st.textContent = 'Проверяю…';
  const r = await addTest($('reply').value, name, { model: $('model').value, topic: $('topic').value.trim(), overwrite: $('overwrite').checked });
  st.textContent = '';
  let html = '';
  if (r.ok) {
    html += `<p class="ok">Тест добавлен: заданий ${r.tasks}. <a href="${esc(r.link)}">Пройти →</a></p>`;
  } else if (r.exists) {
    html += `<p class="bad">${esc(r.errors[0])}</p>`;
  } else {
    html += `<p class="bad">Программа не приняла тест — ошибок: ${r.errors.length}.</p>${list(r.errors, 'bad')}` +
      '<div class="row"><button class="ghost" id="copyErr">Скопировать ошибки для ИИ</button><span class="status" id="errStatus"></span></div>' +
      '<p class="hint">Отправьте их в тот же чат — ИИ пришлёт исправленный JSON. Затем вставьте его сюда, отметив «заменить».</p>';
  }
  if (r.warnings.length) {
    html += `<p>Стоит проверить глазами (${r.warnings.length}):</p>${list(r.warnings, '')}`;    if (r.ok) html += '<div class="row"><button class="ghost" id="copyWarn">Скопировать замечания для ИИ</button><span class="status" id="warnStatus"></span></div>' +
      '<p class="hint">Тест уже можно проходить. Если хотите исправленный — отправьте замечания в тот же чат и вставьте ответ сюда, отметив «заменить».</p>';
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

const tag = p => (p.reviewed ? '<span class="tag done">разобран</span>' : p.answered ? '<span class="tag">ответы сохранены</span>' : '');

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
    ...local.map(p => `<div class="pk"><a class="title" href="shell.html?local=${encodeURIComponent(p.id)}">${esc(p.title)}</a>` +
      `<span class="meta">${esc(p.id)} · заданий ${p.tasks}${p.model && p.model !== '?' ? ` · ${esc(p.model)}` : ''}</span>` +
      `<button class="ghost small" data-del="${esc(p.id)}">удалить</button></div>`),
    ...shared.map(p => `<div class="pk"><a class="title" href="shell.html?pkg=packages/${encodeURIComponent(p.id)}">${esc(p.title)}</a>` +
      `<span class="meta">${esc(p.id)} · заданий ${p.tasks}${p.sample ? ' · образец' : ''}</span>${tag(p)}</div>`),
  ].join('') || '<p class="hint">Пока нет тестов.</p>';
  if (!bridge && local.length) box.insertAdjacentHTML('afterbegin', '<p class="hint">Ваши тесты хранятся только в этом браузере. На другом устройстве вставьте тот же ответ ИИ ещё раз.</p>');
  box.querySelectorAll('[data-del]').forEach(b => {
    b.onclick = () => {
      if (b.dataset.armed) { removeLocal(b.dataset.del); loadList(); return; }
      b.dataset.armed = '1';
      b.textContent = 'удалить вместе с ответами? ещё раз';
    };
  });
}

function levelHint() {
  $('levelHint').textContent = `${$('level').value[0].toUpperCase()}${$('level').value.slice(1)}: ${LEVELS[$('level').value]}`;
}

if (typeof document !== 'undefined' && $('copyPrompt')) {
  $('copyPrompt').addEventListener('click', copyPrompt);
  // fetched ahead: Safari copies only inside the tap itself, not after an await on the network
  fetch(PROMPT_FILE).then(r => (r.ok ? r.text() : null)).then(t => { if (t !== null && promptText === null) promptText = t; }).catch(() => {});
  $('import').addEventListener('click', importReply);
  $('level').addEventListener('change', levelHint);
  $('topic').addEventListener('input', () => { if (!$('name').dataset.touched) $('name').value = slug($('topic').value); });
  $('name').addEventListener('input', () => { $('name').dataset.touched = '1'; });
  levelHint();
  loadList();
}
