"""Validate a test package (and optionally its key).

    python tools/validate.py packages/example [--key keys/example-01.key.json]

Prints every problem; exit code = number of errors (0 = OK).
"""
import argparse
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import match  # noqa: E402
from expr import compile_fn  # noqa: E402
import diagram  # noqa: E402

MATERIAL = {'text', 'image', 'pdf', 'note', 'video', 'graph', 'diagram', 'chart', 'quote'}
TASKS = {'choice', 'cloze', 'open', 'draw', 'order', 'match'}
GATES = {'free', 'after_submit', 'after_review'}
KINDS = {'latex', 'text', 'template'}
ID = re.compile(r'^[A-Za-z0-9-]+$')
BLANK = re.compile(r'\[\[([A-Za-z0-9-]+)\]\]')



def frac(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 1


def check_overlay(b, bw, err):
    """pins / covers on image, pdf or draw: fractions 0..1 of the picture, top-left origin."""
    if b.get('type') not in ('image', 'pdf', 'draw'):
        err(f'{bw}: pins / covers бывают только у image, pdf, draw')
    for i, p in enumerate(b.get('pins') or []):
        if not (isinstance(p, dict) and frac(p.get('x')) and frac(p.get('y'))):
            err(f'{bw}: pins[{i}] — нужны x и y от 0 до 1')
    for i, c in enumerate(b.get('covers') or []):
        r = c.get('rect') if isinstance(c, dict) else None
        if not (isinstance(r, list) and len(r) == 4 and all(frac(v) for v in r) and r[0] < r[2] and r[1] < r[3]):
            err(f'{bw}: covers[{i}].rect — [x0, y0, x1, y1] от 0 до 1, x0 < x1, y0 < y1')
            continue
        if c.get('style', 'box') not in ('box', 'blur'):
            err(f'{bw}: covers[{i}].style — box или blur')
        if c.get('reveal', 'after_review') not in ('after_submit', 'after_review', 'never'):
            err(f'{bw}: covers[{i}].reveal — after_submit / after_review / never')

def auto_step(rng):
    """a step the author left out (mirror of autoStep in js/templates.js): 1 up to 40 cells, else 1/2/5*10^k, <= 20 cells"""
    if rng <= 40:
        return 1
    m = 1
    while True:
        for s in (1, 2, 5):
            if rng / (s * m) <= 20:
                return s * m
        m *= 10


def check_axes(ax, where, err):
    """axes range + the given graph (curves, points, lines, fill) drawn by js/templates.js"""
    isnum = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)  # noqa: E731
    for k in ('x', 'y'):
        r = ax.get(k, [-5, 5])
        if not (isinstance(r, list) and len(r) == 2 and all(isnum(v) for v in r) and r[0] < r[1]):
            err(f'{where}.{k} — [от, до], от < до')
        elif (r[1] - r[0]) / ((ax.get('ystep') if k == 'y' else None) or ax.get('step') or auto_step(r[1] - r[0])) > 40:
            err(f'{where}.{k} — больше 40 делений, увеличьте step')

    def fn(src, w):
        try:
            compile_fn(src)
        except (ValueError, TypeError) as e:
            err(f'{where}: {w} «{src}» — {e} (можно: числа, x, + - * / ^, скобки, sqrt abs exp ln log sin cos tan, pi, e)')

    for i, c in enumerate(ax.get('curves', [])):
        if not isinstance(c, dict) or not isinstance(c.get('fn'), str):
            err(f'{where}: curves[{i}] — {{"fn": "формула от x", "label": …}}')
            continue
        fn(c['fn'], f'curves[{i}].fn')
    for i, pt in enumerate(ax.get('points', [])):
        if not (isinstance(pt, list) and len(pt) in (2, 3) and isnum(pt[0]) and isnum(pt[1])):
            err(f'{where}: points[{i}] — [x, y] или [x, y, "подпись"]')
    for i, ln in enumerate(ax.get('lines', [])):
        if not (isinstance(ln, dict) and (isnum(ln.get('x')) or isnum(ln.get('y')))):
            err(f'{where}: lines[{i}] — {{"x": число}} или {{"y": число}}')
    for i, f in enumerate(ax.get('fill', [])):
        if not (isinstance(f, dict) and isinstance(f.get('fn'), str) and isnum(f.get('from')) and isnum(f.get('to'))):
            err(f'{where}: fill[{i}] — {{"fn": …, "from": число, "to": число, "to_fn"?: …}}')
            continue
        fn(f['fn'], f'fill[{i}].fn')
        if f.get('to_fn') is not None:
            fn(str(f['to_fn']), f'fill[{i}].to_fn')


