"""Lenient matching of a typed answer against the key's accepted variants (cloze blanks).
Mirrored in js/match.js; both run tests/fixtures/match_cases.json.

- case, extra spaces, ё/е, unicode minus and subscript digits do not matter;
- numbers compare as numbers: 25 = 25,0 = 25.00; 1/2 = 0,5;
- '*' in a variant stands for any letters: 'средств* платеж*' accepts 'средства платежа'.
  A pattern needs at least 3 letters before its first '*' (check_pattern), so it can't accept anything.
"""
import re

SUB = str.maketrans('₀₁₂₃₄₅₆₇₈₉−–', '0123456789--')
NUM = re.compile(r'^-?\d+(?:[.,]\d+)?$')
FRAC = re.compile(r'^(-?\d+)/(\d+)$')


def norm(s):
    return ' '.join(str(s).translate(SUB).lower().replace('ё', 'е').split())


def number(s):
    if NUM.match(s):
        return float(s.replace(',', '.'))
    m = FRAC.match(s)
    if m and int(m[2]):
        return int(m[1]) / int(m[2])
    return None


def check_pattern(p):
    """-> error text or None"""
    if '*' not in p:
        return None
    head = norm(p).split('*')[0]
    return None if len(re.sub(r'[^a-zа-я0-9]', '', head)) >= 3 and not head.endswith(' ') and head else \
        f'шаблон «{p}»: перед * нужно хотя бы 3 буквы слова'


def matches(answer, accepted):
    a = norm(answer)
    if not a:
        return False
    for v in accepted:
        p = norm(v)
        na, nv = number(a), number(p)
        if na is not None and nv is not None:
            if abs(na - nv) < 1e-9:
                return True
            continue
        if '*' in p:
            rx = '^' + '[a-zа-я0-9]*'.join(re.escape(x) for x in p.split('*')) + '$'
            if re.match(rx, a):
                return True
        elif a == p:
            return True
    return False
