"""Short form of a chat reply (tools/shortform.py) through the real importer and validator."""
import json
import pathlib
import shutil
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import import_chat  # noqa: E402
import shortform  # noqa: E402

# the plan the prompt asks for before the JSON: a table in prose, sometimes put in a plain code block by a model
PLAN = '''План:

| № | тип | мысль | опора |
|---|---|---|---|
| 1 | выбор | сложение дробей | ничего |

```
Проверка: мысли не повторяются; схема — задание 6; развёрнутых 1 из 7.
```

'''

SHORT = r'''Вот тест.
```json
{ "title": "Проба", "pages": [ { "title": "Всё в короткой форме", "blocks": [
  {"type":"choice","prompt":"Сколько будет $\frac{1}{2}+\frac{1}{2}$?","options":["0","1","2","1/4"],"key":"б: складываем половины"},
  {"type":"choice","prompt":"Отметьте все чётные.","options":["2","3","4","5"],"key":"а, в"},
  {"type":"cloze","md":"Крепостное право отменили в [[1861]] году, это [[крестьянск* реформ*|реформ* 1861*]].","key":{}},
  {"type":"order","prompt":"По времени","items":["Рюрик","Олег","Игорь"]},
  {"type":"match","prompt":"Столицы","pairs":[["Франция","Париж"],["Италия","Рим"]],"extra":["Мадрид"]},
  {"type":"open","prompt":"Почему?","key":{"answer":"потому что…","rubric":"1 б. — причина; 1 б. — пример; 0 б. — без обоснования"}},
  {"type":"diagram","kind":"cycle","prompt":"Дополните.","items":["Испарение","[[осадк*]]","Сток"]},
  {"type":"text","text":"пояснение",},
]}]}
```'''