def check(pkg: pathlib.Path, key_path):
    errs = []
    err = errs.append
    try:
        test = json.loads((pkg / 'test.json').read_text(encoding='utf-8'))
    except Exception as e:  # noqa: BLE001
        return [f'test.json не читается: {e}'], {}
    for pg in test.get('pages', []) if isinstance(test.get('pages'), list) else []:
        if isinstance(pg, dict) and isinstance(pg.get('blocks'), list):
            pg['blocks'] = [diagram.normalize(b) for b in pg['blocks']]
    for f in ('id', 'title', 'pages'):
        if f not in test:
            err(f'нет поля {f}')
    if test.get('mode', 'open') not in ('open', 'closed'):
        err('mode должен быть open или closed')
    ids, tasks = set(), {}

    def uid(i, where):
        if not isinstance(i, str) or not ID.match(i):
            err(f'{where}: id «{i}» — только латиница, цифры и дефис')
        elif i in ids:
            err(f'{where}: id «{i}» повторяется')
        ids.add(i)

    def palette(pal, where):
        if pal is None:
            return
        if not isinstance(pal, list):
            err(f'{where}: palette должен быть списком')
            return
        for k, e in enumerate(pal):
            if not isinstance(e, dict) or e.get('kind') not in KINDS or not e.get('insert'):
                err(f'{where}: palette[{k}] — нужен kind ({"/".join(sorted(KINDS))}) и insert')

    palette(test.get('palette'), 'тест')
    for pi, p in enumerate(test.get('pages', [])):
        pw = f'страница {pi + 1}'
        uid(p.get('id'), pw)
        if p.get('gate', 'free') not in GATES:
            err(f'{pw}: gate «{p.get("gate")}» не из {sorted(GATES)}')
        palette(p.get('palette'), pw)
        for bi, b in enumerate(p.get('blocks', [])):
            t, bw = b.get('type'), f'{pw}, блок {bi + 1} ({b.get("type")})'
            if t not in MATERIAL | TASKS:
                err(f'{bw}: неизвестный тип')
                continue
            diagram.check(b, bw, err)
            if t == 'graph':
                if 'x' not in b or 'y' not in b:
                    err(f'{bw}: у графика нужны x и y — [от, до]')
                check_axes(b, bw, err)
            if t == 'text' and not b.get('md'):
                err(f'{bw}: нет md')
            if t == 'image' and not (pkg / b.get('src', '')).is_file():
                err(f'{bw}: нет файла {b.get("src")}')
            if t == 'pdf':
                check_pdf(pkg, b, bw, err)
            if b.get('pins') or b.get('covers'):
                check_overlay(b, bw, err)
            if b.get('show', 'always') not in ('always', 'after_submit', 'after_review'):
                err(f'{bw}: show — always / after_submit / after_review')
            if b.get('show') and t in TASKS:
                err(f'{bw}: show только для материала, не для заданий')
            if t == 'video':
                check_video(pkg, b, bw, err)
            if t in ('image', 'pdf') and b.get('draw'):
                uid(b.get('id'), bw + ' [draw]')  # annotated material is a task
                tasks[b.get('id')] = {**b, 'type': 'draw'}
            if t == 'draw' and b.get('bg'):
                bg = b['bg']
                if 'src' in bg and not (pkg / bg['src']).is_file():
                    err(f'{bw}: нет файла подложки {bg["src"]}')
                elif 'file' in bg:
                    check_pdf(pkg, {'rect': [0, 0, 1, 1], 'page': 1, **bg}, bw + ' (bg)', err)
                elif 'axes' in bg:
                    check_axes(bg['axes'] if isinstance(bg['axes'], dict) else {}, f'{bw}: bg.axes', err)
                elif 'numberline' in bg:
                    nl = bg['numberline'] if isinstance(bg['numberline'], dict) else {}
                    if not nl.get('from', -5) < nl.get('to', 5):
                        err(f'{bw}: bg.numberline — from < to')
                elif not {'src', 'file'} & set(bg):
                    err(f'{bw}: bg — {{"src": …}}, {{"file", "page", "rect"}}, {{"axes": …}} или {{"numberline": …}}')
            if t in ('draw', 'open') and b.get('ratio') is not None and not 0.1 <= b['ratio'] <= 3:
                err(f'{bw}: ratio (высота/ширина) в пределах 0.1..3')
            if t in TASKS:
                uid(b.get('id'), bw)
                tasks[b.get('id')] = b
                palette(b.get('palette'), bw)
            if t == 'choice':
                opts = b.get('options') or []
                if len(opts) < 2:
                    err(f'{bw}: нужно хотя бы 2 варианта')
                oids = [o.get('id') for o in opts]
                if len(set(oids)) != len(oids) or not all(isinstance(o, str) and ID.match(o) for o in oids):
                    err(f'{bw}: id вариантов должны быть уникальны и из латиницы/цифр')
            if t == 'cloze':
                found = BLANK.findall(b.get('md', ''))
                if not found:
                    err(f'{bw}: в md нет пропусков [[id]]')
                if len(set(found)) != len(found):
                    err(f'{bw}: пропуски повторяются')
                for m in re.findall(r'\$[^$]*\$', b.get('md', '')):
                    if BLANK.search(m):
                        err(f'{bw}: пропуск внутри формулы $…$ не станет полем — вынесите его за $: "$x =$ [[x]]"')
                for extra in set(b.get('blanks', {})) - set(found):
                    err(f'{bw}: blanks.{extra} нет в тексте')
            if t in TASKS:
                h = b.get('hints')
                if h is not None and not (isinstance(h, list) and h and all(isinstance(x, str) and x.strip() for x in h)):
                    err(f'{bw}: hints — непустой список строк')
                if not isinstance(b.get('confidence', True), bool):
                    err(f'{bw}: confidence — true/false')
            if t == 'order':
                ids_list(b.get('items'), 2, f'{bw}: items', err)
                for end in ('top', 'bottom'):
                    if end in b and not (isinstance(b[end], str) and b[end].strip()):
                        err(f'{bw}: {end} — непустая строка (подпись края списка)')
            if t == 'match':
                ids_list(b.get('left'), 2, f'{bw}: left', err)
                ids_list(b.get('right'), 2, f'{bw}: right', err)
            if t == 'open' and b.get('format', 'text') not in ('text', 'formula'):
                err(f'{bw}: format text или formula')
    if key_path:
        check_key(test, tasks, pathlib.Path(key_path), err)
    return errs, tasks


