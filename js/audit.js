// Heuristic audit of a test + key for item-writing defects that let a student guess without knowing
// (Haladyna, Downing & Rodriguez 2002). Warnings only. Mirror of tools/audit.py, same messages.
// Python's \b is Unicode-aware, JS's is not: word edges are spelled out with \p{L}.
const EDGE_L = '(?<![\\p{L}\\p{N}_])', EDGE_R = '(?![\\p{L}\\p{N}_])';
const ABSOLUTES = new RegExp(`${EDGE_L}(всегда|никогда|только|исключительно|все без исключения|ни один|кажд(?:ый|ое|ая|ую|ого|ом|ой)|люб(?:ой|ое|ая|ую|ого|ом)|полностью|целиком|always|never|only)${EDGE_R}`, 'iu');
const VISUAL = new Set(['diagram', 'chart', 'graph', 'draw', 'image', 'svg']); // blocks the shell draws
const NONE_ALL = /(все|ничего|ни один) из (вышеперечисленн|перечисленн)|все ответы верны|нет верного|all of the above|none of the above/iu;
const WORD = /[A-Za-zА-Яа-яЁё]{5,}/g;
const TEX = /\$[^$]*\$/g;
const RAW_MATH = new RegExp(`[A-Za-z0-9)]\\^|\\\\(frac|sqrt|cdot|ne|le|ge)${EDGE_R}|[a-z]_\\d`, 'u');
const RUBRIC_PTS = /(\d+)\s*б\./g;
// CJK, kana, Hangul, Arabic, Hebrew, Thai, Devanagari: never meant in a Russian test, a model slip
const ALIEN = /[֐-ۿऀ-ॿ฀-๿぀-ヿ㐀-鿿가-힯豈-﫿]+/g;

