// AI review (review.json, schema testshell-review/1): parse pasted text or a
// file, show verdicts/comments on task cards, a summary on the export view.
import { el, esc, renderMd, armed } from './md.js';

export const VERDICT = {
  correct: ['Верно', 'v-ok'], partial: ['Частично', 'v-part'], wrong: ['Неверно', 'v-bad'], unanswered: ['Нет ответа', 'v-none'], self: ['Сверьте сами', 'v-self'],
};

// accepts raw JSON, JSON inside ```json fences, or chat text around it
export function parseReview(text, test) {
  let s = String(text || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1];
  const a = s.indexOf('{'), z = s.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error('не нашёл JSON — вставьте ответ ИИ целиком');
  let r;
  try { r = JSON.parse(s.slice(a, z + 1)); } catch (e) { throw new Error(`JSON с ошибкой: ${e.message}`); }
  if (!r.items || typeof r.items !== 'object') throw new Error('нет поля items');
  const warn = [];
  if (!String(r.schema || '').startsWith('testshell-review')) warn.push('schema не testshell-review/1');
  if (r.test_id && r.test_id !== test.id) throw new Error(`разбор для теста «${r.test_id}», а открыт «${test.id}»`);
  const ids = new Set(test.pages.flatMap(p => p.blocks.map(b => b.id)).filter(Boolean));
  for (const id of Object.keys(r.items)) if (!ids.has(id)) warn.push(`в тесте нет задания ${id}`);
  for (const [id, it] of Object.entries(r.items)) if (it.verdict && !VERDICT[it.verdict]) warn.push(`${id}: неизвестный verdict «${it.verdict}»`);
  return { review: r, warn };
}

const blankVerdict = v => (typeof v === 'string' ? { verdict: v } : v || {});

// add review marks to a rendered task card
export function decorateTask(card, b, rv) {
  if (!rv) return;
  const [label, cls] = VERDICT[rv.verdict] || ['Разбор', 'v-none'];
  card.classList.add('reviewed', cls);
  if (b.type === 'choice' && Array.isArray(rv.correct)) {
    card.querySelectorAll('.option').forEach(o => {
      const inp = o.querySelector('input'), ok = rv.correct.includes(inp.value);
      o.classList.toggle('opt-correct', ok);
      o.classList.toggle('opt-wrong', inp.checked && !ok);
    });
  }
  if (b.type === 'cloze' && rv.blanks) {
    card.querySelectorAll('[data-blank]').forEach(inp => {
      const bv = blankVerdict(rv.blanks[inp.dataset.blank]);
      if (!bv.verdict) return;
      inp.classList.add(bv.verdict === 'correct' ? 'blank-ok' : 'blank-bad');
      if (bv.expected && bv.verdict !== 'correct') inp.insertAdjacentElement('afterend', el('span', 'blank-exp', ` → ${esc(bv.expected)}`));
    });
  }
  const box = el('div', 'review-box');
  const head = el('div', 'review-head');
  head.append(el('span', `verdict ${cls}`, label));
  if (rv.score != null) head.append(el('span', 'review-score', `${rv.score}${rv.max != null ? ` / ${rv.max}` : ''} б.`));
  box.append(head);
  if (rv.comment) box.append(el('div', 'md', renderMd(rv.comment)));
  if (rv.marks?.length) box.append(el('p', 'hint', `Пометки на рисунке: ${rv.marks.length} (красные номера).`));
  card.append(box);
}

// same list and order as TASK_TYPES in blocks-task.js, so cell numbers match «Задание N» on the cards
const TASKS = ['choice', 'cloze', 'open', 'draw', 'order', 'match'];
const COMB = [['correct', 'верно'], ['partial', 'частично'], ['wrong', 'неверно'], ['unanswered', 'без ответа'], ['self', 'сверить самому']];

// results: a list of tasks (number, result, start of the question) with a column of pixel comb cells beside it, one
// per row. Cells are pointy-top 14x16 like tools/make_hexes.py (even 2px steps): dark outline, light wax wall,
// a recessed core that fills with violet from the bottom by how well it went (score/max when the AI gave points).
// Rows are 12 cell-pixels apart and every other cell sits 7 to the right, so the column interlocks like real comb.
const ROWS = [[6, 7], [4, 9], [2, 11], ...Array(10).fill([0, 13]), [2, 11], [4, 9], [6, 7]];
const HEX = new Set(ROWS.flatMap(([a, b], y) => Array.from({ length: b - a + 1 }, (_, i) => `${a + i},${y}`)));
const has = (x, y) => HEX.has(`${x},${y}`);
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], N8 = [...N4, [1, 1], [-1, -1], [1, -1], [-1, 1]];
const isEdge = (x, y) => N4.some(([dx, dy]) => !has(x + dx, y + dy));
const KIND = {};
for (const k of HEX) {
  const [x, y] = k.split(',').map(Number);
  KIND[k] = isEdge(x, y) ? 'edge' : N8.some(([dx, dy]) => has(x + dx, y + dy) && isEdge(x + dx, y + dy)) ? 'wall' : 'core';
}
const CORE_Y = Object.keys(KIND).filter(k => KIND[k] === 'core').map(k => +k.split(',')[1]);
const TOP = Math.min(...CORE_Y), BOTTOM = Math.max(...CORE_Y);
const HEX_PAL = { // outline, wall, empty core, filled core, glint, shade
  fill: ['#4b2a9e', '#f3eefd', '#efe9fc', '#6a3fd1', '#9c7de8', '#5532b3'],
  wrong: ['#b8a8dc', '#ffffff', '#ffffff'], unanswered: ['#e0d9ec', '#f5f2fa', '#f5f2fa'], self: ['#6a3fd1', '#ffffff', '#efe9fc'],
};
function pxCell(v, f, w) {
  const [edge, wall, empty, full, glint, shade] = HEX_PAL[v] || HEX_PAL.fill;
  const level = BOTTOM + 1 - Math.round((full ? f : 0) * (BOTTOM - TOP + 1)); // core rows >= level are filled
  let r = '';
  for (const [k, kind] of Object.entries(KIND)) {
    const [x, y] = k.split(',').map(Number);
    const c = kind === 'edge' ? edge : kind === 'wall' ? wall
      : y < level ? empty : y === BOTTOM ? shade : y === level && x <= 5 ? glint : full;
    r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`;
  }
  return `<svg viewBox="0 0 14 16" width="${w}" height="${w * 16 / 14}" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
}

const plain = s => String(s || '').replace(/\$\$?[^$]*\$\$?/g, '…').replace(/\[\[[^\]]*\]\]/g, '___').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();

