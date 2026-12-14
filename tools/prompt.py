"""The chat prompt for an AI agent: the same text the launcher copies (mirror of js/prompt.js).

    python tools/prompt.py --topic "Движение: графики v(t)" --subject math
    python tools/prompt.py --topic "..." --pages 4 --tasks 10 --level базовый --hard 0 --plot нет

Prints PROMPT_CHAT.md with only the parts this test needs and the settings line.
"""
import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SETTINGS_LINE = re.compile(r'^НАСТРОЙКИ:.*$', re.M)
PART = re.compile(r'<!-- part:([\w-]+) -->\r?\n([\s\S]*?)<!-- /part -->(?:\r?\n)?')
SUBJECTS = {'any': 'любой', 'math': 'математика, физика', 'chem': 'химия', 'bio': 'биология, география',
            'hist': 'история', 'soc': 'обществознание, экономика', 'lit': 'литература', 'lang': 'языки'}
LEVELS = {'базовый': 'basic', 'экзамен': 'exam', 'олимпиадный': 'olymp'}
PLOTS = ('нет', 'лёгкая рамка', 'сквозной')


def parts_for(s):
    """which optional parts of PROMPT_CHAT.md this test needs: the AI is not told about what it won't use"""
    on = {f'level-{LEVELS.get(s["level"])}'}
    if s['plot'] != 'нет':
        on.add('plot')
    if s['hard'] > 0:
        on.add('hard')
    on |= {f'subj-{k}' for k in SUBJECTS if s['subject'] in ('any', k)}
    return on


def build_prompt(base, s):
    on = parts_for(s)
    base = PART.sub(lambda m: m[2] if m[1] in on else '', base.replace('\r\n', '\n'))
    line = (f'НАСТРОЙКИ: страниц {s["pages"]}; заданий {s["tasks"]}; уровень — {s["level"]}; '
            f'сложных заданий — {s["hard"]}; сюжет — {s["plot"]}; предмет — {SUBJECTS.get(s["subject"], "любой")}.')
    out = SETTINGS_LINE.sub(lambda m: line, base, count=1) if SETTINGS_LINE.search(base) else f'{base.rstrip()}\n\n{line}\n'
    topic = s['topic'].strip()
    # the student's idea tags (student/mistakes.json): the AI reuses them, so one thought keeps one tag across tests
    tags = [t for t in s.get('ideas') or [] if t]
    ideas = f'\nМЕТКИ УЧЕНИКА (если задание проверяет ту же мысль, ставь "idea" ровно так): {"; ".join(tags)}.\n' if tags else ''
    return f'ТЕМА: {topic}\n{line}\n\n{out.rstrip()}\n{ideas}{topic}\n'


def student_ideas(limit=40):
    """idea tags from student/mistakes.json (written by tools/serve.py), most recent first"""
    p = ROOT / 'student' / 'mistakes.json'
    try:
        data = json.loads(p.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return []
    recs, merges = data.get('records', []), data.get('merges', {})
    out = []
    for r in sorted(recs, key=lambda r: -r.get('at', 0)):
        t = merges.get(r.get('idea'), r.get('idea'))
        if t and t not in out:
            out.append(t)
    return out[:limit]


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description='Промт для теста — тот же, что копирует страница «Тесты»')
    ap.add_argument('--topic', required=True, help='тема, класс или экзамен, что уже пройдено')
    ap.add_argument('--subject', default='any', choices=list(SUBJECTS))
    ap.add_argument('--pages', type=int, default=5)
    ap.add_argument('--tasks', type=int, default=14)
    ap.add_argument('--level', default='экзамен', choices=list(LEVELS))
    ap.add_argument('--hard', type=int, default=3)
    ap.add_argument('--plot', default='лёгкая рамка', choices=PLOTS)
    a = ap.parse_args()
    s = {**vars(a), 'pages': min(10, max(2, a.pages)), 'tasks': min(40, max(5, a.tasks))}
    s['hard'] = min(max(0, a.hard), s['tasks'])
    s['ideas'] = student_ideas()
    print(build_prompt((ROOT / 'PROMPT_CHAT.md').read_text(encoding='utf-8'), s), end='')


if __name__ == '__main__':
    main()
