// Drawing surface. Coordinates are stored normalized: x and y divided by the
// surface width (so a drawing survives any resize); line width likewise.
// Stabilization = "lazy brush": the pen follows the mouse on a string of
// length R = level * 3 px, which removes hand jitter; 0 = off.
import { el } from './md.js';
import { templateSvg } from './templates.js';
import { renderRect } from './pdfview.js';
import { toolbar } from './draw-ui.js';

const SETTINGS_KEY = 'testshell:draw-settings';
export const settings = Object.assign({ stab: 4, color: '#1d2126', width: 2, tool: 'pen' },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
export function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  document.dispatchEvent(new Event('draw-settings'));
}
export const WIDTHS = { 1: 0.0025, 2: 0.004, 3: 0.008 };
const r4 = v => Math.round(v * 10000) / 10000;

// ---- background: image / pdf fragment / squared paper -------------------
const imgCache = new Map();
function loadImg(src) {
  if (!imgCache.has(src)) imgCache.set(src, new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error(src)); i.src = src; }));
  return imgCache.get(src);
}
// returns async (pxWidth) => drawable | null
export function makeBackground(bg, pkg, ratio) {
  if (!bg) return null;
  if (bg.src) return () => loadImg(`${pkg}/${bg.src}`);
  if (bg.file) return px => renderRect(`${pkg}/${bg.file}`, bg.page || 1, bg.rect || [0, 0, 1, 1], px);
  const svg = templateSvg(bg, ratio || 0.6);
  if (svg) return () => loadImg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  return null;
}
function paintGrid(g, W, H) {
  const step = W / 40;
  g.save(); g.strokeStyle = '#dfe6ee'; g.lineWidth = 1;
  g.beginPath();
  for (let x = step; x < W; x += step) { g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, H); }
  for (let y = step; y < H; y += step) { g.moveTo(0, Math.round(y) + 0.5); g.lineTo(W, Math.round(y) + 0.5); }
  g.stroke(); g.restore();
}

// ---- painting ------------------------------------------------------------
export function paint(g, strokes, W) { for (const s of strokes) paintOne(g, s, W); }

function paintOne(g, s, W) {
  g.save();
  g.strokeStyle = g.fillStyle = s.c;
  g.lineWidth = Math.max(1, s.w * W);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (s.t === 'marker') { g.globalAlpha = 0.35; g.lineCap = 'butt'; }
  const P = ([x, y]) => [x * W, y * W];
  if (s.t === 'pen' || s.t === 'marker') {
    const p = s.p.map(P);
    g.beginPath();
    if (p.length === 1) { g.arc(p[0][0], p[0][1], g.lineWidth / 2, 0, 7); g.fill(); g.restore(); return; }
    g.moveTo(...p[0]);
    for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    g.lineTo(...p[p.length - 1]);
    g.stroke();
  } else if (s.t === 'line' || s.t === 'arrow') {
    const a = P(s.a), b = P(s.b);
    g.beginPath(); g.moveTo(...a); g.lineTo(...b);
    if (s.t === 'arrow') {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.max(10, g.lineWidth * 4);
      for (const d of [-0.45, 0.45]) { g.moveTo(...b); g.lineTo(b[0] - L * Math.cos(ang + d), b[1] - L * Math.sin(ang + d)); }
    }
    g.stroke();
  } else if (s.t === 'rect') {
    const a = P(s.a), b = P(s.b);
    g.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  } else if (s.t === 'ellipse') {
    const a = P(s.a), b = P(s.b);
    g.beginPath(); g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, 7); g.stroke();
  } else if (s.t === 'text') {
    const [x, y] = P(s.a), size = s.s * W;
    g.font = `${size}px system-ui, "Segoe UI", sans-serif`; g.textBaseline = 'top';
    s.text.split('\n').forEach((l, i) => g.fillText(l, x, y + i * size * 1.25));
  }
  g.restore();
}

// reviewer marks: numbered red circles + short notes, coords like strokes
export function paintMarks(g, marks, W) {
  marks.forEach((m, i) => {
    const x = m.x * W, y = m.y * W, r = 11;
    g.save();
    g.fillStyle = '#b91c1c'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(i + 1), x, y + 0.5);
    if (m.text) {
      g.font = '14px system-ui, sans-serif'; g.textAlign = 'left';
      const tw = g.measureText(m.text).width, tx = Math.min(x + r + 4, W - tw - 8);
      g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(tx - 3, y - 10, tw + 6, 20);
      g.fillStyle = '#b91c1c'; g.fillText(m.text, tx, y + 0.5);
    }
    g.restore();
  });
}

