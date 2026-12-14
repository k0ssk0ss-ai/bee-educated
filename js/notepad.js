// Scratch notepad («Черновик»): a paper drawer, one per page. One lined sheet: text is
// typed on it and the pen draws over the same sheet (mode «Писать» / «Рисовать»).
// Not graded; exported so the AI can follow the student's reasoning.
// State keys: `_draft:${pageId}:text` (string) and `_draft:${pageId}:draw` ({ strokes }).
import { el, armed } from './md.js';
import { createSurface } from './draw.js';

export const draftKeys = pid => ({ text: `_draft:${pid}:text`, draw: `_draft:${pid}:draw` });
export const draftFile = pid => `draft-${String(pid).replace(/[^A-Za-z0-9-]/g, '-')}`;

const PEN = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 16l1-4 8-8 3 3-8 8-4 1zM12 5l3 3"/></svg>';
let ctx, page = null, mode = 'text', open = false;
let toggle, root, title, body, tabs;

// ctxFn: { get(id), set(id, value, discrete) }
export function initNotepad(ctxFn) {
  ctx = ctxFn;
  toggle = el('button', 'np-toggle', `${PEN}<span>Черновик</span>`);
  toggle.type = 'button';
  toggle.title = 'Записи и рисунки для себя, их не оценивают';
  toggle.onclick = () => setOpen(!open);
  root = el('aside', 'notepad');
  root.setAttribute('aria-label', 'Черновик');
  const head = el('div', 'np-head');
  title = el('span', 'np-title');
  tabs = el('div', 'np-tabs');
  for (const [m, label] of [['text', 'Писать'], ['draw', 'Рисовать']]) {
    const t = el('button', 'np-tab', label);
    t.type = 'button'; t.dataset.mode = m;
    t.onclick = () => { mode = m; render(); };
    tabs.append(t);
  }
  const clear = el('button', 'ghost np-clear', 'Очистить');
  clear.type = 'button';
  clear.onclick = armed(clear, () => { const k = draftKeys(page.id); ctx.set(mode === 'text' ? k.text : k.draw, mode === 'text' ? '' : { strokes: [] }, true); render(); }, 'Точно?');
  const close = el('button', 'np-close', '×');
  close.type = 'button'; close.title = 'Свернуть';
  close.onclick = () => setOpen(false);
  head.append(title, tabs, clear, close);
  body = el('div', 'np-body');
  root.append(head, body, el('p', 'np-note', 'Для себя: не оценивается, но ИИ увидит ход мысли.'));
  document.body.append(toggle, root);
  setPage(null);
}

function setOpen(v) {
  open = v;
  document.body.classList.toggle('np-open', open);
  render();
}

export function setPage(p) {
  page = p;
  toggle.hidden = !p;
  if (!p) document.body.classList.remove('np-open');
  else document.body.classList.toggle('np-open', open);
  render();
}

function render() {
  if (!page || !open) { body?.replaceChildren(); return; }
  const k = draftKeys(page.id);
  title.textContent = page.title || 'Черновик';
  tabs.querySelectorAll('.np-tab').forEach(t => t.classList.toggle('on', t.dataset.mode === mode));
  body.replaceChildren();
  root.classList.toggle('np-write', mode === 'text');
  const sheet = createSurface({ value: ctx.get(k.draw), onChange: v => ctx.set(k.draw, v, true), readonly: false, ratio: 2.5, transparent: true });
  sheet.classList.add('np-sheet');
  const ta = el('textarea', 'answer np-text');
  ta.placeholder = 'Рассуждения, план ответа, выкладки… Нажмите «Рисовать», чтобы рисовать поверх.';
  ta.value = ctx.get(k.text) || '';
  ta.addEventListener('input', () => ctx.set(k.text, ta.value, false));
  sheet.querySelector('.draw-stage').prepend(ta);
  body.append(sheet);
  if (mode === 'text') ta.focus({ preventScroll: true });
}