class Short(unittest.TestCase):
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / 'tools', self.root / 'tools')
        for d in ('packages', 'keys', 'results'):
            (self.root / d).mkdir()

    def tearDown(self):
        shutil.rmtree(self.root)

    def test_plan_before_json_is_ignored(self):
        r = import_chat.import_reply(PLAN + SHORT, 'plan', log=False, root=self.root)
        self.assertEqual((r['ok'], r['tasks'], r['errors']), (True, 7, []))

    def test_short_reply_imports_clean(self):
        r = import_chat.import_reply(SHORT, 'short', log=False, root=self.root)
        self.assertTrue(r['ok'], r['errors'])
        self.assertEqual(r['tasks'], 7)
        test = json.loads((self.root / 'packages/short/test.json').read_text(encoding='utf-8'))
        key = json.loads((self.root / 'keys/short.key.json').read_text(encoding='utf-8'))['items']
        b = test['pages'][0]['blocks']
        self.assertEqual([x['id'] for x in b if 'id' in x], ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'])
        self.assertTrue(test['math'])
        self.assertIn('\\frac{1}{2}', b[0]['prompt'])                       # single \ repaired, not a form feed
        self.assertEqual(key['q1'], {'correct': ['b'], 'why': 'складываем половины'})
        self.assertEqual(key['q2']['correct'], ['a', 'c'])
        self.assertTrue(b[1]['multiple'])
        self.assertEqual(b[2]['md'], 'Крепостное право отменили в [[b1]] году, это [[b2]].')
        self.assertEqual(key['q3']['blanks'], {'b1': ['1861'], 'b2': ['крестьянск* реформ*', 'реформ* 1861*']})
        self.assertEqual(key['q4']['correct'], ['s1', 's2', 's3'])
        self.assertEqual(key['q5']['correct'], {'l1': 'r1', 'l2': 'r2'})
        self.assertEqual(len(b[4]['right']), 3)
        self.assertEqual(b[5]['points'], 2)
        self.assertEqual(b[6]['items'][1], '[[b1]]')
        self.assertEqual(key['q7']['blanks'], {'b1': ['осадк*']})
        self.assertEqual(b[7]['md'], 'пояснение')
        self.assertTrue(any('одинарный' in w for w in r['warnings']), r['warnings'])
        self.assertTrue(any('запятые' in w for w in r['warnings']), r['warnings'])

    def test_prompt_example_imports_clean(self):
        s = (ROOT / 'PROMPT_CHAT.md').read_text(encoding='utf-8')
        ex = s[s.index('## Образец записи'):s.index('## Какие задания')]
        r = import_chat.import_reply(ex, 'sample', log=False, root=self.root)
        self.assertEqual((r['ok'], r['errors'], r['warnings']), (True, [], []))
        self.assertEqual(r['tasks'], 6)

    def test_old_two_block_reply_keeps_its_key(self):
        test = {'schema': 'testshell/1', 'id': 't', 'title': 'T', 'pages': [{'id': 'p1', 'blocks': [
            {'type': 'cloze', 'id': 'q1', 'md': 'Год: [[x]]'}]}]}
        key = {'schema': 'testshell-key/1', 'test_id': 't', 'items': {'q1': {'blanks': {'x': ['1861']}}}}
        reply = f"```json\n{json.dumps(test)}\n```\n```json\n{json.dumps(key)}\n```"
        r = import_chat.import_reply(reply, 'old', log=False, root=self.root)
        self.assertTrue(r['ok'], r['errors'])
        k = json.loads((self.root / 'keys/old.key.json').read_text(encoding='utf-8'))['items']
        self.assertEqual(k['q1']['blanks'], {'x': ['1861']})

    def test_deepseek_style_reply(self):
        """plain ``` fence, no schema, redundant list keys on cloze / order / match (seen from DeepSeek)"""
        t = {'title': 'T', 'pages': [{'title': 'A', 'blocks': [
            {'type': 'choice', 'prompt': 'В?', 'options': ['раз', 'два', 'три'], 'key': 'б: потому'},
            {'type': 'cloze', 'md': 'Критерии: [[важност*]] и [[срочност*]].', 'key': ['важность', 'срочность']},
            {'type': 'order', 'prompt': 'П', 'items': ['x', 'y', 'z'], 'key': ['x', 'y', 'z']},
            {'type': 'match', 'prompt': 'С', 'pairs': [['a', 'b'], ['c', 'd']], 'extra': ['e'], 'key': [['a', 'b'], ['c', 'd']]},
            {'type': 'open', 'prompt': 'О', 'key': {'answer': 'о', 'rubric': '1 б. — а; 1 б. — б; 0 б. — нет'}}]}]}
        reply = "Этот ответ сгенерирован AI\n```\n" + json.dumps(t, ensure_ascii=False, indent=2) + "\n```"
        r = import_chat.import_reply(reply, 'ds', log=False, root=self.root)
        self.assertEqual((r['ok'], r['errors']), (True, []))
        self.assertEqual(r['tasks'], 5)
        k = json.loads((self.root / 'keys/ds.key.json').read_text(encoding='utf-8'))['items']
        self.assertEqual(k['q2']['blanks'], {'b1': ['важност*'], 'b2': ['срочност*']})
        self.assertEqual(k['q3']['correct'], ['s1', 's2', 's3'])
        self.assertEqual(k['q4']['correct'], {'l1': 'r1', 'l2': 'r2'})

    def test_alien_script_flagged(self):
        from audit import audit
        test = {'pages': [{'id': 'p1', 'blocks': [{'type': 'open', 'id': 'q1', 'prompt': 'Почему?'}]}]}
        key = {'items': {'q1': {'answer': 'Начать с薄弱 тем', 'rubric': '1 б. — 薄弱 темы; 1 б. — α и β можно'}}}
        w = [x for x in audit(test, key) if 'чужого' in x]
        self.assertEqual(w, ['ключ q1: символы чужого алфавита «薄弱» — похоже на сбой модели, замените русским словом'])

    def test_full_form_untouched(self):
        full = {'schema': 'testshell/1', 'id': 'x', 'title': 'T', 'pages': [{'id': 'p1', 'blocks': [
            {'type': 'cloze', 'id': 'q1', 'md': '[[x]]', 'key': {'blanks': {'x': ['1']}}},
            {'type': 'choice', 'id': 'q2', 'options': [{'id': 'k', 'md': '1'}, {'id': 'm', 'md': '2'}], 'key': {'correct': ['m'], 'why': 'w'}},
            {'type': 'order', 'id': 'q3', 'items': [{'id': 'z', 'md': '1'}, {'id': 'y', 'md': '2'}], 'key': {'correct': ['y', 'z']}}]}]}
        before = json.dumps(full['pages'][0]['blocks'], ensure_ascii=False)
        shortform.expand(full)
        b = full['pages'][0]['blocks']
        self.assertEqual(b[0]['md'], '[[x]]')
        self.assertEqual(b[1]['key']['correct'], ['m'])
        self.assertEqual(b[2]['key']['correct'], ['y', 'z'])
        self.assertIn('"id": "q1"', before)

    def test_repair(self):
        good = r'{"a": "$\\frac{1}{2}$"}'
        self.assertEqual(shortform.repair(good), (good, []))
        fixed, notes = shortform.repair(r'{"a": "$\frac{1}{2} \times 3$"}')
        self.assertEqual(json.loads(fixed)['a'], r'$\frac{1}{2} \times 3$')
        self.assertTrue(notes)
        self.assertEqual(json.loads(shortform.repair('{"a": [1, 2,],\n// note\n"b": 3,}')[0]), {'a': [1, 2], 'b': 3})


if __name__ == '__main__':
    unittest.main()
