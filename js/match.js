// Lenient matching of a typed answer against the key's accepted variants (cloze blanks).
// Mirror of tools/match.py; both run tests/fixtures/match_cases.json. See the rules there.
const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '−': '-', '–': '-' };
const NUM = /^-?\d+(?:[.,]\d+)?$/;
const FRAC = /^(-?\d+)\/(\d+)$/;

export function norm(s) {
  return String(s ?? '').replace(/[₀-₉−–]/g, c => SUB[c]).toLowerCase().replace(/ё/g, 'е').trim().split(/\s+/).filter(Boolean).join(' ');
}

function number(s) {
  if (NUM.test(s)) return Number(s.replace(',', '.'));
  const m = s.match(FRAC);
  return m && +m[2] ? +m[1] / +m[2] : null;
}

const escRx = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

export function matches(answer, accepted) {
  const a = norm(answer);
  if (!a) return false;
  for (const v of accepted || []) {
    const p = norm(v);
    const na = number(a), nv = number(p);
    if (na !== null && nv !== null) { if (Math.abs(na - nv) < 1e-9) return true; continue; }
    if (p.includes('*')) {
      if (new RegExp(`^${p.split('*').map(escRx).join('[a-zа-я0-9]*')}$`).test(a)) return true;
    } else if (a === p) return true;
  }
  return false;
}
