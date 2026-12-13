"""Diagram / chart / quote blocks: checks and normalisation (mirror of js/diagram.js, js/chart.js).

A diagram whose nodes hold [[blankId]] is a cloze task: normalize() turns it into one, so the
cloze and key checks apply unchanged.
"""
import re

KINDS = {'process', 'cycle', 'pyramid', 'timeline', 'tree', 'table', 'venn'}
BLANK = re.compile(r'\[\[([A-Za-z0-9-]+)\]\]')


def as_list(v):
    if isinstance(v, list):
        return [str(x).strip() for x in v if str(x).strip()]
    return [x.strip() for x in re.split(r'\s*(?:→|->|;|\n)\s*', str(v or '')) if x.strip()]


def texts(b):
    k = b.get('kind')
    if k == 'table':
        return [str(c) for r in b.get('rows') or [] if isinstance(r, list) for c in r]
    if k == 'venn':
        return [str(s) for s in b.get('sets') or []] + as_list(b.get('left')) + as_list(b.get('both')) + as_list(b.get('right'))
    if k == 'tree':
        lines = b.get('items') if isinstance(b.get('items'), list) else str(b.get('items') or '').split('\n')
        out = []
        for ln in lines:
            head, _, rest = str(ln).partition(':')
            out.append(head.strip())
            out += [x.strip() for x in re.split(';' if ';' in rest else ',', rest) if x.strip()]
        return out
    return as_list(b.get('items'))


def normalize(b):
    if isinstance(b, dict) and b.get('type') == 'diagram' and any(BLANK.search(t) for t in texts(b)):
        return {**b, 'type': 'cloze', 'md': ' | '.join(texts(b)), 'diagram': True}
    return b


def num(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return v
    try:
        return float(str(v).replace(',', '.').replace('−', '-').replace(' ', ''))
    except ValueError:
        return None


def check(b, bw, err):
    t = b.get('type')
    if t == 'quote' and not str(b.get('md') or '').strip():
        err(f'{bw}: нет текста цитаты (md)')
    if t == 'chart':
        if b.get('kind', 'bar') not in ('bar', 'line'):
            err(f'{bw}: kind — bar или line')
        rows = b.get('rows')
        if not (isinstance(rows, list) and len(rows) >= 3 and all(isinstance(r, list) for r in rows)):
            err(f'{bw}: rows — шапка и хотя бы 2 строки: [["Год","Ряд"],[2019,1],[2020,2]]')
            return
        w = len(rows[0])
        if w < 2:
            err(f'{bw}: в шапке нужна колонка категорий и хотя бы один ряд')
        for i, r in enumerate(rows[1:], 2):
            if len(r) != w:
                err(f'{bw}: строка {i} — {len(r)} ячеек, а в шапке {w}')
            elif any(num(v) is None for v in r[1:]):
                err(f'{bw}: строка {i} — значения должны быть числами')
    if t in ('diagram', 'cloze') and (t == 'diagram' or b.get('diagram')):
        k = b.get('kind')
        if k not in KINDS:
            err(f'{bw}: kind — одно из {", ".join(sorted(KINDS))}')
            return
        if k == 'table':
            rows = b.get('rows')
            if not (isinstance(rows, list) and len(rows) >= 2 and all(isinstance(r, list) and len(r) == len(rows[0]) for r in rows)):
                err(f'{bw}: rows — список строк одинаковой длины, первая — шапка')
        elif k == 'venn':
            if not (isinstance(b.get('sets'), list) and len(b['sets']) == 2):
                err(f'{bw}: sets — два названия ["A", "B"]')
            if not (as_list(b.get('left')) and as_list(b.get('right'))):
                err(f'{bw}: заполните left и right (both — общее)')
        elif len(texts(b)) < 2:
            err(f'{bw}: в items нужно хотя бы 2 элемента')
        if t == 'diagram' and BLANK.search(' '.join(texts(b))) and not b.get('id'):
            err(f'{bw}: в схеме есть пропуски — нужен "id" и ключ')
