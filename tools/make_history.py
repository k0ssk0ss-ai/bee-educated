"""Build packages/history — a short demo test on Russian history of the XIX century that uses most
exercise formats. Run:  python tools/make_history.py  (writes test.json, assets/timeline.svg, keys/history-01.key.json)
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
PKG = ROOT / 'packages/history'
KEY = {}
W, H = 600, 200


def x_of(year):
    return 40 + (year - 1800) * 5.2


def opts(*pairs):
    return [{'id': i, 'md': m} for i, m in pairs]


def key(tid, **k):
    KEY[tid] = k


# timeline picture: labelled events, two unlabelled dots for pins
LABELS = [(1812, 'Отечественная война', 92), (1853, 'Крымская война', 66), (1881, 'Убийство Александра II', 92)]
DOTS = [1812, 1825, 1853, 1861, 1881]
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="sans-serif">',
       f'<rect width="{W}" height="{H}" fill="#fff"/>',
       f'<line x1="40" y1="120" x2="{x_of(1900)}" y2="120" stroke="#333" stroke-width="2"/>']
for y in range(1800, 1901, 10):
    svg.append(f'<line x1="{x_of(y)}" y1="114" x2="{x_of(y)}" y2="126" stroke="#333"/>'
               f'<text x="{x_of(y)}" y="144" font-size="12" text-anchor="middle" fill="#333">{y}</text>')
for y in DOTS:
    svg.append(f'<circle cx="{x_of(y)}" cy="120" r="5" fill="#6b4fbb"/>')
covers_at = {}
for y, text, ty in LABELS:
    w = len(text) * 7.2
    svg.append(f'<line x1="{x_of(y)}" y1="{ty + 4}" x2="{x_of(y)}" y2="114" stroke="#999" stroke-dasharray="2 2"/>'
               f'<text x="{x_of(y)}" y="{ty}" font-size="13" text-anchor="middle" fill="#222">{text}</text>')
    covers_at[y] = [round((x_of(y) - w / 2 - 6) / W, 3), round((ty - 16) / H, 3),
                    round((x_of(y) + w / 2 + 6) / W, 3), round((ty + 6) / H, 3)]
svg.append('</svg>')

pages = []

pages.append({'id': 'h-pre', 'title': '1. Разминка до темы', 'blocks': [
    {'type': 'text', 'md': 'Ответьте наугад, если не знаете: после сдачи откроется короткая справка.'},
    {'type': 'choice', 'id': 'p1', 'confidence': False, 'prompt': 'При каком императоре отменили крепостное право?',
     'options': opts(('a', 'Александр I'), ('b', 'Николай I'), ('c', 'Александр II'), ('d', 'Александр III'))},
    {'type': 'text', 'show': 'after_submit', 'md': '**Справка.** Манифест об отмене крепостного права подписал Александр II '
     '19 февраля 1861 г. Крестьяне получили личную свободу, но землю выкупали; до начала выкупа они назывались *временнообязанными*.'},
]})
key('p1', correct=['c'], why='Александр I — указ о вольных хлебопашцах (1803), Николай I — секретные комитеты, Александр III — контрреформы')

pages.append({'id': 'h-recall', 'title': '2. По памяти', 'blocks': [
    {'type': 'cloze', 'id': 'r1', 'points': 2, 'md': 'Крепостное право отменено в [[y]] году. До перехода на выкуп бывшие крепостные назывались [[t]].',
     'blanks': {'y': {'size': 5}, 't': {'size': 16}}},
]})
key('r1', blanks={'y': ['1861'], 't': ['временнообязанные', 'временнообязанными', 'временно обязанные', 'временно обязанными']})

pages.append({'id': 'h-recall2', 'title': '3. …и с вариантами', 'gate': 'after_submit', 'blocks': [
    {'type': 'choice', 'id': 'r2', 'prompt': 'Как назывались выплаты крестьян государству за полученный надел?',
     'options': opts(('a', 'денежный оброк'), ('b', 'выкупные платежи'), ('c', 'подушная подать'), ('d', 'земский сбор'))},
]})
key('r2', correct=['b'], why='оброк — повинность помещику; подушная подать — налог с 1724 г.; земский сбор шёл на нужды земств')

pages.append({'id': 'h-choice', 'title': '4. Выбор одного и нескольких', 'blocks': [
    {'type': 'choice', 'id': 'c1', 'prompt': 'Какая реформа ввела всесословную воинскую повинность?',
     'options': opts(('a', 'земская 1864 г.'), ('b', 'судебная 1864 г.'), ('c', 'городская 1870 г.'), ('d', 'армейская 1874 г.'))},
    {'type': 'choice', 'id': 'c2', 'multiple': True, 'prompt': 'Что из этого сделано при Александре II? Отметьте все.',
     'options': opts(('a', 'создание земств'), ('b', 'учреждение Государственной думы'), ('c', 'суд присяжных'), ('d', 'учреждение министерств'))},
]})
key('c1', correct=['d'], why='военная реформа Милютина, 1874 г.')
key('c2', correct=['a', 'c'], why='Дума — 1906 г., Николай II; министерства — 1802 г., Александр I')

pages.append({'id': 'h-two', 'title': '5. Ответ + «почему»', 'blocks': [
    {'type': 'choice', 'id': 't1', 'prompt': 'Какое событие сильнее всего подтолкнуло Александра II к реформам?',
     'options': opts(('a', 'восстание декабристов'), ('b', 'поражение в Крымской войне'), ('c', 'победа над Наполеоном'), ('d', 'польское восстание 1830 года'))},
    {'type': 'choice', 'id': 't2', 'prompt': '**Почему именно оно?**',
     'options': opts(('a', 'показало отставание армии и хозяйства'), ('b', 'армия оказалась слишком малочисленной'),
                     ('c', 'император лично попал в плен'), ('d', 'страна потеряла выход к Балтике'))},
    {'type': 'open', 'id': 't3', 'rows': 2, 'prompt': 'Если ни одна причина не подошла — напишите свою.'},
]})
key('t1', correct=['b'], why='декабристы — 1825 г., Наполеон — 1812 г., польское восстание 1830 г. — при Николае I')
key('t2', correct=['a'], why='армия была многочисленной, но с устаревшим оружием, парусным флотом и без железных дорог на юг')
key('t3', rubric='необязательное; засчитать, если причина — отсталость, видная по итогам войны')

pages.append({'id': 'h-om', 'title': '6. Хронология и пары', 'blocks': [
    {'type': 'order', 'id': 'o1', 'top': 'раньше', 'bottom': 'позже', 'prompt': 'Расставьте события по времени.',
     'items': [{'id': 's1', 'md': 'Бородинское сражение'}, {'id': 's2', 'md': 'восстание декабристов'},
               {'id': 's3', 'md': 'Крымская война'}, {'id': 's4', 'md': 'отмена крепостного права'},
               {'id': 's5', 'md': 'убийство Александра II'}]},
    {'type': 'match', 'id': 'm1', 'prompt': 'Сопоставьте императора и годы правления.',
     'left': [{'id': 'l1', 'md': 'Александр I'}, {'id': 'l2', 'md': 'Николай I'}, {'id': 'l3', 'md': 'Александр II'}],
     'right': [{'id': 'r1', 'md': '1801–1825'}, {'id': 'r2', 'md': '1825–1855'}, {'id': 'r3', 'md': '1855–1881'}, {'id': 'r4', 'md': '1881–1894'}]},
]})
key('o1', correct=['s1', 's2', 's3', 's4', 's5'])
key('m1', correct={'l1': 'r1', 'l2': 'r2', 'l3': 'r3'}, why='1881–1894 — Александр III')

pages.append({'id': 'h-pic', 'title': '7. Лента времени: точки и закрытые подписи', 'blocks': [
    {'type': 'image', 'src': 'assets/timeline.svg', 'width': 1, 'caption': 'Россия в XIX веке',
     'pins': [{'x': round(x_of(1825) / W, 3), 'y': 0.6}, {'x': round(x_of(1861) / W, 3), 'y': 0.6}],
     'covers': [{'rect': covers_at[1853], 'label': 'А', 'reveal': 'after_submit'},
                {'rect': covers_at[1881], 'label': 'Б', 'style': 'blur'}]},
    {'type': 'match', 'id': 'i1', 'prompt': 'Что произошло в отмеченные годы?',
     'left': [{'id': 'l1', 'md': 'Точка 1'}, {'id': 'l2', 'md': 'Точка 2'}],
     'right': [{'id': 'r1', 'md': 'восстание декабристов'}, {'id': 'r2', 'md': 'отмена крепостного права'},
               {'id': 'r3', 'md': 'земская реформа'}, {'id': 'r4', 'md': 'начало правления Александра II'}]},
    {'type': 'cloze', 'id': 'i2', 'md': 'Под плашкой А — [[w]] война. Под размытием Б — убийство императора [[e]].',
     'blanks': {'w': {'size': 10}, 'e': {'size': 12}}},
]})
key('i1', correct={'l1': 'r1', 'l2': 'r2'}, why='точка 1 — 1825, точка 2 — 1861')
key('i2', blanks={'w': ['Крымская', 'крымская'], 'e': ['Александра II', 'Александра 2', 'Александра Второго']})

pages.append({'id': 'h-why', 'title': '8. Объясните', 'blocks': [
    {'type': 'open', 'id': 'e1', 'rows': 4, 'points': 2,
     'prompt': 'Объясните, почему после 1861 г. многие крестьяне остались недовольны реформой. Назовите две причины.'},
]})
key('e1', answer='Землю нужно было выкупать (выкупные платежи на 49 лет), часть земли ушла помещикам (отрезки), '
       'до выкупа крестьяне оставались временнообязанными и несли повинности.',
    rubric='по 1 б. за каждую из двух разных причин: выкуп/платежи; отрезки или малые наделы; временнообязанное положение. '
           '0 б. за «реформа была плохая» без механизма')

pages.append({'id': 'h-draw', 'title': '9. Отметить на ленте времени', 'blocks': [
    {'type': 'draw', 'id': 'd1', 'points': 2, 'bg': {'numberline': {'from': 1800, 'to': 1900, 'step': 10}},
     'prompt': 'Закрасьте отрезок правления Николая I и поставьте точку в год отмены крепостного права.'},
    {'type': 'text', 'show': 'after_submit', 'md': '**Сверка:** Николай I — 1825–1855; отмена крепостного права — 1861.'},
]})
key('d1', rubric='1 б. — отрезок 1825–1855 (±2 года); 1 б. — точка у 1861')

pages.append({'id': 'h-mix', 'title': '10. Вперемешку', 'blocks': [
    {'type': 'cloze', 'id': 'x1', 'md': 'Бородинское сражение произошло в [[y]] году.', 'blanks': {'y': {'size': 5}}},
    {'type': 'cloze', 'id': 'x2', 'md': 'Восстание декабристов — на [[p]] площади Петербурга.', 'blanks': {'p': {'size': 10}}},
    {'type': 'cloze', 'id': 'x3', 'md': 'Земская и судебная реформы — [[y]] год.', 'blanks': {'y': {'size': 5}}},
]})
key('x1', blanks={'y': ['1812']})
key('x2', blanks={'p': ['Сенатской', 'сенатской']})
key('x3', blanks={'y': ['1864']})

test = {
    'schema': 'testshell/1', 'id': 'history-01', 'title': 'История России XIX века — пробный тест', 'mode': 'open',
    'intro': 'Короткий тест на 10 страниц: на каждой свой формат заданий. После сдачи страницы откроются пояснения.',
    'pages': pages,
}
(PKG / 'assets').mkdir(parents=True, exist_ok=True)
(PKG / 'assets/timeline.svg').write_text(''.join(svg), encoding='utf-8')
(PKG / 'test.json').write_text(json.dumps(test, ensure_ascii=False, indent=2), encoding='utf-8')
(ROOT / 'keys/history-01.key.json').write_text(json.dumps({'schema': 'testshell-key/1', 'test_id': 'history-01', 'items': KEY},
                                                          ensure_ascii=False, indent=2), encoding='utf-8')
print('pages', len(pages), 'tasks', len(KEY))
