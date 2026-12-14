// Shell: loads ?pkg=<folder>/test.json, renders pages with gates, autosaves
// answers to localStorage (key = test id + content hash), exports for AI.
import { el, esc, renderMd, hash, armed } from './md.js';
import { renderMaterial } from './blocks-material.js';
import { renderTask, TASK_TYPES, normalizeBlock } from './blocks-task.js';
import { confLevel } from './blocks-extra.js';
import { initPalette, setPalette, hidePalette } from './palette.js';
import { buildResult, buildForAi, download, buildZip, drawingsOf } from './export.js';
import { parseReview, decorateTask, summaryView, importView } from './review.js';
import { hasBridge, saveToFolder, fetchReview } from './bridge.js';
import { fetchKey, keyToReview, SELF_MARKS } from './selfcheck.js';
import { initNotepad, setPage as setNotepadPage } from './notepad.js';
import { getLocalTest, getLocalKey } from './store.js';
import { recordReview, syncJournal } from './mistakes.js';
import { disputeControl } from './dispute.js';
import { copyText } from './copy.js';
import { MathfieldElement } from '../vendor/mathlive/mathlive.min.mjs';

MathfieldElement.fontsDirectory = new URL('../vendor/mathlive/fonts', import.meta.url).href;
MathfieldElement.soundsDirectory = null;

const params = new URLSearchParams(location.search);
const local = params.get('local'); // a test imported in the launcher, kept in this browser (js/store.js)
const pkg = local ? `local/${local}` : (params.get('pkg') || 'packages/example').replace(/\/+$/, '');
const $ = s => document.querySelector(s);
let test, state, storeKey, nums = {}, shownAt = 0, bridge = false;

async function load() {
  let text;
  if (local) {
    text = getLocalTest(local);
    if (text === null) throw new Error(`теста «${local}» нет в этом браузере. Добавьте его заново на главной странице`);
  } else {
    const r = await fetch(`${pkg}/test.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${pkg}/test.json — HTTP ${r.status}`);
    text = await r.text();
  }
  test = JSON.parse(text);
  const contentHash = hash(text);
  storeKey = `testshell:${test.id}:${contentHash}`;
  // the launcher lists shared tests by folder: remember which test id a folder holds, for its result strip
  if (!local) try { const m = JSON.parse(localStorage.getItem('testshell:folders') || '{}'); m[pkg.split('/').pop()] = test.id; localStorage.setItem('testshell:folders', JSON.stringify(m)); } catch { /* storage full: no strip */ }
  state = JSON.parse(localStorage.getItem(storeKey) || 'null') ||
    { startedAt: Date.now(), current: 0, pages: {}, items: {}, contentHash };
  test.pages.forEach(p => { p.blocks = p.blocks.map(normalizeBlock); });
  let n = 0;
  test.pages.forEach(p => p.blocks.forEach(b => { if (TASK_TYPES.includes(b.type)) nums[b.id] = ++n; }));
  document.title = test.title;
  $('#title').textContent = test.title;
  if (test.intro) $('#intro').innerHTML = renderMd(test.intro);
  window.testshell = { test, state, pkg, zip: () => buildZip(test, state, pkg), result: () => buildResult(test, state), forAi: () => buildForAi(test, buildResult(test, state)) };
}

let saveT = 0, saveWarned = false;
// Write now. Called by the 250 ms debounce and on tab hide/close, where a pending timer would never fire.
function flush() {
  clearTimeout(saveT); saveT = 0;
  if (!state) return;
  try { localStorage.setItem(storeKey, JSON.stringify(state)); }
  catch (e) {
    if (saveWarned) return;
    saveWarned = true;
    notice('Браузеру не хватает места, последние ответы не сохранились. Удалите старые тесты на странице «Тесты» или сотрите лишние рисунки.');
  }
}
function save() { clearTimeout(saveT); saveT = setTimeout(flush, 250); }

function setItem(id, value, discrete) {
  const it = (state.items[id] ||= { changes: 0 });
  const now = Date.now();
  // a "change" = a click, or a typing burst separated by a 5 s pause
  if (discrete || !it.lastAt || now - it.lastAt > 5000) it.changes++;
  it.value = value; it.firstAt ||= now; it.lastAt = now;
  save();
}

function pageState(p) { return (state.pages[p.id] ||= {}); }

function access(i) {
  const p = test.pages[i], gate = p.gate || 'free';
  if (gate === 'after_review' && !state.review) return { locked: true, why: 'Эта страница откроется после разбора ИИ: выгрузите ответы, отдайте ИИ и загрузите его разбор на вкладке «Закончить».' };
  if (gate === 'after_submit' && i > 0) {
    const prev = test.pages[i - 1];
    if (!pageState(prev).submittedAt) return { locked: true, why: `Сначала сдайте страницу «${prev.title || prev.id}».` };
  }
  return { locked: false };
}

