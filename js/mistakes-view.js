// «Мои ошибки» (mistakes.html): the journal of js/mistakes.js as honeycombs, grouped by test → page or by idea.
// Colour = kind: confident mistake (full violet), mistake (half violet), right but guessed (lime).
// Click a cell to see it and to select it; «Повторить» copies a test prompt built from the selected (or the confident) ones.
// Idea tags merge three ways: stem-alike hints, an AI reply pasted back, and by hand.
import { el, esc } from './md.js';
import { pxCell } from './review.js';
import { copyText } from './copy.js';
import { buildPrompt } from './prompt.js';
import { hasBridge } from './bridge.js';
import { loadJournal, saveJournal, syncJournal, tagOf, tagList, mergeTags, splitTag, similarPairs, mergePrompt, applyMergeReply, drillTopic } from './mistakes.js';

const KINDS = { confident: ['уверенная ошибка', 'Уверенные ошибки'], wrong: ['ошибка', 'Ошибки'], guess: ['верно, но наугад', 'Наугад'] };
const cell = (kind, w = 28) => (kind === 'confident' ? pxCell('fill', 1, w) : kind === 'wrong' ? pxCell('fill', 0.4, w) : pxCell('guess', 1, w));
const date = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });

// fetched ahead: Safari copies only inside the tap itself, not after an await on the network
const promptText = fetch('PROMPT_CHAT.md').then(r => (r.ok ? r.text() : null)).catch(() => null);
let J = loadJournal(), filter = 'all', group = 'test', current = null;
const picked = new Set(), tagPick = new Set();
const box = document.getElementById('mist');

function shown() { return J.records.filter(r => filter === 'all' || r.kind === filter).sort((a, b) => b.at - a.at); }

function groups(list) {
  const out = new Map(); // title → Map(row label → records)
  for (const r of list) {
    const [g, row] = group === 'test' ? [r.testTitle, r.page || 'Без раздела'] : [tagOf(J, r.idea) || 'Без метки', r.testTitle];
    if (!out.has(g)) out.set(g, new Map());
    const rows = out.get(g);
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(r);
  }
  return out;
}

function render() {
  box.replaceChildren();
  if (!J.records.length) {
    box.append(el('p', 'hint', 'Ошибок пока нет. Они появятся здесь после проверки теста: неверные ответы, ответы наполовину и верные, но наугад.'),
      el('p', null, '<a href="index.html">← К тестам</a>'));
    return;
  }
  box.append(filters(), legend(), combs(), card(), drill(), tagsView());
}

function filters() {
  const bar = el('div', 'mist-bar');
  const chips = el('div', 'mist-chips');
  for (const [k, label] of [['all', 'Все'], ...Object.entries(KINDS).map(([k, v]) => [k, v[1]])]) {
    const n = k === 'all' ? J.records.length : J.records.filter(r => r.kind === k).length;
    const b = el('button', `chip${filter === k ? ' on' : ''}`, `${label} ${n}`);
    b.onclick = () => { filter = k; render(); };
    chips.append(b);
  }
  const g = el('button', 'ghost small', group === 'test' ? 'По мыслям' : 'По тестам');
  g.title = 'Как сгруппировать соты';
  g.onclick = () => { group = group === 'test' ? 'idea' : 'test'; render(); };
  bar.append(chips, g);
  return bar;
}

function legend() {
  const l = el('div', 'mist-legend');
  for (const [k, [name]] of Object.entries(KINDS)) l.append(el('span', null, `${cell(k, 14)}${name}`));
  return l;
}

function combs() {
  const wrap = el('div', 'mist-groups');
  for (const [title, rows] of groups(shown())) {
    const all = [...rows.values()].flat();
    const g = el('section', 'mist-group');
    g.append(el('h3', null, `${esc(title)} <span class="hint">${group === 'test' ? date(Math.max(...all.map(r => r.at))) : `${all.length}`}</span>`));
    for (const [label, recs] of rows) {
      const row = el('div', 'mist-row');
      row.append(el('span', 'mist-lbl', esc(label)));
      const cells = el('span', 'mist-cells');
      for (const r of recs) {
        const c = el('button', `mist-cell${picked.has(r.id) ? ' on' : ''}${current === r.id ? ' cur' : ''}`, cell(r.kind));
        c.title = `${KINDS[r.kind][0]}: ${r.prompt.slice(0, 80)}`;
        c.setAttribute('aria-label', `${KINDS[r.kind][0]}, задание ${r.num}`);
        c.onclick = () => { current = r.id; picked.has(r.id) ? picked.delete(r.id) : picked.add(r.id); render(); };
        cells.append(c);
      }
      row.append(cells);
      g.append(row);
    }
    wrap.append(g);
  }
  return wrap;
}

function card() {
  const r = J.records.find(x => x.id === current) || shown()[0];
  if (!r) return el('div');
  const c = el('div', 'block mist-card');
  const t = tagOf(J, r.idea);
  c.append(el('div', 'mist-card-top', `${t ? `<span class="mist-tag">${esc(t)}</span>` : '<span class="hint">без метки</span>'}` +
    `<span class="hint">${KINDS[r.kind][0]}${r.conf ? `, уверенность ${r.conf} из 5` : ''}, ${date(r.at)}</span>`));
  c.append(el('p', 'mist-q', `${esc(r.prompt)}`));
  c.append(el('p', null, `<span class="hint">Ваш ответ:</span> ${esc(r.answer || '—')}`));
  if (r.expected) c.append(el('p', null, `<span class="hint">Верно:</span> ${esc(r.expected)}`));
  const foot = el('div', 'row');
  const link = el('a', 'small', `Тест «${esc(r.testTitle)}», задание ${r.num}`);
  link.href = r.link || `shell.html?local=${encodeURIComponent(r.test)}`;
  const drop = el('button', 'ghost small', 'Убрать, уже знаю');
  drop.onclick = () => { J.records = J.records.filter(x => x.id !== r.id); picked.delete(r.id); current = null; saveJournal(J); render(); };
  foot.append(link, drop);
  c.append(foot);
  return c;
}

