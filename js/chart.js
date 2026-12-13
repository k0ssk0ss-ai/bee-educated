// Chart block drawn from a table of numbers — the AI writes data, the shell draws:
//   {"type":"chart","kind":"bar"|"line","rows":[["Год","Россия","США"],[2019,1.2,2.3],[2020,1.5,2.1]],"y":"млн т"}
// First row: header (first cell names the categories, the rest name series). Numbers may use a decimal comma.
// "values": numbers printed on bars/points — default on for bars (a task often computes from them), off for lines.
// Category labels that do not fit their band are turned 40°, so twelve month names stay readable.
const COLORS = ['#6a3fd1', '#0f5f58', '#b45309', '#23193a', '#9b2c6f'];
const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const toNum = v => (typeof v === 'number' ? v : Number(String(v).replace(',', '.').replace(/\s/g, '').replace('−', '-')));
const fmt = v => String(Math.round(v * 1000) / 1000).replace('.', ',');

function niceStep(span) {
  const raw = span / 5, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

export function chartSvg(b) {
  const [head = [], ...rows] = b.rows || [];
  const series = head.slice(1), cats = rows.map(r => String(r[0]));
  const vals = rows.map(r => series.map((_, j) => toNum(r[j + 1])));
  const all = vals.flat().filter(Number.isFinite);
  // a line over numbers is drawn to scale on x (t: 0, 4, 6, 8); starting at x = 0 it is a physical graph (v(t), s(t)),
  // so y starts at zero too and slopes and areas read true. Years keep the zoomed y.
  const xs = rows.map(r => toNum(r[0])), numX = b.kind === 'line' && xs.length > 1 && xs.every(Number.isFinite);
  const zeroY = numX && Math.min(...xs) === 0;
  // bars start at zero; other lines zoom in on the data so a change is visible
  let lo = b.kind === 'line' && !zeroY ? Math.min(...all) : Math.min(0, ...all), hi = b.kind === 'line' && !zeroY ? Math.max(...all) : Math.max(0, ...all);
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const W = 640, L = 56, R = 16, T = 18 + (series.length > 1 ? 22 : 0) + 14;
  const band = (W - L - R) / Math.max(1, cats.length), widest = Math.max(0, ...cats.map(c => c.length * 7.2));
  const tilt = widest > band - 6, B = tilt ? 40 + Math.min(90, widest * 0.64) : 44, H = 296 + B;
  const showVals = b.values ?? b.kind !== 'line';
  const x0 = numX ? Math.min(...xs) : 0, x1 = numX ? Math.max(...xs) : 1, padX = 24;
  const X = i => (numX ? L + padX + (W - L - R - 2 * padX) * (xs[i] - x0) / (x1 - x0 || 1) : L + (W - L - R) * (i + 0.5) / cats.length), Y = v => T + (H - T - B) * (hi - v) / (hi - lo);
  const p = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="chart" role="img"><style>text{font:13px system-ui,sans-serif;fill:#4a4f57}.v{font-size:12px;font-weight:600;fill:#23193a}.g{stroke:#e6e2d8}.a{stroke:#8b8f96}</style>`];
  for (let v = lo; v <= hi + step / 2; v += step) p.push(`<line class="g" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`);
  const base = Math.max(lo, Math.min(0, hi));
  p.push(`<line class="a" x1="${L}" x2="${W - R}" y1="${Y(base)}" y2="${Y(base)}"/>`);
  cats.forEach((c, i) => p.push(tilt
    ? `<text transform="translate(${X(i) + 4},${H - B + 14}) rotate(-40)" text-anchor="end">${xmlEsc(c)}</text>`
    : `<text x="${X(i)}" y="${H - B + 18}" text-anchor="middle">${xmlEsc(c)}</text>`));
  const label = (x, y, v, below) => p.push(`<text class="v" x="${x}" y="${below ? y + 14 : y - 5}" text-anchor="middle">${fmt(v)}</text>`);
  const bw = Math.min(48, band * 0.7 / Math.max(1, series.length));
  series.forEach((s, j) => {
    const col = COLORS[j % COLORS.length];
    if (b.kind === 'line') {
      const pts = vals.map((r, i) => (Number.isFinite(r[j]) ? `${X(i)},${Y(r[j])}` : null));
      p.push(`<polyline fill="none" stroke="${col}" stroke-width="2.5" points="${pts.filter(Boolean).join(' ')}"/>`);
      pts.forEach(q => q && p.push(`<circle cx="${q.split(',')[0]}" cy="${q.split(',')[1]}" r="3.5" fill="${col}"/>`));
      if (showVals) vals.forEach((r, i) => Number.isFinite(r[j]) && label(X(i), Y(r[j]), r[j], false));
    } else {
      vals.forEach((r, i) => {
        if (!Number.isFinite(r[j])) return;
        const x = X(i) - bw * series.length / 2 + bw * j, y = Math.min(Y(r[j]), Y(0));
        p.push(`<rect x="${x + 1}" y="${y}" width="${bw - 2}" height="${Math.abs(Y(r[j]) - Y(0))}" fill="${col}" rx="2"/>`);
        if (showVals) label(x + bw / 2, Y(r[j]), r[j], r[j] < 0);
      });
    }
    if (series.length > 1) p.push(`<rect x="${L + j * 130}" y="4" width="12" height="12" fill="${col}" rx="2"/><text x="${L + j * 130 + 18}" y="15">${xmlEsc(s)}</text>`);
  });
  if (b.y) p.push(`<text x="${L}" y="${T - 6}" font-style="italic">${xmlEsc(b.y)}</text>`);
  if (head[0] && !tilt) p.push(`<text x="${W - R}" y="${H - 6}" text-anchor="end" font-style="italic">${xmlEsc(head[0])}</text>`);
  return `${p.join('')}</svg>`;
}

export function describeChart(b) {
  const [head = [], ...rows] = b.rows || [];
  return `[Диаграмма (${b.kind === 'line' ? 'линии' : 'столбцы'}${b.y ? `, ${b.y}` : ''}): ${head.join(' | ')} / ${rows.map(r => r.join(' | ')).join(' / ')}${b.caption ? ` — ${b.caption}` : ''}]`;
}
