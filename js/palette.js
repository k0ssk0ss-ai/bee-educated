// Bottom palette: symbol / LaTeX / template buttons inserted into the last
// focused answer field. `#?` marks the cursor spot (first one) and empty
// slots. Entries: { label, kind: latex|text|template, insert, title? }.
// Sets: built-in base + test.palette + page.palette + task.palette.
import { el, tex } from './md.js';

export const BASE_PALETTE = [
  { label: '\\frac{a}{b}', kind: 'latex', insert: '\\frac{#?}{#?}', title: 'дробь' },
  { label: 'x^{n}', kind: 'latex', insert: '#?^{#?}', title: 'степень' },
  { label: 'x_{n}', kind: 'latex', insert: '#?_{#?}', title: 'индекс' },
  { label: '\\sqrt{x}', kind: 'latex', insert: '\\sqrt{#?}', title: 'корень' },
  { label: '\\sqrt[n]{x}', kind: 'latex', insert: '\\sqrt[#?]{#?}', title: 'корень n-й степени' },
  { label: '\\log_a b', kind: 'latex', insert: '\\log_{#?}{#?}', title: 'логарифм' },
  { label: '\\begin{cases}..\\end{cases}', kind: 'latex', insert: '\\begin{cases} #? \\\\ #? \\end{cases}', title: 'система' },
  { label: '\\pm', kind: 'latex', insert: '\\pm' },
  { label: '\\cdot', kind: 'latex', insert: '\\cdot' },
  { label: '\\le', kind: 'latex', insert: '\\le' },
  { label: '\\ge', kind: 'latex', insert: '\\ge' },
  { label: '\\ne', kind: 'latex', insert: '\\ne' },
  { label: '\\in', kind: 'latex', insert: '\\in' },
  { label: '\\infty', kind: 'latex', insert: '\\infty' },
  { label: '\\pi', kind: 'latex', insert: '\\pi' },
  { label: '\\alpha', kind: 'latex', insert: '\\alpha' },
  { label: '\\Rightarrow', kind: 'latex', insert: '\\Rightarrow' },
  { label: '\\Leftrightarrow', kind: 'latex', insert: '\\Leftrightarrow' },
];

let target = null;        // last focused answer field
let sets = { test: [], page: [], task: {} };
let bar = null;

export function initPalette(root) {
  bar = root;
  document.addEventListener('focusin', ev => {
    const t = ev.target.closest?.('textarea.answer, input.blank, math-field');
    if (t && !t.disabled && !t.hasAttribute('read-only')) { target = t; draw(); }
  });
}

export function setPalette(testSet, pageSet, taskSets, math = true) {
  sets = { test: testSet || [], page: pageSet || [], task: taskSets || {}, math };
  target = null;
  draw();
}

export function hidePalette() { sets = { off: true, test: [], page: [], task: {} }; target = null; draw(); }

function draw() {
  if (!bar) return;
  if (sets.off) { bar.replaceChildren(); return; }
  const taskId = target?.closest('[data-task]')?.dataset.task;
  const own = [...(sets.task[taskId] || []), ...sets.page, ...sets.test]
    .filter(e => !(target?.tagName === 'MATH-FIELD' && e.kind === 'template')); // multi-line markdown makes no sense in a formula
  const groups = [['Своё', own], ['Символы', sets.math === false ? [] : BASE_PALETTE]];
  bar.replaceChildren();
  bar.append(el('span', 'pal-target', target ? 'вставка в: ' + (taskId || 'поле') : 'нажмите в поле ответа'));
  for (const [name, list] of groups) {
    if (!list.length) continue;
    const g = el('div', 'pal-group');
    g.append(el('span', 'pal-name', name));
    for (const e of list) {
      const b = el('button', `pal-btn pal-${e.kind}`);
      b.innerHTML = e.kind === 'latex' ? tex(e.label || e.insert) : (e.label || e.insert);
      b.title = e.title || (e.kind === 'template' ? e.insert.replace(/#\?/g, '…') : '');
      b.disabled = !target;
      b.addEventListener('pointerdown', ev => ev.preventDefault()); // keep focus in field
      b.addEventListener('click', () => insert(e));
      g.append(b);
    }
    bar.append(g);
  }
}

export function insert(e) {
  const t = target;
  if (!t) return;
  if (t.tagName === 'MATH-FIELD') {
    // MathLive understands #? placeholders itself
    const s = e.kind === 'text' ? `\\text{${e.insert.replace(/#\?/g, '')}}` : e.insert;
    t.insert(s, { selectionMode: 'placeholder', focus: true, format: 'latex' });
    t.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  let s = e.insert;
  if (e.kind === 'latex') s = `$${s}$`;
  const at = s.indexOf('#?');
  s = s.replace(/#\?/g, '');
  const a = t.selectionStart ?? t.value.length, z = t.selectionEnd ?? a;
  t.focus();
  t.setRangeText(s, a, z, 'end');
  if (at >= 0) t.setSelectionRange(a + at, a + at);
  t.dispatchEvent(new Event('input', { bubbles: true }));
}
