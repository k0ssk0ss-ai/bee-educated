// Toolbar for a drawing surface. Tool, color, width and stabilization are
// shared by all surfaces and remembered between sessions.
import { el, armed } from './md.js';
import { settings, saveSettings } from './draw.js';

const TOOLS = [
  ['pen', 'Перо', '<path d="M3 17l2-6 9-9 4 4-9 9-6 2z"/>'],
  ['marker', 'Маркер (полупрозрачный)', '<path d="M4 16h12M6 12l6-8 4 3-6 8H6z"/>'],
  ['line', 'Линия (Shift: по 45°)', '<path d="M3 17L17 3"/>'],
  ['arrow', 'Стрелка (Shift: по 45°)', '<path d="M3 17L17 3M9 3h8v8"/>'],
  ['rect', 'Прямоугольник', '<rect x="3" y="5" width="14" height="10"/>'],
  ['ellipse', 'Овал', '<ellipse cx="10" cy="10" rx="7" ry="5"/>'],
  ['text', 'Текст (Ctrl+Enter: готово)', '<path d="M4 4h12M10 4v13"/>'],
  ['eraser', 'Ластик (стирает штрих целиком)', '<path d="M8 17h9M3 12l7-8 6 6-7 7H6z"/>'],
];
export const COLORS = ['#1d2126', '#c2410c', '#1d4ed8', '#15803d', '#a16207'];
const icon = d => `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${d}</svg>`;

export function toolbar(api) {
  const bar = el('div', 'draw-bar');
  const btn = (cls, title, html, fn) => { const b = el('button', cls, html); b.type = 'button'; b.title = title; b.onclick = fn; return b; };
  const tools = TOOLS.map(([id, title, d]) => btn('dt', title, icon(d), () => { settings.tool = id; saveSettings(); }));
  const colors = COLORS.map(c => { const b = btn('dc', c, '', () => { settings.color = c; saveSettings(); }); b.style.background = c; return b; });
  const widths = [1, 2, 3].map(w => btn('dw', ['тонко', 'средне', 'толсто'][w - 1], `<i style="width:${w * 3 + 1}px;height:${w * 3 + 1}px"></i>`, () => { settings.width = w; saveSettings(); }));

  const stab = el('label', 'dstab');
  stab.title = 'Стабилизация: перо тянется за курсором на «нитке» и сглаживает дрожание руки. 0 выключает.';
  const range = el('input'); range.type = 'range'; range.min = 0; range.max = 10; range.step = 1;
  const val = el('b');
  range.oninput = () => { settings.stab = +range.value; val.textContent = range.value; saveSettings(); };
  stab.append('Стабилизация', range, val);

  bar.append(
    el('span', 'dgrp'), el('span', 'dgrp'), el('span', 'dgrp'),
    btn('dt', 'Отменить (Ctrl+Z)', icon('<path d="M7 5L3 9l4 4M3 9h9a5 5 0 010 10h-2"/>'), api.undo),
    btn('dt', 'Вернуть (Ctrl+Y)', icon('<path d="M13 5l4 4-4 4M17 9H8a5 5 0 000 10h2"/>'), api.redo),
    (b => (b.onclick = armed(b, api.clear, 'Точно?'), b))(btn('dt', 'Стереть всё', icon('<path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11"/>'))),
    stab,
  );
  const [g1, g2, g3] = bar.querySelectorAll('.dgrp');
  g1.append(...tools); g2.append(...colors); g3.append(...widths);

  let mounted = false;
  requestAnimationFrame(() => { mounted = true; });
  const sync = () => {
    if (mounted && !bar.isConnected) { document.removeEventListener('draw-settings', sync); return; }
    tools.forEach((b, i) => b.classList.toggle('on', TOOLS[i][0] === settings.tool));
    colors.forEach((b, i) => b.classList.toggle('on', COLORS[i] === settings.color));
    widths.forEach((b, i) => b.classList.toggle('on', i + 1 === settings.width));
    range.value = settings.stab; val.textContent = settings.stab;
    stab.classList.toggle('off', !['pen', 'marker'].includes(settings.tool));
  };
  document.addEventListener('draw-settings', sync);
  sync();
  return bar;
}
