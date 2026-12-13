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

export function summaryView(test, r) {
  const box = el('section', 'block review-summary');
  const items = Object.values(r.items);
  const score = items.reduce((s, i) => s + (+i.score || 0), 0);
  const max = items.reduce((s, i) => s + (+i.max || 0), 0);
  const count = k => items.filter(i => i.verdict === k).length;
  box.append(el('h3', null, r.self ? 'Сверка с ответами' : 'Разбор от ИИ'));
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