function combView(test, r) {
  const list = el('ol', 'comb-list');
  const seen = new Set();
  let n = 0, row = 0;
  for (const b of test.pages.flatMap(p => p.blocks)) {
    if (!TASKS.includes(b.type)) continue;
    n++;
    const it = r.items[b.id];
    if (!it) continue;
    const v = VERDICT[it.verdict] ? it.verdict : 'unanswered';
    seen.add(v);
    let f = v === 'correct' ? 1 : v === 'partial' ? 0.5 : 0;
    if (+it.max && v !== 'self') f = Math.max(0, Math.min(1, (+it.score || 0) / +it.max));
    const li = el('li', `cl-row c-${v}${row++ % 2 ? ' odd' : ''}`);
    li.append(el('span', 'cl-n', String(n)), el('span', 'cl-v', VERDICT[v][0]),
      el('span', 'cl-q', esc(plain(b.prompt || b.md || b.title).slice(0, 90))), el('span', 'cell', pxCell(v, f, 28)));
    list.append(li);
  }
  const legend = el('div', 'comb-legend');
  legend.setAttribute('aria-hidden', 'true');
  for (const [v, label] of COMB) if (seen.has(v)) legend.append(el('span', null, `${pxCell(v, v === 'correct' ? 1 : 0.5, 28)}${label}`));
  const wrap = el('div', 'comb-wrap');
  wrap.append(list, legend);
  return wrap;
}

export function summaryView(test, r) {
  const box = el('section', 'block review-summary');
  const items = Object.values(r.items);
  const score = items.reduce((s, i) => s + (+i.score || 0), 0);
  const max = items.reduce((s, i) => s + (+i.max || 0), 0);
  const count = k => items.filter(i => i.verdict === k).length;
  box.append(el('h3', null, r.self ? 'Сверка с ответами' : 'Разбор от ИИ'));
  box.append(combView(test, r));
  box.append(el('p', 'review-total', `${max ? `<b>${score} из ${max}</b> баллов · ` : ''}верно ${count('correct')}, частично ${count('partial')}, неверно ${count('wrong')}, без ответа ${count('unanswered')}${count('self') ? `, сверить самому ${count('self')}` : ''}`));
  if (r.summary) box.append(el('div', 'md', renderMd(r.summary)));
  const list = (title, arr) => {
    if (!arr?.length) return;
    box.append(el('h4', null, title));
    const ul = el('ul');
    arr.forEach(x => ul.append(el('li', 'md', renderMd(String(x), { inline: true }))));
    box.append(ul);
  };
  list('Получается', r.strengths);
  list('Проседает', r.gaps);
  list('Что делать дальше', r.recommendations);
  return box;
}

// import UI for the export view; onLoad(review) persists it
export function importView(onLoad, onClear, has) {
  const box = el('section', 'block review-import');
  box.append(el('h3', null, has ? 'Разбор загружен' : 'Загрузить разбор ИИ'));
  const ta = el('textarea', 'answer');
  ta.rows = 4;
  ta.placeholder = 'Вставьте сюда ответ ИИ с JSON разбора (можно вместе с текстом вокруг) — или выберите файл review.json.';
  const msg = el('p', 'hint');
  const file = el('input'); file.type = 'file'; file.accept = '.json,application/json,.md,.txt';
  const go = el('button', 'primary', 'Показать разбор');
  const tryLoad = text => { try { const w = onLoad(text); msg.textContent = w.length ? `Загружено, но: ${w.join('; ')}` : 'Загружено.'; msg.className = 'hint'; } catch (e) { msg.textContent = e.message; msg.className = 'error'; } };
  go.onclick = () => tryLoad(ta.value);
  file.onchange = async () => { if (file.files[0]) tryLoad(await file.files[0].text()); };
  const bar = el('div', 'page-foot');
  bar.append(go, file);
  if (has) { const clr = el('button', 'ghost danger', 'Убрать разбор'); clr.onclick = armed(clr, onClear); bar.append(clr); }
  box.append(ta, bar, msg);
  return box;
}
