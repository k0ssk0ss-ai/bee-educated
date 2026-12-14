// Import of an AI chat reply in the browser: fenced JSON → short form expanded → inline keys split off →
// validate + audit. Mirror of tools/import_chat.py parse()/import_reply() without the files:
// the caller (launcher) stores the result with js/store.js.
import { repair, expand, controlChars } from './shortform.js';
import { validate } from './validate.js';
import { audit } from './audit.js';

const FENCE = /```(?:json)?\s*\n([\s\S]*?)```/g;
export const ID_RE = /^[A-Za-z0-9-]{1,80}$/;
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

export function blocks(text) {
  const found = [...text.matchAll(FENCE)].map(m => m[1]);
  if (found.length) return found;
  let depth = 0, start = null; // no fences: take top-level {...} objects
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') { if (depth === 0) start = i; depth++; }
    else if (text[i] === '}' && depth) { depth--; if (depth === 0) found.push(text.slice(start, i + 1)); }
  }
  return found;
}

function jsonError(raw, e) {
  const m = String(e.message).match(/position (\d+)/);
  if (!m) return `JSON не читается: ${e.message}`;
  const before = raw.slice(0, +m[1]).split('\n');
  return `JSON не читается: ошибка в строке ${before.length}, столбец ${before.at(-1).length + 1}`;
}

// -> {test, key, errors, notes}
export function parse(text) {
  let test = null, key = null;
  const errors = [], notes = [];
  const raws = blocks(text).filter(r => r.includes('{')); // a code block without braces is the plan or prose, not JSON
  const twoBlocks = raws.some(r => r.includes('testshell-key/1')); // old format: full form + a separate key block
  for (const raw0 of raws) {
    const [raw, fixed] = repair(raw0);
    let obj;
    try { obj = JSON.parse(raw); } catch (e) { errors.push(jsonError(raw, e)); continue; }
    if (!isObj(obj)) continue;
    if (obj.schema === 'testshell/1' || (Array.isArray(obj.pages) && obj.schema !== 'testshell-key/1')) {
      test = obj;
      notes.push(...fixed, ...(twoBlocks ? [] : expand(obj)));
      if (controlChars(obj)) notes.push('в тексте непечатные символы — похоже на одинарный \\ в формуле без $…$');
      const inline = {};
      for (const pg of obj.pages || []) for (const b of pg?.blocks || []) {
        if (isObj(b) && 'key' in b && b.id) { inline[b.id] = b.key; delete b.key; }
        // the idea tag can hint the answer: it goes into the key with it
        if (isObj(b) && 'idea' in b) {
          if (b.id && isObj(inline[b.id]) && typeof b.idea === 'string' && b.idea.trim()) inline[b.id].idea = b.idea.trim().slice(0, 80);
          delete b.idea;
        }
      }
      if (Object.keys(inline).length) key = { schema: 'testshell-key/1', test_id: obj.id, items: inline };
    } else if (obj.schema === 'testshell-key/1') key = obj;
  }
  if (!test) errors.push('не найден тест: нужен один блок ```json с полем "pages"');
  else if (!key) errors.push('не найдены ответы: в выборе нужен "key", в пропусках — ответ в [[…]]');
  return { test, key, errors, notes };
}

// -> {ok, json_ok, errors, warnings, tasks, test, key}; the test and key carry id = name
export function importReply(text, name) {
  const r = { ok: false, json_ok: false, errors: [], warnings: [], notes: [], tasks: null, test: null, key: null };
  if (!ID_RE.test(name || '')) { r.errors.push('название (id) — только латиница, цифры и дефис'); return r; }
  const { test, key, errors, notes } = parse(text);
  r.errors.push(...errors);
  if (test && key) {
    r.json_ok = !errors.length;
    test.id = key.test_id = name;
    const v = validate(test, key);
    r.errors.push(...v.errors);
    r.tasks = v.tasks.size;
    r.notes = notes;
    r.warnings = [...notes, ...(v.errors.length ? [] : audit(test, key))];
    Object.assign(r, { test, key, ok: !r.errors.length });
  }
  return r;
}
