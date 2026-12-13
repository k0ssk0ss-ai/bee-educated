// Self-check without an AI: the shell gets the key (fetchKey) and compares the answers with it. No points: closed tasks are marked automatically
// (cloze through js/match.js), open tasks and drawings show the model answer and criteria,
// and the student decides how close they came (selfMark). The result has the same shape as an
// AI review, so decorateTask / summaryView show it unchanged.
import { matches } from './match.js';
import { getLocalKey } from './store.js';

// where the key is: a test imported in this browser → js/store.js; under tools/serve.py → GET /api/key
// (only after the answers are saved); on a static host the public packages' keys are plain files keys/<id>.key.json
export async function fetchKey(testId, { local = null, bridge = false } = {}) {
  if (local) {
    const k = getLocalKey(local);
    if (!k) throw new Error('ключ этого теста не найден в браузере');
    return k;
  }
  const r = await fetch(bridge ? `api/key?test=${encodeURIComponent(testId)}` : `keys/${encodeURIComponent(testId)}.key.json`, { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || (bridge ? `HTTP ${r.status}` : 'у этого теста нет ключа для самопроверки'));
  return j;
}

const textOf = (list, id) => list?.find(x => x.id === id)?.md ?? id;
const firstPlain = acc => (acc || []).find(v => !v.includes('*')) || (acc || [])[0] || '';

function grade(b, k, it) {
  const out = { verdict: 'unanswered' };
  const why = k.why ? `\n\n${k.why}` : '';
  if (b.type === 'choice') {
    const want = new Set(k.correct || []), got = new Set((it?.selected || []).map(s => s.id));
    out.correct = [...want];
    const hit = [...got].filter(x => want.has(x)).length;
    if (got.size) out.verdict = hit === want.size && got.size === want.size ? 'correct' : hit ? 'partial' : 'wrong';
    if (why) out.comment = why.trim();
  } else if (b.type === 'cloze') {
    out.blanks = {};
    let ok = 0, any = false;
    for (const x of it?.blanks || []) {
      const acc = k.blanks?.[x.id] || [];
      const v = matches(x.answer, acc);
      any ||= !!x.answer;
      ok += v;
      out.blanks[x.id] = { verdict: v ? 'correct' : 'wrong', expected: firstPlain(acc) };
    }
    const n = Object.keys(out.blanks).length;
    if (any) out.verdict = ok === n ? 'correct' : ok ? 'partial' : 'wrong';
  } else if (b.type === 'order') {
    const want = k.correct || [], got = (it?.answer || []).map(o => o.id);
    if (got.length) out.verdict = want.join() === got.join() ? 'correct' : 'wrong';
    if (out.verdict !== 'correct') out.comment = `**Верный порядок:**\n\n${want.map((id, i) => `${i + 1}. ${textOf(b.items, id)}`).join('\n')}`;
  } else if (b.type === 'match') {
    const want = k.correct || {}, pairs = it?.pairs || [];
    const hit = pairs.filter(p => p.right && want[p.left] === p.right).length, n = Object.keys(want).length;
    if (pairs.some(p => p.right)) out.verdict = hit === n ? 'correct' : hit ? 'partial' : 'wrong';
    if (out.verdict !== 'correct') out.comment = `**Верные пары:**\n\n${Object.entries(want).map(([l, r]) => `- ${textOf(b.left, l)} → ${textOf(b.right, r)}`).join('\n')}`;
  } else {
    if (it?.answered) out.verdict = 'self';
    out.comment = [k.answer && `**Образец:** ${k.answer}`, k.rubric && `**Критерии:** ${k.rubric}`].filter(Boolean).join('\n\n');
  }
  return out;
}

// key: { items: {id: entry} }, result: buildResult() output
export function keyToReview(test, key, result) {
  const items = {};
  const answers = Object.fromEntries(result.pages.flatMap(p => p.items).map(i => [i.id, i]));
  for (const b of test.pages.flatMap(p => p.blocks)) {
    if (!b.id || !key.items?.[b.id]) continue;
    const g = grade(b, key.items[b.id], answers[b.id]);
    items[b.id] = { ...g, auto: g.verdict };
  }
  return { schema: 'testshell-review/1', test_id: test.id, self: true, items,
    summary: 'Сверка с ответами ИИ без баллов. Закрытые задания отмечены автоматически, развёрнутые — сверьте с образцом сами и отметьте, насколько попали.' };
}

export const SELF_MARKS = [['correct', 'Попал'], ['partial', 'Частично'], ['wrong', 'Мимо']];
