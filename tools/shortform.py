"""Short form of an AI chat reply -> the full testshell/1 format (keys stay inline, import_chat pops them).

The AI writes content, the importer does the bookkeeping:
- ids of pages and tasks may be omitted (p1…, q1…);
- choice: "options": ["…", "…"], "key": "в: почему" (letters as shown А Б В Г, or option ids; several → multiple);
- cloze (and a diagram node): the answer sits in the blank, "[[1861]]", variants "[[средств* платеж*|платежн* средств*]]";
- order: "items": ["первый", "второй", …] in the right order — no key needed;
- match: "pairs": [["левое", "правое"], …], "extra": ["лишнее справа"] — no ids, no key;
- open/draw: "points" from a rubric of 1-point criteria;
- "math", "schema", "mode" by default; "question" → "prompt", option "text" → "md".
Full-form blocks pass through unchanged. repair() fixes the raw JSON text before parsing.
"""
import json
import re

LAT = 'abcdefghijklm'
RUS = 'абвгдежзиклмн'
HOMO = {'с': 'c', 'е': 'e', 'о': 'o'}  # look-alike Cyrillic typed for Latin ids
ID = re.compile(r'^[A-Za-z0-9-]+$')
BLANK_ANY = re.compile(r'\[\[(.+?)\]\]')
TASKS = {'choice', 'cloze', 'open', 'draw', 'order', 'match'}
DIAGRAM_FIELDS = ('items', 'rows', 'sets', 'left', 'both', 'right')


def repair(raw):
    """-> (text, notes). Single backslashes inside $…$ (\\frac silently becomes a form feed in JSON),
    then — only if the JSON still does not parse — // comments and trailing commas."""
    notes = []

    def fix_math(m):
        return re.sub(r'(?<!\\)\\(?=[A-Za-z{}()\[\],;:!| ])', r'\\\\', m[0])
    fixed = re.sub(r'\$[^$"\n]*\$', fix_math, raw)
    if fixed != raw:
        notes.append('в формулах был одинарный \\ — удвоил')
    try:
        json.loads(fixed)
        return fixed, notes
    except json.JSONDecodeError:
        pass
    loose = re.sub(r'^\s*//[^\n]*$', '', fixed, flags=re.M)
    loose = re.sub(r',(\s*[}\]])', r'\1', loose)
    if loose != fixed:
        try:
            json.loads(loose)
            notes.append('убрал комментарии / лишние запятые в JSON')
            return loose, notes
        except json.JSONDecodeError:
            pass
    return fixed, notes


def letter_index(tok):
    t = tok.strip().lower().rstrip(')').strip('«»"\' ')
    if len(t) != 1:
        return None
    if t in RUS:
        return RUS.index(t)
    t = HOMO.get(t, t)
    return LAT.index(t) if t in LAT else None


def _choice(b, notes, where):
    opts = b.get('options') or []
    if opts and all(isinstance(o, str) for o in opts):
        b['options'] = opts = [{'id': LAT[i], 'md': o} for i, o in enumerate(opts)]
    for i, o in enumerate(opts):
        if isinstance(o, dict):
            if 'md' not in o and 'text' in o:
                o['md'] = o.pop('text')
            o.setdefault('id', LAT[i] if i < len(LAT) else f'o{i}')
    ids = [o.get('id') for o in opts if isinstance(o, dict)]
    k = b.get('key')
    why = None
    if isinstance(k, str):
        raw, _, why = _split_key(k)
    elif isinstance(k, dict):
        raw, why = k.get('correct'), k.get('why')
    else:
        return
    toks = raw if isinstance(raw, list) else re.split(r'[,\s]+', str(raw or '').strip())
    out = []
    for t in (str(x) for x in toks if str(x).strip()):
        if t in ids:
            out.append(t)
        elif (n := letter_index(t)) is not None and n < len(ids):
            out.append(ids[n])
        else:
            out.append(t)  # the validator names it
    b['key'] = {'correct': out, **({'why': why} if why else {})}
    if len(out) > 1 and not b.get('multiple'):
        b['multiple'] = True
        notes.append(f'{where}: в ключе несколько верных — поставил «выбор нескольких»')


def _split_key(k):
    m = re.match(r'\s*(.*?)\s*(?:[:—–]|\s-\s)\s*(.*)$', k, re.S)
    return (m[1], '', m[2]) if m else (k, '', '')


def _blanks(b, fields):
    """[[answer|variant]] → [[bN]] in the given string fields (nested lists too); returns {bN: [answers]}"""
    found = {}

    def sub(s):
        def one(m):
            inner = m[1].strip()
            bid = f'b{len(found) + 1}'
            found[bid] = [v.strip() for v in inner.split('|') if v.strip()]
            return f'[[{bid}]]'
        return BLANK_ANY.sub(one, s)

    def walk(v):
        if isinstance(v, str):
            return sub(v)
        if isinstance(v, list):
            return [walk(x) for x in v]
        return v
    for f in fields:
        if f in b:
            b[f] = walk(b[f])
    return found


