"""Turn a chat AI's reply (made with PROMPT_CHAT.md) into a package + key (keys inline in tasks, or a separate key block),
validate it and log the defects.

    python tools/import_chat.py reply.txt --as deepseek-bio --model DeepSeek --topic "Фотосинтез" [--overwrite] [--assets dir]

Writes packages/<as>/test.json, keys/<as>.key.json, prints errors/warnings and the shell link,
appends one line to results/chat-trials.md (model, topic, json ok, errors, warnings, tasks).
The reply is taken as is: nothing is repaired, so the log shows what the model really produced.
import_reply() is also used by tools/serve.py (POST /api/import, the launcher page).
"""
import argparse
import datetime
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import shortform  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
FENCE = re.compile(r'```(?:json)?\s*\n(.*?)```', re.S)
ID_RE = re.compile(r'^[A-Za-z0-9-]{1,80}$')
PROTECTED = {'example', 'formats'}
TASKS = {'choice', 'cloze', 'open', 'draw', 'order', 'match'}


def blocks(text):
    found = FENCE.findall(text)
    if not found:  # no fences: take top-level {...} objects
        depth, start = 0, None
        for i, ch in enumerate(text):
            if ch == '{':
                start = i if depth == 0 else start
                depth += 1
            elif ch == '}' and depth:
                depth -= 1
                if depth == 0:
                    found.append(text[start:i + 1])
    return found


def parse(text, notes=None):
    """-> (test, key, problems). Keys may sit inside tasks ("key" field) or in a separate key block.
    The short form (tools/shortform.py) is expanded first; what was guessed goes to `notes`."""
    test = key = None
    bad = []
    notes = [] if notes is None else notes
    raws = [r for r in blocks(text) if '{' in r]  # a code block without braces is the plan or prose, not JSON
    two_blocks = any('testshell-key/1' in r for r in raws)  # old format: full form + a separate key block
    for raw in raws:
        raw, fixed = shortform.repair(raw)
        try:
            obj = json.loads(raw)
        except json.JSONDecodeError as e:
            bad.append(f'JSON не читается: {e.msg}, строка {e.lineno}, столбец {e.colno}')
            continue
        if not isinstance(obj, dict):
            continue
        if obj.get('schema') == 'testshell/1' or (isinstance(obj.get('pages'), list) and obj.get('schema') != 'testshell-key/1'):
            test = obj
            notes += fixed + ([] if two_blocks else shortform.expand(obj))
            if shortform.control_chars(obj):
                notes.append('в тексте непечатные символы — похоже на одинарный \\ в формуле без $…$')
            inline = {b['id']: b.pop('key') for pg in obj.get('pages', []) for b in pg.get('blocks', [])
                      if isinstance(b, dict) and 'key' in b and b.get('id')}
            for pg in obj.get('pages', []):  # the idea tag can hint the answer: it goes into the key with it
                for b in pg.get('blocks', []):
                    if isinstance(b, dict) and 'idea' in b:
                        idea = b.pop('idea')
                        if b.get('id') and isinstance(inline.get(b['id']), dict) and isinstance(idea, str) and idea.strip():
                            inline[b['id']]['idea'] = idea.strip()[:80]
            if inline:
                key = {'schema': 'testshell-key/1', 'test_id': obj.get('id'), 'items': inline}
        elif obj.get('schema') == 'testshell-key/1':
            key = obj
    if not test:
        bad.append('не найден тест: нужен один блок ```json с полем "pages"')
    elif not key:
        bad.append('не найдены ответы: в выборе нужен "key", в пропусках — ответ в [[…]]')
    return test, key, bad


def log_row(name, model, topic, r, root=ROOT):
    log = root / 'results/chat-trials.md'
    log.parent.mkdir(exist_ok=True)
    if not log.exists():
        log.write_text('| дата | модель | тема | пакет | JSON | заданий | ошибок | предупр. | спорных (вручную) |\n'
                       '|---|---|---|---|---|---|---|---|---|\n', encoding='utf-8')
    with log.open('a', encoding='utf-8') as f:
        f.write(f'| {datetime.date.today()} | {model} | {topic} | {name} | {"да" if r["json_ok"] else "нет"} | '
                f'{r["tasks"] if r["tasks"] is not None else "—"} | {len(r["errors"])} | {len(r["warnings"])} |  |\n')


