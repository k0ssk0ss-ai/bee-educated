// Mistake journal: one record per task the student got wrong, half right, or right but guessed
// (confidence ≤ 2), written whenever a test gets a review (self-check, self marks, AI review).
// Records copy their texts, so they outlive the test (js/store.js keeps only the last tests).
// Idea tags come from the key ("idea", moved there by the importer); merges map a tag to a common one.
// Under tools/serve.py the journal is mirrored to student/mistakes.json, where an AI agent may edit merges.
const KEY = 'testshell:mistakes', MAX = 1500;
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

export function loadJournal() {
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (isObj(j)) return { records: j.records || [], merges: j.merges || {} }; }
  catch { /* broken JSON: start over */ }
  return { records: [], merges: {} };
}

// the folder copy is written only after this page merged it in (syncJournal), so an agent's merges are never lost
let pushT = 0, synced = false;
export function saveJournal(j) {
  j.records = j.records.sort((a, b) => b.at - a.at).slice(0, MAX);
  localStorage.setItem(KEY, JSON.stringify(j));
  if (!synced) return;
  clearTimeout(pushT);
  pushT = setTimeout(() => fetch('api/mistakes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(j) }).catch(() => {}), 300);
}

// serve.py only: take the folder copy (the agent may have merged tags there) and send back the union
export async function syncJournal() {
  let f;
  try { const r = await fetch('api/mistakes', { cache: 'no-store' }); if (!r.ok) return loadJournal(); f = await r.json(); }
  catch { return loadJournal(); }
  const j = loadJournal(), byId = new Map(j.records.map(r => [r.id, r]));
  for (const r of f.records || []) if (!byId.has(r.id) || byId.get(r.id).at < r.at) byId.set(r.id, r);
  const out = { records: [...byId.values()], merges: { ...j.merges, ...(f.merges || {}) } };
  synced = true;
  saveJournal(out);
  return out;
}

const SYM = { cdot: '·', times: '×', le: '≤', ge: '≥', ne: '≠' };
export const plain = s => String(s ?? '').replace(/\$/g, '').replace(/\[\[[^\]]*\]\]/g, '___')
  .replace(/\\(cdot|times|le|ge|ne)\b/g, (m, w) => SYM[w]).replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
const cut = (s, n) => { s = plain(s); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

// 'confident' | 'wrong' | 'guess' | null
export function kindOf(verdict, conf) {
  if (verdict === 'wrong' || verdict === 'partial') return conf >= 4 ? 'confident' : 'wrong';
  if (verdict === 'correct' && conf && conf <= 2) return 'guess';
  return null;
}

function answerText(it) {
  if (!it) return '';
  if (it.type === 'choice') return it.selected.map(s => it.options_shown.find(o => o.id === s.id)?.text).join('; ');
  if (it.type === 'cloze') return it.blanks.map(b => b.answer || '—').join('; ');
  if (it.type === 'order') return (it.answer || []).map(o => o.text).join(' → ');
  if (it.type === 'match') return it.pairs.filter(p => p.right).map(p => `${p.left_text} → ${it.right_shown.find(r => r.id === p.right)?.text}`).join('; ');
  if (it.type === 'draw') return 'рисунок';
  return it.answer || (it.drawing?.strokes_count ? 'рисунок' : '');
}

function expectedText(b, rv, k) {
  const ids = rv.correct || k?.correct;
  if (b.type === 'choice' && Array.isArray(ids)) return ids.map(id => b.options.find(o => o.id === id)?.md).join('; ');
  if (b.type === 'cloze' && rv.blanks) return Object.values(rv.blanks).map(x => x.expected).filter(Boolean).join('; ');
  if (b.type === 'order' && k?.correct) return k.correct.map(id => b.items.find(i => i.id === id)?.md).join(' → ');
  if (b.type === 'match' && isObj(k?.correct)) return Object.entries(k.correct).map(([l, r]) => `${b.left.find(x => x.id === l)?.md} → ${b.right.find(x => x.id === r)?.md}`).join('; ');
  return k?.answer || String(rv.comment || '').replace(/\*\*[^*]+:\*\*/g, '').split('\n\n')[0];
}

// upsert this test's records from its review; result = buildResult(test, state); key may be null
export function recordReview(test, review, result, key, src, link = null) {
  const j = loadJournal();
  const answers = Object.fromEntries(result.pages.flatMap(p => p.items).map(i => [i.id, i]));
  let n = 0;
  for (const p of test.pages) for (const b of p.blocks) {
    const rv = review.items?.[b.id], it = answers[b.id];
    if (!rv || !it) continue;
    const id = `${test.id}:${b.id}`, kind = kindOf(rv.verdict, it.confidence);
    const prev = j.records.find(r => r.id === id); // a self mark without the key keeps the idea found before
    j.records = j.records.filter(r => r.id !== id);
    if (!kind) continue;
    const k = key?.items?.[b.id];
    j.records.push({
      id, test: test.id, testTitle: cut(test.title, 80), page: cut(p.title || '', 60), num: it.num, kind,
      conf: it.confidence || null, idea: (k?.idea || rv.idea || prev?.idea || '').trim() || null,
      prompt: cut(b.prompt || b.md || '', 220), answer: cut(answerText(it), 160), expected: cut(expectedText(b, rv, k), 160),
      at: Date.now(), src, link,
    });
    n++;
  }
  saveJournal(j);
  return n;
}

// ---- tags and merges ----
export function tagOf(j, idea) {
  let t = idea, seen = 0;
  while (t && j.merges[t] && j.merges[t] !== t && seen++ < 20) t = j.merges[t];
  return t || null;
}

// [{tag, count, last}] most recent first
export function tagList(j) {
  const m = new Map();
  for (const r of j.records) {
    const t = tagOf(j, r.idea);
    if (!t) continue;
    const x = m.get(t) || { tag: t, count: 0, last: 0 };
    x.count++; x.last = Math.max(x.last, r.at);
    m.set(t, x);
  }
  return [...m.values()].sort((a, b) => b.last - a.last);
}

export function mergeTags(j, from, to) {
  to = to.trim();
  for (const f of from) if (f && f !== to) j.merges[f] = to;
  delete j.merges[to];
}

// undo every merge into this tag: the original tags come back
export function splitTag(j, tag) {
  for (const [f, t] of Object.entries(j.merges)) if (tagOf(j, f) === tag) delete j.merges[f];
}

// free hint without an AI: tags whose word stems overlap (case, ё, punctuation and endings ignored)
const STOP = new Set(['и', 'в', 'на', 'по', 'с', 'к', 'о', 'от', 'для', 'из', 'при', 'не']);
const stems = t => new Set(t.toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/).filter(w => w && !STOP.has(w)).map(w => w.slice(0, 5)));
export function similarPairs(j) {
  const tags = tagList(j).map(x => x.tag), out = [];
  for (let a = 0; a < tags.length; a++) for (let b = a + 1; b < tags.length; b++) {
    const A = stems(tags[a]), B = stems(tags[b]);
    const both = [...A].filter(w => B.has(w)).length, any = new Set([...A, ...B]).size;
    if (any && both / any >= 0.6) out.push([tags[a], tags[b]]);
  }
  return out;
}

export function mergePrompt(tags) {
  return `Ниже метки мыслей из моих тестов. Объедини те, что называют одну и ту же мысль разными словами. ` +
    `Разные мысли не объединяй, даже если слова похожи («знак скорости» и «знак дискриминанта» — разные). ` +
    `Ответь одним блоком JSON: {"старая метка": "общая метка"}, только для меток, которые меняются; общую метку бери из списка.\n\n` +
    tags.map(t => `- ${t}`).join('\n');
}

// the AI's reply → number of tags merged; unknown tags are ignored
export function applyMergeReply(j, text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('в ответе нет JSON');
  let obj;
  try { obj = JSON.parse(m[0]); } catch { throw new Error('JSON не читается'); }
  const known = new Set(tagList(j).map(x => x.tag));
  let n = 0;
  for (const [from, to] of Object.entries(obj)) {
    if (!known.has(from) || typeof to !== 'string' || !to.trim() || to.trim() === from) continue;
    mergeTags(j, [from], to);
    n++;
  }
  return n;
}

// topic text for a new test built from the chosen records
export function drillTopic(records, j) {
  const lines = records.map(r => {
    const t = tagOf(j, r.idea);
    const how = r.kind === 'confident' ? 'уверенная ошибка' : r.kind === 'guess' ? 'верно, но наугад' : 'ошибка';
    return `- ${t ? `[${t}] ` : ''}${r.prompt} Мой ответ: ${r.answer || '—'}. Верно: ${r.expected || '—'}. (${how})`;
  });
  return `Повторение моих ошибок. Проверь каждую мысль заново другим заданием, не тем же вопросом; ` +
    `уверенные ошибки — двумя заданиями с разных сторон. Вот что я решал неверно:\n${lines.join('\n')}`;
}
