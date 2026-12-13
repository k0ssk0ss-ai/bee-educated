// Safe formula parser for graph curves (no eval): numbers, x, + - * / ^, unary minus, parentheses,
// constants pi and e, functions sqrt abs exp ln log sin cos tan. Mirror of tools/expr.py.
// compile('100-2*x') -> x => number (NaN outside the domain). Throws Error with a Russian message.
const FN = { __proto__: null, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan };
const CONST = { __proto__: null, pi: Math.PI, e: Math.E };

function tokens(s) {
  const out = [], re = /\s*(?:(\d+(?:[.,]\d+)?)|([a-z]+)|(\*\*|[-+*/^()]))/gy;
  let m, i = 0;
  s = String(s).replace(/−/g, '-').replace(/·/g, '*').toLowerCase();
  while (i < s.length && (m = re.exec(s))) {
    if (!m[0].trim()) break;
    out.push(m[1] ? { n: +m[1].replace(',', '.') } : m[2] ? { w: m[2] } : { o: m[3] === '**' ? '^' : m[3] });
    i = re.lastIndex;
  }
  if (s.slice(i).trim()) throw new Error(`непонятный символ «${s.slice(i).trim()[0]}»`);
  return out;
}

export function compile(src) {
  const t = tokens(src);
  let i = 0;
  const peek = () => t[i], op = o => t[i]?.o === o && ++i;
  const expr = () => {
    let f = term();
    for (;;) {
      if (op('+')) { const a = f, b = term(); f = x => a(x) + b(x); } else if (op('-')) { const a = f, b = term(); f = x => a(x) - b(x); } else return f;
    }
  };
  const term = () => {
    let f = unary();
    for (;;) {
      if (op('*')) { const a = f, b = unary(); f = x => a(x) * b(x); } else if (op('/')) { const a = f, b = unary(); f = x => a(x) / b(x); } else return f;
    }
  };
  const unary = () => { if (op('-')) { const a = unary(); return x => -a(x); } if (op('+')) return unary(); return power(); };
  const power = () => { const a = primary(); if (op('^')) { const b = unary(); return x => a(x) ** b(x); } return a; };
  const primary = () => {
    const k = peek();
    if (!k) throw new Error('формула оборвалась');
    i++;
    if (k.n !== undefined) return () => k.n;
    if (k.o === '(') { const a = expr(); if (!op(')')) throw new Error('не закрыта скобка'); return a; }
    if (k.w === 'x') return x => x;
    if (k.w in CONST) return () => CONST[k.w];
    if (k.w in FN) { if (!op('(')) throw new Error(`после ${k.w} нужна скобка`); const a = expr(); if (!op(')')) throw new Error('не закрыта скобка'); return x => FN[k.w](a(x)); }
    throw new Error(`неизвестное «${k.w ?? k.o}»`);
  };
  const f = expr();
  if (i < t.length) throw new Error(`лишнее «${t[i].w ?? t[i].o ?? t[i].n}»`);
  return f;
}