def ids_list(lst, n, where, err):
    if not isinstance(lst, list) or len(lst) < n:
        return err(f'{where}: нужно хотя бы {n} элемента')
    ids = [x.get('id') for x in lst if isinstance(x, dict)]
    if len(ids) != len(lst) or len(set(ids)) != len(ids) or not all(isinstance(i, str) and ID.match(i) for i in ids):
        err(f'{where}: у каждого элемента уникальный id из латиницы/цифр')
    if not all(isinstance(x.get('md'), str) and x['md'].strip() for x in lst if isinstance(x, dict)):
        err(f'{where}: у каждого элемента непустой md')


def secs(t):
    if t is None or t == '':
        return None
    if isinstance(t, (int, float)):
        return float(t)
    return sum(float(x) * 60 ** i for i, x in enumerate(reversed(str(t).split(':'))))


def check_video(pkg, b, bw, err):
    src = b.get('src', '')
    if not src:
        err(f'{bw}: нет src')
        return
    if b.get('role', 'other') not in ('intro', 'explain', 'other'):
        err(f'{bw}: role — intro / explain / other')
    if not src.startswith(('http://', 'https://')) and not (pkg / src).is_file():
        err(f'{bw}: нет файла {src}')
    if 'youtu' in src and not re.search(r'(?:v=|youtu\.be/|shorts/|embed/|live/)[\w-]{11}', src):
        err(f'{bw}: не нашёл id YouTube в ссылке')
    if 'rutube.ru' in src and not re.search(r'/(?:video|play/embed|shorts)/(?:private/)?[0-9a-fA-F]{32}', src):
        err(f'{bw}: не нашёл id Rutube в ссылке')
    try:
        a, z = secs(b.get('start')), secs(b.get('end'))
    except ValueError:
        err(f'{bw}: start/end — секунды или "м:сс"')
        return
    if a is not None and z is not None and not a < z:
        err(f'{bw}: start должен быть меньше end')