def _cloze(b, fields):
    k = b.get('key')
    if isinstance(k, dict) and k.get('blanks'):
        return  # full form: ids in the text, answers in the key
    found = _blanks(b, fields)
    if found:
        b['key'] = {'blanks': found}
        sizes = {bid: {'size': min(30, max(8, max(len(a) for a in acc) + 2))} for bid, acc in found.items() if acc}
        b['blanks'] = {**sizes, **(b.get('blanks') or {})}


def _order(b):
    items = b.get('items') or []
    if items and all(isinstance(x, str) for x in items):
        b['items'] = items = [{'id': f's{i + 1}', 'md': x} for i, x in enumerate(items)]
    k = b.get('key')
    if not (isinstance(k, dict) and k.get('correct')):
        b['key'] = {'correct': [x.get('id') for x in items if isinstance(x, dict)]}
    b.setdefault('top', 'первым')
    b.setdefault('bottom', 'последним')


def _match(b):
    pairs = b.pop('pairs', None)
    if not isinstance(pairs, list):
        return
    extra = b.pop('extra', []) or []
    left, right, rid, correct = [], [], {}, {}
    for i, p in enumerate(pairs, 1):
        if not (isinstance(p, list) and len(p) == 2):
            continue
        lid = f'l{i}'
        left.append({'id': lid, 'md': str(p[0])})
        r = str(p[1])
        if r not in rid:
            rid[r] = f'r{len(rid) + 1}'
            right.append({'id': rid[r], 'md': r})
        correct[lid] = rid[r]
    for r in extra if isinstance(extra, list) else [extra]:
        if str(r) not in rid:
            rid[str(r)] = f'r{len(rid) + 1}'
            right.append({'id': rid[str(r)], 'md': str(r)})
    b['left'], b['right'] = left, right
    b['key'] = {'correct': correct}


def _points(b, notes, where):
    k = b.get('key')
    if isinstance(k, str):
        b['key'] = k = {'answer': k} if b['type'] == 'open' else {'rubric': k}
    rubric = k.get('rubric') if isinstance(k, dict) else None
    if not isinstance(rubric, str):
        return
    pts = [int(x) for x in re.findall(r'(\d+)\s*б', rubric)]
    if pts and set(pts) <= {0, 1} and sum(pts) > 0:
        if b.get('points', 1) != sum(pts):
            if 'points' in b:
                notes.append(f'{where}: points {b["points"]} → {sum(pts)} по критериям')
            b['points'] = sum(pts)


def expand(test):
    """In place; -> notes (what was guessed or corrected, for the import warnings)."""
    notes = []
    test.setdefault('schema', 'testshell/1')
    test.setdefault('mode', 'open')
    test.setdefault('title', 'Тест')
    if 'math' not in test:
        test['math'] = '$' in json.dumps(test.get('pages', []), ensure_ascii=False)
    pages = test.get('pages') if isinstance(test.get('pages'), list) else []
    used = {b.get('id') for pg in pages if isinstance(pg, dict) for b in pg.get('blocks', []) if isinstance(b, dict)}
    used |= {pg.get('id') for pg in pages if isinstance(pg, dict)}
    n = 0
    for pi, pg in enumerate(pages, 1):
        if not isinstance(pg, dict):
            continue
        if not pg.get('id'):
            pid = f'p{pi}'
            while pid in used:
                pid += 'x'
            pg['id'] = pid
            used.add(pid)
        for bi, b in enumerate(pg.get('blocks', []), 1):
            if not isinstance(b, dict):
                continue
            t = b.get('type')
            if 'question' in b and 'prompt' not in b:
                b['prompt'] = b.pop('question')
            if t == 'text' and 'md' not in b and 'text' in b:
                b['md'] = b.pop('text')
            if t == 'diagram' and 'key' not in b and not BLANK_ANY.search(json.dumps([b.get(f) for f in DIAGRAM_FIELDS], ensure_ascii=False)):
                continue
            if t not in TASKS and t != 'diagram':
                continue
            if not b.get('id'):
                n += 1
                while f'q{n}' in used:
                    n += 1
                b['id'] = f'q{n}'
                used.add(b['id'])
            where = f'страница {pi}, блок {bi}'
            if t == 'choice':
                _choice(b, notes, where)
            elif t == 'cloze':
                _cloze(b, ('md',))
            elif t == 'diagram':
                _cloze(b, DIAGRAM_FIELDS)
            elif t == 'order':
                _order(b)
            elif t == 'match':
                _match(b)
            elif t in ('open', 'draw'):
                _points(b, notes, where)
    return notes


def control_chars(test):
    """form feed / backspace in texts = a single backslash that slipped through outside $…$"""
    def walk(v):
        if isinstance(v, str):
            return '\x0c' in v or '\x08' in v
        if isinstance(v, dict):
            return any(walk(x) for x in v.values())
        if isinstance(v, list):
            return any(walk(x) for x in v)
        return False
    return walk(test)
