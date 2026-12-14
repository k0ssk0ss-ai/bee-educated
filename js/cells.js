// Pixel art of the site: comb cells, strips, the results heap, confidence dots, the home picture.
// States: ok (right and sure), part, guess (right but guessed), wrong, self (check yourself), none (no answer).
// Rule: one art pixel P per screen, every canvas snapped onto the page-wide P grid.
export const INK = '#23193a', W = '#ffffff', LIME = '#d6ec92', V = '#6a3fd1', VL = '#c3b0f0';
// 7x8 pointy hex with a 1-pixel tip: odd width, so a row above sits exactly 3 pixels over and neighbours share edges
const HEX = ['...#...', '.##f##.', '#fffff#', '#fffff#', '#fffff#', '#fffff#', '.##f##.', '...#...'];
const DX = 6, DY = 5, OFF = 3;
const K = {
  ok: [INK, () => V], part: [INK, (x, y) => (y >= 4 ? V : W)], guess: [INK, () => LIME], wrong: [INK, () => W],
  self: [INK, (x, y) => (x === 3 && (y === 3 || y === 4) ? V : W)], none: [VL, () => null],
};
const phone = typeof matchMedia !== 'undefined' ? matchMedia('(max-width: 700px)') : { matches: false };
export const pOf = el => (phone.matches ? 4 : +(el.closest('[data-p]')?.dataset.p || 4));

function canvas(cv, w, h) {
  const k = pOf(cv); cv.width = w; cv.height = h; cv.style.width = w * k + 'px'; cv.style.height = h * k + 'px';
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, w, h); return c;
}
const cell = (c, ox, oy, k) => HEX.forEach((r, y) => [...r].forEach((ch, x) => {
  if (ch === '.') return; const col = ch === '#' ? K[k][0] : K[k][1](x, y);
  if (col) { c.fillStyle = col; c.fillRect(ox + x, oy + y, 1, 1); }
}));

// a strip of cells sharing outline columns; light outlines first so a dark outline always wins
export function strip(cv, ks) {
  const c = canvas(cv, ks.length * DX + 1, 8);
  ks.map((k, i) => [k, i]).sort((a, b) => (b[0] === 'none') - (a[0] === 'none')).forEach(([k, i]) => cell(c, i * DX, 0, k));
  cv.dataset.n = ks.length;
}
// «Мои тесты»: sorted by state; past 16 cells the row keeps each state's share (largest remainder)
const ORDER = ['ok', 'part', 'self', 'guess', 'wrong', 'none'];
export function shareStrip(cv, ks, max = 16) {
  let out = ORDER.flatMap(k => ks.filter(x => x === k));
  if (ks.length > max) {
    const cnt = ORDER.map(k => ks.filter(x => x === k).length), raw = cnt.map(c => c * max / ks.length), n = raw.map(Math.floor);
    raw.map((r, i) => [r - n[i], i]).sort((a, b) => b[0] - a[0]).slice(0, max - n.reduce((a, b) => a + b, 0)).forEach(([, i]) => n[i]++);
    out = ORDER.flatMap((k, i) => Array(n[i]).fill(k));
  }
  strip(cv, out);
}
// the summary heap: rows w, w-1, … from the bottom, task 1 bottom-left; returns cell boxes for clicks
export function heap(cv, ks) {
  let w = 1; while (w * (w + 1) / 2 < ks.length) w++;
  const rows = []; let n = 0;
  for (let r = w; r > 0 && n < ks.length; r--) { rows.push(ks.slice(n, n + r)); n += r; }
  const H = 8 + (rows.length - 1) * DY + 1, c = canvas(cv, w * DX + 3, H), boxes = []; let t = 0;
  rows.forEach((row, i) => row.forEach((k, j) => boxes.push([1 + i * OFF + j * DX, H - 9 - i * DY, t++, k])));
  [...boxes].sort((a, b) => (b[3] === 'none') - (a[3] === 'none')).forEach(([x, y, , k]) => cell(c, x, y, k));
  c.fillStyle = INK; c.fillRect(0, H - 1, w * DX + 3, 1);
  return boxes;
}
// confidence 1–5: growing round dots (d 2..6), violet up to the level; returns dot x-ranges for clicks
export function dots(cv, lv) {
  const c = canvas(cv, 28, 6), spans = []; let x = 0;
  [2, 3, 4, 5, 6].forEach((d, i) => {
    c.fillStyle = i < lv ? V : VL;
    for (let yy = 0; yy < d; yy++) for (let xx = 0; xx < d; xx++)
      if (!(d >= 4 && (xx === 0 || xx === d - 1) && (yy === 0 || yy === d - 1))) c.fillRect(x + xx, 6 - d + yy, 1, 1);
    spans.push([x - 1, x + d + 1]); x += d + 2;
  });
  return spans;
}
// home art (mock 13): the heap of mock 8 with the bee flying left, towards the heading
const bee = typeof Image !== 'undefined' ? new Image() : null;
if (bee) bee.src = new URL('../icons/bee.svg', import.meta.url).href;
export const ready = bee ? Promise.all([bee.decode().catch(() => {}), document.fonts.ready]) : Promise.resolve();
export function homeArt(cv) {
  const c = canvas(cv, 42, 26);
  [[26, 17, 'none'], [8, 17, 'ok'], [14, 17, 'wrong'], [20, 17, 'part'], [11, 12, 'guess'], [17, 12, 'ok'], [23, 12, 'self'], [14, 7, 'ok'], [20, 7, 'part']]
    .forEach(([x, y, k]) => cell(c, x, y, k));
  c.fillStyle = INK; c.fillRect(5, 25, 31, 1);
  c.fillStyle = VL; [[17, 2], [20, 4], [23, 3]].forEach(([x, y]) => c.fillRect(x, y, 1, 1));
  c.save(); c.translate(14, 0); c.scale(-1, 1); c.drawImage(bee, 0, 0, 13, 10); c.restore();
}
export function beeFly(cv) {
  const c = canvas(cv, 17, 11);
  c.save(); c.translate(13, 1); c.scale(-1, 1); c.drawImage(bee, 0, 0, 13, 10); c.restore();
  c.fillStyle = VL; [[14, 6], [16, 4]].forEach(([x, y]) => c.fillRect(x, y, 1, 1));
}
export function snap(root = document) {
  root.querySelectorAll('canvas.px').forEach(cv => {
    cv.style.transform = ''; const k = pOf(cv), r = cv.getBoundingClientRect(), x = r.left + scrollX, y = r.top + scrollY;
    cv.style.transform = `translate(${(k - x % k) % k}px, ${(k - y % k) % k}px)`;
  });
}

// the same cell as inline SVG, for lists and legends: w = 28 → one art pixel = 4 px
export function cellSvg(k, w = 28) {
  const [edge, fill] = K[k] || K.none;
  let r = '';
  HEX.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const c = ch === '#' ? edge : fill(x, y);
    if (c) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`;
  }));
  return `<svg viewBox="0 0 7 8" width="${w}" height="${w * 8 / 7}" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
}
// verdict of a review item (js/review.js) → cell state; a right answer marked «наугад» is a guess
export function verdictKind(verdict, conf) {
  if (verdict === 'correct') return conf != null && conf <= 2 ? 'guess' : 'ok';
  return { partial: 'part', wrong: 'wrong', self: 'self' }[verdict] || 'none';
}
