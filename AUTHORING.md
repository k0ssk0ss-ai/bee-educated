# Test shell — authoring guide for the AI (schema testshell/1)

Format reference. The method (what to ask, how to check and give feedback, with research) is in `AI_GUIDE.md`.

The shell shows a package; the student answers; the shell exports
`for_ai.md` + `answers.json`; you check them against the key and return
`review.json`. The shell NEVER sees the key.

## Files
- `packages/<id>/test.json` — the test; `packages/<id>/assets/` — png, pdf.
- `keys/<id>.key.json` — answers + rubric. Not served by `serve.py`. Write it with the test.
- Check before handing over: `python tools/validate.py packages/<id> --key keys/<id>.key.json` → must print `ошибок: 0`.
- Run: `python tools/serve.py --pkg packages/<id>` (opens `http://localhost:8765/shell.html?pkg=packages/<id>`).

## test.json
```json
{ "schema": "testshell/1", "id": "alg-07", "title": "…", "mode": "closed",
  "intro": "markdown, optional",
  "palette": [ …entries for the whole test… ],
  "pages": [ { "id": "p1", "title": "…", "gate": "free", "palette": [], "blocks": [ … ] } ] }
```
- ids: Latin letters, digits, hyphen; unique across the test (pages, tasks).
- `math`: false hides the built-in math symbols in the palette (humanities tests); own entries stay.
- `mode`: `closed` — after "Сдать страницу" the page's answers lock; `open` — editable forever.
- `gate`: `free` | `after_submit` (opens after the previous page is submitted) | `after_review` (opens once the student loads your review.json).
- A page may mix any blocks in any order — that is how a mixed test is built.
- All text fields are markdown; math in `$…$` / `$$…$$` (KaTeX). In JSON escape backslashes: `"$\\frac{a}{b}$"`.

## Material blocks
| type | fields |
|---|---|
| `text` | `md` |
| `image` | `src` (relative to package), `caption?`, `width?` (0..1 of column) |
| `pdf` | `file`, `page` (from 1), `rect` [x0,y0,x1,y1] — fractions 0..1 of the page, top-left origin; `caption?`, `width?` |
| `note` | `title?`, `md` — collapsed hint |
| `graph` | a given graph drawn by the shell from formulas (no picture needed): `x`, `y` [lo,hi]; `step?`, `ystep?` (own y scale, e.g. Q 0–50 / P 0–100), `labels?`, `names?` (["Q","P"]); `curves` [{`fn`, `label?`, `from?`, `to?`, `dash?`}], `points` [[x, y, "E"]], `lines` [{x}\|{y}] dashed guides, `fill` [{`fn`, `to_fn?` (default the x axis), `from`, `to`}]; `caption?`, `width?` |
| `diagram` | SmartArt-like scheme from plain lists (`js/diagram.js`): `kind` process \| cycle \| pyramid (top first) \| timeline (`"1861: …"`) → `items` [..]; tree → `items` ["Root: child; child", "child: grandchild"]; table → `rows` [[header…], [..]]; venn → `sets` [A, B], `left`, `both`, `right`. A `[[blank]]` in any node turns it into a cloze task (needs `id`, key `blanks`); `caption?` |
| `chart` | bar/line chart from a table of numbers (`js/chart.js`): `kind` bar \| line, `rows` [[categories, series…], [cat, n, …]…], `y?` unit label, `caption?`, `values?` numbers on bars/points (default: on for bars, off for lines). Lines zoom to the data, bars start at 0 |
| `quote` | `md`, `source?` — a document or excerpt set apart. Whether it is genuine goes to the key / an after_submit text, never into the block |
| `video` | `src`: package file (`assets/clip.mp4`), direct mp4 URL, YouTube or Rutube link, or any embeddable player URL; `start?`, `end?` (seconds or "m:ss"); `role`: `intro` \| `explain` \| `other`; `caption?`; `about?` (one line on what the clip says — goes to for_ai.md, so the checker knows the content) |

Any material block may have `show`: `always` (default) | `after_submit` (appears when its page is submitted —
e.g. an explanation video) | `after_review` (appears after the review is loaded — e.g. a worked solution).
Not allowed on tasks.

Video notes: a package file plays exactly start..end and watched seconds are reported. YouTube honours
start/end; Rutube gets `t`/`stopTime` (not guaranteed by Rutube) plus a seek button; other players
can't be positioned — the student is told where to rewind. For offline tests cut the fragment:
`python tools/clip.py <file or URL> --from 1:20 --to 3:05 -o packages/<id>/assets/clip.mp4`.

