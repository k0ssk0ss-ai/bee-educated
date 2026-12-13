// Markdown + LaTeX. Math is cut out before marked (so _ and \ survive),
// then rendered by KaTeX. Cloze blanks [[id]] are replaced by blank(id) html.
import { marked } from '../vendor/marked.esm.js';
import katex from '../vendor/katex/katex.mjs';

marked.setOptions({ breaks: true, gfm: true });

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function tex(src, display = false) {
  try { return katex.renderToString(src, { displayMode: display, throwOnError: false, strict: false }); }
  catch { return `<code>${esc(src)}</code>`; }
}

export function renderMd(src, { inline = false, blank = null } = {}) {
  const math = [];
  const keep = (m, d) => { math.push([m, d]); return `@@M${math.length - 1}@@`; };
  // code spans are not math: hide them while cutting out $…$, then put back
  const code = [];
  let s = String(src ?? '').replace(/```[\s\S]*?```|`[^`\n]+`/g, m => { code.push(m); return `@@C${code.length - 1}@@`; });
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => keep(m, true));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => keep(m, true));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => keep(m, false));
  s = s.replace(/\$([^$\n]+?)\$/g, (_, m) => keep(m, false));
  s = s.replace(/@@C(\d+)@@/g, (_, i) => code[i]);
  if (blank) s = s.replace(/\[\[([A-Za-z0-9-]+)\]\]/g, (_, id) => `@@B${id}@@`);
  let html = clean(inline ? marked.parseInline(s) : marked.parse(s));
  html = html.replace(/@@M(\d+)@@/g, (_, i) => tex(math[i][0], math[i][1]));
  if (blank) html = html.replace(/@@B([A-Za-z0-9-]+)@@/g, (_, id) => blank(id));
  return html;
}

// strip active content: text comes from an AI or a pasted review, not always trusted
const BAD_TAGS = 'script,style,iframe,object,embed,link,meta,base,form,input,button,textarea,select';
function clean(html) {
  if (typeof document === 'undefined') return html;
  const t = document.createElement('template');
  t.innerHTML = html;
  t.content.querySelectorAll(BAD_TAGS).forEach(n => n.remove());
  for (const n of t.content.querySelectorAll('*')) {
    for (const a of [...n.attributes]) {
      if (/^on/i.test(a.name) || (/^(href|src|xlink:href|action|formaction)$/i.test(a.name) && /^\s*(javascript|vbscript|data:text)/i.test(a.value))) n.removeAttribute(a.name);
    }
  }
  return t.innerHTML;
}

// cheap stable hash (FNV-1a) for seeds and autosave keys
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

// two-click confirm inside the page: embedded browsers may auto-cancel window.confirm()
export function armed(btn, action, ask = 'Точно? Нажмите ещё раз') {
  let t = null; const orig = btn.innerHTML;
  const reset = () => { clearTimeout(t); t = null; btn.innerHTML = orig; btn.classList.remove('armed'); };
  return e => {
    if (t) { reset(); return action(e); }
    btn.innerHTML = ask; btn.classList.add('armed');
    t = setTimeout(reset, 4000);
  };
}

export function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
