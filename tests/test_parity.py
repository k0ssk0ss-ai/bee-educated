"""The browser importer (js/importer.js + shortform/validate/audit, run in Node) must agree with the
Python one (tools/import_chat.py) word for word: same expanded test, key, errors and warnings."""
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
sys.path.insert(0, str(ROOT / 'tests'))
import audit  # noqa: E402
import import_chat  # noqa: E402
import validate  # noqa: E402
from test_shortform import SHORT, PLAN  # noqa: E402

NODE = shutil.which('node')


def fence(obj):
    return '```json\n' + json.dumps(obj, ensure_ascii=False, indent=1) + '\n```'


def page(*blocks, title='С'):
    return {'title': 'T', 'pages': [{'title': title, 'blocks': list(blocks)}]}


CH = {'type': 'choice', 'prompt': 'Что верно?', 'options': ['раз', 'два', 'три', 'четыре'], 'key': 'б: так'}
REPLIES = {
    'short': SHORT,
    'idea': '```json\n' + json.dumps(page({**CH, 'idea': ' знак скорости '}, {'type': 'cloze', 'md': 'Ответ [[5]].', 'idea': 'перевод единиц'},
                                          {'type': 'text', 'md': 'т', 'idea': 'лишнее'}), ensure_ascii=False) + '\n```',
    'plan': PLAN + SHORT,
    'deepseek': 'Вот:\n```\n' + json.dumps(page(
        CH, {'type': 'cloze', 'md': 'Критерии: [[важност*]] и [[срочност*]].', 'key': ['важность']},
        {'type': 'order', 'prompt': 'П', 'items': ['x', 'y', 'z'], 'key': ['x', 'y', 'z']},
        {'type': 'match', 'prompt': 'С', 'pairs': [['a', 'b'], ['c', 'd']], 'extra': ['e'], 'key': [['a', 'b']]},
        {'type': 'open', 'prompt': 'О', 'points': 5, 'key': {'answer': 'о', 'rubric': '1 б. — а; 1 б. — б; 0 б. — нет'}}),
        ensure_ascii=False) + '\n```',
    'two-block': fence({'schema': 'testshell/1', 'id': 't', 'title': 'T', 'pages': [{'id': 'p1', 'blocks': [
        {'type': 'cloze', 'id': 'q1', 'md': 'Год: [[x]]'}]}]}) + '\n' +
        fence({'schema': 'testshell-key/1', 'test_id': 't', 'items': {'q1': {'blanks': {'x': ['1861']}}}}),
    'errors': fence(page(
        {'type': 'cloze', 'md': 'Решите: $x = [[2]]$'},
        {'type': 'widget', 'md': 'x'},
        {'type': 'choice', 'prompt': 'В', 'options': ['1', '2'], 'key': 'е'},
        {'type': 'chart', 'rows': [['Год', 'A'], [2019, 'много'], [2020, 2, 3]]},
        {'type': 'graph', 'x': [0, 5], 'y': [0, 500], 'curves': [{'fn': '2x'}]},
        {'type': 'diagram', 'kind': 'venn', 'sets': ['A', 'B'], 'left': ['[[a]]'], 'prompt': 'Д'},
        {'type': 'diagram', 'kind': 'star', 'items': ['a', 'b']},
        {'type': 'cloze', 'md': 'Слово [[ab*]]'},
        {'type': 'order', 'items': ['один']},
        {'type': 'text', 'md': 'п', 'show': 'later'},
        {'type': 'open', 'prompt': 'О', 'format': 'math', 'hints': []},
        {'type': 'draw', 'prompt': 'Р', 'bg': {'axes': {'x': [0, 100], 'y': [5, 1]}}})),
    'full-form-bad-key': fence({'title': 'T', 'pages': [{'id': 'p1', 'blocks': [
        {'type': 'order', 'id': 'q1', 'items': [{'id': 's1', 'md': 'a'}, {'id': 's2', 'md': 'b'}], 'key': {'correct': ['s1', 's9']}},
        {'type': 'match', 'id': 'q2', 'left': [{'id': 'l1', 'md': 'a'}, {'id': 'l2', 'md': 'b'}],
         'right': [{'id': 'r1', 'md': 'c'}, {'id': 'r2', 'md': 'd'}], 'key': {'correct': {'l1': 'r1'}}},
        {'type': 'cloze', 'id': 'q3', 'md': '[[x]] и [[y]]', 'key': {'blanks': {'x': ['1'], 'z': []}}},
        {'type': 'choice', 'id': 'q4', 'options': [{'id': 'a', 'md': '1'}, {'id': 'a', 'md': '2'}], 'key': {'correct': ['a', 'k']}},
        {'type': 'open', 'id': 'q4', 'prompt': 'дубль id'}]}]}),
    'audit': fence({'title': 'T', 'pages': [{'title': 'A', 'blocks': [
        {'type': 'choice', 'prompt': 'Почему растения зелёные?', 'options': [
            'Хлорофилл поглощает красный и синий свет, а зелёный отражает, поэтому листья зелёные', 'Всегда так',
            'Только из-за воды', 'Никогда не знаем'], 'key': 'а: хлорофилл'},
        {'type': 'choice', 'prompt': 'Выберите', 'options': ['все из перечисленного', 'x^2 + 1', 'b', 'c'], 'key': 'б'},
        {'type': 'choice', 'prompt': 'Найдите', 'options': ['36 м; 6 м/с', '36 м; 3 м/с', '18 м; 6 м/с', '12 м, 6 м/с'], 'key': 'а'},
        {'type': 'cloze', 'md': 'Плотность [[1,5]] г/см³'},
        {'type': 'open', 'prompt': 'Объясните', 'points': 1, 'key': {'answer': 'Начать с薄弱 тем'}},
        {'type': 'open', 'prompt': 'Сравните', 'key': {'answer': 'о', 'rubric': '1 б. — а; 1 б. — б; 1 б. — в'}, 'points': 2}]}]}),
    'broken-json': '```json\n{"pages": [ {"blocks": [ {"type": "text" "md": "x"} ]} ]}\n```',
    'no-test': 'Извините, не могу.',
    'no-key': fence(page({'type': 'text', 'md': 'только текст'})),
    'no-fence': 'Тест: ' + json.dumps(page(CH), ensure_ascii=False),
}


