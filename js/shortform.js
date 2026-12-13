// Short form of an AI chat reply -> the full testshell/1 format. Mirror of tools/shortform.py
// (the rules are described there); both run the cases in tests/fixtures/import_cases.json.
const LAT = 'abcdefghijklm';
const RUS = 'абвгдежзиклмн';
const HOMO = { с: 'c', е: 'e', о: 'o' }; // look-alike Cyrillic typed for Latin ids
const BLANK_ANY = /\[\[(.+?)\]\]/g;
const TASKS = new Set(['choice', 'cloze', 'open', 'draw', 'order', 'match']);
const DIAGRAM_FIELDS = ['items', 'rows', 'sets', 'left', 'both', 'right'];
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const parses = s => { try { JSON.parse(s); return true; } catch { return false; } };

// -> [text, notes]: single backslashes inside $…$, then (only if still broken) // comments and trailing commas
export function repair(raw) {
  const notes = [];
  const fixed = raw.replace(/\$[^$"\n]*\$/g, m => m.replace(/(?<!\\)\\(?=[A-Za-z{}()[\],;:!| ])/g, '\\\\'));
  if (fixed !== raw) notes.push('в формулах был одинарный \\ — удвоил');
  if (parses(fixed)) return [fixed, notes];
  const loose = fixed.replace(/^\s*\/\/[^\n]*$/gm, '').replace(/,(\s*[}\]])/g, '$1');
  if (loose !== fixed && parses(loose)) {
    notes.push('убрал комментарии / лишние запятые в JSON');
    return [loose, notes];
  }
  return [fixed, notes];
}