// «Повторить»: a whole test prompt (PROMPT_CHAT.md) whose topic lists the chosen mistakes
function drill() {
  const sel = picked.size ? J.records.filter(r => picked.has(r.id)) : J.records.filter(r => r.kind === 'confident');
  const list = sel.length ? sel : shown();
  const bar = el('div', 'mist-drill');
  const st = el('span', 'status', '');
  const b = el('button', 'primary', `${picked.size ? 'Повторить выбранные' : sel.length ? 'Повторить уверенные ошибки' : 'Повторить все ошибки'} (${list.length})`);
  b.onclick = async () => {
    const tpl = await promptText;
    if (tpl === null) { st.textContent = 'Запрос не загрузился. Обновите страницу.'; return; }
    const n = list.length, conf = list.filter(x => x.kind === 'confident').length;
    const s = { topic: drillTopic(list.slice(0, 30), J), pages: Math.min(5, Math.max(2, Math.ceil(n / 4))), tasks: Math.min(16, Math.max(5, n + conf)),
      level: 'экзамен', hard: 1, plot: 'нет', subject: 'any', ideas: tagList(J).slice(0, 40).map(t => t.tag) };
    st.textContent = (await copyText(buildPrompt(tpl, s))) ? 'Скопировано. Вставьте в чат с ИИ, ответ — на странице «Тесты».' : 'Не удалось скопировать.';
  };
  bar.append(b, st);
  if (picked.size) { const c = el('button', 'ghost small', 'Снять выбор'); c.onclick = () => { picked.clear(); render(); }; bar.append(c); }
  return bar;
}

function tagsView() {
  const tags = tagList(J);
  const d = el('details', 'block mist-tags');
  d.open = tagPick.size > 0;
  d.append(el('summary', null, `Метки мыслей (${tags.length})`));
  if (!tags.length) { d.append(el('p', 'hint', 'Меток пока нет: ИИ ставит их в новых тестах.')); return d; }
  d.append(el('p', 'hint', 'Одна мысль может называться по-разному в разных тестах. Объедините такие метки, чтобы ошибки собирались вместе.'));
  for (const [a, b] of similarPairs(J)) {
    const p = el('div', 'row mist-sim', `<span>Похоже на одно: «${esc(a)}» и «${esc(b)}»</span>`);
    const ok = el('button', 'ghost small', 'Объединить');
    ok.onclick = () => { mergeTags(J, [b], a); saveJournal(J); render(); };
    p.append(ok);
    d.append(p);
  }
  const chips = el('div', 'mist-chips');
  for (const t of tags) {
    const c = el('button', `chip${tagPick.has(t.tag) ? ' on' : ''}`, `${esc(t.tag)} ${t.count}`);
    c.onclick = () => { tagPick.has(t.tag) ? tagPick.delete(t.tag) : tagPick.add(t.tag); render(); };
    chips.append(c);
  }
  d.append(chips);
  const acts = el('div', 'row');
  const one = el('button', 'ghost small', 'Это одно и то же');
  one.onclick = () => {
    if (tagPick.size < 2) return;
    const [main, ...rest] = [...tagPick].sort((x, y) => tags.find(t => t.tag === y).count - tags.find(t => t.tag === x).count);
    mergeTags(J, rest, main); tagPick.clear(); saveJournal(J); render();
  };
  const split = el('button', 'ghost small', 'Разделить');
  split.onclick = () => { for (const t of tagPick) splitTag(J, t); tagPick.clear(); saveJournal(J); render(); };
  acts.append(one, split);
  d.append(acts);
  // semantic merge by any AI chat: copy the list, paste the JSON reply back
  const ai = el('div', 'mist-ai');
  const st = el('span', 'status', '');
  const copy = el('button', 'ghost small', 'Скопировать метки для ИИ');
  copy.onclick = async () => { st.textContent = (await copyText(mergePrompt(tags.map(t => t.tag)))) ? 'Скопировано. Вставьте в чат, ответ ИИ — сюда.' : 'Не удалось скопировать.'; };
  const ta = el('textarea', null);
  ta.placeholder = 'Ответ ИИ с объединением меток';
  ta.rows = 3;
  const apply = el('button', 'ghost small', 'Объединить по ответу ИИ');
  apply.onclick = () => {
    try { const n = applyMergeReply(J, ta.value); saveJournal(J); render(); setTimeout(() => alertIn(`Объединено меток: ${n}`), 0); }
    catch (e) { st.textContent = `Не вышло: ${e.message}`; }
  };
  ai.append(el('div', 'row', ''), ta, el('div', 'row', ''));
  ai.children[0].append(copy, st);
  ai.children[2].append(apply);
  d.append(ai);
  return d;
}

function alertIn(text) {
  const d = box.querySelector('.mist-tags');
  if (d) { d.open = true; d.append(el('p', 'hint', esc(text))); }
}

render();
hasBridge().then(async on => { if (on) { J = await syncJournal(); render(); } });
