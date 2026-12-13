import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tools'))
from audit import audit  # noqa: E402


def mc(i, prompt, opts, **kw):
    return {'type': 'choice', 'id': i, 'prompt': prompt,
            'options': [{'id': k, 'md': t} for k, t in opts], **kw}


class AuditTest(unittest.TestCase):
    def run_one(self, block, key):
        return audit({'pages': [{'blocks': [block]}]}, {'items': key})

    def test_long_key(self):
        w = self.run_one(mc('q', 'Что такое X?', [('a', 'да'), ('b', 'нет'), ('c', 'очень длинный и подробный ответ')]),
                         {'q': {'correct': ['c']}})
        self.assertTrue(any('длиннее' in x for x in w))

    def test_absolutes_and_all_of_above(self):
        w = self.run_one(mc('q', 'Вопрос', [('a', 'всегда ноль'), ('b', 'все из перечисленного'), ('c', 'один')]),
                         {'q': {'correct': ['c']}})
        self.assertTrue(any('всегда' in x for x in w))
        self.assertTrue(any('перечисленного' in x for x in w))

    def test_compound_majority(self):
        opts = [('a', '36 м; 6 м/с'), ('b', '36 м; 3 м/с'), ('c', '18 м; 6 м/с'), ('d', '12 м; 6 м/с')]
        w = self.run_one(mc('q', 'Найдите', opts), {'q': {'correct': ['a']}})
        self.assertTrue(any('составные' in x for x in w))
        even = [('a', '36 м; 6 м/с'), ('b', '36 м; 3 м/с'), ('c', '18 м; 6 м/с'), ('d', '18 м; 3 м/с')]
        w = self.run_one(mc('q', 'Найдите', even), {'q': {'correct': ['a']}})
        self.assertFalse(any('составные' in x for x in w))
        w = self.run_one(mc('q', 'Плотность', [('a', '1,5 г'), ('b', '2,5 г'), ('c', '1,2 г')]), {'q': {'correct': ['a']}})
        self.assertFalse(any('составные' in x for x in w))

    def test_echo(self):
        w = self.run_one(mc('q', 'Какой процесс фотосинтеза идёт в листе?', [('a', 'фотосинтез идёт'), ('b', 'дыхание'), ('c', 'брожение')]),
                         {'q': {'correct': ['a']}})
        self.assertTrue(any('повторяется' in x for x in w))

    def test_points_and_raw_math(self):
        t = {'math': True, 'pages': [{'blocks': [
            {'type': 'open', 'id': 'o', 'prompt': 'Объясните'},
            {'type': 'choice', 'id': 'q', 'prompt': 'Какая?', 'options': [{'id': 'a', 'md': 'y = x^2'}, {'id': 'b', 'md': '$y = 2x$'}]}]}]}
        w = audit(t, {'items': {'o': {'answer': '…', 'rubric': '1 б. — a; 1 б. — b'}, 'q': {'correct': ['a']}}})
        self.assertTrue(any('points' in x for x in w))
        self.assertTrue(any('без $' in x for x in w))

    def test_clean_item(self):
        w = self.run_one(mc('q', 'Столица Франции?', [('a', 'Лион'), ('b', 'Париж'), ('c', 'Ницца')]),
                         {'q': {'correct': ['b']}})
        self.assertEqual(w, [])


if __name__ == '__main__':
    unittest.main()
