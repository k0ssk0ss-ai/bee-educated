// Tests imported from a chat live in this browser's localStorage: the test and its key under separate
// keys, plus a small index for the launcher list. Opened as shell.html?local=<id>.
// The key is in the same browser as the student: this is a self-check tool, not an exam.
const T = id => `testshell:pkg:${id}`, K = id => `testshell:key:${id}`, INDEX = 'testshell:index';
const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };

export const listLocal = () => read(INDEX) || [];
export const hasLocal = id => localStorage.getItem(T(id)) !== null;
export const getLocalTest = id => localStorage.getItem(T(id)); // raw text: the shell hashes it
export const getLocalKey = id => read(K(id));

export function saveLocal(test, key, meta = {}) {
  localStorage.setItem(T(test.id), JSON.stringify(test));
  localStorage.setItem(K(test.id), JSON.stringify(key));
  const tasks = Object.keys(key.items || {}).length;
  const row = { id: test.id, title: test.title, tasks, added: Date.now(), ...meta };
  localStorage.setItem(INDEX, JSON.stringify([row, ...listLocal().filter(r => r.id !== test.id)]));
}

export function removeLocal(id) {
  localStorage.removeItem(T(id));
  localStorage.removeItem(K(id));
  localStorage.setItem(INDEX, JSON.stringify(listLocal().filter(r => r.id !== id)));
  for (const k of Object.keys(localStorage)) if (k.startsWith(`testshell:${id}:`)) localStorage.removeItem(k); // answers
}
