// Tests imported from a chat live in this browser's localStorage: the test and its key under separate
// keys, plus a small index for the launcher list. Opened as shell.html?local=<id>.
// The key is in the same browser as the student: this is a self-check tool, not an exam.
const T = id => `testshell:pkg:${id}`, K = id => `testshell:key:${id}`, INDEX = 'testshell:index';
const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };

export const listLocal = () => read(INDEX) || [];
export const hasLocal = id => localStorage.getItem(T(id)) !== null;
export const getLocalTest = id => localStorage.getItem(T(id)); // raw text: the shell hashes it
export const getLocalKey = id => read(K(id));

export const KEEP = 6; // tests kept in the browser; their mistakes stay in js/mistakes.js after removal

// checked = self-check done or a review loaded; an unfinished test is never removed
export function isChecked(id) {
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith(`testshell:${id}:`)) continue;
    const s = read(k);
    if (s?.selfcheck || s?.review) return true;
  }
  return false;
}

// -> titles of the old checked tests removed to stay at KEEP
export function saveLocal(test, key, meta = {}) {
  localStorage.setItem(T(test.id), JSON.stringify(test));
  localStorage.setItem(K(test.id), JSON.stringify(key));
  const tasks = Object.keys(key.items || {}).length;
  const row = { id: test.id, title: test.title, tasks, added: Date.now(), ...meta };
  const list = [row, ...listLocal().filter(r => r.id !== test.id)];
  localStorage.setItem(INDEX, JSON.stringify(list));
  const removed = [];
  for (const r of [...list].reverse()) { // the index is newest first
    if (list.length - removed.length <= KEEP) break;
    if (r.id === test.id || !isChecked(r.id)) continue;
    removeLocal(r.id);
    removed.push(r.title || r.id);
  }
  return removed;
}

export function removeLocal(id) {
  localStorage.removeItem(T(id));
  localStorage.removeItem(K(id));
  localStorage.setItem(INDEX, JSON.stringify(listLocal().filter(r => r.id !== id)));
  for (const k of Object.keys(localStorage)) if (k.startsWith(`testshell:${id}:`)) localStorage.removeItem(k); // answers
}