def check_pdf(pkg, b, bw, err):
    f = pkg / b.get('file', '')
    if not f.is_file():
        err(f'{bw}: нет файла {b.get("file")}')
        return
    r = b.get('rect')
    if not (isinstance(r, list) and len(r) == 4 and all(isinstance(v, (int, float)) for v in r)
            and 0 <= r[0] < r[2] <= 1 and 0 <= r[1] < r[3] <= 1):
        err(f'{bw}: rect [x0,y0,x1,y1] в долях 0..1, x0<x1, y0<y1')
    try:
        import pymupdf
        n = pymupdf.open(f).page_count
        if not 1 <= int(b.get('page', 0)) <= n:
            err(f'{bw}: page {b.get("page")} вне 1..{n}')
    except ImportError:
        pass


def check_key(test, tasks, path, err):
    try:
        key = json.loads(path.read_text(encoding='utf-8'))
    except Exception as e:  # noqa: BLE001
        err(f'ключ не читается: {e}')
        return
    if key.get('test_id') != test.get('id'):
        err(f'ключ для «{key.get("test_id")}», а тест «{test.get("id")}»')
    for i, k in key.get('items', {}).items():
        b = tasks.get(i)
        if not b:
            err(f'ключ: задания {i} нет в тесте')
            continue
        if b['type'] == 'choice':
            oids = {o['id'] for o in b['options']}
            bad = set(k.get('correct', [])) - oids
            if bad or not k.get('correct'):
                err(f'ключ {i}: correct {sorted(bad) or "пуст"} — не id вариантов')
            if not b.get('multiple') and len(k.get('correct', [])) > 1:
                err(f'ключ {i}: у выбора одного несколько верных')
        if b['type'] == 'cloze':
            found = set(BLANK.findall(b['md']))
            if set(k.get('blanks', {})) != found:
                err(f'ключ {i}: пропуски ключа {sorted(k.get("blanks", {}))} ≠ тексту {sorted(found)}')
            for bid, acc in (k.get('blanks') or {}).items():
                if not isinstance(acc, list) or not acc or not all(isinstance(v, str) and v.strip() for v in acc):
                    err(f'ключ {i}.{bid}: список допустимых ответов (непустые строки)')
                    continue
                for v in acc:
                    if match.check_pattern(v):
                        err(f'ключ {i}.{bid}: {match.check_pattern(v)}')
        if b['type'] == 'order' and sorted(k.get('correct', [])) != sorted(x['id'] for x in b['items']):
            err(f'ключ {i}: correct должен перечислять все id items ровно по разу')
        if b['type'] == 'match':
            c = k.get('correct', {})
            lids, rids = {x['id'] for x in b['left']}, {x['id'] for x in b['right']}
            if not isinstance(c, dict) or set(c) != lids or not set(c.values()) <= rids:
                err(f'ключ {i}: correct — {{id слева: id справа}} для каждого левого')
    for i in sorted(set(tasks) - set(key.get('items', {})), key=str):
        err(f'ключ: нет ответа для {i}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pkg')
    ap.add_argument('--key')
    a = ap.parse_args()
    errs, tasks = check(pathlib.Path(a.pkg), a.key)
    for e in errs:
        print('✗', e)
    if a.key and not errs:
        from audit import audit  # heuristics for guessable items; warnings do not fail
        warns = audit(json.loads((pathlib.Path(a.pkg) / 'test.json').read_text(encoding='utf-8')),
                      json.loads(pathlib.Path(a.key).read_text(encoding='utf-8')))
        for w in warns:
            print('⚠', w)
        print(f'предупреждений (проверьте глазами): {len(warns)}')
    print(f'заданий: {len(tasks)}, ошибок: {len(errs)}')
    sys.exit(min(len(errs), 100))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