def run_node(payload):
    out = subprocess.run([NODE, str(ROOT / 'tests/parity.mjs')], input=json.dumps(payload, ensure_ascii=False),
                         capture_output=True, text=True, encoding='utf-8', check=True)
    return json.loads(out.stdout)


@unittest.skipUnless(NODE, 'node не найден')
class Parity(unittest.TestCase):
    maxDiff = None
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / 'tools', self.root / 'tools')
        for d in ('packages', 'keys', 'results'):
            (self.root / d).mkdir()

    def tearDown(self):
        shutil.rmtree(self.root)

    def python(self, name, text):
        r = import_chat.import_reply(text, name, log=False, root=self.root)
        pkg, kp = self.root / 'packages' / name / 'test.json', self.root / 'keys' / f'{name}.key.json'
        r['test'] = json.loads(pkg.read_text(encoding='utf-8')) if pkg.exists() else None
        r['key'] = json.loads(kp.read_text(encoding='utf-8')) if kp.exists() else None
        return r

    def test_prompt(self):
        """tools/prompt.py builds the same prompt as the launcher for every subject, level and plot"""
        import prompt
        base = (ROOT / 'PROMPT_CHAT.md').read_text(encoding='utf-8')
        cases = [{'pages': 5, 'tasks': 14, 'level': lv, 'hard': h, 'plot': pl, 'subject': sb, 'topic': ' Тема X '}
                 for sb in prompt.SUBJECTS for lv, h, pl in (('базовый', 0, 'нет'), ('экзамен', 3, 'лёгкая рамка'),
                                                             ('олимпиадный', 5, 'сквозной'))]
        cases.append({**cases[0], 'ideas': ['путь ≠ перемещение', 'знак дискриминанта']})
        js = run_node({'prompts': [{'base': base, 's': s} for s in cases]})['prompts']
        self.assertEqual(js, [prompt.build_prompt(base, s) for s in cases])

    def test_replies(self):
        names = list(REPLIES)
        js = run_node({'replies': [{'name': n, 'text': REPLIES[n]} for n in names]})['replies']
        for n, j in zip(names, js):
            with self.subTest(n):
                p = self.python(n, REPLIES[n])
                self.assertEqual(j['ok'], p['ok'])
                if n == 'broken-json':  # parser messages differ by language; the count must not
                    self.assertEqual(len(j['errors']), len(p['errors']))
                    continue
                self.assertEqual(j['errors'], p['errors'])
                self.assertEqual(j['warnings'], p['warnings'])
                self.assertEqual(j['tasks'], p['tasks'])
                self.assertEqual(j['test'], p['test'])
                self.assertEqual(j['key'], p['key'])
        self.assertTrue(js[names.index('audit')]['warnings'])
        self.assertGreater(len(js[names.index('errors')]['errors']), 12)

    def test_packages(self):
        """every package on disk with its key: same validator errors (file-free ones) and the same audit"""
        pairs = []
        for kp in sorted((ROOT / 'keys').glob('*.key.json')):
            key = json.loads(kp.read_text(encoding='utf-8'))
            pkg = next((p for p in (ROOT / 'packages').iterdir()
                        if (p / 'test.json').exists() and json.loads((p / 'test.json').read_text(encoding='utf-8')).get('id') == key.get('test_id')), None)
            if pkg:
                pairs.append((pkg, kp, json.loads((pkg / 'test.json').read_text(encoding='utf-8')), key))
        self.assertGreaterEqual(len(pairs), 2)
        js = run_node({'packages': [{'test': t, 'key': k} for _, _, t, k in pairs]})['packages']
        for (pkg, kp, test, key), j in zip(pairs, js):
            with self.subTest(pkg.name):
                errs, tasks = validate.check(pkg, kp)
                has_files = '"src"' in json.dumps(test) or '"file"' in json.dumps(test)
                if not has_files:
                    self.assertEqual(j['errors'], errs)
                    self.assertEqual(j['tasks'], len(tasks))
                self.assertEqual(j['audit'], audit.audit(test, key))


if __name__ == '__main__':
    unittest.main()
