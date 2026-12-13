// Structural checks of a test + key in the browser. Mirror of tools/validate.py (and tools/diagram.py)
// for what a chat reply can hold: no files, so image / pdf / video blocks are refused here.
// Both run the cases in tests/fixtures/import_cases.json; messages are the same, word for word.
import { compile } from './expr.js';
import { diagramTexts, DIAGRAM_KINDS } from './diagram.js';

const MATERIAL = new Set(['text', 'image', 'pdf', 'note', 'video', 'graph', 'diagram', 'chart', 'quote']);
const TASKS = new Set(['choice', 'cloze', 'open', 'draw', 'order', 'match']);
const GATES = ['free', 'after_submit', 'after_review'];
const KINDS = ['latex', 'template', 'text'];
const ID = /^[A-Za-z0-9-]+$/;
const BLANK = /\[\[([A-Za-z0-9-]+)\]\]/g;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const blanksOf = s => [...String(s ?? '').matchAll(BLANK)].map(m => m[1]);
const pyList = a => `[${a.map(x => `'${x}'`).join(', ')}]`; // Python's repr of a list of strings

const asList = v => (Array.isArray(v) ? v.map(String) : String(v ?? '').split(/\s*(?:→|->|;|\n)\s*/)).map(x => x.trim()).filter(Boolean);

function texts(b) { // tools/diagram.py texts(): a child named again stays twice, like there
  if (b.kind === 'tree') {
    const lines = Array.isArray(b.items) ? b.items : String(b.items ?? '').split('\n');
    return lines.flatMap(ln => {
      const s = String(ln), i = s.indexOf(':');
      const head = (i < 0 ? s : s.slice(0, i)).trim(), rest = i < 0 ? '' : s.slice(i + 1);
      return [head, ...rest.split(rest.includes(';') ? ';' : ',').map(x => x.trim()).filter(Boolean)];
    });
  }
  return b.kind === 'venn' ? [...(b.sets || []).map(String), ...asList(b.left), ...asList(b.both), ...asList(b.right)] : diagramTexts(b);
}

export function normalize(b) { // tools/diagram.py normalize()
  if (isObj(b) && b.type === 'diagram' && texts(b).some(t => blanksOf(t).length)) return { ...b, type: 'cloze', md: texts(b).join(' | '), diagram: true };
  return b;
}

function num(v) {
  if (typeof v === 'boolean') return null;
  if (typeof v === 'number') return v;
  const s = String(v).replace(',', '.').replace('−', '-').replace(/ /g, '');
  return s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s) : null;
}

function checkDiagram(b, bw, err) {
  const t = b.type;
  if (t === 'quote' && !String(b.md ?? '').trim()) err(`${bw}: нет текста цитаты (md)`);
  if (t === 'chart') {
    if (!['bar', 'line'].includes(b.kind ?? 'bar')) err(`${bw}: kind — bar или line`);
    const rows = b.rows;
    if (!(Array.isArray(rows) && rows.length >= 3 && rows.every(Array.isArray))) {
      err(`${bw}: rows — шапка и хотя бы 2 строки: [["Год","Ряд"],[2019,1],[2020,2]]`);
      return;
    }
    const w = rows[0].length;
    if (w < 2) err(`${bw}: в шапке нужна колонка категорий и хотя бы один ряд`);
    rows.slice(1).forEach((r, i) => {
      if (r.length !== w) err(`${bw}: строка ${i + 2} — ${r.length} ячеек, а в шапке ${w}`);
      else if (r.slice(1).some(v => num(v) === null)) err(`${bw}: строка ${i + 2} — значения должны быть числами`);
    });
  }
  if (t === 'diagram' || (t === 'cloze' && b.diagram)) {
    const k = b.kind;
    if (!DIAGRAM_KINDS.includes(k)) { err(`${bw}: kind — одно из ${[...DIAGRAM_KINDS].sort().join(', ')}`); return; }
    if (k === 'table') {
      const rows = b.rows;
      if (!(Array.isArray(rows) && rows.length >= 2 && rows.every(r => Array.isArray(r) && r.length === rows[0].length))) err(`${bw}: rows — список строк одинаковой длины, первая — шапка`);
    } else if (k === 'venn') {
      if (!(Array.isArray(b.sets) && b.sets.length === 2)) err(`${bw}: sets — два названия ["A", "B"]`);
      if (!(asList(b.left).length && asList(b.right).length)) err(`${bw}: заполните left и right (both — общее)`);
    } else if (texts(b).length < 2) err(`${bw}: в items нужно хотя бы 2 элемента`);
    if (t === 'diagram' && blanksOf(texts(b).join(' ')).length && !b.id) err(`${bw}: в схеме есть пропуски — нужен "id" и ключ`);
  }
}