// ---- hit test for the eraser (normalized units) -------------------------
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function outlinePts(s) {
  if (s.t === 'pen' || s.t === 'marker') return s.p;
  if (s.t === 'line' || s.t === 'arrow') return [s.a, s.b];
  if (s.t === 'rect') return [s.a, [s.b[0], s.a[1]], s.b, [s.a[0], s.b[1]], s.a];
  if (s.t === 'ellipse') {
    const cx = (s.a[0] + s.b[0]) / 2, cy = (s.a[1] + s.b[1]) / 2, rx = Math.abs(s.b[0] - s.a[0]) / 2, ry = Math.abs(s.b[1] - s.a[1]) / 2;
    return Array.from({ length: 33 }, (_, i) => [cx + rx * Math.cos(i / 16 * Math.PI), cy + ry * Math.sin(i / 16 * Math.PI)]);
  }
  return [];
}
function hits(s, p, tol) {
  if (s.t === 'text') {
    const lines = s.text.split('\n'), w = Math.max(...lines.map(l => l.length)) * s.s * 0.55, h = lines.length * s.s * 1.25;
    return p[0] >= s.a[0] - tol && p[0] <= s.a[0] + w + tol && p[1] >= s.a[1] - tol && p[1] <= s.a[1] + h + tol;
  }
  const pts = outlinePts(s), t = tol + s.w / 2;
  if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < t;
  for (let i = 1; i < pts.length; i++) if (segDist(p, pts[i - 1], pts[i]) < t) return true;
  return false;
}

// ---- export: composite png ----------------------------------------------
export async function rasterize(strokes, { background, ratio = 0.6, grid = false, width = 1400 }) {
  let bg = null;
  if (background) { bg = await background(width); ratio = bg.height / bg.width || ratio; }
  const c = document.createElement('canvas');
  c.width = width; c.height = Math.round(width * ratio);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (bg) g.drawImage(bg, 0, 0, c.width, c.height);
  else if (grid) paintGrid(g, c.width, c.height);
  paint(g, strokes, c.width);
  return c;
}

export const roundStrokes = strokes => strokes.map(s => {
  const o = { ...s, w: r4(s.w) };
  if (s.p) o.p = s.p.map(q => [r4(q[0]), r4(q[1])]);
  if (s.a) o.a = s.a.map(r4);
  if (s.b) o.b = s.b.map(r4);
  if (s.s) o.s = r4(s.s);
  return o;
});

// ---- the interactive surface --------------------------------------------
export function createSurface({ value, onChange, readonly, background, ratio = 0.6, grid = false, marks = null, transparent = false, over = null }) {
  const wrap = el('div', 'draw');
  wrap.tabIndex = 0;
  const stage = el('div', 'draw-stage');
  const bgC = el('canvas'), mainC = el('canvas'), topC = el('canvas', 'draw-top');
  stage.append(bgC, mainC, topC);
  if (over) bgC.after(over); // author pins / covers sit between the background and the strokes
  let strokes = (value?.strokes || []).slice();
  const undo = [], redo = [];
  let W = 0, H = 0, dpr = 1, bgImg = null;

  const ctx = c => { const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return g; };
  const repaintMain = () => { const g = ctx(mainC); g.clearRect(0, 0, W, H); paint(g, strokes, W); if (marks) paintMarks(g, marks, W); };
  const repaintBg = () => {
    const g = ctx(bgC);
    if (transparent) { g.clearRect(0, 0, W, H); return; } // drawn over other content (notepad sheet)
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    if (bgImg) g.drawImage(bgImg, 0, 0, W, H); else if (grid) paintGrid(g, W, H);
  };
  const layout = () => {
    W = stage.clientWidth; if (!W) return;
    dpr = window.devicePixelRatio || 1; H = Math.round(W * ratio);
    stage.style.height = `${H}px`;
    for (const c of [bgC, mainC, topC]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    repaintBg(); repaintMain();
  };
  let lastBgW = 0;
  const loadBg = async () => {
    if (!background || !W || Math.abs(W - lastBgW) < 40) return;
    lastBgW = W;
    try { bgImg = await background(Math.round(W * dpr)); ratio = bgImg.height / bgImg.width || ratio; layout(); }
    catch (e) { stage.append(el('p', 'error', `Подложка не загрузилась: ${e.message}`)); }
  };
  new ResizeObserver(() => { layout(); loadBg(); }).observe(stage);

  const commit = next => {
    undo.push(strokes); redo.length = 0;
    strokes = next; repaintMain();
    onChange({ strokes });
  };
  const api = {
    undo() { if (!undo.length) return; redo.push(strokes); strokes = undo.pop(); repaintMain(); onChange({ strokes }); },
    redo() { if (!redo.length) return; undo.push(strokes); strokes = redo.pop(); repaintMain(); onChange({ strokes }); },
    clear() { if (strokes.length) commit([]); },
  };

  if (!readonly) {
    wrap.append(toolbar(api));
    const show = list => { const g = ctx(mainC); g.clearRect(0, 0, W, H); paint(g, list, W); };
    attachInput(stage, topC, () => ({ W, H, dpr, strokes, show }), commit);
    wrap.addEventListener('keydown', ev => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.target.tagName === 'TEXTAREA') return;
      const k = ev.key.toLowerCase();
      if (k === 'z' || k === 'я') { ev.preventDefault(); ev.shiftKey ? api.redo() : api.undo(); }
      if (k === 'y' || k === 'н') { ev.preventDefault(); api.redo(); }
    });
  } else topC.style.cursor = 'default';
  wrap.append(stage);
  return wrap;
}

