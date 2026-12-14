// Task blocks: choice (one / many), cloze (text input or dropdown), open
// (markdown + $LaTeX$ textarea with live preview, or a MathLive formula field).
// ctx: { testId, num, get(id), set(id, value), readonly }
import { normalizeDiagram, renderDiagram } from './diagram.js';
import { el, esc, renderMd } from './md.js';
import { overlay } from './overlay.js';
import { createSurface, makeBackground } from './draw.js';
import { order, match, extras, attachConf, shuffled, LETTERS } from './blocks-extra.js';
export { LETTERS };

export const TASK_TYPES = ['choice', 'cloze', 'open', 'draw', 'order', 'match'];

// image/pdf material with "draw": true becomes a drawing task over that material
export function normalizeBlock(b) {
  b = normalizeDiagram(b);
  if (!b.draw || (b.type !== 'image' && b.type !== 'pdf')) return b;
  const bg = b.type === 'image' ? { src: b.src } : { file: b.file, page: b.page, rect: b.rect };
  return { type: 'draw', id: b.id, prompt: b.prompt, points: b.points, palette: b.palette, caption: b.caption, hints: b.hints, confidence: b.confidence, pins: b.pins, covers: b.covers, annotate: true, bg };
}

// order in which options are shown: stable per test + task (seeded shuffle)
export function orderOptions(testId, b) {
  return b.shuffle === false ? b.options.slice() : shuffled(`${testId}:${b.id}`, b.options);
}

export function kindLabel(b) {
  if (b.type === 'choice') return b.multiple ? 'выбор нескольких' : 'выбор одного';
  if (b.type === 'cloze') return b.diagram ? 'дополнить схему' : 'пропуски';
  if (b.type === 'order') return 'расставить по порядку';
  if (b.type === 'match') return 'сопоставить';
  if (b.type === 'draw') return b.annotate ? 'пометки на материале' : 'рисунок';
  return b.format === 'formula' ? 'ответ формулой' : 'развёрнутый ответ';
}

export function renderTask(b, ctx) {
  const card = el('section', 'block task');
  card.dataset.task = b.id;
  const head = el('div', 'task-head');
  head.append(el('span', 'task-num', `Задание ${ctx.num}`), el('span', 'task-kind', kindLabel(b)));
  if (b.points) head.append(el('span', 'task-pts', `${b.points} б.`));
  card.append(head);
  if (b.prompt) card.append(el('div', 'md prompt', renderMd(b.prompt)));
  const body = { choice, cloze, open, draw, order, match }[b.type];
  card.append(body ? body(b, ctx) : el('p', 'error', `Неизвестное задание: ${esc(b.type)}`));
  const ex = extras(b, ctx);
  if (ex) card.append(ex);
  if (ctx.confidence && b.confidence !== false) attachConf(card, b, ctx);
  return card;
}

function choice(b, ctx) {
  const box = el('div', 'options');
  const sel = new Set(ctx.get(b.id) || []);
  orderOptions(ctx.testId, b).forEach((o, i) => {
    const lab = el('label', 'option');
    const inp = el('input');
    inp.type = b.multiple ? 'checkbox' : 'radio';
    inp.name = `${b.id}`;
    inp.value = o.id;
    inp.checked = sel.has(o.id);
    inp.disabled = ctx.readonly;
    inp.onchange = () => {
      const picked = [...box.querySelectorAll('input:checked')].map(x => x.value);
      ctx.set(b.id, picked);
    };
    lab.append(inp, el('span', 'letter', LETTERS[i]), el('span', 'md', renderMd(o.md, { inline: true })));
    box.append(lab);
  });
  if (b.multiple) box.append(el('p', 'hint', 'Можно выбрать несколько вариантов.'));
  return box;
}

function cloze(b, ctx) {
  const val = ctx.get(b.id) || {};
  const blanks = b.blanks || {};
  const blank = id => {
      const spec = blanks[id] || {};
      const v = esc(val[id] ?? '');
      if (spec.options) {
        const opts = ['<option value=""></option>', ...spec.options.map(o => `<option${o === val[id] ? ' selected' : ''}>${esc(o)}</option>`)];
        return `<select class="blank" data-blank="${id}">${opts.join('')}</select>`;
      }
      return `<input class="blank" data-blank="${id}" value="${v}" size="${spec.size || 8}" autocomplete="off" spellcheck="false">`;
  };
  const box = b.diagram ? el('div', 'cloze') : el('div', 'md cloze', renderMd(b.md, { blank }));
  if (b.diagram) box.append(renderDiagram(b.diagram, blank));
  box.querySelectorAll('[data-blank]').forEach(inp => {
    inp.disabled = ctx.readonly;
    inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
      const cur = { ...(ctx.get(b.id) || {}) };
      cur[inp.dataset.blank] = inp.value;
      ctx.set(b.id, cur);
    });
  });
  return box;
}

function open(b, ctx) {
  const wrap = el('div', 'open');
  if (b.format === 'formula') {
    const mf = document.createElement('math-field');
    mf.className = 'formula';
    mf.dataset.task = b.id;
    mf.value = ctx.get(b.id) || '';
    if (ctx.readonly) mf.setAttribute('read-only', '');
    mf.addEventListener('input', () => ctx.set(b.id, mf.value));
    wrap.append(mf, el('p', 'hint', 'Формулу можно набирать с клавиатуры (/ дробь, ^ степень) или кнопками панели снизу.'));
    return wrap;
  }
  const ta = el('textarea', 'answer');
  ta.rows = b.rows || 6;
  ta.placeholder = b.placeholder || 'Ответ. Формулы пишите в $...$ или кнопками панели снизу.';
  ta.value = ctx.get(b.id) || '';
  ta.disabled = ctx.readonly;
  ta.dataset.task = b.id;
  const prev = el('div', 'md preview');
  const upd = () => { prev.innerHTML = ta.value.trim() ? renderMd(ta.value) : '<span class="hint">Здесь будет видно, как читается ответ.</span>'; };
  let t = 0;
  ta.addEventListener('input', () => { ctx.set(b.id, ta.value); clearTimeout(t); t = setTimeout(upd, 150); });
  upd();
  wrap.append(ta, prev);
  if (b.draw) wrap.append(el('p', 'hint', 'Черновик / рисунок к ответу:'), surface({ id: `${b.id}-draw`, ratio: b.ratio, grid: true, marks: ctx.marks }, ctx));
  return wrap;
}

export function surface({ id, bg, ratio, grid, marks, over }, ctx) {
  return createSurface({
    value: ctx.get(id), readonly: ctx.readonly,
    onChange: v => ctx.set(id, v),
    background: makeBackground(bg, ctx.pkg, ratio), ratio: ratio || 0.6, grid, marks, over,
  });
}

function draw(b, ctx) {
  const box = el('div', 'draw-task');
  box.append(surface({ id: b.id, bg: b.bg, ratio: b.ratio, grid: b.grid ?? !b.bg, marks: ctx.marks, over: overlay(b, ctx) }, ctx));
  if (b.caption) box.append(el('p', 'hint', renderMd(b.caption, { inline: true })));
  return box;
}