// same as autoStep in js/templates.js (kept here so this module stays importable on its own)
const autoStep = range => { if (range <= 40) return 1; for (let m = 1; ; m *= 10) for (const s of [1, 2, 5]) if (range / (s * m) <= 20) return s * m; };

function checkAxes(ax, where, err) {
  for (const k of ['x', 'y']) {
    const r = ax[k] ?? [-5, 5];
    if (!(Array.isArray(r) && r.length === 2 && r.every(isNum) && r[0] < r[1])) err(`${where}.${k} — [от, до], от < до`);
    else if ((r[1] - r[0]) / ((k === 'y' ? ax.ystep : null) || ax.step || autoStep(r[1] - r[0])) > 40) err(`${where}.${k} — больше 40 делений, увеличьте step`);
  }
  const fn = (src, w) => {
    try { compile(src); } catch (e) {
      err(`${where}: ${w} «${src}» — ${e.message} (можно: числа, x, + - * / ^, скобки, sqrt abs exp ln log sin cos tan, pi, e)`);
    }
  };
  (ax.curves || []).forEach((c, i) => {
    if (!isObj(c) || typeof c.fn !== 'string') err(`${where}: curves[${i}] — {"fn": "формула от x", "label": …}`);
    else fn(c.fn, `curves[${i}].fn`);
  });
  (ax.points || []).forEach((p, i) => {
    if (!(Array.isArray(p) && [2, 3].includes(p.length) && isNum(p[0]) && isNum(p[1]))) err(`${where}: points[${i}] — [x, y] или [x, y, "подпись"]`);
  });
  (ax.lines || []).forEach((l, i) => {
    if (!(isObj(l) && (isNum(l.x) || isNum(l.y)))) err(`${where}: lines[${i}] — {"x": число} или {"y": число}`);
  });
  (ax.fill || []).forEach((f, i) => {
    if (!(isObj(f) && typeof f.fn === 'string' && isNum(f.from) && isNum(f.to))) { err(`${where}: fill[${i}] — {"fn": …, "from": число, "to": число, "to_fn"?: …}`); return; }
    fn(f.fn, `fill[${i}].fn`);
    if (f.to_fn != null) fn(String(f.to_fn), `fill[${i}].to_fn`);
  });
}

function idsList(lst, n, where, err) {
  if (!Array.isArray(lst) || lst.length < n) return err(`${where}: нужно хотя бы ${n} элемента`);
  const ids = lst.filter(isObj).map(x => x.id);
  if (ids.length !== lst.length || new Set(ids).size !== ids.length || !ids.every(i => typeof i === 'string' && ID.test(i))) err(`${where}: у каждого элемента уникальный id из латиницы/цифр`);
  if (!lst.filter(isObj).every(x => typeof x.md === 'string' && x.md.trim())) err(`${where}: у каждого элемента непустой md`);
}

export function checkPattern(p) { // tools/match.py check_pattern
  if (!p.includes('*')) return null;
  const head = String(p).replace(/ё/g, 'е').toLowerCase().trim().split(/\s+/).join(' ').split('*')[0];
  return head && head.replace(/[^a-zа-я0-9]/g, '').length >= 3 && !head.endsWith(' ') ? null : `шаблон «${p}»: перед * нужно хотя бы 3 буквы слова`;
}

