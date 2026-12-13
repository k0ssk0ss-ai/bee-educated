"""Reliability tests for the Python side. Stdlib only:  python -m unittest discover tests -v"""
import copy
import http.client
import io
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import zipfile
import socketserver

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import serve  # noqa: E402

BASE = {
    'id': 't-1', 'title': 'T', 'mode': 'closed',
    'pages': [{'id': 'p1', 'title': 'P', 'blocks': [
        {'type': 'text', 'md': 'hi $x$'},
        {'type': 'choice', 'id': 'q1', 'prompt': '?', 'options': [{'id': 'a', 'text': '1'}, {'id': 'b', 'text': '2'}]},
        {'type': 'cloze', 'id': 'q2', 'md': 'x = [[b1]]', 'blanks': {'b1': {}}},
        {'type': 'open', 'id': 'q3', 'prompt': 'why'},
        {'type': 'video', 'src': 'https://youtu.be/dQw4w9WgXcQ', 'start': 1, 'end': '0:05', 'role': 'intro'},
        {'type': 'order', 'id': 'q4', 'items': [{'id': 'a', 'md': '1'}, {'id': 'b', 'md': '2'}], 'hints': ['h']},
        {'type': 'match', 'id': 'q5', 'left': [{'id': 'l1', 'md': 'x'}, {'id': 'l2', 'md': 'y'}],
         'right': [{'id': 'r1', 'md': '1'}, {'id': 'r2', 'md': '2'}, {'id': 'r3', 'md': '3'}]},
    ]}],
}


def validate(test, files=()):
    with tempfile.TemporaryDirectory() as d:
        d = pathlib.Path(d)
        (d / 'test.json').write_text(json.dumps(test, ensure_ascii=False), encoding='utf-8')
        for f in files:
            (d / f).parent.mkdir(parents=True, exist_ok=True)
            (d / f).write_bytes(b'x')
        p = subprocess.run([sys.executable, str(ROOT / 'tools' / 'validate.py'), str(d)],
                           capture_output=True, text=True, encoding='utf-8')
        return p.returncode, p.stdout + p.stderr


def mutate(fn):
    t = copy.deepcopy(BASE)
    fn(t, t['pages'][0]['blocks'])
    return t


