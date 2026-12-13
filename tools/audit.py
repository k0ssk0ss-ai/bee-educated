"""Heuristic audit of a test + key for item-writing defects that let a student guess without
knowing (Haladyna, Downing & Rodriguez 2002). Warnings only: a human/AI decides.

Run by validate.py when --key is given, or alone:  python tools/audit.py packages/<id> keys/<id>.key.json
"""
import json
import pathlib
import re
import sys

ABSOLUTES = re.compile(r'\b(всегда|никогда|только|исключительно|все без исключения|ни один|кажд(?:ый|ое|ая|ую|ого|ом|ой)|'
                       r'люб(?:ой|ое|ая|ую|ого|ом)|полностью|целиком|always|never|only)\b', re.I)
VISUAL = {'diagram', 'chart', 'graph', 'draw', 'image', 'svg'}  # blocks the shell draws
NONE_ALL = re.compile(r'(все|ничего|ни один) из (вышеперечисленн|перечисленн)|все ответы верны|нет верного|all of the above|none of the above', re.I)
WORD = re.compile(r'[A-Za-zА-Яа-яЁё]{5,}')
TEX = re.compile(r'\$[^$]*\$')
RAW_MATH = re.compile(r'[A-Za-z0-9)]\^|\\(frac|sqrt|cdot|ne|le|ge)\b|[a-z]_\d')
RUBRIC_PTS = re.compile(r'(\d+)\s*б\.')


def plain(s):
    return TEX.sub(' F ', str(s or '')).strip()


def stems(s):
    return {w.lower()[:5] for w in WORD.findall(plain(s))}


PART_SEP = re.compile(r'[;,]\s+')  # «36 м; 6 м/с; 2 с» — a decimal comma has no space after it


def converges(right, wrong):
    """compound options («36 м; 6 м/с; 2 с»): the key is the unique option whose parts are the most frequent ones"""
    split = lambda t: [re.sub(r'\s+', ' ', p).strip(' .').lower() for p in PART_SEP.split(t)]  # noqa: E731
    opts = [split(right)] + [split(t) for t in wrong]
    n = len(opts[0])
    if n < 2 or any(len(o) != n for o in opts):
        return False
    count = [{} for _ in range(n)]
    for o in opts:
        for j, p in enumerate(o):
            count[j][p] = count[j].get(p, 0) + 1
    score = [sum(count[j][p] for j, p in enumerate(o)) for o in opts]
    return score[0] > max(score[1:])


def audit(test, key):
    warn = []
    items = key.get('items', {})
    single, longest, keypos = 0, 0, []
    for p in test.get('pages', []):
        for b in p.get('blocks', []):
            if b.get('type') != 'choice' or b.get('id') not in items:
                continue
            k, opts = set(items[b['id']].get('correct', [])), b.get('options', [])
            where = f'{b["id"]}'
            texts = {o['id']: plain(o.get('md', o.get('text', ''))) for o in opts}
            for o in opts:
                if NONE_ALL.search(texts[o['id']]):
                    warn.append(f'{where}: вариант «{texts[o["id"]][:40]}» — «всё/ничего из перечисленного» ломает задание')
            right = [texts[i] for i in k if i in texts]
            wrong = [t for i, t in texts.items() if i not in k]
            if not right or not wrong:
                continue
            if any(ABSOLUTES.search(t) for t in wrong) and not any(ABSOLUTES.search(t) for t in right):
                warn.append(f'{where}: слова-крайности («всегда», «только», «каждый», «любой») есть лишь в неверных вариантах — их отсеют не читая')
            if b.get('multiple'):
                continue
            single += 1
            lk, lw = len(right[0]), [len(t) for t in wrong]
            if lk > max(lw):
                longest += 1
                if lk > 1.5 * (sum(lw) / len(lw)):
                    warn.append(f'{where}: верный вариант заметно длиннее остальных ({lk} симв. против ~{sum(lw) // len(lw)})')
            if converges(right[0], wrong):
                warn.append(f'{where}: составные варианты: верный собран из самых частых частей — его найдут, сравнив варианты, без знания темы; в варианте должна быть одна величина или части должны встречаться поровну')
            echo = stems(b.get('prompt')) & stems(right[0])
            echo -= set().union(*(stems(t) for t in wrong))
            if echo:
                warn.append(f'{where}: слово из вопроса повторяется только в верном варианте ({", ".join(sorted(echo))}…)')
            if b.get('shuffle') is False:
                keypos.append([o['id'] for o in opts].index(next(iter(k))))
    if single >= 5 and longest / single > 0.3:
        warn.append(f'выбор одного: верный вариант самый длинный в {longest} из {single} заданий (норма ≤ 30 %)')
    if len(keypos) >= 5:
        top = max(set(keypos), key=keypos.count)
        if keypos.count(top) / len(keypos) > 0.4:
            warn.append(f'без перемешивания: верный ответ на позиции {top + 1} в {keypos.count(top)} из {len(keypos)}')
    tasks = {b['id']: b for p in test.get('pages', []) for b in p.get('blocks', []) if b.get('id')}
    for b in tasks.values():
        texts = [b.get('md'), b.get('prompt')] + [o.get('md') if isinstance(o, dict) else str(o) for k in ('options', 'items', 'left', 'right') for o in (b.get(k) if isinstance(b.get(k), list) else [])]
        if test.get('math', True) and any(RAW_MATH.search(TEX.sub('', str(t or ''))) for t in texts):
            warn.append(f'{b["id"]}: формула без $…$ (x^2, a_1, \\frac) — покажется как текст')
    for i, k in items.items():
        pts = [int(n) for n in RUBRIC_PTS.findall(k.get('rubric', '')) if int(n) > 0]
        if i in tasks and len(pts) > 1 and set(pts) == {1} and sum(pts) != tasks[i].get('points', 1):  # independent 1-point items only
            warn.append(f'{i}: по критериям {sum(pts)} б., а у задания points = {tasks[i].get("points", 1)}')
        if 'rubric' not in k and 'answer' in k:
            warn.append(f'{i}: открытый ответ без rubric — проверка будет на глаз')
        for bid, acc in (k.get('blanks') or {}).items():
            if len(acc) == 1 and re.fullmatch(r'-?\d+[.,]\d+', acc[0]):
                warn.append(f'{i}.{bid}: дробное число без вариантов записи (точка/запятая)')
    for b in tasks.values():  # an extra in a match with an absolute is dead: nobody picks it
        if b.get('type') == 'match' and b['id'] in items:
            used = set((items[b['id']].get('correct') or {}).values())
            for o in b.get('right', []):
                t = plain(o.get('md'))
                if o.get('id') not in used and ABSOLUTES.search(t):
                    warn.append(f'{b["id"]}: лишний вариант «{t[:40]}» с крайностью — его отсеют не читая; нужна правдоподобная ошибка')
    n_tasks = sum(1 for i in tasks if i in items)
    if n_tasks >= 8 and not any((b.get('type') in VISUAL and b.get('kind') != 'table') or b.get('draw') for p in test.get('pages', []) for b in p.get('blocks', [])):
        warn.append('в тесте нет ни одной схемы, диаграммы или графика — добавьте 1–2 задания с опорой на них (таблица не в счёт)')
    warn += leaks(test, items, tasks)
    for where, word in dict.fromkeys(foreign(test, key)):
        warn.append(f'{where}: символы чужого алфавита «{word}» — похоже на сбой модели, замените русским словом')
    return warn