export function letterIndex(tok) {
  let t = String(tok).trim().toLowerCase().replace(/\)+$/, '').replace(/^[«»"' ]+|[«»"' ]+$/g, '');
  if ([...t].length !== 1) return null;
  if (RUS.includes(t)) return RUS.indexOf(t);
  t = HOMO[t] || t;
  return LAT.includes(t) ? LAT.indexOf(t) : null;
}

function splitKey(k) {
  const m = k.match(/^\s*([\s\S]*?)\s*(?:[:—–]|\s-\s)\s*([\s\S]*)$/);
  return m ? [m[1], m[2]] : [k, ''];
}

function choice(b, notes, where) {
  let opts = b.options || [];
  if (opts.length && opts.every(o => typeof o === 'string')) b.options = opts = opts.map((o, i) => ({ id: LAT[i], md: o }));
  opts.forEach((o, i) => {
    if (!isObj(o)) return;
    if (!('md' in o) && 'text' in o) { o.md = o.text; delete o.text; }
    if (!('id' in o)) o.id = i < LAT.length ? LAT[i] : `o${i}`;
  });
  const ids = opts.filter(isObj).map(o => o.id);
  const k = b.key;
  let raw, why;
  if (typeof k === 'string') [raw, why] = splitKey(k);
  else if (isObj(k)) ({ correct: raw, why } = k);
  else return;
  const toks = Array.isArray(raw) ? raw : String(raw ?? '').trim().split(/[,\s]+/);
  const out = toks.map(String).filter(t => t.trim()).map(t => {
    if (ids.includes(t)) return t;
    const n = letterIndex(t);
    return n !== null && n < ids.length ? ids[n] : t; // the validator names it
  });
  b.key = { correct: out, ...(why ? { why } : {}) };
  if (out.length > 1 && !b.multiple) {
    b.multiple = true;
    notes.push(`${where}: в ключе несколько верных — поставил «выбор нескольких»`);
  }
}

// [[answer|variant]] → [[bN]] in the given fields (nested lists too); -> {bN: [answers]}
function blanks(b, fields) {
  const found = {};
  const sub = s => s.replace(BLANK_ANY, (_, inner) => {
    const bid = `b${Object.keys(found).length + 1}`;
    found[bid] = inner.trim().split('|').map(v => v.trim()).filter(Boolean);
    return `[[${bid}]]`;
  });
  const walk = v => typeof v === 'string' ? sub(v) : Array.isArray(v) ? v.map(walk) : v;
  for (const f of fields) if (f in b) b[f] = walk(b[f]);
  return found;
}

function cloze(b, fields) {
  if (isObj(b.key) && b.key.blanks && Object.keys(b.key.blanks).length) return; // full form
  const found = blanks(b, fields);
  if (!Object.keys(found).length) return;
  b.key = { blanks: found };
  const sizes = {};
  for (const [bid, acc] of Object.entries(found)) {
    if (acc.length) sizes[bid] = { size: Math.min(30, Math.max(8, Math.max(...acc.map(a => a.length)) + 2)) };
  }
  b.blanks = { ...sizes, ...(b.blanks || {}) };
}

function order(b) {
  let items = b.items || [];
  if (items.length && items.every(x => typeof x === 'string')) b.items = items = items.map((x, i) => ({ id: `s${i + 1}`, md: x }));
  if (!(isObj(b.key) && b.key.correct?.length)) b.key = { correct: items.filter(isObj).map(x => x.id) };
  b.top ??= 'первым';
  b.bottom ??= 'последним';
}

function match(b) {
  const pairs = b.pairs;
  if (!Array.isArray(pairs)) return;
  delete b.pairs;
  const extra = b.extra ?? [];
  delete b.extra;
  const left = [], right = [], rid = new Map(), correct = {};
  const addRight = r => { if (!rid.has(r)) { rid.set(r, `r${rid.size + 1}`); right.push({ id: rid.get(r), md: r }); } };
  pairs.forEach((p, i) => {
    if (!(Array.isArray(p) && p.length === 2)) return;
    const lid = `l${i + 1}`;
    left.push({ id: lid, md: String(p[0]) });
    addRight(String(p[1]));
    correct[lid] = rid.get(String(p[1]));
  });
  for (const r of Array.isArray(extra) ? extra : [extra]) addRight(String(r));
  Object.assign(b, { left, right, key: { correct } });
}

function points(b, notes, where) {
  let k = b.key;
  if (typeof k === 'string') b.key = k = b.type === 'open' ? { answer: k } : { rubric: k };
  const rubric = isObj(k) ? k.rubric : null;
  if (typeof rubric !== 'string') return;
  const pts = [...rubric.matchAll(/(\d+)\s*б/g)].map(m => +m[1]);
  const sum = pts.reduce((a, x) => a + x, 0);
  if (pts.length && pts.every(x => x === 0 || x === 1) && sum > 0 && (b.points ?? 1) !== sum) {
    if ('points' in b) notes.push(`${where}: points ${b.points} → ${sum} по критериям`);
    b.points = sum;
  }
}

const hasBlank = v => /\[\[(.+?)\]\]/.test(JSON.stringify(v));

// in place; -> notes (what was guessed or corrected, for the import warnings)
export function expand(test) {
  const notes = [];
  test.schema ??= 'testshell/1';
  test.mode ??= 'open';
  test.title ??= 'Тест';
  if (!('math' in test)) test.math = JSON.stringify(test.pages ?? []).includes('$');
  const pages = Array.isArray(test.pages) ? test.pages : [];
  const used = new Set();
  for (const pg of pages) {
    if (!isObj(pg)) continue;
    used.add(pg.id);
    for (const b of pg.blocks || []) if (isObj(b)) used.add(b.id);
  }
  let n = 0;
  pages.forEach((pg, pi) => {
    if (!isObj(pg)) return;
    if (!pg.id) {
      let pid = `p${pi + 1}`;
      while (used.has(pid)) pid += 'x';
      pg.id = pid;
      used.add(pid);
    }
    (pg.blocks || []).forEach((b, bi) => {
      if (!isObj(b)) return;
      const t = b.type;
      if ('question' in b && !('prompt' in b)) { b.prompt = b.question; delete b.question; }
      if (t === 'text' && !('md' in b) && 'text' in b) { b.md = b.text; delete b.text; }
      if (t === 'diagram' && !('key' in b) && !hasBlank(DIAGRAM_FIELDS.map(f => b[f] ?? null))) return;
      if (!TASKS.has(t) && t !== 'diagram') return;
      if (!b.id) {
        n += 1;
        while (used.has(`q${n}`)) n += 1;
        b.id = `q${n}`;
        used.add(b.id);
      }
      const where = `страница ${pi + 1}, блок ${bi + 1}`;
      if (t === 'choice') choice(b, notes, where);
      else if (t === 'cloze') cloze(b, ['md']);
      else if (t === 'diagram') cloze(b, DIAGRAM_FIELDS);
      else if (t === 'order') order(b);
      else if (t === 'match') match(b);
      else points(b, notes, where);
    });
  });
  return notes;
}

// form feed / backspace in texts = a single backslash that slipped through outside $…$
export function controlChars(v) {
  if (typeof v === 'string') return /[\x08\x0c]/.test(v);
  if (Array.isArray(v)) return v.some(controlChars);
  if (isObj(v)) return Object.values(v).some(controlChars);
  return false;
}