class Validate(unittest.TestCase):
    def test_example_package_is_clean(self):
        p = subprocess.run([sys.executable, str(ROOT / 'tools' / 'validate.py'), str(ROOT / 'packages' / 'example'),
                            '--key', str(ROOT / 'keys' / 'example-01.key.json')], capture_output=True, text=True, encoding='utf-8')
        self.assertEqual(p.returncode, 0, p.stdout)

    def test_base_fixture_is_clean(self):
        code, out = validate(BASE)
        self.assertEqual(code, 0, out)

    def test_each_defect_is_caught(self):
        cases = {
            'unknown type': lambda t, b: b.append({'type': 'quiz'}),
            'duplicate id': lambda t, b: b.append(copy.deepcopy(b[1])),
            'bad id chars': lambda t, b: b[1].update(id='q 1'),
            'choice without options': lambda t, b: b[1].update(options=[]),
            'cloze blank missing': lambda t, b: b[2].update(md='no blanks here'),
            'cloze blank inside math': lambda t, b: b[2].update(md='$x = [[b1]]$'),
            'video no src': lambda t, b: b[4].update(src=''),
            'video bad role': lambda t, b: b[4].update(role='outro'),
            'video start>=end': lambda t, b: b[4].update(start=9, end=3),
            'video bad time': lambda t, b: b[4].update(start='a:b'),
            'video missing file': lambda t, b: b[4].update(src='assets/none.mp4'),
            'youtube without id': lambda t, b: b[4].update(src='https://youtube.com/watch?x=1'),
            'show on task': lambda t, b: b[1].update(show='after_review'),
            'bad show value': lambda t, b: b[0].update(show='later'),
            'bad gate': lambda t, b: t['pages'][0].update(gate='sometimes'),
            'order one item': lambda t, b: b[5].update(items=[{'id': 'a', 'md': '1'}]),
            'order dup ids': lambda t, b: b[5]['items'].append({'id': 'a', 'md': '3'}),
            'order empty md': lambda t, b: b[5]['items'][0].update(md=' '),
            'order bad top': lambda t, b: b[5].update(top=''),
        'match one right': lambda t, b: b[6].update(right=[{'id': 'r1', 'md': '1'}]),
            'match no left': lambda t, b: b[6].pop('left'),
            'hints not list': lambda t, b: b[3].update(hints='подсказка'),
            'hints empty string': lambda t, b: b[3].update(hints=['']),
            'confidence not bool': lambda t, b: b[3].update(confidence='yes'),
            'pin out of range': lambda t, b: b.append({'type': 'draw', 'id': 'q9', 'pins': [{'x': 1.2, 'y': 0.5}]}),
            'cover bad rect': lambda t, b: b.append({'type': 'draw', 'id': 'q9', 'covers': [{'rect': [0.5, 0.1, 0.2, 0.3]}]}),
            'cover bad reveal': lambda t, b: b.append({'type': 'draw', 'id': 'q9', 'covers': [{'rect': [0, 0, 1, 1], 'reveal': 'soon'}]}),
            'pins on a task': lambda t, b: b[3].update(pins=[{'x': 0.1, 'y': 0.1}]),
            'graph without range': lambda t, b: b.append({'type': 'graph', 'curves': [{'fn': 'x'}]}),
            'graph unsafe formula': lambda t, b: b.append({'type': 'graph', 'x': [0, 5], 'y': [0, 5], 'curves': [{'fn': 'alert(1)'}]}),
            'graph bad point': lambda t, b: b.append({'type': 'graph', 'x': [0, 5], 'y': [0, 5], 'points': [[1, 'a']]}),
            'graph bad fill': lambda t, b: b.append({'type': 'graph', 'x': [0, 5], 'y': [0, 5], 'fill': [{'fn': 'x'}]}),
            'diagram bad kind': lambda t, b: b.append({'type': 'diagram', 'kind': 'spiral', 'items': ['a', 'b']}),
            'diagram one item': lambda t, b: b.append({'type': 'diagram', 'kind': 'process', 'items': ['a']}),
            'diagram blank without id': lambda t, b: b.append({'type': 'diagram', 'kind': 'cycle', 'items': ['a', '[[x]]']}),
            'diagram table ragged': lambda t, b: b.append({'type': 'diagram', 'kind': 'table', 'rows': [['a', 'b'], ['c']]}),
            'venn without sets': lambda t, b: b.append({'type': 'diagram', 'kind': 'venn', 'left': ['a'], 'right': ['b']}),
            'chart text value': lambda t, b: b.append({'type': 'chart', 'rows': [['Год', 'X'], [2019, 'много'], [2020, 2]]}),
            'chart one row': lambda t, b: b.append({'type': 'chart', 'rows': [['Год', 'X'], [2019, 1]]}),
            'quote empty': lambda t, b: b.append({'type': 'quote', 'source': 'кто-то'}),
            'draw bg curve bad': lambda t, b: b.append({'type': 'draw', 'id': 'q9', 'bg': {'axes': {'x': [0, 5], 'y': [0, 5], 'curves': [{'fn': '2x'}]}}}),
        }
        for name, fn in cases.items():
            with self.subTest(name):
                code, out = validate(mutate(fn))
                self.assertGreater(code, 0, f'{name} not caught:\n{out}')

    def test_local_video_ok_when_file_exists(self):
        t = mutate(lambda t, b: b[4].update(src='assets/clip.mp4'))
        self.assertEqual(validate(t, ['assets/clip.mp4'])[0], 0)


