// Ready-made drawing backgrounds the author asks for in one line, so the student does not spend
// time on the constant part (axes, scale) and draws only what is being checked.
//   bg: { axes: { x: [-5, 5], y: [-6, 4], step?: 1, labels?: 1, names?: ['x', 'y'] } }
//   bg: { numberline: { from: -5, to: 5, step?: 1, name?: 'x' } }
// The axes may carry a given graph (also the material block "graph"), drawn from formulas, never images:
//   curves: [{ fn: '100-2*x', label?: 'D', from?, to?, dash?: true }], points: [[x, y, 'E']],
//   lines: [{ x: 25 } | { y: 50 }] (dashed guides), fill: [{ fn: '100-2*x', to_fn?: '50', from: 0, to: 25 }]
// Equal scale on both axes; PAD steps of margin around the range. The template is centred on a sheet
// of the block's own ratio (default 0.6), so the sheet keeps its shape and leaves free space to write.
export const PAD = 0.6;
const PX = 40; // px per step in the svg
import { compile } from './expr.js';

const COLORS = ['#6a3fd1', '#0f5f58', '#b45309', '#23193a'];
const num = v => (Math.round(v * 1000) / 1000).toString().replace('-', '−');

function ticks(a, b, step) {
  const out = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

// a step the author left out: 1 while the axis has at most 40 cells, else 1/2/5·10^k giving at most 20 cells.
// Mirrored in tools/validate.py and js/validate.js (they check the same cell count).
export function autoStep(range) {
  if (range <= 40) return 1;
  for (let m = 1; ; m *= 10) for (const s of [1, 2, 5]) if (range / (s * m) <= 20) return s * m;
}
// an explicit step wins; a missing ystep follows step, and both are picked from their own range when absent
export function fitSteps(ax) {
  const xr = (ax.x ?? [-5, 5])[1] - (ax.x ?? [-5, 5])[0], yr = (ax.y ?? [-5, 5])[1] - (ax.y ?? [-5, 5])[0];
  const step = ax.step ?? autoStep(xr);
  return { ...ax, step, ystep: ax.ystep ?? ax.step ?? autoStep(yr) };
}

// ystep: a different scale on y (economics: Q 0–50, P 0–100); one grid cell stays square on screen
function box({ x = [-5, 5], y = [-5, 5], step = 1, ystep = step }) {
  const U = PX / step, Uy = PX / ystep, pad = PAD * step, pady = PAD * ystep;
  return { U, Uy, pad, pady, W: (x[1] - x[0] + 2 * pad) * U, H: (y[1] - y[0] + 2 * pady) * Uy };
}

export function axesSvg(ax) { return drawAxes(fitSteps(ax)); }

function drawAxes({ x = [-5, 5], y = [-5, 5], step = 1, ystep = step, labels = step, names = ['x', 'y'], line = false, ...given }) {
  const [x0, x1] = x, [y0, y1] = y;
  const { U, Uy, pad: P, pady: Py, W, H } = box({ x, y, step, ystep });
  const X = v => (v - x0 + P) * U, Y = v => (y1 + Py - v) * Uy, ylabels = labels * ystep / step;
  const ax = Math.min(Math.max(0, x0), x1), ay = Math.min(Math.max(0, y0), y1); // axes through 0, or the nearest edge
  const p = [];
  for (const v of ticks(x0, x1, step)) p.push(`<line x1="${X(v)}" y1="${Y(y1)}" x2="${X(v)}" y2="${Y(y0)}" class="g"/>`);
  for (const v of ticks(y0, y1, ystep)) p.push(`<line x1="${X(x0)}" y1="${Y(v)}" x2="${X(x1)}" y2="${Y(v)}" class="g"/>`);
  p.push(`<line x1="${X(x0) - 10}" y1="${Y(ay)}" x2="${X(x1) + 14}" y2="${Y(ay)}" class="a" marker-end="url(#m)"/>`);
  if (!line) p.push(`<line x1="${X(ax)}" y1="${Y(y0) + 10}" x2="${X(ax)}" y2="${Y(y1) - 14}" class="a" marker-end="url(#m)"/>`);
  for (const v of ticks(x0, x1, labels)) if (line || v !== ax) p.push(`<line x1="${X(v)}" y1="${Y(ay) - 4}" x2="${X(v)}" y2="${Y(ay) + 4}" class="a"/><text x="${X(v)}" y="${Y(ay) + 17}" text-anchor="middle">${num(v)}</text>`);
  for (const v of ticks(y0, y1, ylabels)) if (!line && v !== ay) p.push(`<line x1="${X(ax) - 4}" y1="${Y(v)}" x2="${X(ax) + 4}" y2="${Y(v)}" class="a"/><text x="${X(ax) - 7}" y="${Y(v) + 4}" text-anchor="end">${num(v)}</text>`);
  if (!line && ax === 0 && ay === 0) p.push(`<text x="${X(0) - 7}" y="${Y(0) + 17}" text-anchor="end">0</text>`);
  p.push(...plotLayer(given, { x0, x1, y0, y1, X, Y, ax, ay }));
  p.push(`<text x="${X(x1) + 10}" y="${Y(ay) - 10}" class="n">${names[0]}</text><text x="${X(ax) + 10}" y="${Y(y1) - 6}" class="n">${names[1]}</text>`);
  return svg(W, H, p);
}

const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// sampled path of f on [a, b], broken where f is undefined or leaves the y range
function path(f, a, b, { y0, y1, X, Y }) {
  const N = 400, lo = y0 - (y1 - y0), hi = y1 + (y1 - y0), segs = [];
  let cur = [];
  for (let k = 0; k <= N; k++) {
    const xv = a + (b - a) * k / N, yv = f(xv);
    if (Number.isFinite(yv) && yv >= lo && yv <= hi) cur.push(`${X(xv).toFixed(1)} ${Y(yv).toFixed(1)}`);
    else if (cur.length) { segs.push(cur); cur = []; }
  }
  if (cur.length) segs.push(cur);
  return segs.filter(s => s.length > 1).map(s => `M${s.join('L')}`).join('');
}

function plotLayer({ curves = [], points = [], lines = [], fill = [] }, g) {
  const { x0, x1, y0, y1, X, Y } = g, out = [];
  if (!curves.length && !points.length && !lines.length && !fill.length) return out;
  const id = `c${Math.random().toString(36).slice(2, 8)}`;
  out.push(`<clipPath id="${id}"><rect x="${X(x0)}" y="${Y(y1)}" width="${X(x1) - X(x0)}" height="${Y(y0) - Y(y1)}"/></clipPath><g clip-path="url(#${id})">`);
  for (const [i, f] of fill.entries()) {
    try {
      const top = compile(f.fn), bot = f.to_fn != null ? compile(String(f.to_fn)) : () => Math.min(Math.max(0, y0), y1);
      const a = Math.max(f.from ?? x0, x0), b = Math.min(f.to ?? x1, x1), N = 200, pts = [];
      for (let k = 0; k <= N; k++) { const xv = a + (b - a) * k / N; pts.push(`${X(xv).toFixed(1)} ${Y(top(xv)).toFixed(1)}`); }
      for (let k = N; k >= 0; k--) { const xv = a + (b - a) * k / N; pts.push(`${X(xv).toFixed(1)} ${Y(bot(xv)).toFixed(1)}`); }
      out.push(`<path d="M${pts.join('L')}Z" fill="${f.color || COLORS[i % 4]}" fill-opacity="0.16" stroke="none"/>`);
    } catch { /* validator reports bad formulas */ }
  }
  for (const l of lines) {
    if (l.x != null) out.push(`<line x1="${X(l.x)}" y1="${Y(y0)}" x2="${X(l.x)}" y2="${Y(y1)}" class="d"/>`);
    if (l.y != null) out.push(`<line x1="${X(x0)}" y1="${Y(l.y)}" x2="${X(x1)}" y2="${Y(l.y)}" class="d"/>`);
  }
  const labels = [];
  for (const [i, c] of curves.entries()) {
    let f;
    try { f = compile(c.fn); } catch { continue; }
    const a = Math.max(c.from ?? x0, x0), b = Math.min(c.to ?? x1, x1), col = c.color || COLORS[i % 4];
    out.push(`<path d="${path(f, a, b, g)}" fill="none" stroke="${col}" stroke-width="2.4"${c.dash ? ' stroke-dasharray="7 5"' : ''}/>`);
    if (c.label) {  // near the end of the visible part, clear of the axes
      const vis = [];
      for (let k = 0; k <= 200; k++) { const xv = a + (b - a) * k / 200, yv = f(xv); if (Number.isFinite(yv) && yv >= y0 && yv <= y1) vis.push([xv, yv]); }
      if (vis.length) {
        const [xv, yv] = vis[Math.floor((vis.length - 1) * 0.88)];
        labels.push(`<text x="${X(xv) + 8}" y="${Y(yv) - 8}" class="l" fill="${col}">${xmlEsc(c.label)}</text>`);
      }
    }
  }
  out.push('</g>');
  for (const [px, py, label] of points) {
    out.push(`<circle cx="${X(px)}" cy="${Y(py)}" r="4.5" fill="#23193a"/>`);
    if (label) out.push(`<text x="${X(px) + 8}" y="${Y(py) - 8}" class="l">${xmlEsc(label)}</text>`);
  }
  return out.concat(labels);
}

export function numberlineSvg({ from = -5, to = 5, step = 1, name = 'x' }) {
  return axesSvg({ x: [from, to], y: [0, 0], step, names: [name, ''], line: true }).replace(/<line[^>]*class="g"\/>/g, '');
}

function svg(W, H, parts) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + '<defs><marker id="m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="#23193a"/></marker>'
    + '<style>.g{stroke:#e3ddef;stroke-width:1}.a{stroke:#23193a;stroke-width:1.6}text{font:13px Arial,sans-serif;fill:#4b4560}.n{font:italic 16px Georgia,serif;fill:#23193a}.l{font:italic bold 15px Georgia,serif;fill:#23193a}.d{stroke:#8b84a0;stroke-width:1.2;stroke-dasharray:5 4}</style></defs>'
    + `<rect width="${W}" height="${H}" fill="#fff"/>${parts.join('')}</svg>`;
}