def import_reply(text, name, model='?', topic='?', overwrite=False, log=True, root=ROOT, assets=None):
    """-> {ok, json_ok, exists, errors, warnings, tasks, link}. Never returns key contents."""
    notes = []
    test, key, bad = parse(text, notes) if ID_RE.match(name or '') else (None, None, [])
    return store(test, key, name, model, topic, overwrite, log, root, bad, notes, assets)


def store(test, key, name, model='?', topic='?', overwrite=False, log=True, root=ROOT, bad=(), notes=(), assets=None):
    """Write an already parsed test + key as packages/<name> and keys/<name>.key.json, then validate.
    The launcher parses in the browser (js/importer.js) and posts the result here (POST /api/store)."""
    r = {'ok': False, 'json_ok': False, 'exists': False, 'errors': [], 'warnings': [], 'tasks': None, 'link': None}
    if not ID_RE.match(name or ''):
        r['errors'].append('название (id) — только латиница, цифры и дефис')
        return r
    pkg = root / 'packages' / name
    if name in PROTECTED or (pkg.exists() and not overwrite):
        r['exists'] = True
        r['errors'].append(f'тест «{name}» уже есть — выберите другое название' +
                           ('' if name in PROTECTED else ' или разрешите замену'))
        return r
    r['errors'] += list(bad)
    if isinstance(test, dict) and isinstance(key, dict):
        r['json_ok'] = not bad
        test['id'] = key['test_id'] = name
        pkg.mkdir(parents=True, exist_ok=True)
        if assets:  # an agent's own pictures / PDF / video, referenced as assets/<file> in the test
            shutil.copytree(assets, pkg / 'assets', dirs_exist_ok=True)
        (pkg / 'test.json').write_text(json.dumps(test, ensure_ascii=False, indent=2), encoding='utf-8')
        kp = root / 'keys' / f'{name}.key.json'
        kp.parent.mkdir(exist_ok=True)
        kp.write_text(json.dumps(key, ensure_ascii=False, indent=2), encoding='utf-8')
        out = subprocess.run([sys.executable, str(ROOT / 'tools/validate.py'), str(pkg), '--key', str(kp)],
                             capture_output=True, text=True, encoding='utf-8',
                             env={**os.environ, 'PYTHONIOENCODING': 'utf-8'}).stdout
        r['errors'] += [ln.lstrip('✗ ').strip() for ln in out.splitlines() if ln.startswith('✗')]
        r['warnings'] = list(notes) + [ln.lstrip('⚠ ').strip() for ln in out.splitlines() if ln.startswith('⚠')]
        m = re.search(r'заданий: (\d+)', out)
        r['tasks'] = int(m[1]) if m else None
        r['link'] = f'shell.html?pkg=packages/{name}'
        r['ok'] = not r['errors']
    if log:
        log_row(name, model, topic, r, root)
    return r


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('reply')
    ap.add_argument('--as', dest='name', required=True, help='id пакета: латиница, цифры, дефис')
    ap.add_argument('--model', default='?')
    ap.add_argument('--topic', default='?')
    ap.add_argument('--overwrite', action='store_true')
    ap.add_argument('--assets', help='папка с картинками, PDF, видео: копируется в packages/<id>/assets')
    a = ap.parse_args()
    r = import_reply(pathlib.Path(a.reply).read_text(encoding='utf-8'), a.name, a.model, a.topic, a.overwrite, assets=a.assets)
    for e in r['errors']:
        print('✗', e)
    for w in r['warnings']:
        print('⚠', w)
    print(f'заданий: {r["tasks"]}, ошибок: {len(r["errors"])}, предупреждений: {len(r["warnings"])}')
    if r['link']:
        print(f'открыть: http://localhost:8765/{r["link"]}')


if __name__ == '__main__':
    main()