class Diagram(unittest.TestCase):
    def test_diagram_with_blank_is_a_cloze_task(self):
        t = copy.deepcopy(BASE)
        t['pages'][0]['blocks'] += [
            {'type': 'diagram', 'id': 'q9', 'kind': 'tree', 'items': ['Власть: законодательная; [[x]]', 'законодательная: парламент']},
            {'type': 'diagram', 'kind': 'venn', 'sets': ['A', 'B'], 'left': ['a'], 'both': 'c; d', 'right': ['b']},
            {'type': 'chart', 'kind': 'line', 'rows': [['Год', 'X'], [2019, '1,5'], [2020, 2]]},
            {'type': 'quote', 'md': 'текст', 'source': 'автор'}]
        code, out = validate(t)
        self.assertEqual(code, 0, out)


class Expr(unittest.TestCase):
    def test_values_and_refusals(self):
        sys.path.insert(0, str(ROOT / 'tools'))
        from expr import compile_fn
        for src, x, want in [('100-2*x', 25, 50), ('(x-1)^2-4', 3, 0), ('-x^2', 2, -4), ('2^-1', 0, 0.5),
                             ('sqrt(x)+ln(e)', 4, 3), ('3,5*x', 2, 7), ('x**2', 3, 9), ('20 − 2·x', 1, 18)]:
            self.assertAlmostEqual(compile_fn(src)(x), want, msg=src)
        for bad in ['alert(1)', 'x+', '((x)', '2x', 'x;y', '__import__', '']:
            with self.assertRaises(ValueError, msg=bad):
                compile_fn(bad)