const plain = s => String(s || '').replace(TEX, ' F ').trim();
// compound options («36 м; 6 м/с; 2 с»): the key is the unique option whose parts are the most frequent ones
// (mirror of converges() in tools/audit.py). A decimal comma has no space after it, so «1,2 км» stays whole.
function converges(right, wrong) {
  const split = t => t.split(/[;,]\s+/).map(p => p.replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').toLowerCase());
  const opts = [split(right), ...wrong.map(split)], n = opts[0].length;
  if (n < 2 || opts.some(o => o.length !== n)) return false;
  const count = Array.from({ length: n }, () => new Map());
  for (const o of opts) o.forEach((p, j) => count[j].set(p, (count[j].get(p) || 0) + 1));
  const score = opts.map(o => o.reduce((a, p, j) => a + count[j].get(p), 0));
  return score[0] > Math.max(...score.slice(1));
}
const stems = s => new Set((plain(s).match(WORD) || []).map(w => w.toLowerCase().slice(0, 5)));

function foreign(test, key) {
  const out = [];
  const walk = (v, where) => {
    if (typeof v === 'string') for (const m of v.match(ALIEN) || []) out.push([where, m]);
    else if (Array.isArray(v)) v.forEach(x => walk(x, where));
    else if (v && typeof v === 'object') Object.values(v).forEach(x => walk(x, where));
  };
  for (const p of test.pages || []) for (const b of p.blocks || []) walk(b, b.id || p.id || 'тест');
  for (const [i, k] of Object.entries(key.items || {})) walk(k, `ключ ${i}`);
  walk(Object.fromEntries(Object.entries(test).filter(([k]) => k !== 'pages')), 'тест');
  return out;
}

const union = sets => new Set(sets.flatMap(x => [...x]));

// -> texts the student must produce or pick in task b: open answer, correct options, blank answers
function answers(b, k) {
  if ('answer' in k) return [k.answer];
  if (b.type === 'choice') { const c = new Set(k.correct || []); return (b.options || []).filter(o => c.has(o.id)).map(o => o.md ?? ''); }
  return Object.values(k.blanks || {}).flatMap(acc => acc.slice(0, 1));
}

// -> texts a student sees in task b: prompt, options, items, pairs, text
function shown(b) {
  const out = [b.prompt, b.md];
  for (const f of ['options', 'items', 'left', 'right']) out.push(...(Array.isArray(b[f]) ? b[f] : []).map(o => (o && typeof o === 'object' ? o.md : o)));
  return out.filter(Boolean).map(plain);
}

// one task giving away another's answer, visible on the same or an earlier page (see tools/audit.py leaks)
function leaks(test, items, tasks) {
  const page = new Map();
  (test.pages || []).forEach((p, n) => (p.blocks || []).forEach(b => { if (b.id) page.set(b.id, n); }));
  const df = new Map();
  for (const b of tasks.values()) for (const x of union(shown(b).map(stems))) df.set(x, (df.get(x) || 0) + 1);
  const rare = st => new Set([...st].filter(x => (df.get(x) || 0) < 3));
  const out = [];
  for (const [t, k] of Object.entries(items)) {
    if (!tasks.has(t)) continue;
    const ans = answers(tasks.get(t), k);
    const aSt = rare(union(ans.map(stems)));
    const words = rare(new Set(ans.map(a => plain(a).match(WORD) || []).filter(w => w.length === 1).flat().map(w => w.toLowerCase().slice(0, 5))));
    for (const [u, b] of tasks) {
      if (u === t || (page.get(u) ?? 0) > (page.get(t) ?? 0)) continue;
      for (const piece of shown(b)) {
        const st = rare(stems(piece)), both = [...st].filter(x => aSt.has(x)).length;
        if ((st.size >= 3 && both >= 3 && both / st.size >= 0.6) || (words.size && [...words].every(w => st.has(w)))) {
          out.push(`${t}: ответ подсказан в задании ${u} («${piece.slice(0, 50)}») — разведите задания`);
          break;
        }
      }
    }
  }
  return out;
}

export function audit(test, key) {
  const warn = [], items = key.items || {}, keypos = [];
  let single = 0, longest = 0;
  for (const p of test.pages || []) for (const b of p.blocks || []) {
    if (b.type !== 'choice' || !(b.id in items)) continue;
    const k = new Set(items[b.id].correct || []), opts = b.options || [], where = b.id;
    const texts = Object.fromEntries(opts.map(o => [o.id, plain(o.md ?? o.text ?? '')]));
    for (const o of opts) if (NONE_ALL.test(texts[o.id])) warn.push(`${where}: вариант «${texts[o.id].slice(0, 40)}» — «всё/ничего из перечисленного» ломает задание`);
    const right = [...k].filter(i => i in texts).map(i => texts[i]);
    const wrong = Object.entries(texts).filter(([i]) => !k.has(i)).map(([, t]) => t);
    if (!right.length || !wrong.length) continue;
    if (wrong.some(t => ABSOLUTES.test(t)) && !right.some(t => ABSOLUTES.test(t))) warn.push(`${where}: слова-крайности («всегда», «только», «каждый», «любой») есть лишь в неверных вариантах — их отсеют не читая`);
    if (b.multiple) continue;
    single += 1;
    const lk = right[0].length, lw = wrong.map(t => t.length), avg = lw.reduce((a, x) => a + x, 0) / lw.length;
    if (lk > Math.max(...lw)) {
      longest += 1;
      if (lk > 1.5 * avg) warn.push(`${where}: верный вариант заметно длиннее остальных (${lk} симв. против ~${Math.floor(avg)})`);
    }
    if (converges(right[0], wrong)) warn.push(`${where}: составные варианты: верный собран из самых частых частей — его найдут, сравнив варианты, без знания темы; в варианте должна быть одна величина или части должны встречаться поровну`);
    const wrongStems = new Set(wrong.flatMap(t => [...stems(t)]));
    const rs = stems(right[0]);
    const echo = [...stems(b.prompt)].filter(s => rs.has(s) && !wrongStems.has(s)).sort();
    if (echo.length) warn.push(`${where}: слово из вопроса повторяется только в верном варианте (${echo.join(', ')}…)`);
    if (b.shuffle === false) keypos.push(opts.map(o => o.id).indexOf([...k][0]));
  }
  if (single >= 5 && longest / single > 0.3) warn.push(`выбор одного: верный вариант самый длинный в ${longest} из ${single} заданий (норма ≤ 30 %)`);
  if (keypos.length >= 5) {
    const count = x => keypos.filter(y => y === x).length;
    const top = [...new Set(keypos)].reduce((a, x) => (count(x) > count(a) ? x : a));
    if (count(top) / keypos.length > 0.4) warn.push(`без перемешивания: верный ответ на позиции ${top + 1} в ${count(top)} из ${keypos.length}`);
  }
  const tasks = new Map();
  for (const p of test.pages || []) for (const b of p.blocks || []) if (b.id) tasks.set(b.id, b);
  for (const b of tasks.values()) {
    const texts = [b.md, b.prompt, ...['options', 'items', 'left', 'right'].flatMap(k => (Array.isArray(b[k]) ? b[k] : []).map(o => (o && typeof o === 'object' ? o.md : String(o))))];
    if ((test.math ?? true) && texts.some(t => RAW_MATH.test(String(t || '').replace(TEX, '')))) warn.push(`${b.id}: формула без $…$ (x^2, a_1, \\frac) — покажется как текст`);
  }
  for (const [i, k] of Object.entries(items)) {
    const pts = [...String(k.rubric ?? '').matchAll(RUBRIC_PTS)].map(m => +m[1]).filter(n => n > 0);
    if (tasks.has(i) && pts.length > 1 && pts.every(n => n === 1) && pts.length !== (tasks.get(i).points ?? 1)) warn.push(`${i}: по критериям ${pts.length} б., а у задания points = ${tasks.get(i).points ?? 1}`);
    if (!('rubric' in k) && 'answer' in k) warn.push(`${i}: открытый ответ без rubric — проверка будет на глаз`);
    for (const [bid, acc] of Object.entries(k.blanks || {})) if (acc.length === 1 && /^-?\d+[.,]\d+$/.test(acc[0])) warn.push(`${i}.${bid}: дробное число без вариантов записи (точка/запятая)`);
  }
  for (const b of tasks.values()) { // an extra in a match with an absolute is dead: nobody picks it
    if (b.type !== 'match' || !(b.id in items)) continue;
    const used = new Set(Object.values(items[b.id].correct || {}));
    for (const o of b.right || []) {
      const t = plain(o.md);
      if (!used.has(o.id) && ABSOLUTES.test(t)) warn.push(`${b.id}: лишний вариант «${t.slice(0, 40)}» с крайностью — его отсеют не читая; нужна правдоподобная ошибка`);
    }
  }
  const nTasks = [...tasks.keys()].filter(i => i in items).length;
  if (nTasks >= 8 && !(test.pages || []).some(p => (p.blocks || []).some(b => (VISUAL.has(b.type) && b.kind !== 'table') || b.draw))) {
    warn.push('в тесте нет ни одной схемы, диаграммы или графика — добавьте 1–2 задания с опорой на них (таблица не в счёт)');
  }
  warn.push(...leaks(test, items, tasks));
  const seen = new Set();
  for (const [where, word] of foreign(test, key)) {
    const id = `${where}\u0000${word}`;
    if (seen.has(id)) continue;
    seen.add(id);
    warn.push(`${where}: символы чужого алфавита «${word}» — похоже на сбой модели, замените русским словом`);
  }
  return warn;
}
