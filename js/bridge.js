// Folder bridge: when the shell runs from tools/serve.py, answers are saved to results/<test-id>/
// and the AI's review.json is picked up from there. On a static host (GitHub Pages) all calls fail
// quietly and the shell falls back to download / paste.
import { buildZip } from './export.js';

let alive = null;
export async function hasBridge() {
  if (alive === null) {
    try { const r = await fetch('api/ping', { cache: 'no-store' }); alive = r.ok && (await r.json()).ok === true; }
    catch { alive = false; }
  }
  return alive;
}

export async function saveToFolder(test, state, pkg) {
  const blob = await buildZip(test, state, pkg);
  const r = await fetch(`api/save?test=${encodeURIComponent(test.id)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: blob,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

export async function fetchReview(testId) {
  try {
    const r = await fetch(`api/review?test=${encodeURIComponent(testId)}`, { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
