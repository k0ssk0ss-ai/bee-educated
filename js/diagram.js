// Diagram block (SmartArt-like), declared as plain lists so the AI thinks about content, not layout:
//   {"type":"diagram","kind":"process","items":["Сбор","[[a]]","Анализ"]}
//   kind: process | cycle | pyramid (top first) | timeline ("1861: Отмена крепостного права")
//         | tree (first line "Корень: ребёнок; ребёнок", next lines "Ребёнок: внук; внук")
//         | table ("rows": [["", "A", "B"], ["строка", "…", "[[x]]"]], first row is the header)
//         | venn ("sets": ["A", "B"], "left": [...], "both": [...], "right": [...])
// Any node may hold [[blankId]]: then the block needs "id" and becomes a cloze task (normalizeDiagram).
import { el, esc, renderMd } from './md.js';

export const DIAGRAM_KINDS = ['process', 'cycle', 'pyramid', 'timeline', 'tree', 'table', 'venn'];
const BLANK = /\[\[([A-Za-z0-9-]+)\]\]/g;

const list = v => (Array.isArray(v) ? v : String(v ?? '').split(/\s*(?:→|->|;|\n)\s*/)).map(x => String(x).trim()).filter(Boolean);
const kids = s => list(String(s).includes(';') ? s : String(s).split(/\s*,\s*/));

// tree lines → {label, children[]}; a child named again on a later line gets its own children
export function parseTree(lines) {
  const nodes = new Map(), roots = [];
  const node = name => { if (!nodes.has(name)) nodes.set(name, { label: name, children: [] }); return nodes.get(name); };
  (Array.isArray(lines) ? lines : String(lines ?? '').split('\n')).map(s => String(s).trim()).filter(Boolean).forEach((ln, i) => {
    const k = ln.indexOf(':');
    const parent = node((k < 0 ? ln : ln.slice(0, k)).trim());
    if (i === 0 || !roots.length) roots.push(parent);
    if (k >= 0) kids(ln.slice(k + 1)).forEach(c => parent.children.push(node(c)));
  });
  return roots[0] || { label: '', children: [] };
}

// every node text in reading order (for blanks, validation and for_ai.md)
export function diagramTexts(b) {
  if (b.kind === 'table') return (b.rows || []).flat().map(String);
  if (b.kind === 'venn') return [...(b.sets || []), ...list(b.left), ...list(b.both), ...list(b.right)];
  if (b.kind === 'tree') { const out = []; const walk = n => { out.push(n.label); n.children.forEach(walk); }; walk(parseTree(b.items)); return out; }
  return list(b.items);
}

// one plain-text line per diagram for for_ai.md and the cloze md
export function describeDiagram(b) {
  const L = { process: 'процесс', cycle: 'цикл', pyramid: 'пирамида (сверху вниз)', timeline: 'лента событий', tree: 'дерево', table: 'таблица', venn: 'пересечение множеств' };
  let body;
  if (b.kind === 'table') body = (b.rows || []).map(r => r.join(' | ')).join(' / ');
  else if (b.kind === 'venn') body = `${b.sets?.[0] ?? 'A'}: ${list(b.left).join('; ')} / общее: ${list(b.both).join('; ')} / ${b.sets?.[1] ?? 'B'}: ${list(b.right).join('; ')}`;
  else if (b.kind === 'tree') { const t = n => (n.children.length ? `${n.label} (${n.children.map(t).join('; ')})` : n.label); body = t(parseTree(b.items)); }
  else body = list(b.items).join(b.kind === 'cycle' ? ' → ' : b.kind === 'process' ? ' → ' : ' / ') + (b.kind === 'cycle' ? ' → (снова)' : '');
  return `Схема, ${L[b.kind] || b.kind}: ${body}`;
}

// a diagram with blanks is a cloze task whose text is drawn as a diagram
export function normalizeDiagram(b) {
  if (b.type !== 'diagram' || !diagramTexts(b).some(t => /\[\[[A-Za-z0-9-]+\]\]/.test(t))) return b;
  return { ...b, type: 'cloze', md: describeDiagram(b), diagram: b };
}

export function renderDiagram(b, blank = null) {
  const node = (t, cls = 'dg-node') => el('div', cls, renderMd(String(t), { inline: true, blank }));
  const box = el('div', `diagram dg-${b.kind}`);
  const items = list(b.items);
  if (b.kind === 'process') items.forEach((t, i) => { if (i) box.append(el('span', 'dg-arrow', '→')); box.append(node(t)); });
  else if (b.kind === 'pyramid') items.forEach((t, i) => { const n = node(t, 'dg-node dg-level'); n.style.width = `${40 + 60 * (i + 1) / items.length}%`; box.append(n); });
  else if (b.kind === 'timeline') items.forEach(t => { const k = t.indexOf(':'); const row = el('div', 'dg-event'); row.append(el('span', 'dg-date', esc(k > 0 ? t.slice(0, k) : '')), node(k > 0 ? t.slice(k + 1).trim() : t)); box.append(row); });
  else if (b.kind === 'cycle') {
    const n = items.length, R = 40;
    box.innerHTML = `<svg class="dg-ring" viewBox="0 0 100 100" aria-hidden="true"><defs><marker id="dga" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>${
      items.map((_, i) => { const a0 = (i + 0.28) / n * 2 * Math.PI - Math.PI / 2, a1 = (i + 0.72) / n * 2 * Math.PI - Math.PI / 2;
        return `<path d="M${50 + R * Math.cos(a0)} ${50 + R * Math.sin(a0)}A${R} ${R} 0 0 1 ${50 + R * Math.cos(a1)} ${50 + R * Math.sin(a1)}" marker-end="url(#dga)"/>`; }).join('')}</svg>`;
    items.forEach((t, i) => { const a = i / n * 2 * Math.PI - Math.PI / 2, d = node(t, 'dg-node dg-spot'); d.style.left = `${50 + R * Math.cos(a)}%`; d.style.top = `${50 + R * Math.sin(a)}%`; box.append(d); });
  } else if (b.kind === 'tree') {
    const walk = n => { const li = el('li'); li.append(node(n.label)); if (n.children.length) { const ul = el('ul'); n.children.forEach(c => ul.append(walk(c))); li.append(ul); } return li; };
    const ul = el('ul'); ul.append(walk(parseTree(b.items))); box.append(ul);
  } else if (b.kind === 'table') {
    const t = el('table');
    (b.rows || []).forEach((r, i) => { const tr = el('tr'); r.forEach(c => { const td = el(i === 0 ? 'th' : 'td', null, renderMd(String(c), { inline: true, blank })); tr.append(td); }); t.append(tr); });
    box.append(t);
  } else if (b.kind === 'venn') {
    box.innerHTML = '<svg class="dg-venn-bg" viewBox="0 0 300 160" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="95" cy="80" rx="92" ry="76"/><ellipse cx="205" cy="80" rx="92" ry="76"/></svg>';
    [['left', b.sets?.[0]], ['both', 'Общее'], ['right', b.sets?.[1]]].forEach(([k, title]) => {
      const col = el('div', `dg-col dg-${k}`);
      col.append(el('div', 'dg-title', renderMd(String(title ?? ''), { inline: true, blank })));
      list(b[k]).forEach(t => col.append(node(t, 'dg-item')));
      box.append(col);
    });
  } else box.append(el('p', 'error', `Неизвестный вид схемы: ${esc(b.kind)}`));
  return box;
}
