// PDF block: renders page `page` cropped to `rect` (fractions 0..1 of the
// displayed page, top-left origin). "Вся страница" shows the page with the
// crop outlined; "Выделить область" lets you drag a new rect and copy it.
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import { overlay } from './overlay.js';
import { el, renderMd } from './md.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const docs = new Map();
const getDoc = url => {
  if (!docs.has(url)) docs.set(url, pdfjs.getDocument({ url }).promise);
  return docs.get(url);
};
const r3 = v => Math.round(v * 1000) / 1000;

// standalone render of a pdf fragment to a new canvas `pxWidth` pixels wide
export async function renderRect(url, pageNo, rect, pxWidth) {
  const c = document.createElement('canvas');
  await draw(c, url, pageNo, rect, pxWidth, 1);
  return c;
}

async function draw(canvas, url, pageNo, rect, cssWidth, dpr = window.devicePixelRatio || 1) {
  const page = await (await getDoc(url)).getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const [x0, y0, x1, y1] = rect;
  const scale = Math.min((cssWidth * dpr) / (base.width * (x1 - x0)), 12);
  const vp = page.getViewport({ scale });
  canvas.width = Math.max(1, Math.round((x1 - x0) * vp.width));
  canvas.height = Math.max(1, Math.round((y1 - y0) * vp.height));
  canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
  await page.render({
    canvas, viewport: vp,
    transform: [1, 0, 0, 1, -x0 * vp.width, -y0 * vp.height],
  }).promise;
  return vp;
}

function outline(canvas, rect, color) {
  const g = canvas.getContext('2d');
  const [x0, y0, x1, y1] = rect;
  g.save();
  g.strokeStyle = color; g.lineWidth = Math.max(2, canvas.width / 300);
  g.setLineDash([g.lineWidth * 4, g.lineWidth * 2]);
  g.strokeRect(x0 * canvas.width, y0 * canvas.height, (x1 - x0) * canvas.width, (y1 - y0) * canvas.height);
  g.restore();
}

export function renderPdfBlock(b, ctx) {
  const url = `${ctx.pkg}/${b.file}`;
  const fig = el('figure', 'block pdf');
  const canvas = el('canvas');
  const bar = el('div', 'pdf-bar');
  const info = el('span', 'pdf-info', `${b.file.split('/').pop()} · стр. ${b.page}`);
  const btnFull = el('button', 'ghost', 'Вся страница');
  const btnSel = el('button', 'ghost', 'Выделить область');
  const out = el('code', 'pdf-rect');
  btnSel.hidden = true;
  bar.append(info, btnFull, btnSel, out);
  const holder = el('div', 'pdf-canvas');
  holder.style.maxWidth = `${(b.width ?? 1) * 100}%`;
  holder.append(canvas);
  const ov = overlay(b, ctx);
  if (ov) holder.append(ov);
  if (b.covers?.length) btnFull.hidden = true; // the whole page would show what is covered
  fig.append(holder, bar);
  if (b.caption) fig.append(el('figcaption', null, renderMd(b.caption, { inline: true })));

  let full = false, selecting = false;
  const width = () => holder.clientWidth || 720;
  // pdf.js forbids two renders into one canvas at once: serialize, coalesce
  let busy = null, again = false;
  const redraw = () => {
    if (busy) { again = true; return busy; }
    busy = (async () => {
      do {
        again = false;
        try {
          await draw(canvas, url, b.page, full ? [0, 0, 1, 1] : b.rect, width());
          if (full) outline(canvas, b.rect, '#c2410c');
        } catch (e) {
          fig.querySelector('.error')?.remove();
          fig.append(el('p', 'error', `Не открылся PDF ${url}: ${e.message}`));
        }
      } while (again);
      busy = null;
    })();
    return busy;
  };
  btnFull.onclick = () => {
    full = !full; selecting = false;
    btnFull.textContent = full ? 'Только фрагмент' : 'Вся страница';
    if (ov) ov.hidden = full;
    btnSel.hidden = !full; btnSel.classList.remove('on'); out.textContent = '';
    redraw();
  };
  btnSel.onclick = () => { selecting = !selecting; btnSel.classList.toggle('on', selecting); };

  let start = null;
  const frac = ev => {
    const r = canvas.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
  };
  canvas.addEventListener('pointerdown', ev => { if (selecting) { start = frac(ev); canvas.setPointerCapture(ev.pointerId); } });
  canvas.addEventListener('pointerup', async ev => {
    if (!start) return;
    const end = frac(ev);
    const rect = [Math.min(start[0], end[0]), Math.min(start[1], end[1]), Math.max(start[0], end[0]), Math.max(start[1], end[1])].map(r3);
    start = null;
    await redraw();
    outline(canvas, rect, '#2563eb');
    const txt = `"page": ${b.page}, "rect": [${rect.join(', ')}]`;
    out.textContent = txt;
    navigator.clipboard?.writeText(txt).then(() => { out.textContent = txt + '  — скопировано'; }, () => {});
  });

  // render once the figure is in the document and has a width
  requestAnimationFrame(redraw);
  let lastW = 0;
  new ResizeObserver(() => { const w = width(); if (Math.abs(w - lastW) > 40) { lastW = w; redraw(); } }).observe(holder);
  return fig;
}