function checkKey(test, tasks, key, err) {
  if (key.test_id !== test.id) err(`ключ для «${key.test_id}», а тест «${test.id}»`);
  for (const [i, k] of Object.entries(key.items || {})) {
    const b = tasks.get(i);
    if (!b) { err(`ключ: задания ${i} нет в тесте`); continue; }
    if (b.type === 'choice') {
      const oids = new Set(b.options.map(o => o.id));
      const bad = (k.correct || []).filter(x => !oids.has(x));
      if (bad.length || !k.correct?.length) err(`ключ ${i}: correct ${bad.length ? pyList([...new Set(bad)].sort()) : 'пуст'} — не id вариантов`);
      if (!b.multiple && (k.correct || []).length > 1) err(`ключ ${i}: у выбора одного несколько верных`);
    }
    if (b.type === 'cloze') {
      const found = [...new Set(blanksOf(b.md))].sort(), have = Object.keys(k.blanks || {}).sort();
      if (found.join() !== have.join()) err(`ключ ${i}: пропуски ключа ${pyList(have)} ≠ тексту ${pyList(found)}`);
      for (const [bid, acc] of Object.entries(k.blanks || {})) {
        if (!Array.isArray(acc) || !acc.length || !acc.every(v => typeof v === 'string' && v.trim())) { err(`ключ ${i}.${bid}: список допустимых ответов (непустые строки)`); continue; }
        for (const v of acc) { const e = checkPattern(v); if (e) err(`ключ ${i}.${bid}: ${e}`); }
      }
    }
    if (b.type === 'order' && [...(k.correct || [])].sort().join() !== b.items.map(x => x.id).sort().join()) err(`ключ ${i}: correct должен перечислять все id items ровно по разу`);
    if (b.type === 'match') {
      const c = k.correct ?? {}, lids = new Set(b.left.map(x => x.id)), rids = new Set(b.right.map(x => x.id));
      if (!isObj(c) || Object.keys(c).length !== lids.size || !Object.keys(c).every(x => lids.has(x)) || !Object.values(c).every(x => rids.has(x))) err(`ключ ${i}: correct — {id слева: id справа} для каждого левого`);
    }
  }
  for (const i of [...tasks.keys()].map(String).sort()) if (!(i in (key.items || {}))) err(`ключ: нет ответа для ${i}`);
}

