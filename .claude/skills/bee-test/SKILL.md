---
name: bee-test
description: Make a test for the student in this shell, check their answers, or build a re-test — the agent mode of Bee Educated. Use for «сделай тест», «тест по теме…», «тест по этому конспекту/файлу», «я сделал», «я прошёл», «проверь тест <id>», «повтори ошибки», «повторный тест».
---

# Bee Educated: the agent mode

You write tests by the same rules as a chat bot on the site (`PROMPT_CHAT.md`) and through the same importer, so
every improvement of the prompt and the audit reaches both modes. What you add is what a chat cannot do: the
student's own files, their answers read straight from the folder, a review shown in the shell, notes that carry
over to the next test.

Keep it cheap: the importer, validator and audit are code (free); you make **one** revision pass, not a series
of checks. Talk to the student in Russian.

## 1. «Сделай тест»

1. **Settings.** Take from the request, else defaults; ask only if the topic is unclear.
   Subject `any|math|chem|bio|hist|soc|lit|lang`, pages 2–10 (5), tasks 5–40 (14),
   level `базовый|экзамен|олимпиадный` (экзамен), hard tasks (3), plot `нет|лёгкая рамка|сквозной`.
2. **Context.** Read `student/notes.md` if it exists (what the student confuses, past disputes, wishes).
   `tools/prompt.py` adds the idea tags from `student/mistakes.json` by itself, so repeated ideas keep their tag.
   If the student points to a file (конспект, учебник, слайды), build the test on it and say so in the topic.
3. **Prompt.** `python tools/prompt.py --topic "<тема; что пройдено; зачем>" --subject … --level …` →
   follow the printed prompt exactly as a chat would: plan table, then one ```json block. Save the reply
   to `drafts/<id>.md` (git-ignored).
4. **Own files** (optional): pictures, a PDF page, a video clip go to `drafts/<id>-assets/` and are referenced
   as `assets/<file>` (PDF rectangles: `tools/pdf_grid.py`; video: `tools/clip.py`; block formats: `AUTHORING.md`).
5. **Import:** `python tools/import_chat.py drafts/<id>.md --as <id> --model <you> --topic "<тема>"
   [--assets drafts/<id>-assets] --overwrite` → errors and audit warnings.
6. **One revision pass** — fix the errors and, in the same pass, reread the test as the student:
   - what will they learn; does every page teach one part of the topic;
   - is any idea checked twice, does one task give away another;
   - is every task clear, has one defensible answer, distractors a real student would pick;
   - each audit warning: fix it, or keep it with a one-line reason.
   Edit `drafts/<id>.md`, import again.
7. **Hand over.** `python tools/serve.py` (in the background if not running) and give the link
   `http://localhost:8765/shell.html?pkg=packages/<id>`. Mention any warning you kept, in one line.

## 2. «Я сделал» / «проверь тест <id>»

1. Read `results/<id>/for_ai.md` (it holds the review instructions), look at `drawings/*.png`,
   read `keys/<id>.key.json`.
2. Feedback **in chat**, as `for_ai.md` says: disputed tasks first, then errors at confidence 4–5;
   per error — the question, their answer (quote), where it broke, the right idea in 1–3 sentences; end with 2–4 steps.
3. Write `results/<id>/review.json` (shape: `AUTHORING.md` → «review.json») when it adds something the chat
   cannot: colours in the shell, marks on drawings, `after_review` pages.
4. A dispute that is right → fix the package and the key (`--overwrite` import of the corrected draft).
5. Update `student/notes.md` (create it if missing; keep it under ~40 lines, newest first): what they confuse,
   errors made with confidence, disputes and what changed after them, wishes about tests.

## 3. «Повтори ошибки» / re-test

Source: `student/mistakes.json` (the browser journal, synced while `serve.py` runs; `kind` confident > wrong > guess,
`idea` groups them across tests), plus the results of the last test. Before building, merge tags that name one
idea: edit `merges` (`{"old tag": "common tag"}`), never the records. Missed items and confident errors → `packages/<id>-r1` with the same ideas in new wording, plus 20–30 % of
earlier items; date it by `AI_GUIDE.md` §7 (exam in a week → 1–2 days; in a month → ~1 week). Same steps as §1.

## Only when asked

Blind solving by a fresh helper without the key, checking facts against sources, looking at the pages in a
browser, reminders on a schedule. They cost extra turns; offer them before a real exam or when a picture
must be right.

## Do not

- Put an answer into `test.json` (the importer keeps keys out; never hand-edit them in).
- Submit pages in the student's test yourself while `serve.py` runs: it overwrites `results/<id>/`.
- Commit `packages/<id>`, `keys/`, `results/`, `drafts/`, `student/`: they are the student's (git-ignored).