Picking a pdf rect without guessing: `python tools/pdf_grid.py file.pdf 3` → png with
10×10 grid (A0..J9); then `--cells B2:H4` prints the rect and saves a crop png to look at.
The student (or you, in the browser) can also press «Вся страница» → «Выделить область»
on any pdf block: the rect is copied to the clipboard.

## Task blocks (all have `id`, `prompt?`, `points?`, `palette?`, `hints?`, `confidence?`)
| type | fields | value in result |
|---|---|---|
| `choice` | `options` [{id, md}], `multiple?` (false), `shuffle?` (true; seeded, stable) | selected option ids + letters as shown |
| `cloze` | `md` with `[[blankId]]`; `blanks?` {blankId: {options?: [...] → dropdown, size?}} | {blankId: text} |
| `open` | `format`: `text` (markdown + $LaTeX$, live preview) or `formula` (MathLive field, LaTeX); `rows?`, `placeholder?`; `draw: true` adds a squared sketch sheet under the answer (`ratio?`) | string (+ drawing) |
| `order` | `items` [{id, md}] in the CORRECT order (the shell shows them shuffled, never in the authored order); drag or ↑↓. Optional `top` / `bottom` label the ends («самое раннее» / «самое позднее»; default «первое» / «последнее») — always set them when direction could be read either way | ids in the student's order (null if untouched) |
| `match` | `left` [{id, md}], `right` [{id, md}] (may have extra distractors, or fewer than left — one right item may fit several rows; shown shuffled and lettered А, Б…, `shuffle?: false` to keep); one dropdown per left row | {leftId: rightId} |
| `draw` | `bg?`: `{src}` image (any SVG template in `assets/`), `{file, page, rect}` pdf fragment, `{axes: {x:[lo,hi], y:[lo,hi], step?, labels?, names?}}` coordinate grid (equal scale unless `ystep`; may carry the same `curves/points/lines/fill` as `graph` — the student draws over a given graph), `{numberline: {from, to, step?}}`; `ratio?` (height/width of the sheet, default 0.6; ignored with an image/pdf bg; an axes/numberline template is centred on the sheet, scaled to fit, with free space around); `grid?` (default: true without bg), `caption?` | drawing |

Extras on any task:
- `hints`: ["first nudge", "stronger nudge", …] — opened one by one, can't be closed; for_ai.md reports
  «подсказок: 1 из 2» and answers.json has `hints.opened_at`. Make hints graded: direction first, method second,
  never the answer itself.
- A confidence scale 1–5 (1 наугад … 5 уверен) appears on every task once it has an answer — inside the
  picked option for single choice, at the card bottom otherwise. `"confidence": false` on the test or a task
  turns it off. Exported as a number. In feedback: right at 1–2 = not learned; wrong at 4–5 = a firm
  misconception — address it first.

Pins and covers: `image`, `pdf` and `draw` blocks take `pins` [{x, y, label?}] (numbered markers) and
`covers` [{rect: [x0,y0,x1,y1], label?, style?: box|blur, reveal?: after_submit|after_review (default)|never}]
(hidden zones to restore). Coordinates are fractions of the picture's width and height, top-left origin.
How and when to use them — `AI_GUIDE.md` §8. Pick coordinates with `tools/pdf_grid.py` and check with `--preview` (see AI_GUIDE §8).

Annotating material: add `"draw": true` and an `id` (+ `prompt?`, `points?`) to an `image` or `pdf`
block — it becomes a drawing task over that material (kind «пометки на материале»).

Drawing (mouse-first): pen, marker, line/arrow (Shift = 45°), rectangle, oval, text, stroke eraser,
5 colors, 3 widths, undo/redo (Ctrl+Z/Y), stabilization slider 0–10 (lazy brush; shared, remembered).
Result: `drawing` = {image: drawings/<id>.png, strokes_count, by_tool, labels (text on the drawing),
vector (x,y as fractions of width)}. The png = background + strokes, comes in the zip.

## Palette (buttons above the keyboard)
Entry: `{ "kind": "latex|text|template", "label": "…", "insert": "…", "title?": "tooltip" }`
- `latex` — inserted as `$…$` into text answers, as-is into formula fields; label is rendered as LaTeX (defaults to insert).
- `text` — plain text (⇒, «Ответ:»).
- `template` — multi-line skeleton of a solution (Дано / Решение / Ответ); label is plain text.
- `#?` marks slots; the cursor goes to the first one (formula fields keep all slots).
- Shown: task palette → page palette → test palette, then the built-in symbol set (fractions, roots, powers, logs, systems, ≤ ≥ ≠ ∈ ∞ π ⇒ ⇔).
- Give a template of the expected solution form when the task needs one; give symbols the task needs that are not in the built-in set.