// ---- pointer input: tools + lazy-brush stabilization ---------------------
function attachInput(stage, topC, view, commit) {
  let cur = null, brush = null, ptr = null, erased = null;
  const g = () => { const { dpr } = view(); const x = topC.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return x; };
  const pos = ev => { const r = topC.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  const norm = ([x, y]) => [x / view().W, y / view().W];

  const preview = () => {
    const { W, H } = view(), x = g();
    x.clearRect(0, 0, W, H);
    if (cur) paint(x, [cur], W);
    const lazy = (settings.tool === 'pen' || settings.tool === 'marker') && settings.stab > 0;
    if (lazy && ptr) {
      const b = brush || ptr;
      x.save(); x.strokeStyle = 'rgba(15,95,88,.45)'; x.setLineDash([3, 3]);
      x.beginPath(); x.arc(ptr[0], ptr[1], settings.stab * 3, 0, 7); x.stroke();
      x.beginPath(); x.moveTo(...b); x.lineTo(...ptr); x.stroke();
      x.restore();
    }
    if (settings.tool === 'eraser' && ptr) { x.save(); x.strokeStyle = '#9a3412'; x.beginPath(); x.arc(ptr[0], ptr[1], 9, 0, 7); x.stroke(); x.restore(); }
  };

  const eraseAt = p => {
    const n = norm(p), tol = 9 / view().W;
    const keep = erased.filter(s => !hits(s, n, tol));
    if (keep.length !== erased.length) { erased = keep; view().show(erased); }
  };

  topC.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    stage.parentElement.focus({ preventScroll: true });
    const p = pos(ev); ptr = p;
    const w = WIDTHS[settings.width] * (settings.tool === 'marker' ? 4 : 1);
    if (settings.tool === 'text') return placeText(p);
    topC.setPointerCapture(ev.pointerId);
    if (settings.tool === 'eraser') { erased = view().strokes.slice(); eraseAt(p); return; }
    if (settings.tool === 'pen' || settings.tool === 'marker') { brush = p; cur = { t: settings.tool, c: settings.color, w, p: [norm(p)] }; }
    else cur = { t: settings.tool, c: settings.color, w, a: norm(p), b: norm(p) };
    preview();
  });

  topC.addEventListener('pointermove', ev => {
    const list = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
    for (const e of (list.length ? list : [ev])) {
      const p = pos(e); ptr = p;
      if (erased) { eraseAt(p); continue; }
      if (!cur) continue;
      if (cur.p) {
        const R = settings.stab * 3, d = Math.hypot(p[0] - brush[0], p[1] - brush[1]);
        if (d > R) {
          const k = (d - R) / d;
          brush = [brush[0] + (p[0] - brush[0]) * k, brush[1] + (p[1] - brush[1]) * k];
          const last = cur.p[cur.p.length - 1], nb = norm(brush);
          if (Math.hypot(nb[0] - last[0], nb[1] - last[1]) * view().W > 0.7) cur.p.push(nb);
        }
      } else cur.b = norm(ev.shiftKey && cur.t !== 'rect' && cur.t !== 'ellipse' ? snap(cur.a, p) : p);
    }
    preview();
  });

  const snap = (a, p) => { // shift: lines at multiples of 45°
    const W = view().W, ax = a[0] * W, ay = a[1] * W, dx = p[0] - ax, dy = p[1] - ay;
    const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(dx, dy);
    return [ax + L * Math.cos(ang), ay + L * Math.sin(ang)];
  };

  const end = () => {
    if (erased) { if (erased.length !== view().strokes.length) commit(erased); erased = null; }
    else if (cur) {
      const tiny = cur.a && Math.hypot(cur.b[0] - cur.a[0], cur.b[1] - cur.a[1]) * view().W < 3;
      if (!tiny) commit([...view().strokes, cur]);
      cur = null; brush = null;
    }
    preview();
  };
  topC.addEventListener('pointerup', end);
  topC.addEventListener('pointercancel', end);
  topC.addEventListener('pointerleave', () => { if (!cur && !erased) { ptr = null; preview(); } });

  function placeText(p) {
    const ta = el('textarea', 'draw-text');
    const size = Math.max(14, WIDTHS[settings.width] * 4500);
    ta.style.left = `${p[0]}px`; ta.style.top = `${p[1]}px`;
    ta.style.fontSize = `${size}px`; ta.style.color = settings.color;
    ta.rows = 1; ta.placeholder = 'текст, Ctrl+Enter';
    stage.append(ta);
    setTimeout(() => ta.focus());
    let done = false;
    const fin = ok => {
      if (done) return; done = true;
      const text = ta.value.replace(/\s+$/, '');
      ta.remove();
      if (ok && text) commit([...view().strokes, { t: 'text', c: settings.color, w: 0, s: size / view().W, a: norm([p[0] + 2, p[1] + 2]), text }]);
    };
    ta.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') fin(false);
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) fin(true);
    });
    ta.addEventListener('input', () => { ta.rows = ta.value.split('\n').length; });
    ta.addEventListener('blur', () => fin(true));
  }
}
