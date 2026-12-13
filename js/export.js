// Result for the AI checker. buildResult is pure: (test, state) -> object.
// No key data ever lives in the shell, so none can leak into the result.
import { orderOptions, LETTERS, kindLabel, TASK_TYPES } from './blocks-task.js';
import { orderStart, matchRight, CONF, confLevel } from './blocks-extra.js';
import { draftKeys, draftFile } from './notepad.js';
import { describeOverlay } from './overlay.js';
import { describeTemplate } from './templates.js';
import { describeMaterial } from './blocks-material.js';
import { rasterize, roundStrokes, makeBackground } from './draw.js';

export const RESULT_SCHEMA = 'testshell-result/1';
export const REVIEW_TEMPLATE = {
  schema: 'testshell-review/1',
  test_id: '<id теста>',
  items: {
    '<id задания>': {
      verdict: 'correct | partial | wrong | unanswered', score: 0, max: 1,
      comment: 'что верно, где ошибка, почему (markdown, формулы в $...$)',
      correct: ['<id верных вариантов — только для выбора>'],
      blanks: { '<id пропуска>': { verdict: 'correct | wrong', expected: 'верный ответ' } },
      marks: [{ x: 0.42, y: 0.18, text: 'коротко, что здесь не так — только для рисунков, координаты как в drawing.vector' }],
    },
  },
  summary: 'общий итог в 2–4 предложениях',
  strengths: ['...'],
  gaps: ['тема или приём, который проседает'],
  recommendations: ['что повторить / какие задачи решить дальше'],
};

const iso = t => (t ? new Date(t).toISOString() : null);

function item(test, b, st, state) {
  const s = st || {};
  const base = {
    id: b.id, type: b.type, kind: kindLabel(b), prompt: b.prompt || '', points: b.points ?? null,
    answered: false, changes: s.changes || 0, first_input_at: iso(s.firstAt), last_input_at: iso(s.lastAt),
    confidence: confLevel(state.items[`${b.id}:conf`]?.value),
  };
  if (b.hints?.length) {
    const h = state.items[`${b.id}:hints`]?.value || [];
    base.hints = { total: b.hints.length, used: h.length, opened_at: h.map(x => iso(x.at)), texts_opened: b.hints.slice(0, h.length) };
  }
  if (b.type === 'order') {
    const text = Object.fromEntries(b.items.map(i => [i.id, i.md]));
    const start = orderStart(test.id, b), ans = s.value || null;
    return { ...base, shown_order: start.map(id => ({ id, text: text[id] })), answer: ans && ans.map(id => ({ id, text: text[id] })), answered: !!ans };
  }
  if (b.type === 'match') {
    const rText = Object.fromEntries(b.right.map(r => [r.id, r.md]));
    const right = matchRight(test.id, b).map((id, k) => ({ letter: LETTERS[k], id, text: rText[id] }));
    const v = s.value || {};
    const pairs = b.left.map(l => { const r = right.find(x => x.id === v[l.id]); return { left: l.id, left_text: l.md, right: r?.id || null, letter: r?.letter || null }; });
    return { ...base, right_shown: right, pairs, answered: pairs.some(p => p.right) };
  }
  if (b.type === 'choice') {
    const shown = orderOptions(test.id, b).map((o, i) => ({ letter: LETTERS[i], id: o.id, text: o.md }));
    const picked = new Set(s.value || []);
    const selected = shown.filter(o => picked.has(o.id)).map(o => ({ letter: o.letter, id: o.id }));
    return { ...base, multiple: !!b.multiple, options_shown: shown, selected, answered: selected.length > 0 };
  }
  if (b.type === 'cloze') {
    const ids = [...b.md.matchAll(/\[\[([A-Za-z0-9-]+)\]\]/g)].map(m => m[1]);
    const v = s.value || {};
    const blanks = ids.map(id => ({ id, answer: (v[id] ?? '').trim(), options: b.blanks?.[id]?.options || null }));
    return { ...base, text: b.md, blanks, answered: blanks.some(x => x.answer) };
  }
  // MathLive keeps unfilled slots as \placeholder{} — show them as an empty box
  if (b.type === 'draw') {
    const d = drawing(b.id, s.value);
    return { ...base, annotate: !!b.annotate, background: b.bg || null, ratio: b.ratio || null, caption: b.caption || null, drawing: d, answered: d.strokes_count > 0 };
  }
  const ans = (s.value || '').replace(/\\placeholder\{[^}]*\}/g, '\\square ').trim();
  const out = { ...base, format: b.format || 'text', answer: ans, answered: !!ans };
  if (b.draw) {
    out.drawing = drawing(`${b.id}-draw`, state.items[`${b.id}-draw`]?.value);
    out.answered ||= out.drawing.strokes_count > 0;
  }
  return out;
}

