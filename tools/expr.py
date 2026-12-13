"""Safe formula parser for graph curves — mirror of js/expr.js (same grammar, no eval).
compile_fn('100-2*x') -> callable(x) -> float; raises ValueError with a Russian message."""
import math
import re

FN = {'sqrt': math.sqrt, 'abs': abs, 'exp': math.exp, 'ln': math.log, 'log': math.log10,
      'sin': math.sin, 'cos': math.cos, 'tan': math.tan}
CONST = {'pi': math.pi, 'e': math.e}
TOK = re.compile(r'\s*(?:(\d+(?:[.,]\d+)?)|([a-z]+)|(\*\*|[-+*/^()]))')


def tokens(s):
    s = str(s).replace('−', '-').replace('·', '*').lower()
    out, i = [], 0
    while i < len(s):
        m = TOK.match(s, i)
        if not m or not m.group(0).strip():
            if s[i:].strip():
                raise ValueError(f'непонятный символ «{s[i:].strip()[0]}»')
            break
        n, w, o = m.groups()
        out.append(('n', float(n.replace(',', '.'))) if n else ('w', w) if w else ('o', '^' if o == '**' else o))
        i = m.end()
    return out


def compile_fn(src):
    t = tokens(src)
    pos = [0]

    def op(o):
        if pos[0] < len(t) and t[pos[0]] == ('o', o):
            pos[0] += 1
            return True
        return False

    def expr():
        f = term()
        while True:
            if op('+'):
                a, b = f, term(); f = lambda x, a=a, b=b: a(x) + b(x)
            elif op('-'):
                a, b = f, term(); f = lambda x, a=a, b=b: a(x) - b(x)
            else:
                return f

    def term():
        f = unary()
        while True:
            if op('*'):
                a, b = f, unary(); f = lambda x, a=a, b=b: a(x) * b(x)
            elif op('/'):
                a, b = f, unary(); f = lambda x, a=a, b=b: a(x) / b(x)
            else:
                return f

    def unary():
        if op('-'):
            a = unary(); return lambda x: -a(x)
        if op('+'):
            return unary()
        a = primary()
        if op('^'):
            b = unary(); return lambda x: a(x) ** b(x)
        return a

    def primary():
        if pos[0] >= len(t):
            raise ValueError('формула оборвалась')
        k, v = t[pos[0]]
        pos[0] += 1
        if k == 'n':
            return lambda x: v
        if (k, v) == ('o', '('):
            a = expr()
            if not op(')'):
                raise ValueError('не закрыта скобка')
            return a
        if v == 'x':
            return lambda x: x
        if v in CONST:
            return lambda x: CONST[v]
        if v in FN:
            if not op('('):
                raise ValueError(f'после {v} нужна скобка')
            a = expr()
            if not op(')'):
                raise ValueError('не закрыта скобка')
            return lambda x: FN[v](a(x))
        raise ValueError(f'неизвестное «{v}»')

    f = expr()
    if pos[0] < len(t):
        raise ValueError(f'лишнее «{t[pos[0]][1]}»')
    return f
