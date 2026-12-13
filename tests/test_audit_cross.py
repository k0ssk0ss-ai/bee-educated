"""Checks across tasks in tools/audit.py: no visuals, one task giving away another, dead match extras."""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tools'))
from audit import audit  # noqa: E402


def cloze(i, md):
    return {'id': i, 'type': 'cloze', 'md': md, 'blanks': {'b1': {}}}


class CrossTaskAudit(unittest.TestCase):
    def setUp(self):
        blocks = [cloze(f'q{n}', f'Вопрос номер {n}: [[b1]]') for n in range(1, 9)]
        blocks[1] = {'id': 'q2', 'type': 'choice', 'prompt': 'Что образуется в световой фазе?',
                     'options': [{'id': 'a', 'md': 'АТФ и НАДФН'}, {'id': 'b', 'md': 'глюкоза'}]}
        blocks[2] = {'id': 'q3', 'type': 'match', 'prompt': 'Соотнесите',
                     'left': [{'id': 'l1', 'md': 'день'}], 'right': [{'id': 'r1', 'md': 'свет'}, {'id': 'r2', 'md': 'при любом шуме бросать работу'}]}
        self.test = {'pages': [{'id': 'p1', 'blocks': blocks}]}
        self.key = {'items': {f'q{n}': {'blanks': {'b1': [f'ответ{n}']}} for n in range(1, 9)}}
        self.key['items']['q1'] = {'blanks': {'b1': ['НАДФН']}}
        self.key['items']['q2'] = {'correct': ['a']}
        self.key['items']['q3'] = {'correct': {'l1': 'r1'}}

    def test_flags(self):
        w = audit(self.test, self.key)
        self.assertTrue(any('нет ни одной схемы' in x for x in w), w)
        self.assertTrue(any(x.startswith('q1: ответ подсказан в задании q2') for x in w), w)
        self.assertTrue(any(x.startswith('q3: лишний вариант') for x in w), w)

    def test_visual_and_later_page_silence_it(self):
        self.test['pages'][0]['blocks'].append({'type': 'diagram', 'kind': 'process', 'items': ['a', 'b']})
        self.test['pages'].insert(0, {'id': 'p0', 'blocks': [self.test['pages'][0]['blocks'].pop(0)]})  # q1 before q2
        w = audit(self.test, self.key)
        self.assertFalse(any('нет ни одной схемы' in x or 'подсказан' in x for x in w), w)


if __name__ == '__main__':
    unittest.main()
