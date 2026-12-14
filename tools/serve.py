"""Local server for the test shell (PDF.js, modules and fonts need http://). Python stdlib only.

    python tools/serve.py            -> opens http://localhost:8765/shell.html
    python tools/serve.py --no-open  -> just serve
    python tools/serve.py --pkg packages/my-test

keys/ and results/ are never served as files, so answer keys can't be peeked through the shell.

Folder bridge (so the AI reads answers itself, nothing to upload):
    POST /api/save?test=<id>   body: the for_ai zip -> unpacked into results/<id>/
    GET  /api/review?test=<id> -> {"mtime", "text"} of results/<id>/review.json, 404 if none
    GET  /api/ping             -> {"ok": true}
    GET  /api/key?test=<id>    -> keys/<id>.key.json, ONLY after results/<id>/answers.json exists (self-check)
Launcher (index.html):
    GET  /api/packages         -> [{id, title, tasks, answered, reviewed}] (never anything from keys/)
    POST /api/import           body JSON {text, name, model, topic, overwrite} -> import_chat.import_reply() result
    POST /api/store            body JSON {test, key, notes, name, model, topic, overwrite} -> import_chat.store() (parsed by js/importer.js)
Mistake journal (js/mistakes.js), so an agent can read it and merge idea tags by editing the file:
    GET  /api/mistakes         -> student/mistakes.json, {records: [], merges: {}} if none
    PUT  /api/mistakes         body JSON {records, merges} -> student/mistakes.json
"""
import argparse
import http.server
import io
import json
import os
import pathlib
import re
import shutil
import socketserver
import sys
import urllib.parse
import webbrowser
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
PRIVATE = ('keys', 'results')
ID_RE = re.compile(r'^[A-Za-z0-9-]{1,80}$')
MAX_UPLOAD = 64 << 20
sys.path.insert(0, str(ROOT / 'tools'))
import import_chat  # noqa: E402

ZIP_NAMES = re.compile(r'^(for_ai\.md|answers\.json|drawings/[A-Za-z0-9-]+\.png)$')