function tickTime() {
  if (!test || !state) return; // visibilitychange can fire before the package loads
  const p = test.pages[state.current];
  if (p && shownAt) pageState(p).timeMs = (pageState(p).timeMs || 0) + (Date.now() - shownAt);
  shownAt = document.hidden ? 0 : Date.now();
  save();
}

function nav() {
  const box = $('#pages');
  box.replaceChildren();
  test.pages.forEach((p, i) => {
    const a = access(i), done = pageState(p).submittedAt;
    const b = el('button', `tab${i === state.current ? ' on' : ''}${a.locked ? ' locked' : ''}${done ? ' done' : ''}`);
    b.innerHTML = `<span class="tab-n">${i + 1}</span> ${esc(p.title || p.id)}${done ? ' <span class="tab-s">сдана</span>' : ''}${a.locked ? ' <span class="tab-s">закрыта</span>' : ''}`;
    b.onclick = () => show(i);
    box.append(b);
  });
  const f = el('button', `tab finish${state.current === -1 ? ' on' : ''}`, state.review ? 'Итоги' : 'Закончить');
  f.onclick = () => show(-1);
  box.append(f);
  box.querySelector('.tab.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

function show(i) {
  tickTime();
  state.current = i;
  save();
  nav();
  const main = $('#page');
  main.replaceChildren();
  window.scrollTo(0, 0);
  setNotepadPage(i >= 0 && !access(i).locked ? test.pages[i] : null);
  if (i === -1) return finish(main);
  const p = test.pages[i], a = access(i), ps = pageState(p);
  main.append(el('h2', null, esc(p.title || `Страница ${i + 1}`)));
  if (a.locked) { main.append(el('p', 'locked-msg', esc(a.why))); hidePalette(); return; }
  const readonly = !!state.selfcheck || test.mode === 'closed' && (!!ps.submittedAt || !!state.review);
  const rv = state.review?.data.items || {};
  const taskSets = {};
  p.blocks.forEach((b, bi) => {
    const hidden = b.show === 'after_submit' ? !ps.submittedAt : b.show === 'after_review' ? !state.review : false;
    if (hidden) {
      main.append(el('p', 'locked-msg small', b.show === 'after_submit' ? `${b.type === 'video' ? 'Видео-объяснение' : 'Объяснение'} откроется после сдачи страницы.` : `${b.type === 'video' ? 'Видео-объяснение' : 'Объяснение'} откроется после разбора ИИ.`));
      return;
    }
    if (TASK_TYPES.includes(b.type)) {
      if (b.palette) taskSets[b.id] = b.palette;
      const card = renderTask(b, {
        testId: test.id, num: nums[b.id], readonly, pkg, confidence: test.confidence !== false,
        get: id => state.items[id]?.value,
        set: (id, v) => setItem(id, v, b.type !== 'open' && b.type !== 'cloze' || id !== b.id),
        marks: rv[b.id]?.marks, submitted: !!ps.submittedAt, reviewed: !!state.review,
      });
      decorateTask(card, b, rv[b.id]);
      if (state.review?.data.self && rv[b.id]) card.append(selfMarks(b.id));
      const dc = disputeControl(b.id, (state.disputes ||= {}), save);
      card.querySelector('.task-head .task-kind')?.after(dc.badge); // next to «Задание N · тип»
      card.querySelector('.task-head')?.after(dc.panel);
      main.append(card);
    } else {
      main.append(renderMaterial(b, {
        pkg, key: b.id || `${p.id}#${bi}`, submitted: !!ps.submittedAt, reviewed: !!state.review,
        getMedia: k => state.media?.[k], setMedia: (k, v) => { (state.media ||= {})[k] = v; save(); },
      }));
    }
  });
  if (readonly || !main.querySelector('textarea.answer, math-field')) hidePalette(); else setPalette(test.palette, p.palette, taskSets, test.math !== false);
  const foot = el('div', 'page-foot');
  if (ps.submittedAt) {
    foot.append(el('span', 'hint', `Страница сдана ${new Date(ps.submittedAt).toLocaleString('ru-RU')}${readonly ? '. Ответы закрыты.' : '. Ответы ещё можно править.'}`));
  } else {
    const btn = el('button', 'primary', 'Сдать страницу');
    const submit = () => {
      ps.submittedAt = Date.now(); save();
      if (bridge && !local) autoSave();
      show(i + 1 < test.pages.length && !access(i + 1).locked ? i + 1 : i);
    };
    btn.onclick = test.mode === 'closed' ? armed(btn, submit, 'Ответы закроются. Нажмите ещё раз') : submit;
    foot.append(btn);
  }
  if (i + 1 < test.pages.length) {
    const next = el('button', 'ghost', 'Следующая →');
    next.onclick = () => show(i + 1);
    foot.append(next);
  }
  main.append(foot);
}

function finish(main) {
  hidePalette();
  const res = buildResult(test, state);
  const md = buildForAi(test, res);
  main.append(el('h2', null, state.review ? 'Итоги' : 'Закончить'));
  if (state.review) main.append(summaryView(test, state.review.data, id => confLevel(state.items[`${id}:conf`]?.value)));
  if (!state.selfcheck) main.append(selfCheckView());
  if (bridge && !local) main.append(folderView());
  main.append(importView(text => {
    const warn = applyReview(text);
    setTimeout(() => show(-1), 600);
    return warn;
  }, () => { delete state.review; save(); show(-1); }, !!state.review));
  main.append(el('h3', null, 'Или разобрать с ИИ'));
  main.append(el('p', null, `Ответов: <b>${res.totals.answered}</b> из ${res.totals.tasks}. Страниц сдано: <b>${res.totals.pages_submitted}</b> из ${res.totals.pages}.`));
  const unsub = test.pages.filter(p => !pageState(p).submittedAt && !access(test.pages.indexOf(p)).locked);
  if (unsub.length) main.append(el('p', 'hint', `Не сданы: ${unsub.map(p => esc(p.title || p.id)).join(', ')}. Выгрузить можно и так.`));
  const bar = el('div', 'page-foot');
  const nDraw = drawingsOf(test, state).length;
  const nDisp = Object.keys(state.disputes || {}).length;
  const copy = el('button', 'primary', `Скопировать текст для ИИ${nDisp ? ` (спорных: ${nDisp})` : ''}`);
  copy.onclick = async () => {
    copy.textContent = (await copyText(md)) ? 'Скопировано. Вставьте в тот же чат' : 'Не вышло, скачайте файл';
  };
  const dMd = el('button', 'ghost', 'Скачать файл .md');
  dMd.onclick = () => download(`${test.id}.for_ai.md`, md, 'text/markdown');
  const zipB = el('button', 'ghost', `Скачать рисунки для ИИ (${nDraw})`);
  zipB.hidden = !nDraw;
  zipB.onclick = async () => {
    zipB.disabled = true; zipB.textContent = 'Собираю…';
    try { const blob = await buildZip(test, state, pkg); download(`${test.id}.for_ai.zip`, blob); zipB.textContent = 'Рисунки скачаны'; }
    catch (e) { zipB.textContent = `Ошибка: ${e.message}`; }
    zipB.disabled = false;
  };
  const reset = el('button', 'ghost danger', 'Стереть ответы');
  reset.onclick = armed(reset, () => { clearTimeout(saveT); state = null; localStorage.removeItem(storeKey); location.reload(); }, 'Стереть все ответы? Нажмите ещё раз');
  bar.append(copy, dMd, zipB, reset);
  main.append(bar, el('h3', null, 'Что получит ИИ'), el('pre', 'for-ai', esc(md)));
}

function selfMarks(id) {
  const it = state.review.data.items[id];
  const box = el('div', 'self-marks', 'Засчитываю себе:');
  for (const [v, label] of SELF_MARKS) {
    const b = el('button', `ghost${it.verdict === v ? ' on' : ''}`, label);
    b.onclick = () => { it.verdict = it.verdict === v ? it.auto : v; save(); journal(); show(state.current); };
    box.append(b);
  }
  return box;
}

function selfCheckView() {
  const box = el('section', 'block review-import');
  box.append(el('h3', null, 'Проверить себя'));
  box.append(el('p', null, 'Задания с вариантами проверятся сами, развёрнутые сверите с образцом. После проверки ответы уже не изменить. Если задание кажется неверным — нажмите «i» рядом с его номером и напишите почему: это уйдёт ИИ в тексте выгрузки.'));
  const msg = el('span', 'hint', '');
  const b = el('button', 'primary', 'Проверить');
  b.onclick = armed(b, async () => {
    b.disabled = true; msg.textContent = bridge ? 'Сохраняю ответы…' : 'Проверяю…';
    try {
      if (bridge && !local) await saveToFolder(test, state, pkg); // serve.py hands out the key only after that
      const key = await fetchKey(test.id, { local, bridge });
      state.selfcheck = Date.now();
      state.review = { data: keyToReview(test, key, buildResult(test, state)), loadedAt: Date.now(), mtime: null };
      save();
      journal(key);
      if (bridge && !local) saveToFolder(test, state, pkg).catch(() => {});
      show(-1);
    } catch (e) { msg.textContent = `Не вышло: ${e.message}`; b.disabled = false; }
  }, 'Ответы заблокируются. Нажмите ещё раз');
  const bar = el('div', 'page-foot');
  bar.append(b, msg);
  box.append(bar);
  return box;
}

function applyReview(text, mtime) {
  const { review, warn } = parseReview(text, test);
  state.review = { data: review, loadedAt: Date.now(), mtime };
  save();
  journal();
  return warn;
}

// mistakes of a reviewed test go to the journal (js/mistakes.js); the key gives the idea tags
function journal(key = null) {
  try { recordReview(test, state.review.data, buildResult(test, state), key || (local ? getLocalKey(local) : null), state.review.data.self ? 'self' : 'ai',
    local ? `shell.html?local=${encodeURIComponent(local)}` : `shell.html?pkg=${pkg}`); }
  catch (e) { console.warn('mistake journal', e); }
}

async function autoSave() {
  try { await saveToFolder(test, state, pkg); state.savedAt = Date.now(); save(); }
  catch (e) { notice(`Не удалось сохранить ответы в папку: ${esc(e.message)}`); }
}

function folderView() {
  const box = el('section', 'block review-import');
  box.append(el('h3', null, 'Отдать ИИ без файлов'));
  box.append(el('p', null, `Ответы и рисунки сохраняются в папку <code>results/${esc(test.id)}/</code> рядом с оболочкой
    (сами — при сдаче каждой страницы). Скажите ИИ, у которого есть доступ к папке: <b>«проверь тест ${esc(test.id)}»</b>.
    Разбор он положит туда же — оболочка заметит его и предложит показать.`));
  const msg = el('span', 'hint', state.savedAt ? `Последнее сохранение: ${new Date(state.savedAt).toLocaleString('ru-RU')}` : '');
  const b = el('button', 'primary', 'Сохранить в папку сейчас');
  b.onclick = async () => {
    b.disabled = true; msg.textContent = 'Сохраняю…';
    try { const j = await saveToFolder(test, state, pkg); state.savedAt = Date.now(); save(); msg.textContent = `Сохранено: ${j.path} (файлов: ${j.files})`; }
    catch (e) { msg.textContent = `Ошибка: ${e.message}`; }
    b.disabled = false;
  };
  const bar = el('div', 'page-foot');
  bar.append(b, msg);
  box.append(bar);
  return box;
}

function notice(html, action) {
  const n = $('#notice');
  n.replaceChildren(el('span', null, html));
  if (action) { const b = el('button', 'primary', action.label); b.onclick = action.run; n.append(b); }
  const x = el('button', 'ghost', 'Скрыть'); x.onclick = () => { n.hidden = true; }; n.append(x);
  n.hidden = false;
}

let skipMtime = 0;
async function pollReview() {
  if (!bridge || document.hidden) return;
  const r = await fetchReview(test.id);
  if (!r || r.mtime === state.review?.mtime || r.mtime === skipMtime) return;
  skipMtime = r.mtime;
  notice(state.review ? 'ИИ обновил разбор.' : 'ИИ прислал разбор.', { label: 'Показать разбор', run: () => {
    try { const w = applyReview(r.text, r.mtime); $('#notice').hidden = true; show(-1); if (w.length) notice(`Разбор загружен, но: ${esc(w.join('; '))}`); }
    catch (e) { notice(`Разбор не читается: ${esc(e.message)}. Попросите ИИ прислать разбор заново.`); }
  } });
}

// Phones may kill a hidden tab without pagehide, so flush on both.
document.addEventListener('visibilitychange', () => { tickTime(); if (document.hidden) flush(); });
window.addEventListener('pagehide', () => { tickTime(); flush(); });

initPalette($('#palette'));
initNotepad({ get: id => state.items[id]?.value, set: (id, v, discrete) => setItem(id, v, discrete) });
load().then(async () => {
  bridge = await hasBridge();
  if (bridge) syncJournal(); // mistake journal ↔ student/mistakes.json
  if (bridge) { pollReview(); setInterval(pollReview, 8000); }
}).then(() => {
  const asked = Number(params.get('page')) - 1; // ?page=N opens page N (links, screenshots)
  if (Number.isInteger(asked) && asked >= 0 && asked < test.pages.length) state.current = asked;
  show(state.current >= -1 && state.current < test.pages.length ? state.current : 0);
}).catch(e => {
  $('#page').innerHTML = `<p class="error">Не удалось открыть пакет: ${esc(e.message)}</p>
  <p><a href="index.html">На главную</a></p>`;
});