// -> {errors, tasks: Map id → block}
export function validate(test0, key) {
  const errors = [], err = e => errors.push(e), ids = new Set(), tasks = new Map();
  const test = { ...test0, pages: Array.isArray(test0.pages) ? test0.pages.map(p => (isObj(p) && Array.isArray(p.blocks) ? { ...p, blocks: p.blocks.map(normalize) } : p)) : test0.pages };
  for (const f of ['id', 'title', 'pages']) if (!(f in test)) err(`нет поля ${f}`);
  if (!['open', 'closed'].includes(test.mode ?? 'open')) err('mode должен быть open или closed');
  const uid = (i, where) => {
    if (typeof i !== 'string' || !ID.test(i)) err(`${where}: id «${i ?? 'None'}» — только латиница, цифры и дефис`);
    else if (ids.has(i)) err(`${where}: id «${i}» повторяется`);
    ids.add(i);
  };
  const palette = (pal, where) => {
    if (pal == null) return;
    if (!Array.isArray(pal)) { err(`${where}: palette должен быть списком`); return; }
    pal.forEach((e, k) => { if (!isObj(e) || !KINDS.includes(e.kind) || !e.insert) err(`${where}: palette[${k}] — нужен kind (${KINDS.join('/')}) и insert`); });
  };
  palette(test.palette, 'тест');
  (test.pages || []).forEach((p, pi) => {
    const pw = `страница ${pi + 1}`;
    uid(p.id, pw);
    if (!GATES.includes(p.gate ?? 'free')) err(`${pw}: gate «${p.gate}» не из ['after_review', 'after_submit', 'free']`);
    palette(p.palette, pw);
    (p.blocks || []).forEach((b, bi) => {
      const t = b.type, bw = `${pw}, блок ${bi + 1} (${t ?? 'None'})`;
      if (!MATERIAL.has(t) && !TASKS.has(t)) { err(`${bw}: неизвестный тип`); return; }
      if (['image', 'pdf', 'video'].includes(t)) err(`${bw}: файлов и видео в тесте из чата нет — уберите блок`);
      checkDiagram(b, bw, err);
      if (t === 'graph') {
        if (!('x' in b) || !('y' in b)) err(`${bw}: у графика нужны x и y — [от, до]`);
        checkAxes(b, bw, err);
      }
      if (t === 'text' && !b.md) err(`${bw}: нет md`);
      if (!['always', 'after_submit', 'after_review'].includes(b.show ?? 'always')) err(`${bw}: show — always / after_submit / after_review`);
      if (b.show && TASKS.has(t)) err(`${bw}: show только для материала, не для заданий`);
      if (t === 'draw' && b.bg) {
        const bg = b.bg;
        if ('src' in bg || 'file' in bg) err(`${bw}: файлов в тесте из чата нет — подложка только axes или numberline`);
        else if ('axes' in bg) checkAxes(isObj(bg.axes) ? bg.axes : {}, `${bw}: bg.axes`, err);
        else if ('numberline' in bg) { const nl = isObj(bg.numberline) ? bg.numberline : {}; if (!((nl.from ?? -5) < (nl.to ?? 5))) err(`${bw}: bg.numberline — from < to`); }
        else err(`${bw}: bg — {"src": …}, {"file", "page", "rect"}, {"axes": …} или {"numberline": …}`);
      }
      if (['draw', 'open'].includes(t) && b.ratio != null && !(b.ratio >= 0.1 && b.ratio <= 3)) err(`${bw}: ratio (высота/ширина) в пределах 0.1..3`);
      if (TASKS.has(t)) { uid(b.id, bw); tasks.set(b.id, b); palette(b.palette, bw); }
      if (t === 'choice') {
        const opts = b.options || [];
        if (opts.length < 2) err(`${bw}: нужно хотя бы 2 варианта`);
        const oids = opts.map(o => o?.id);
        if (new Set(oids).size !== oids.length || !oids.every(o => typeof o === 'string' && ID.test(o))) err(`${bw}: id вариантов должны быть уникальны и из латиницы/цифр`);
      }
      if (t === 'cloze') {
        const found = blanksOf(b.md);
        if (!found.length) err(`${bw}: в md нет пропусков [[id]]`);
        if (new Set(found).size !== found.length) err(`${bw}: пропуски повторяются`);
        for (const m of String(b.md ?? '').match(/\$[^$]*\$/g) || []) if (blanksOf(m).length) err(`${bw}: пропуск внутри формулы $…$ не станет полем — вынесите его за $: "$x =$ [[x]]"`);
        for (const extra of Object.keys(b.blanks || {})) if (!found.includes(extra)) err(`${bw}: blanks.${extra} нет в тексте`);
      }
      if (TASKS.has(t)) {
        const h = b.hints;
        if (h != null && !(Array.isArray(h) && h.length && h.every(x => typeof x === 'string' && x.trim()))) err(`${bw}: hints — непустой список строк`);
        if (typeof (b.confidence ?? true) !== 'boolean') err(`${bw}: confidence — true/false`);
      }
      if (t === 'order') {
        idsList(b.items, 2, `${bw}: items`, err);
        for (const end of ['top', 'bottom']) if (end in b && !(typeof b[end] === 'string' && b[end].trim())) err(`${bw}: ${end} — непустая строка (подпись края списка)`);
      }
      if (t === 'match') { idsList(b.left, 2, `${bw}: left`, err); idsList(b.right, 2, `${bw}: right`, err); }
      if (t === 'open' && !['text', 'formula'].includes(b.format ?? 'text')) err(`${bw}: format text или formula`);
    });
  });
  if (key) checkKey(test, tasks, key, err);
  return { errors, tasks };
}