def _norm(p):
    return os.path.normcase(os.path.abspath(str(p)))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2',
                      '.json': 'application/json', '.md': 'text/markdown; charset=utf-8'}
    root = ROOT

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(self.root), **kw)

    # ---- static files -------------------------------------------------------
    def blocked(self):
        """True for anything that resolves into a private folder or a dot-folder (after %-decoding and ..)."""
        path = _norm(pathlib.Path(self.translate_path(self.path)).resolve())
        rel = os.path.relpath(path, _norm(self.root.resolve()))
        first = rel.split(os.sep)[0]
        if rel == '.':
            return False
        return rel.startswith('..') or first in PRIVATE or first.startswith('.')

    def do_HEAD(self):
        if self.blocked():
            return self.send_error(403, 'not served')
        super().do_HEAD()

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        if url.path.startswith('/api/'):
            return self.api_get(url)
        if self.blocked():
            return self.send_error(403, 'not served')
        rng = re.match(r'bytes=(\d*)-(\d*)$', self.headers.get('Range', ''))
        path = pathlib.Path(self.translate_path(self.path))
        if rng and any(rng.groups()) and path.is_file():  # video seeking needs byte ranges
            return self.send_range(path, *rng.groups())
        super().do_GET()

    def send_range(self, path, a, b):
        size = path.stat().st_size
        if a:
            start, end = int(a), min(int(b), size - 1) if b else size - 1
        else:  # suffix: last N bytes
            start, end = max(0, size - int(b)), size - 1
        if start >= size or start > end:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(str(path)))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(end - start + 1))
        self.end_headers()
        with open(path, 'rb') as f:
            f.seek(start)
            left = end - start + 1
            try:
                while left > 0:
                    chunk = f.read(min(1 << 16, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass

    # ---- folder bridge ------------------------------------------------------
    def json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def test_dir(self, url):
        tid = urllib.parse.parse_qs(url.query).get('test', [''])[0]
        return (self.root / 'results' / tid) if ID_RE.match(tid) else None

    def same_origin(self):
        origin = self.headers.get('Origin')
        if not origin:
            return True
        host = urllib.parse.urlsplit(origin).netloc
        return host == self.headers.get('Host')

    def api_get(self, url):
        if url.path == '/api/ping':
            return self.json(200, {'ok': True})
        if url.path == '/api/review':
            d = self.test_dir(url)
            if d is None:
                return self.json(400, {'error': 'bad test id'})
            f = d / 'review.json'
            if not f.is_file():
                return self.json(404, {'error': 'no review yet'})
            return self.json(200, {'mtime': f.stat().st_mtime, 'text': f.read_text(encoding='utf-8')})
        if url.path == '/api/key':
            d = self.test_dir(url)
            if d is None:
                return self.json(400, {'error': 'bad test id'})
            if not (d / 'answers.json').is_file():
                return self.json(403, {'error': 'сначала сохраните ответы'})
            k = self.root / 'keys' / f'{d.name}.key.json'
            if not k.is_file():
                return self.json(404, {'error': 'у этого теста нет ключа'})
            return self.json(200, json.loads(k.read_text(encoding='utf-8')))
        if url.path == '/api/packages':
            return self.json(200, self.packages())
        if url.path == '/api/mistakes':
            f = self.root / 'student' / 'mistakes.json'
            if not f.is_file():
                return self.json(200, {'records': [], 'merges': {}})
            try:
                return self.json(200, json.loads(f.read_text(encoding='utf-8')))
            except ValueError:
                return self.json(500, {'error': 'student/mistakes.json не читается'})
        self.json(404, {'error': 'unknown api'})

    def do_PUT(self):
        url = urllib.parse.urlsplit(self.path)
        if url.path != '/api/mistakes':
            return self.json(404, {'error': 'unknown api'})
        if self.headers.get('Content-Type') != 'application/json' or not self.same_origin():
            return self.json(403, {'error': 'forbidden'})
        n = int(self.headers.get('Content-Length') or 0)
        if not 0 < n <= MAX_UPLOAD:
            return self.json(413, {'error': 'too large or empty'})
        try:
            j = json.loads(self.rfile.read(n))
            assert isinstance(j.get('records'), list) and isinstance(j.get('merges'), dict)
        except (ValueError, AssertionError, AttributeError):
            return self.json(400, {'error': 'expected {records: [], merges: {}}'})
        d = self.root / 'student'
        d.mkdir(exist_ok=True)
        (d / 'mistakes.json').write_text(json.dumps(j, ensure_ascii=False, indent=1), encoding='utf-8')
        self.json(200, {'ok': True, 'records': len(j['records'])})

    def packages(self):
        out = []
        for f in sorted((self.root / 'packages').glob('*/test.json'), key=lambda f: -f.stat().st_mtime):
            try:
                t = json.loads(f.read_text(encoding='utf-8'))
            except (ValueError, OSError):
                continue
            n = sum(1 for p in t.get('pages', []) for b in p.get('blocks', [])
                    if isinstance(b, dict) and b.get('type') in import_chat.TASKS)
            res = self.root / 'results' / str(t.get('id', ''))
            out.append({'id': f.parent.name, 'title': t.get('title', f.parent.name), 'tasks': n,
                        'answered': (res / 'answers.json').is_file(), 'reviewed': (res / 'review.json').is_file()})
        return out

    def api_import(self, store=False):
        # application/json is a non-simple type: a cross-site page would need a preflight, which is never answered
        if self.headers.get('Content-Type') != 'application/json' or not self.same_origin():
            return self.json(403, {'error': 'forbidden'})
        n = int(self.headers.get('Content-Length') or 0)
        if not 0 < n <= 4 << 20:
            return self.json(413, {'error': 'too large or empty'})
        try:
            q = json.loads(self.rfile.read(n))
        except ValueError:
            return self.json(400, {'error': 'bad json'})
        args = (str(q.get('name', '')), str(q.get('model') or '?'), str(q.get('topic') or '?'), bool(q.get('overwrite')))
        if store:  # parsed in the browser (js/importer.js): only write the files and re-validate
            r = import_chat.store(q.get('test'), q.get('key'), *args, root=self.root, notes=q.get('notes') or [])
        else:
            r = import_chat.import_reply(str(q.get('text', '')), *args, root=self.root)
        self.json(200, r)

    def do_POST(self):
        url = urllib.parse.urlsplit(self.path)
        if url.path in ('/api/import', '/api/store'):
            return self.api_import(store=url.path == '/api/store')
        if url.path != '/api/save':
            return self.json(404, {'error': 'unknown api'})
        # a non-simple content type forces a CORS preflight, which this server never answers
        if self.headers.get('Content-Type') != 'application/zip' or not self.same_origin():
            return self.json(403, {'error': 'forbidden'})
        d = self.test_dir(url)
        if d is None:
            return self.json(400, {'error': 'bad test id'})
        n = int(self.headers.get('Content-Length') or 0)
        if not 0 < n <= MAX_UPLOAD:
            return self.json(413, {'error': 'too large or empty'})
        try:
            z = zipfile.ZipFile(io.BytesIO(self.rfile.read(n)))
            names = [x for x in z.namelist() if x != 'drawings/']  # folder entry some zip writers add
        except zipfile.BadZipFile:
            return self.json(400, {'error': 'not a zip'})
        bad = [x for x in names if not ZIP_NAMES.match(x)]
        if bad or 'answers.json' not in names:
            return self.json(400, {'error': f'unexpected entries: {bad[:3]}'})
        d.mkdir(parents=True, exist_ok=True)
        shutil.rmtree(d / 'drawings', ignore_errors=True)  # old drawings; review.json stays
        for x in names:
            out = d / x
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(z.read(x))
        self.json(200, {'ok': True, 'path': f'results/{d.name}/', 'files': len(names)})

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Accept-Ranges', 'bytes')
        super().end_headers()

    def log_message(self, *a):
        pass


def main():
    for s in (sys.stdout, sys.stderr):  # Russian messages on a cp1252/cp866 console must not crash the server
        if hasattr(s, "reconfigure"):
            s.reconfigure(errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--pkg', help='open this package instead of the launcher')
    ap.add_argument('--no-open', action='store_true')
    a = ap.parse_args()
    url = f'http://localhost:{a.port}/' + (f'shell.html?pkg={a.pkg}' if a.pkg else '')
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(('127.0.0.1', a.port), Handler) as srv:
        print(f'Тесты: {url}   (Ctrl+C — остановить)', flush=True)
        print('Ответы сохраняются в results/<id теста>/, разбор ИИ кладёт туда же: review.json', flush=True)
        if not a.no_open:
            webbrowser.open(url)
        srv.serve_forever()


if __name__ == '__main__':
    main()
