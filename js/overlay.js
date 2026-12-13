// Author overlays on a picture (image, pdf fragment, draw background):
//   pins:   [{ x, y, label? }]           numbered markers, x/y = fractions of the picture's width/height
//   covers: [{ rect: [x0,y0,x1,y1], style?: 'box'|'blur', label?, reveal?: 'after_submit'|'after_review'|'never' }]
// A cover hides part of the picture until `reveal` (default after_review), then turns into a dashed frame.
// It is a study aid, not protection: the original file is in the package.
import { el, esc } from './md.js';

export const COVER_STYLES = ['box', 'blur'];
export const REVEALS = ['after_submit', 'after_review', 'never'];
const pct = v => `${(v * 100).toFixed(2)}%`;
export const pointLabel = (p, i) => String(p.label ?? i + 1);
export const coverLabel = (c, i) => String(c.label ?? '?ABCDEFGH'[i + 1] ?? i + 1);

// ctx: { submitted, reviewed } — state of the page the picture is on
export function overlay(b, ctx = {}) {
  if (!b.pins?.length && !b.covers?.length) return null;
  const ov = el('div', 'pic-overlay');
  ov.setAttribute('aria-hidden', 'true');
  (b.covers || []).forEach((c, i) => {
    const [x0, y0, x1, y1] = c.rect;
    const open = c.reveal === 'after_submit' ? ctx.submitted || ctx.reviewed : c.reveal === 'never' ? false : ctx.reviewed;
    const d = el('div', `pic-cover ${open ? 'open' : c.style === 'blur' ? 'blur' : 'box'}`, `<span>${esc(coverLabel(c, i))}</span>`);
    Object.assign(d.style, { left: pct(x0), top: pct(y0), width: pct(x1 - x0), height: pct(y1 - y0) });
    d.title = open ? 'Здесь было закрыто' : 'Закрыто — восстановите, что здесь';
    ov.append(d);
  });
  (b.pins || []).forEach((p, i) => {
    const d = el('span', 'pic-point', esc(pointLabel(p, i)));
    Object.assign(d.style, { left: pct(p.x), top: pct(p.y) });
    ov.append(d);
  });
  return ov;
}

// one line for for_ai.md, so the checker knows what the student saw
export function describeOverlay(b) {
  const parts = [];
  if (b.pins?.length) parts.push('точки: ' + b.pins.map((p, i) => `${pointLabel(p, i)} (${p.x}, ${p.y})`).join(', '));
  if (b.covers?.length) parts.push('закрыто: ' + b.covers.map((c, i) => `«${coverLabel(c, i)}» [${c.rect.join(', ')}] ${c.style === 'blur' ? 'размыто' : 'плашкой'}, откроется ${({ after_submit: 'после сдачи', never: 'никогда' })[c.reveal] || 'после разбора'}`).join('; '));
  return parts.length ? ` · ${parts.join(' · ')} (координаты — доли ширины и высоты картинки)` : '';
}