def answers(b, k):
    """-> [text] the student must produce or pick in task b: open answer, correct options, blank answers"""
    if 'answer' in k:
        return [k['answer']]
    if b.get('type') == 'choice':
        return [o.get('md', '') for o in b.get('options', []) if o.get('id') in set(k.get('correct', []))]
    return [a for acc in (k.get('blanks') or {}).values() for a in acc[:1]]


def shown(b):
    """-> [text] pieces a student sees in task b: prompt, options, items, pairs, text"""
    out = [b.get('prompt'), b.get('md')]
    for f in ('options', 'items', 'left', 'right'):
        out += [o.get('md') if isinstance(o, dict) else o for o in (b.get(f) if isinstance(b.get(f), list) else [])]
    return [plain(t) for t in out if t]


def leaks(test, items, tasks):
    """one task giving away another's answer, visible on the same or an earlier page: a piece of task U whose
    words are mostly task T's answer (≥ 3 word stems, ≥ 60 % of the piece), or T's one-word blank answer in U.
    Topic words (stems shown in 3+ tasks) do not count: every task on parabolas says «парабола»."""
    page = {b['id']: n for n, p in enumerate(test.get('pages', [])) for b in p.get('blocks', []) if b.get('id')}
    df = {}
    for b in tasks.values():
        for x in set().union(*map(stems, shown(b))) if shown(b) else set():
            df[x] = df.get(x, 0) + 1
    rare = lambda st: {x for x in st if df.get(x, 0) < 3}
    out = []
    for t, k in items.items():
        if t not in tasks:
            continue
        ans = answers(tasks[t], k)
        a_st = rare(set().union(*map(stems, ans))) if ans else set()
        words = rare({w.lower()[:5] for a in ans if len(WORD.findall(plain(a))) == 1 for w in WORD.findall(plain(a))})
        for u, b in tasks.items():
            if u == t or page.get(u, 0) > page.get(t, 0):
                continue
            for piece in shown(b):
                st = rare(stems(piece))
                if (len(st) >= 3 and len(st & a_st) >= 3 and len(st & a_st) / len(st) >= 0.6) or (words and words <= st):
                    out.append(f'{t}: ответ подсказан в задании {u} («{piece[:50]}») — разведите задания')
                    break
    return out


# CJK, kana, Hangul, Arabic, Hebrew, Thai, Devanagari: never meant in a Russian test, a model slip
ALIEN = re.compile(r'[\u0590-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]+')


def foreign(test, key):
    """-> [(where, word)] for alien-script runs anywhere in the test or the key"""
    out = []

    def walk(v, where):
        if isinstance(v, str):
            out.extend((where, m) for m in ALIEN.findall(v))
        elif isinstance(v, dict):
            for x in v.values():
                walk(x, where)
        elif isinstance(v, list):
            for x in v:
                walk(x, where)
    for p in test.get('pages', []):
        for b in p.get('blocks', []):
            walk(b, b.get('id') or p.get('id', 'тест'))
    for i, k in key.get('items', {}).items():
        walk(k, f'ключ {i}')
    walk({k: v for k, v in test.items() if k != 'pages'}, 'тест')
    return out


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    pkg, kp = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    w = audit(json.loads((pkg / 'test.json').read_text(encoding='utf-8')), json.loads(kp.read_text(encoding='utf-8')))
    for x in w:
        print('⚠', x)
    print(f'предупреждений: {len(w)}')


if __name__ == '__main__':
    main()
