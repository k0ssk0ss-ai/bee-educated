// AI review (review.json, schema testshell-review/1): parse pasted text or a
// file, show verdicts/comments on task cards, a summary on the export view.
import { el, esc, renderMd, armed } from './md.js';
import { cellSvg, verdictKind, heap, snap, ready, pOf } from './cells.js';

export const VERDICT = {
  correct: ['Верно', 'v-ok'], partial: ['Частично', 'v-part'], wrong: ['Неверно', 'v-bad'], unanswered: ['Нет ответа', 'v-none'], self: ['Сверьте сами', 'v-self'],
};

// accepts raw JSON, JSON inside ```json fences, or chat text around it
export function parseReview(text, test) {
  let s = String(text || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1];
  const a = s.indexOf('{'), z = s.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error('не нашёл разбор. Вставьте ответ ИИ целиком');
  let r;
  try { r = JSON.parse(s.slice(a, z + 1)); } catch (e) { throw new Error(`разбор с ошибкой: ${e.message}`); }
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
const COMB = [['ok', 'верно'], ['guess', 'верно, но наугад'], ['part', 'частично'], ['wrong', 'неверно'], ['none', 'без ответа'], ['self', 'сверить самому']];
const LOST = ['wrong', 'none', 'part', 'self'];   // did not count: these rows come first

// old call sites (mistakes page): fill = confident, fill below 1 = partly, guess = right but guessed
export function pxCell(v, f, w) {
  const k = v === 'guess' ? 'guess' : v === 'wrong' ? 'wrong' : v === 'unanswered' ? 'none' : v === 'self' ? 'self'
    : v === 'partial' || f < 1 ? 'part' : 'ok';
  return cellSvg(k, w);
}

const plain = s => String(s || '').replace(/\$\$?[^$]*\$\$?/g, '…').replace(/\[\[[^\]]*\]\]/g, '___').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();

// results: a heap of comb cells, one per task in task order (task 1 bottom left), and below it the list,
// tasks that did not count first. A click on a cell finds its row. conf(id) gives the confidence 1–5.
function combView(test, r, conf) {
  const rows = [];
  let n = 0;
  for (const b of test.pages.flatMap(p => p.blocks)) {
    if (!TASKS.includes(b.type)) continue;
    n++;
    const it = r.items[b.id];
    if (!it) continue;
    const v = VERDICT[it.verdict] ? it.verdict : 'unanswered';
    rows.push({ n, b, v, k: verdictKind(v, conf?.(b.id)) });
  }
  const wrap = el('div', 'comb-wrap');
  const cv = el('canvas', 'px heap'); cv.dataset.p = rows.length > 55 ? 4 : 8;
  const art = el('div', 'heap-box'); art.dataset.p = cv.dataset.p; art.append(cv);
  const row = x => {
    const li = el('li', `cl-row c-${x.k}`);
    li.id = `cl-${x.n}`;
    li.append(el('span', 'cl-n', String(x.n)), el('span', 'cl-q', esc(plain(x.b.prompt || x.b.md || x.b.title).slice(0, 90))),
      el('span', 'tag', COMB.find(c => c[0] === x.k)[1]));
    return li;
  };
  const lost = rows.filter(x => LOST.includes(x.k)), rest = rows.filter(x => !LOST.includes(x.k));
  const list = el('ol', 'comb-list');
  lost.forEach(x => list.append(row(x)));
  wrap.append(art);
  if (lost.length) wrap.append(el('h4', null, 'Не засчитано'), list);
  if (rest.length) {
    const more = el('details', 'comb-more');
    more.append(el('summary', null, lost.length ? `Остальные ${rest.length}` : `Все ${rest.length}`));
    const ol = el('ol', 'comb-list'); rest.forEach(x => ol.append(row(x))); more.append(ol);
    wrap.append(more);
  }
  const paint = () => ready.then(() => { cv._boxes = heap(cv, rows.map(x => x.k)); snap(document); });
  requestAnimationFrame(paint);
  addEventListener('resize', () => cv.isConnected && snap(document));
  cv.onclick = e => {
    const k = pOf(cv), x = e.offsetX / k, y = e.offsetY / k;
    const hit = cv._boxes?.find(([bx, by]) => x >= bx && x < bx + 7 && y >= by && y < by + 8);
    const li = hit && wrap.querySelector(`#cl-${rows[hit[2]].n}`);
    if (!li) return;
    li.closest('details')?.setAttribute('open', '');
    li.scrollIntoView({ block: 'center', behavior: 'smooth' });
    li.classList.add('flash'); setTimeout(() => li.classList.remove('flash'), 1200);
  };
  return { wrap, rows };
}

export function summaryView(test, r, conf) {
  const box = el('section', 'block review-summary');
  const items = Object.values(r.items);
  const score = items.reduce((s, i) => s + (+i.score || 0), 0);
  const max = items.reduce((s, i) => s + (+i.max || 0), 0);
  const { wrap, rows } = combView(test, r, conf);
  const c = k => rows.filter(x => x.k === k).length;
  const sub = [c('part') && `${c('part')} частично`, c('guess') && `${c('guess')} наугад`, c('wrong') && `${c('wrong')} неверно`,
    c('none') && `${c('none')} без ответа`, c('self') && `${c('self')} сверить с образцом`].filter(Boolean).join(', ');
  const head = el('div', 'sum-head');
  const txt = el('div');
  txt.append(el('p', 'sum-kind', r.self ? 'Сверка с ответами' : 'Разбор от ИИ'),
    el('h3', 'sum-score', max ? `${score} из ${max}` : `${c('ok') + c('guess')} из ${rows.length}`),
    el('p', 'hint', [max ? `верно ${c('ok') + c('guess')} из ${rows.length}` : '', sub].filter(Boolean).join(', ') || 'всё верно и уверенно'));
  const go = el('a', 'btn', 'Повторить ошибки'); go.href = 'mistakes.html';
  if (c('wrong') + c('part') + c('guess') + c('none')) txt.append(go);
  head.append(txt, wrap.firstChild);
  box.append(head, wrap);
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
  ta.placeholder = 'Вставьте сюда ответ ИИ с разбором целиком или выберите файл review.json.';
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