## Short form (chat replies)
A reply pasted into the launcher may use the short form of `PROMPT_CHAT.md` (no ids, answers inside `[[…]]`, `pairs`, letter keys, points from the rubric). `tools/shortform.py` expands it into this format on import and repairs single backslashes in `$…$`, trailing commas and `//` comments; what it guessed shows as import warnings. A reply with a separate key block is taken as full form.

## key.json
```json
{ "schema": "testshell-key/1", "test_id": "alg-07",
  "items": {
    "q1": { "correct": ["b"], "why": "…", "idea": "путь ≠ перемещение" },
    "q3": { "blanks": { "x1": ["2", "2,0"] } },
    "q4": { "answer": "4/3", "rubric": "1 б. — …; 1 б. — …" },
    "q9": { "correct": ["s1", "s2", "s3", "s4"] },
    "q10": { "correct": { "l1": "r1", "l2": "r2" } } } }
```
Every task needs an entry. Choice: option ids (not letters). Cloze: list of accepted variants per blank.
Cloze matching (`tools/match.py` = `js/match.js`, shared fixture `tests/fixtures/match_cases.json`) ignores case,
ё/е, extra spaces, subscript digits and the minus sign; numbers compare by value (25 = 25,0 = 25.0, 1/2 = 0,5).
`*` stands for any word ending: `"средств* платеж*"` (≥ 3 letters before each `*`; the validator rejects shorter).

`idea` (optional, ≤ 80 chars): the thought the task checks, in 2–5 words. The AI writes it inside the task in the
chat reply; the importer moves it to the key, so it is hidden like the answer. The mistake journal
(`js/mistakes.js`, page `mistakes.html`; `student/mistakes.json` under `serve.py`) groups errors from different
tests by it. `merges` there maps an old tag to a common one: `{"records": […], "merges": {"знак v": "знак скорости"}}`.

Formulas in `fn` (`tools/expr.py` = `js/expr.js`, no eval): numbers, `x`, `+ - * / ^`, parentheses, `pi`, `e`,
`sqrt abs exp ln log sin cos tan`; multiplication always written (`2*x`).

## What comes back
Zip `<id>.for_ai.zip` = `for_ai.md` + `answers.json` + `drawings/*.png`. `for_ai.md` (paste-ready: materials, tasks as shown, student's answers, change counts,
review template) and `answers.json` (schema testshell-result/1, same data structured).
Return `review.json` in the shape printed at the top of `for_ai.md`
(per task: verdict, score, max, comment; plus summary, gaps, recommendations).

## Folder workflow (no uploads) — when the student says «я сделал» / «проверь тест <id>»
When the shell runs from `tools/serve.py`, answers are saved automatically (on each page submit and by a button) to
`results/<test-id>/`: `for_ai.md`, `answers.json`, `drawings/*.png`. To check:
1. Read `results/<id>/for_ai.md`, look at every `drawings/*.png`, read `keys/<id>.key.json`.
2. Optionally write `results/<id>/review.json` (UTF-8, the shape below). The open shell notices it within ~10 s and
   offers «Показать разбор».
3. **Give the feedback in chat** — that is where the student reads it: total, then each task (what is right,
   where and why it went wrong), then what to repeat and which problems to solve next. review.json is optional:
   write it only to colour answers in the shell, mark drawings, or open `after_review` pages.
On a static host (GitHub Pages) there is no folder bridge: the student downloads the zip / copies the text and
pastes your reply back.

## review.json — how it is shown
- `verdict` → colored badge and card edge; `score`/`max` → points; `comment` → markdown + LaTeX under the task.
- choice: `correct` (option ids) → right options green, wrongly picked red.
- cloze: `blanks.{id}` = `{verdict, expected}` → blank green/red, `expected` shown next to a wrong one.
- drawings: `marks` [{x, y, text}] in the same units as `drawing.vector` (fractions of the drawing width) →
  numbered red points with notes on the student's drawing.
- `summary`, `strengths`, `gaps`, `recommendations` → summary card with total points.
- The student pastes your whole reply; text around the JSON (and ```json fences) is fine.
- After loading: `after_review` pages and `show: after_review` blocks open; in `closed` mode all answers lock.

## Not yet
Per-task timing, printing.
