# For AI agents working in this repository

This is an offline test shell: an AI writes a test package, a student takes it in the browser,
the AI checks the exported answers.

**Making a test, checking answers, a re-test** → follow `.claude/skills/bee-test/SKILL.md` (Claude Code loads it
by itself; other agents read it now). It uses the same prompt and importer as the site, plus one revision pass.

**Changing the shell** → `AUTHORING.md` (formats of `test.json`, `key.json`, `review.json`), `README.md` (how to run).
`AI_GUIDE.md` is the reference behind the rules (research, every format, pictures, feedback): look things up
there, no need to read it first.

Hard rules:
- Never put an answer in `test.json`. The shell gets the key only for the self-check (`fetchKey` in `js/selfcheck.js`),
  then locks the answers and marks the export «ключ уже открыт». Key sources: a test imported in the browser →
  localStorage (`js/store.js`); under `serve.py` → `GET /api/key?test=<id>`, only after `results/<id>/answers.json`
  exists (`serve.py` never serves `keys/` as files); on a static host (GitHub Pages) → `keys/<id>.key.json`,
  which is why only the public samples' keys are committed.
- The browser modules `js/shortform.js`, `js/importer.js`, `js/validate.js`, `js/audit.js`, `js/prompt.js` mirror the Python tools;
  `tests/test_parity.py` (needs Node) keeps them identical. Change both sides together.
- Validate every package: `python tools/validate.py packages/<id> --key keys/<id>.key.json` → `ошибок: 0`.
- Tests: `python -m unittest discover tests` and `tests/index.html` in the browser (all green).
- Student-facing text is Russian; code comments and docs are English.
- Personal tests, keys and results stay out of git (see `.gitignore`); only `packages/example` and `packages/formats` (format showcase, built by `tools/make_formats.py`) are public.
- Do not submit pages in a student's real test while `serve.py` runs: it overwrites `results/<id>/`.