const TOOL_RU = { pen: 'перо', marker: 'маркер', line: 'линия', arrow: 'стрелка', rect: 'прямоугольник', ellipse: 'овал', text: 'текст' };
function drawing(key, v) {
  const strokes = v?.strokes || [];
  const count = {};
  strokes.forEach(s => { count[TOOL_RU[s.t] || s.t] = (count[TOOL_RU[s.t] || s.t] || 0) + 1; });
  return {
    image: strokes.length ? `drawings/${key}.png` : null,
    strokes_count: strokes.length,
    by_tool: count,
    labels: strokes.filter(s => s.t === 'text').map(s => s.text),
    vector: roundStrokes(strokes), // x,y in fractions of the drawing width; y may exceed 1
  };
}

// all drawings that have strokes: [{ key, strokes, background spec, ratio, grid }]
export function drawingsOf(test, state) {
  const out = [];
  for (const p of test.pages) for (const b of p.blocks) {
    if (b.type === 'draw' && state.items[b.id]?.value?.strokes?.length) out.push({ key: b.id, strokes: state.items[b.id].value.strokes, bg: b.bg, ratio: b.ratio, grid: b.grid ?? !b.bg });
    if (b.type === 'open' && b.draw && state.items[`${b.id}-draw`]?.value?.strokes?.length) out.push({ key: `${b.id}-draw`, strokes: state.items[`${b.id}-draw`].value.strokes, ratio: b.ratio, grid: true });
  }
  for (const p of test.pages) {
    const s = state.items[draftKeys(p.id).draw]?.value?.strokes;
    if (s?.length) out.push({ key: draftFile(p.id), strokes: s, ratio: 1.25, grid: true });
  }
  return out;
}

export async function buildZip(test, state, pkg) {
  const res = buildResult(test, state);
  const zip = new window.JSZip();
  zip.file('for_ai.md', buildForAi(test, res));
  zip.file('answers.json', JSON.stringify(res, null, 2));
  for (const d of drawingsOf(test, state)) {
    const c = await rasterize(d.strokes, { background: makeBackground(d.bg, pkg, d.ratio), ratio: d.ratio || 0.6, grid: d.grid });
    zip.file(`drawings/${d.key}.png`, await new Promise(ok => c.toBlob(ok, 'image/png')));
  }
  return zip.generateAsync({ type: 'blob' });
}

export function buildResult(test, state) {
  let n = 0;
  const pages = test.pages.map(p => {
    const ps = state.pages[p.id] || {};
    const items = p.blocks.filter(b => TASK_TYPES.includes(b.type)).map(b => ({
      num: ++n, page: p.id, ...item(test, b, state.items[b.id], state),
      dispute: state.disputes?.[b.id]?.text || null, // the student says the task itself is wrong
      self_check: state.review?.data.self ? state.review.data.items[b.id]?.verdict ?? null : null,
    }));
    const dk = draftKeys(p.id), dText = (state.items[dk.text]?.value || '').trim(), dDraw = !!state.items[dk.draw]?.value?.strokes?.length;
    const draft = dText || dDraw ? { text: dText, drawing: dDraw ? `drawings/${draftFile(p.id)}.png` : null } : null;
    return { id: p.id, title: p.title || '', gate: p.gate || 'free', submitted_at: iso(ps.submittedAt), time_on_page_s: Math.round((ps.timeMs || 0) / 1000), draft, items };
  });
  const all = pages.flatMap(p => p.items);
  return {
    schema: RESULT_SCHEMA, test_id: test.id, test_title: test.title, content_hash: state.contentHash,
    started_at: iso(state.startedAt), exported_at: new Date().toISOString(), media: state.media || {},
    key_seen_at: iso(state.selfcheck), // the student opened the key (self-check) at this time; answers were locked then
    totals: { tasks: all.length, answered: all.filter(i => i.answered).length, pages: pages.length, pages_submitted: pages.filter(p => p.submitted_at).length },
    pages,
  };
}

