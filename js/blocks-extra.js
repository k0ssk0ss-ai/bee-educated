// Order / match tasks, plus the per-task extras: confidence and hints with usage tracking.
// State keys: value under b.id; confidence under `${id}:conf`; opened hints under `${id}:hints`.
import { el, renderMd, hash } from './md.js';
import { dots, snap, pOf, ready } from './cells.js';

export const LETTERS = 'АБВГДЕЖЗИКЛМН';
// confidence scale 1–5 (older saves used words: mapped on read)
export const CONF = { 1: 'наугад', 2: 'скорее наугад', 3: '50 на 50', 4: 'почти точно', 5: 'точно знаю' };
export const confLevel = v => ({ guess: 1, unsure: 3, sure: 5 })[v] ?? (v >= 1 && v <= 5 ? Number(v) : null);
const answered = v => v != null && (Array.isArray(v) ? v.length > 0 : typeof v === 'object' ? Object.values(v).some(x => x != null && String(x).trim() !== '' && !(typeof x === 'object' && !Object.keys(x).length)) : String(v).trim() !== '');

function rng(seed) { // mulberry32
  let a = parseInt(hash(seed), 36) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// stable per seed; never returns the authored order for 2+ items (that would give the answer away)
export function shuffled(seed, list, { allowSame = true } = {}) {
  const a = list.slice(), r = rng(seed);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (!allowSame && a.length > 1 && a.every((x, i) => x === list[i])) a.push(a.shift());
  return a;
}

// the order the student first sees (ids)
export const orderStart = (testId, b) => shuffled(`${testId}:${b.id}`, b.items.map(i => i.id), { allowSame: false });
// right column of a match task as shown (ids), lettered А, Б, …
export const matchRight = (testId, b) => (b.shuffle === false ? b.right.map(r => r.id) : shuffled(`${testId}:${b.id}:r`, b.right.map(r => r.id)));

export function order(b, ctx) {
  const byId = Object.fromEntries(b.items.map(i => [i.id, i]));
  let cur = ctx.get(b.id) || orderStart(ctx.testId, b);
  const box = el('div', 'order');
  const list = el('ol', 'order-list');
  const note = el('p', 'hint', ctx.get(b.id) ? '' : 'Перетащите строки мышью или двигайте стрелками. Если порядок уже верный, нажмите «Порядок такой».');
  const commit = ids => { cur = ids; ctx.set(b.id, ids); note.textContent = ''; keep.hidden = true; paint(); };
  let drag = null;
  function paint() {
    list.replaceChildren();
    cur.forEach((id, i) => {
      const li = el('li', 'order-item');
      li.dataset.id = id;
      li.append(el('span', 'order-n', String(i + 1)), el('span', 'md order-text', renderMd(byId[id]?.md ?? id, { inline: true })));
      if (!ctx.readonly) {
        li.draggable = true;
        const up = el('button', 'ghost order-mv', '↑'), dn = el('button', 'ghost order-mv', '↓');
        up.title = 'Выше'; dn.title = 'Ниже'; up.disabled = i === 0; dn.disabled = i === cur.length - 1;
        const mv = d => { const a = cur.slice(); [a[i], a[i + d]] = [a[i + d], a[i]]; commit(a); };
        up.onclick = () => mv(-1); dn.onclick = () => mv(1);
        li.append(up, dn);
        li.ondragstart = e => { drag = id; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; };
        li.ondragend = () => { drag = null; li.classList.remove('dragging'); };
        li.ondragover = e => { if (drag && drag !== id) { e.preventDefault(); li.classList.add('over'); } };
        li.ondragleave = () => li.classList.remove('over');
        li.ondrop = e => {
          e.preventDefault();
          const a = cur.filter(x => x !== drag);
          a.splice(a.indexOf(id) + (cur.indexOf(drag) < i ? 1 : 0), 0, drag);
          commit(a);
        };
      }
      list.append(li);
    });
  }
  const keep = el('button', 'ghost', 'Порядок такой');
  keep.onclick = () => commit(cur.slice());
  keep.hidden = ctx.readonly || !!ctx.get(b.id);
  paint();
  box.append(el('div', 'order-end', '↑ сверху: ' + (b.top || 'первое')), list, el('div', 'order-end', '↓ снизу: ' + (b.bottom || 'последнее')), note, keep);
  return box;
}

export function match(b, ctx) {
  const right = matchRight(ctx.testId, b), rById = Object.fromEntries(b.right.map(r => [r.id, r]));
  const val = { ...(ctx.get(b.id) || {}) };
  const box = el('div', 'match');
  const letter = id => LETTERS[right.indexOf(id)];
  const rows = el('div', 'match-rows'), opts = el('div', 'match-right');
  let picked = null, drag = null; // picked: option chosen by click / keyboard, then a slot is clicked
  const slots = [];
  const assign = (lid, rid) => { if (rid) val[lid] = rid; else delete val[lid]; ctx.set(b.id, { ...val }); paint(); };
  function paint() {
    slots.forEach(([s, lid]) => {
      const v = val[lid];
      s.textContent = v ? letter(v) : '—';
      s.classList.toggle('filled', !!v);
      s.classList.toggle('ready', !!picked);
      s.title = picked ? 'Поставить сюда ' + letter(picked) : v ? 'Нажмите, чтобы убрать' : 'Перетащите сюда букву справа';
    });
    opts.querySelectorAll('.match-opt').forEach(o => o.classList.toggle('picked', o.dataset.id === picked));
  }
  b.left.forEach((l, i) => {
    const row = el('div', 'match-row');
    const s = el('button', 'match-slot'); s.type = 'button'; s.disabled = ctx.readonly;
    s.onclick = () => { if (picked) { const p = picked; picked = null; assign(l.id, p); } else if (val[l.id]) assign(l.id, null); };
    s.ondragover = e => { if (drag) { e.preventDefault(); s.classList.add('over'); } };
    s.ondragleave = () => s.classList.remove('over');
    s.ondrop = e => { e.preventDefault(); s.classList.remove('over'); picked = null; assign(l.id, drag); };
    slots.push([s, l.id]);
    row.append(el('span', 'order-n', String(i + 1)), el('span', 'md match-l', renderMd(l.md, { inline: true })), s);
    rows.append(row);
  });
  right.forEach((id, k) => {
    const o = el('button', 'match-opt'); o.type = 'button'; o.dataset.id = id; o.disabled = ctx.readonly;
    o.append(el('span', 'letter', LETTERS[k]), el('span', 'md', renderMd(rById[id].md, { inline: true })));
    if (!ctx.readonly) {
      o.draggable = true;
      o.ondragstart = e => { drag = id; e.dataTransfer.setData('text/plain', LETTERS[k]); e.dataTransfer.effectAllowed = 'copy'; };
      o.ondragend = () => { drag = null; };
      o.onclick = () => { picked = picked === id ? null : id; paint(); };
    }
    opts.append(o);
  });
  paint();
  box.append(rows, opts);
  if (!ctx.readonly) box.append(el('p', 'hint', 'Перетащите вариант справа в окошко строки или нажмите вариант, потом окошко. Нажатие на заполненное окошко очищает его.'));
  if (b.right.length > b.left.length) box.append(el('p', 'hint', 'Справа есть лишние варианты.'));
  if (b.right.length < b.left.length) box.append(el('p', 'hint', 'Один вариант справа может подходить к нескольким строкам.'));
  return box;
}

// confidence chips + hints under a task
export function extras(b, ctx) {
  const wrap = el('div', 'task-extras');
  if (b.hints?.length) {
    const opened = ctx.get(`${b.id}:hints`) || [];
    const box = el('div', 'hints');
    const btn = el('button', 'ghost hint-btn');
    const paint = () => {
      box.replaceChildren();
      opened.forEach((h, k) => box.append(el('div', 'md hint-box', `<b>Подсказка ${k + 1}.</b> ${renderMd(b.hints[k], { inline: true })}`)));
      const left = b.hints.length - opened.length;
      btn.textContent = `Подсказка ${opened.length + 1} из ${b.hints.length}`;
      btn.hidden = ctx.readonly || left === 0;
    };
    btn.onclick = () => { opened.push({ at: Date.now() }); ctx.set(`${b.id}:hints`, opened.slice()); paint(); };
    paint();
    wrap.append(box, btn);
  }
  return wrap.childElementCount ? wrap : null;
}

// Confidence 1–5: five growing pixel dots, a click on a dot sets the level, the word after them says it.
// Appears once the task has an answer: in single choice inside the picked option, elsewhere under the card.
// The word has a fixed width so the dots never move when it changes.
export function attachConf(card, b, ctx) {
  const key = `${b.id}:conf`;
  const row = el('div', 'conf');
  const cv = el('canvas', 'px conf-dots');
  cv.setAttribute('role', 'slider'); cv.setAttribute('aria-label', 'Насколько уверены'); cv.setAttribute('aria-valuemin', '1'); cv.setAttribute('aria-valuemax', '5');
  cv.tabIndex = ctx.readonly ? -1 : 0;
  const word = el('span', 'conf-w');
  row.append(cv, word);
  const home = el('div', 'task-extras conf-home');
  const set = n => { ctx.set(key, confLevel(ctx.get(key)) === n ? null : n); paint(); };
  cv.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    if (ctx.readonly) return;
    const x = e.offsetX / pOf(cv), spans = dots(document.createElement('canvas'), 0);
    set(spans.findIndex(([a, z]) => x >= a && x < z) + 1 || 5);
  };
  cv.onkeydown = e => {
    if (ctx.readonly) return;
    const v = confLevel(ctx.get(key)) || 0, d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (d) { e.preventDefault(); ctx.set(key, Math.min(5, Math.max(1, v + d))); paint(); }
  };
  function paint() {
    const v = confLevel(ctx.get(key));
    word.textContent = v ? CONF[v] : 'уверены?';
    cv.setAttribute('aria-valuenow', String(v || 0)); cv.setAttribute('aria-valuetext', v ? CONF[v] : 'не отмечено');
    const has = answered(ctx.get(b.id));
    row.hidden = !has;
    const spot = b.type === 'choice' && !b.multiple ? card.querySelector('.option:has(input:checked)') : null;
    (spot || home).append(row);
    home.hidden = !home.querySelector('.conf:not([hidden])');
    ready.then(() => { dots(cv, v || 0); if (cv.isConnected) snap(row); });
  }
  card.append(home);
  // answers change through many controls: re-check after each interaction
  const later = () => setTimeout(paint, 0);
  card.addEventListener('change', later); card.addEventListener('input', later); card.addEventListener('click', later);
  card.addEventListener('drop', later);
  paint();
}