class Match(unittest.TestCase):
    def test_shared_cases(self):
        sys.path.insert(0, str(ROOT / 'tools'))
        import match
        f = json.loads((ROOT / 'tests/fixtures/match_cases.json').read_text(encoding='utf-8'))
        for ans, acc, want in f['cases']:
            self.assertEqual(match.matches(ans, acc), want, (ans, acc))
        for p in f['bad_patterns']:
            self.assertTrue(match.check_pattern(p), p)


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = pathlib.Path(tempfile.mkdtemp())
        (cls.tmp / 'keys').mkdir()
        (cls.tmp / 'keys' / 'k.json').write_text('{"secret": 1}')
        (cls.tmp / '.git').mkdir()
        (cls.tmp / '.git' / 'config').write_text('x')
        (cls.tmp / 'pkg').mkdir()
        (cls.tmp / 'index.html').write_text('<p>root</p>')
        cls.data = bytes(range(256)) * 40  # 10240 bytes
        (cls.tmp / 'pkg' / 'v.mp4').write_bytes(cls.data)
        H = type('H', (serve.Handler,), {'root': cls.tmp})
        cls.srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), H)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def req(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        c.putrequest(method, path, skip_accept_encoding=True)
        for k, v in (headers or {}).items():
            c.putheader(k, v)
        if body is not None:
            c.putheader('Content-Length', str(len(body)))
        c.endheaders(body)
        r = c.getresponse()
        out = r.status, dict(r.getheaders()), r.read()
        c.close()
        return out

    def test_private_folders_not_served_in_any_spelling(self):
        for p in ['/keys/k.json', '/Keys/k.json', '/%6Beys/k.json', '/%6b%65ys/k.json', '/pkg/../keys/k.json',
                  '/pkg/%2e%2e/keys/k.json', '/./keys/k.json', '//keys/k.json', '/keys%2fk.json', '/.git/config',
                  '/results/x/answers.json', '/pkg/..%5ckeys%5ck.json']:
            for m in ('GET', 'HEAD'):
                with self.subTest(p=p, m=m):
                    code, _, body = self.req(m, p)
                    self.assertNotIn(code, (200, 206), p)  # 403, 404 or a harmless 301 to a folder
                    self.assertNotIn(b'secret', body)

    REPLY = ('Вот тест:\n```json\n{"schema":"testshell/1","id":"chat-01","title":"Проба","mode":"open","math":true,'
             '"pages":[{"id":"p1","title":"А","blocks":[{"type":"choice","id":"q1","prompt":"Корень $x^2=9$, $x>0$?",'
             '"options":[{"id":"a","md":"$3$"},{"id":"b","md":"$9$"},{"id":"c","md":"$-3$"}],'
             '"key":{"correct":["a"],"why":"TOPSECRET"}}]}]}\n```')

    def imp(self, name, origin=None, ctype='application/json', **extra):
        body = json.dumps({'text': self.REPLY, 'name': name, 'model': 'm', 'topic': 't', **extra}).encode()
        h = {'Content-Type': ctype, **({'Origin': origin} if origin else {})}
        return self.req('POST', '/api/import', body, h)

    def test_import_list_and_no_key_leak(self):
        code, _, body = self.imp('trial-a')
        self.assertEqual(code, 200)
        r = json.loads(body)
        self.assertTrue(r['ok'], r)
        self.assertEqual(r['tasks'], 1)
        self.assertNotIn(b'TOPSECRET', body)
        self.assertNotIn(b'"correct"', body)
        self.assertTrue((self.tmp / 'keys' / 'trial-a.key.json').is_file())
        self.assertNotIn('TOPSECRET', (self.tmp / 'packages' / 'trial-a' / 'test.json').read_text(encoding='utf-8'))
        r2 = json.loads(self.imp('trial-a')[2])  # clash refused without overwrite
        self.assertTrue(r2['exists'])
        self.assertFalse(r2['ok'])
        self.assertTrue(json.loads(self.imp('trial-a', overwrite=True)[2])['ok'])
        self.assertTrue(json.loads(self.imp('example', overwrite=True)[2])['exists'])  # public package protected
        code, _, body = self.req('GET', '/api/packages')
        lst = json.loads(body)
        self.assertIn(('trial-a', 1, False), [(p['id'], p['tasks'], p['answered']) for p in lst])
        self.assertNotIn(b'TOPSECRET', body)

    def test_key_only_after_answers_saved(self):
        self.assertEqual(self.req('GET', '/api/key?test=../keys')[0], 400)
        self.assertTrue(json.loads(self.imp('trial-k')[2])['ok'])
        self.assertEqual(self.req('GET', '/api/key?test=trial-k')[0], 403)
        (self.tmp / 'results' / 'trial-k').mkdir(parents=True)
        (self.tmp / 'results' / 'trial-k' / 'answers.json').write_text('{}')
        code, h, body = self.req('GET', '/api/key?test=trial-k')
        self.assertEqual(code, 200)
        self.assertIn(b'TOPSECRET', body)
        self.assertNotIn('Access-Control-Allow-Origin', h)
        self.assertNotEqual(self.req('GET', '/keys/trial-k.key.json')[0], 200)

    def test_import_refuses_cross_site_and_simple_types(self):
        self.assertEqual(self.imp('trial-b', origin='http://evil.example')[0], 403)
        self.assertEqual(self.imp('trial-b', ctype='text/plain')[0], 403)
        self.assertFalse((self.tmp / 'packages' / 'trial-b').exists())

    def test_root_and_public_files_served(self):
        self.assertEqual(self.req('GET', '/')[0], 200)
        self.assertEqual(self.req('GET', '/index.html')[0], 200)
        self.assertEqual(self.req('GET', '/pkg/')[0], 200)

    def test_plain_file_and_ranges(self):
        n = len(self.data)
        self.assertEqual(self.req('GET', '/pkg/v.mp4')[2], self.data)
        for rng, exp in [('bytes=0-', self.data), ('bytes=100-199', self.data[100:200]),
                         ('bytes=-500', self.data[-500:]), (f'bytes=10000-{n + 50}', self.data[10000:])]:
            with self.subTest(rng):
                code, h, body = self.req('GET', '/pkg/v.mp4', headers={'Range': rng})
                self.assertEqual((code, body), (206, exp))
                self.assertTrue(h['Content-Range'].endswith(f'/{n}'))
        for rng in ('bytes=200-100', f'bytes={n}-'):
            with self.subTest(rng):
                self.assertEqual(self.req('GET', '/pkg/v.mp4', headers={'Range': rng})[0], 416)
        self.assertEqual(self.req('GET', '/keys/k.json', headers={'Range': 'bytes=0-'})[0], 403)

    def zip_bytes(self, entries):
        b = io.BytesIO()
        with zipfile.ZipFile(b, 'w') as z:
            for name, data in entries.items():
                z.writestr(name, data)
        return b.getvalue()

    def save(self, tid, body, ctype='application/zip', origin=None):
        h = {'Content-Type': ctype}
        if origin:
            h['Origin'] = origin
        code, _, out = self.req('POST', f'/api/save?test={tid}', body, h)
        return code, json.loads(out or b'{}')

    def test_save_roundtrip_and_review(self):
        self.assertEqual(self.req('GET', '/api/ping')[0], 200)
        z = self.zip_bytes({'answers.json': '{}', 'for_ai.md': '# a', 'drawings/q7.png': b'png'})
        code, j = self.save('demo-1', z)
        self.assertEqual((code, j.get('files')), (200, 3), j)
        d = self.tmp / 'results' / 'demo-1'
        self.assertEqual((d / 'drawings' / 'q7.png').read_bytes(), b'png')
        self.assertEqual(self.req('GET', '/api/review?test=demo-1')[0], 404)
        (d / 'review.json').write_text('{"items": {}}', encoding='utf-8')
        code, _, out = self.req('GET', '/api/review?test=demo-1')
        self.assertEqual((code, json.loads(out)['text']), (200, '{"items": {}}'))
        # re-save keeps the review and drops stale drawings
        self.save('demo-1', self.zip_bytes({'answers.json': '{}'}))
        self.assertTrue((d / 'review.json').is_file())
        self.assertFalse((d / 'drawings').exists())

    def test_save_rejects_bad_input(self):
        good = self.zip_bytes({'answers.json': '{}'})
        cases = {
            'bad id': ('../x', good, 'application/zip', None),
            'bad id 2': ('a/b', good, 'application/zip', None),
            'simple content type (cross-site form)': ('ok', good, 'text/plain', None),
            'foreign origin': ('ok', good, 'application/zip', 'https://evil.example'),
            'not a zip': ('ok', b'hello', 'application/zip', None),
            'zip slip': ('ok', self.zip_bytes({'answers.json': '{}', '../../evil.txt': 'x'}), 'application/zip', None),
            'absolute path': ('ok', self.zip_bytes({'answers.json': '{}', 'C:/evil.txt': 'x'}), 'application/zip', None),
            'no answers.json': ('ok', self.zip_bytes({'for_ai.md': 'x'}), 'application/zip', None),
            'empty body': ('ok', b'', 'application/zip', None),
        }
        for name, (tid, body, ct, origin) in cases.items():
            with self.subTest(name):
                code, _ = self.save(tid, body, ct, origin)
                self.assertGreaterEqual(code, 400)
        self.assertFalse((self.tmp / 'evil.txt').exists())
        self.assertFalse((self.tmp.parent / 'evil.txt').exists())
        self.assertFalse((self.tmp / 'results' / 'ok').exists())

    def test_same_origin_post_allowed(self):
        code, _ = self.save('same-1', self.zip_bytes({'answers.json': '{}'}), origin=f'http://127.0.0.1:{self.port}')
        self.assertEqual(code, 200)

    def test_options_preflight_not_answered(self):
        self.assertGreaterEqual(self.req('OPTIONS', '/api/save?test=x')[0], 400)


if __name__ == '__main__':
    unittest.main()