function drawLine(d, title = 'Рисунок ученика') {
  if (!d.strokes_count) return `**${title}:** _пусто_`;
  const tools = Object.entries(d.by_tool).map(([k, v]) => `${k} ×${v}`).join(', ');
  return `**${title}:** \`${d.image}\` (в архиве) · ${tools}${d.labels.length ? ` · подписи на рисунке: ${d.labels.map(l => `«${l}»`).join(', ')}` : ''}`;
}

const quote = s => String(s).split('\n').map(l => `> ${l}`).join('\n');

export function buildForAi(test, res) {
  const L = [];
  L.push(`# Результат теста: ${test.title}`, '');
  if (res.key_seen_at) L.push(`**Ученик уже сверился с ключом** (${res.key_seen_at}); ответы после этого заблокированы.`, '');
  L.push(`test_id: \`${test.id}\` · выгружено: ${res.exported_at} · ответов: ${res.totals.answered}/${res.totals.tasks} · страниц сдано: ${res.totals.pages_submitted}/${res.totals.pages}`, '');
  L.push('## Инструкция проверяющему ИИ', '');
  L.push('- Ниже — материал и задания в том порядке, как их видел ученик, и его ответы. Ключа ответов в этом файле НЕТ: он у тебя в этом чате (ты составлял тест) или в `key.json` этого теста; сверяй по id заданий.');
  L.push('- Варианты выбора перемешаны: буква — как видел ученик, сверяй по `id` варианта.');
  L.push('- Формулы ученика — LaTeX внутри `$...$` (или целиком LaTeX для «ответ формулой»). Оценивай смысл, а не запись.');
  L.push('- `изменений` — сколько раз менял ответ; много изменений при верном ответе = неуверенность.');
  L.push('- **Черновик** страницы — записи и рисунок ученика для себя. Не оценивай его, но используй, чтобы найти, где в рассуждении появилась ошибка.');
  L.push('- `уверенность` — самооценка ученика по шкале 1–5 (1 — наугад, 5 — уверен). Верно при 1–2 — тема не освоена; неверно при 4–5 — устойчивая ошибка, её разобрать в первую очередь.');
  L.push('- `подсказок` — сколько подсказок открыл до ответа (тексты — в answers.json). Верный ответ после подсказок засчитывай, но отметь, что без них не справился.');
  L.push('- Рисунки — png (подложка + штрихи), ученик приложит их файлами из архива «рисунки для ИИ». Если их нет — попроси приложить.');
  L.push('- `самопроверка` — как ученик сам отметил задание, сверившись с ключом: верно / частично / мимо.');
  L.push('- **Разбор дай ученику в чате**: итог и баллы; затем по каждому неверному — что спрошено, что ученик ответил (цитата), где ошибка и верная мысль в 1–3 предложениях, начиная с ошибок при уверенности 4–5; в конце 2–4 шага, что повторить и какие задачи решить. Только по делу, без оценок личности. Формулы — LaTeX.');
  L.push('- Необязательно: тот же разбор JSON-файлом `review.json` (в папку `results/<id>/`, если она есть) — тогда оболочка подсветит ответы, поставит пометки на рисунки и откроет страницы «после разбора». Формат:', '');
  L.push('```json', JSON.stringify({ ...REVIEW_TEMPLATE, test_id: test.id }, null, 2), '```', '');
  const byId = Object.fromEntries(res.pages.flatMap(p => p.items).map(i => [i.id, i]));
  const disputed = Object.values(byId).filter(i => i.dispute);
  if (disputed.length) {
    L.push('## Спорные задания — разбери их первыми', '');
    L.push('Ученик считает эти задания некорректными (два верных ответа, не хватает условия, ошибка в ключе). По каждому реши честно, кто прав. Если прав ученик — признай, засчитай ответ и учти это: в следующих тестах этого чата не повторяй такую формулировку. Если не прав — объясни, почему задание однозначно.', '');
    for (const i of disputed) L.push(`- **Задание ${i.num}** (\`${i.id}\`): ${i.dispute.replace(/\n+/g, ' ')}`);
    L.push('');
  }
  for (const p of test.pages) {
    const rp = res.pages.find(x => x.id === p.id);
    L.push(`## Страница «${p.title || p.id}» (\`${p.id}\`)${rp.submitted_at ? ` · сдана ${rp.submitted_at}` : ' · не сдана'} · на странице ${rp.time_on_page_s} с`, '');
    if (rp.draft) {
      L.push('**Черновик ученика** (не оценивается):', '');
      if (rp.draft.text) L.push(quote(rp.draft.text), '');
      if (rp.draft.drawing) L.push(`Рисунок черновика: \`${rp.draft.drawing}\``, '');
    }
    for (const [bi, b] of p.blocks.entries()) {
      const it = byId[b.id];
      if (!it) {
        const when = b.show === 'after_submit' ? ' (показывается после сдачи страницы)' : b.show === 'after_review' ? ' (показывается после разбора)' : '';
        L.push(quote(describeMaterial(b, res.media[b.id || `${p.id}#${bi}`]) + when), '');
        continue;
      }
      L.push(`### Задание ${it.num} (\`${it.id}\`) · ${it.kind}${it.points ? ` · ${it.points} б.` : ''}`, '');
      if (it.prompt) L.push(it.prompt, '');
      if (it.type === 'choice') {
        it.options_shown.forEach(o => L.push(`- ${o.letter}) ${o.text}  \`id: ${o.id}\``));
        L.push('', `**Ответ ученика:** ${it.selected.length ? it.selected.map(s => `${s.letter} (\`${s.id}\`)`).join(', ') : '_нет ответа_'}`);
      } else if (it.type === 'cloze') {
        const v = Object.fromEntries(it.blanks.map(x => [x.id, x.answer]));
        L.push(quote(it.text.replace(/\[\[([A-Za-z0-9-]+)\]\]/g, (_, id) => `⟦${id}: ${v[id] || '—'}⟧`)), '');
        it.blanks.forEach(x => L.push(`- \`${x.id}\`: ${x.answer ? `«${x.answer}»` : '_пусто_'}${x.options ? ` (выбор из: ${x.options.join(' / ')})` : ''}`));
      } else if (it.type === 'order') {
        L.push('Элементы в том порядке, как их увидел ученик:', '');
        it.shown_order.forEach(o => L.push(`- ${o.text}  \`id: ${o.id}\``));
        L.push('', '**Порядок ученика:**', '');
        L.push(it.answer ? it.answer.map((o, k) => `${k + 1}. ${o.text}  \`${o.id}\``).join('\n') : '_не расставлял_');
      } else if (it.type === 'match') {
        L.push('Правый столбец, как его видел ученик:', '');
        it.right_shown.forEach(o => L.push(`- ${o.letter}) ${o.text}  \`id: ${o.id}\``));
        L.push('', '**Пары ученика:**', '');
        it.pairs.forEach(p => L.push(`- ${p.left_text} \`${p.left}\` → ${p.right ? `${p.letter} (\`${p.right}\`)` : '_нет_'}`));
      } else if (it.type === 'draw') {
        if (it.background && describeTemplate(it.background, it.ratio || 0.6)) L.push(describeTemplate(it.background, it.ratio || 0.6), '');
        else if (it.background) L.push(`Подложка: ${it.background.src || `${it.background.file}, стр. ${it.background.page}, rect [${(it.background.rect || [0, 0, 1, 1]).join(', ')}]`}${it.caption ? ` — ${it.caption}` : ''}${describeOverlay(b)}`, '');
        L.push(drawLine(it.drawing));
      } else {
        L.push('**Ответ ученика:**', '', it.answer ? (it.format === 'formula' ? `$$${it.answer}$$` : quote(it.answer)) : '_нет ответа_');
        if (it.drawing) L.push('', drawLine(it.drawing, 'Черновик/рисунок к ответу'));
      }
      if (it.dispute) L.push('', `**Ученик оспаривает задание:** ${it.dispute.replace(/\n+/g, ' ')}`);
      const meta = [`изменений: ${it.changes}`];
      if (it.self_check) meta.push(`самопроверка: ${{ correct: 'верно', partial: 'частично', wrong: 'мимо', self: 'не отмечено', unanswered: 'нет ответа' }[it.self_check] || it.self_check}`);
      if (it.confidence) meta.push(`уверенность: ${it.confidence}/5 (${CONF[it.confidence]})`);
      if (it.hints) meta.push(`подсказок: ${it.hints.used} из ${it.hints.total}`);
      L.push('', `_${meta.join(' · ')}_`, '');
    }
  }
  return L.join('\n');
}

export function download(name, data, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: `${type};charset=utf-8` }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