const spec = bg => bg.axes ? { ...bg.axes } : bg.numberline && { x: [bg.numberline.from, bg.numberline.to], y: [0, 0], step: bg.numberline.step || 1 };

// sheet of the given ratio with the template centred in it: { SW, SH, ox, oy, U, pad, x, y }
function sheet(bg, ratio = 0.6) {
  const raw = spec(bg);
  if (!raw) return null;
  const a = fitSteps(raw), b = box(a), SW = Math.max(b.W, b.H / ratio), SH = SW * ratio;
  return { ...b, ...a, SW, SH, ox: (SW - b.W) / 2, oy: (SH - b.H) / 2 };
}

export function templateSvg(bg, ratio = 0.6) {
  const s = sheet(bg, ratio);
  if (!s) return null;
  const inner = bg.axes ? axesSvg(bg.axes) : numberlineSvg(bg.numberline);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s.SW}" height="${s.SH}" viewBox="0 0 ${s.SW} ${s.SH}">`
    + `<rect width="${s.SW}" height="${s.SH}" fill="#fff"/>`
    + inner.replace('<svg ', `<svg x="${s.ox}" y="${s.oy}" `) + '</svg>';
}

// for for_ai.md: how to turn drawing.vector coordinates (u, v as fractions of the drawing WIDTH) into axis values
export function describeTemplate(bg, ratio = 0.6) {
  const s = sheet(bg, ratio);
  if (!s) return '';
  const [x0, x1] = s.x || [-5, 5], [y0, y1] = s.y || [-5, 5], span = s.SW / s.U, yspan = s.SW / s.Uy;
  const what = (bg.axes ? `оси координат: x от ${x0} до ${x1}, y от ${y0} до ${y1}, масштаб по осям ${s.Uy === s.U ? 'одинаковый' : 'разный'}` : `числовая прямая от ${x0} до ${x1}`)
    + (bg.axes ? describeGiven(bg.axes) : '');
  return `Макет: ${what}. Перевод точки рисунка (u, v из drawing.vector) в координаты: x = ${num(x0 - s.pad - s.ox / s.U)} + u·${num(span)}`
    + (bg.axes ? `, y = ${num(y1 + s.pady + s.oy / s.Uy)} − v·${num(yspan)}` : '');
}

// "; дано: D: y = 100-2*x; точка E (25; 50)" for for_ai.md
export function describeGiven({ curves = [], points = [], lines = [], fill = [] } = {}) {
  const parts = [
    ...curves.map(c => `${c.label ? `${c.label}: ` : ''}y = ${c.fn}${c.from != null || c.to != null ? ` при x от ${c.from ?? '…'} до ${c.to ?? '…'}` : ''}${c.dash ? ' (пунктир)' : ''}`),
    ...points.map(([x, y, l]) => `точка ${l || ''} (${x}; ${y})`.replace('  ', ' ')),
    ...lines.map(l => (l.x != null ? `линия x = ${l.x}` : `линия y = ${l.y}`)),
    ...fill.map(f => `закрашено между y = ${f.fn} и ${f.to_fn != null ? `y = ${f.to_fn}` : 'осью'} при x от ${f.from} до ${f.to}`),
  ];
  return parts.length ? `; дано: ${parts.join('; ')}` : '';
}
