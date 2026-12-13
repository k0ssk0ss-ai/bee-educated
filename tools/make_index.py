"""packages/index.json: the public packages listed by the launcher on a static host (GitHub Pages),
where GET /api/packages does not exist. Run after changing a public package:  python tools/make_index.py"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUBLIC = ('formats', 'example')
TASKS = {'choice', 'cloze', 'open', 'draw', 'order', 'match'}


def main():
    rows = []
    for name in PUBLIC:
        t = json.loads((ROOT / 'packages' / name / 'test.json').read_text(encoding='utf-8'))
        blocks = [b for p in t['pages'] for b in p['blocks']]
        n = sum(b.get('type') in TASKS or (b.get('type') == 'diagram' and 'id' in b) or bool(b.get('draw')) for b in blocks)
        rows.append({'id': name, 'test_id': t['id'], 'title': t['title'], 'tasks': n, 'sample': True})
    (ROOT / 'packages/index.json').write_text(json.dumps(rows, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'packages/index.json: {len(rows)}')


if __name__ == '__main__':
    main()
