# Bee Educated — product roadmap (2026-12-14)

## Philosophy
- **What it is:** a blank between an AI chat and a student. The AI writes the test and reviews it;
  the shell gives a proper form, locks answers before the check, and remembers mistakes.
  Not a question generator, not a school LMS, not a course.
- **Value:** an honest loop «test → mistakes → repeat» that works with any AI. Rendering alone is not a moat:
  chats already build quizzes (Claude artifacts). What a chat can't do: hide the key from itself,
  remember mistakes across chats, stay independent of one AI vendor.
- **Principles:** honest exam (key hidden, answers locked); your AI, your data (no sign-up, no server,
  storage in the browser or the project folder); training, not guessing (audit of distractors,
  confidence, repeats); the AI thinks, the shell is the form (no own adaptive engine);
  warm and simple (pixel bee, plain words).
- **Audience:** primary — students preparing alone (ЕГЭ, вступительные, зачёт, сессия, 15–22 y.o.)
  who already study with a free chat bot. Secondary — technical users with AI agents.
  Not now — teachers handing tests out to a class (a different product).

## External review (ChatGPT, 2026-12-14), what we took
- Agreed: test quality depends on the model (audit is formal only), too many manual steps,
  self-study tool not an exam system, effectiveness not measured, no memory across tests on the site.
- Rejected: «variant B» own adaptive engine (breaks «the AI thinks»); new task types (simulations,
  code, voice, flashcards) — each type lengthens the prompt and adds model errors.
  «Find the error», «who is right», transfer already exist as prompt techniques built from existing types.
- Confirmed bug: debounced save lost the last 250 ms on tab close; quota errors were silent. Fixed in js/app.js.

## UX roadmap (order = priority)
Each item ends with a numeric check.

1. **Reliability** — done 2026-12-14: flush on pagehide / hidden, quota notice.
   Check: value typed then pagehide → in localStorage (browser test).
2. **Mistake history** (in progress) — see «Mistake history» below.
3. **Second-model check of a test** — a «Проверить тест другим ИИ» prompt: solve blind, list items with
   0 or 2+ defensible answers. Check: on the motion test from GPT the 2-answer item 6 is flagged.
4. **Fewer manual steps (BYOK)** — the student's own Gemini key, test and review without copy-paste.
   Check: topic → test on screen in ≤3 actions.
5. **First visit** — a ready demo test and a one-screen «как это работает» on the home page.
   Check: a new visitor reaches a task in 1 click.
6. **Progress transfer** — «Сохранить прогресс» / «Загрузить прогресс» as one file (tests, mistakes, merges).
   Check: export → clear storage → import restores the same counts.
7. **Measure on self** — test, repeat after 7 days, compare; write numbers here.

## Mistake history — design
- **Idea tag.** Every task gets `"idea"`: the one thought it checks, 2–5 words («путь ≠ перемещение»).
  It lives in the key, not in test.json (an idea can hint the answer); the importer moves it there like `key`.
  The prompt adds the student's existing tags: «if the thought is the same, reuse the tag».
- **Journal** (`testshell:mistakes`, js/mistakes.js): one record per wrong / partial / right-but-guessed
  (confidence ≤2) task after self-check or an AI review: test title, page title, prompt text, answer,
  expected, confidence, idea, date. ~300 bytes each; records copy their text, so they outlive the test.
- **Keep 6 tests.** Importing a 7th removes the oldest finished one; mistakes stay.
- **Page «Мои ошибки»** (mistakes.html): honeycombs by test → page, colour = type
  (confident mistake dark violet, mistake light violet, guessed lime). Click → card. Filters.
  «Добить» copies a prompt for a new test from the selected cells.
- **Merging tags.** Free: stem-match suggestions («похоже на одно, объединить?»). Semantic: «Объединить похожее»
  copies the tag list with a request for JSON `{old: common}`; the reply is pasted back. Manual: select two →
  «Это одно», and «Разделить». No in-browser embeddings: a Russian-capable model is ~100+ MB, and it matches
  words, not mistakes («знак скорости» vs «знак дискриминанта»).
- **Agent mode.** Under serve.py the journal is mirrored to `student/mistakes.json` (git-ignored) via
  `/api/mistakes`; the bee-test skill merges tags by editing that file and uses it for «Повтори ошибки».

## Interface simplification and look (in progress, 2026-12-14)

Audit (measured in the browser):
- Home: 34 controls, 16 on the first screen, page 2425 px tall (~2 screens); «Мои тесты» is below the fold.
  Technical fields shown to everyone: name (Latin), model, «заменить». Steps 1–3 all visible at once.
- Test page: 7 page tabs; the last one «Выгрузка для ИИ» holds 4 sections and ~10 controls
  (проверить, сохранить в папку, загрузить разбор, выгрузка).

Direction (Mark's references 2026-12-14: an editorial magazine grid, Craftsmen, tbd; current mock `drafts/ui-mock/mock4.html`):
- A grid UI without boxes: columns and sections are set by 2 px rules, nothing inside is boxed. Taken as an idea,
  not copied: every element must carry our data (no decorative numbering).
- Violet is the brand, so the page is violet: lavender background #efe9fc, a solid violet left column
  (navigation, test pages), ink text. Lime is the marker behind words and the chosen answer; honey only in art.
- Our own data instead of decoration: a strip of comb cells under each test = its tasks (violet right,
  white wrong, deep violet with a lime dot = confident mistake, lime = guess, outline = not done). The same strip
  per page in the test's left column shows progress.
- Pixels only in the art (bee, comb heap). UI is soft: pill topic field with the button inside, soft violet
  shadow, rounded controls (`mock6.html`). Shell Pixel is dropped for text: weak Cyrillic («К» glitch), wrong
  character. Fonts (2026-12-15): Unbounded only (400–600, OFL, vendor into vendor/fonts) for all text, lead
  and small text at 11–14 px. Onest dropped. The logo is a real pixel font (Latin only, so Cyrillic is no issue),
  OFL, at a size that is a whole multiple of its own pixel grid. Text is NOT fitted to the art grid: the one-grid
  rule is for drawings that sit together (cells, bee, trail). Rejected: own 3x5 letters (crude, mock 11), Shell
  Pixel (outline font, ~0.09 em pixel, uneven coordinates). Candidates in `mock12.html`: Silkscreen, Press Start
  2P, Tiny5, Jersey 10, Pixelify Sans, Micro 5, VT323. Chosen (2026-12-15): our Shell Pixel (modified Pixelify
  Sans, `tools/make_font.py`, already vendored) for the «Bee Educated» wordmark only, 32 px desktop / 24 px phone
  (`mock13.html`). All other text Unbounded.
- Current hero (`mock10.html`): the mock 8 picture and cell shape unchanged (8x8 hex, 1-pixel outline), drawn at
  an integer P = 8 px = the heading stem, snapped to the page 8 px grid (14 canvases, 0 off grid). Header logo is
  text only on this screen (an 8 px pixel bee would be 104 px wide). No legend: the art is art, the student
  learns the cells from their first summary. Phone: no heap; the bee flies left in the header row, towards the
  20 px wordmark (one line, no wrap). The phone screen has its own art pixel P = 4 (bee 68x44 px); the topic
  field ends at 282 of 812 px. Rule: one P per screen.
- Wordmark alignment is optical, by glyph ink: Shell Pixel ink sits 1 px right of the box and 1.5–2 px high, so
  the logo gets translate(-1px, 2px) on desktop, (0, 2px) on the phone; ink left then matches the heading (1 px).
  Phone bee sits halfway between the wordmark and the menu (gaps 59 / 57 px).
- Home: no «Без регистрации, всё хранится у вас» chip (the visitor finds that out; it is not a pitch).
- Mock 14 (drafts/ui-mock/mock14.html), the other pages in the mock 13 style: no boxes, columns split by hairlines,
  soft pill buttons, one primary action per screen, P = 4 everywhere except the summary heap (P = 8, like home).
  A: home below the fold, tests as rows with a cell strip + «Мои ошибки» side column.
  B: test page, pages as cell groups on top, question in the middle, confidence 1–5 on the right, back/next dock;
     phone: strips under the header, «Далее» in the bottom bar.
  C: test end, «Проверить себя» primary; AI export as two numbered steps; .md / «что получит ИИ» / «стереть» in «Ещё».
  D: summary, the heap is built from the test's own tasks (rows w, w-1… from the bottom), score in h1,
     «Добить ошибки» primary, list shows only what did not count first.
  E: mistakes, grouped by idea tag with a strip and «Добить эту тему»; merge tools folded under «Темы похожи?».
  Checked: 16 canvases, 0 off grid, no frame overflow.
- Mock 14 fixes (round 2):
  - «part» stays lower-half violet. In a strip neighbours share an outline column: cells with the light (none)
    outline are drawn first, so a dark outline always runs over the light one.
  - Test page: several tasks per page, smaller (task title 18px, options 44px tall), not one task per screen.
    Confidence lives inside the chosen answer: 5 growing round pixel dots (d 2..6 px-art, corners cut from 4),
    violet up to the level, lilac above, word after them. Chosen from mock 15 over wedge, mini-cells, bee-on-thread,
    3-word switch; the first bars were too square. Phone: bars on a line under the chosen answer. Letters А Б В Г in Shell Pixel.
  - «Мои тесты» rows: cells sorted by state (верно, частично, сам, наугад, неверно, не отвечено). Up to 16 tasks =
    real cells; more = 16 cells keeping each state's share (largest remainder), the caption keeps the real «21 из 32».
    Why: sorted cells read as a share, so small and large tests look alike; the exact count is in the caption.
- Mock 16 (drafts/ui-mock/mock16.html), every block of packages/formats in the new style:
  - No boxes: blocks split by hairlines, a small muted kind label, prompt 16px/500. Two blocks per row on desktop.
  - Numbers in tables, years on the timeline, answer letters, order numbers, pin numbers: Shell Pixel.
  - Quote: 3px violet line on the left, text 16px/400, source «— …» muted 11px. Chosen over inline pixel «»;
    a big pixel « beside the text looked foreign. The note keeps its lime line, so the two differ by colour.
  - Charts: one violet main series, second series lilac, hairline grid, muted 11px labels, points as square
    «pixels» (white fill, ink 3px border); graph: D violet, S ink, surplus lime, dashed guides.
  - Diagrams: nodes are soft white plates with hairline; root of a tree violet; arrows violet 2px; Venn violet/lilac
    tints; pyramid as stepped bands (pixel-art feel), lighter to the top; timeline with hex markers.
  - Pixel sprites at P = 4 only for small marks: hex pins with the number, play triangle, PDF page, order grip.
    Image covers are lime plates with a Shell Pixel letter.
  - Tasks: blanks = white slot with a violet bottom line; order rows with grip; match = row + lime chosen chip /
    dashed «выберите»; open answer = soft textarea; draw = pill toolbar over the axes.
  - Phone: timeline turns vertical, charts full width, tables scroll sideways.
  Checked: 14 sprites, 0 off grid, no frame overflow, no svg text clipped.
- Summary heap size (mock 17): P = 8 up to 55 tasks (largest 584×504 px), above 55 the whole summary screen
  switches to P = 4 (120 tasks = 432×372 px). Phone always P = 4 (55 tasks = 292×252 px). Mark: «как сейчас нормально».
- Copy pass (customer-copy filter, approved): «Добить» → «Повторить», «промт» → «запрос», «Сделать промт» → «Собрать запрос»,
  «Уже есть ответ ИИ» → «Вставить ответ ИИ», «Выучил, убрать» → «Убрать, уже знаю», confidence «почти точно» / «точно знаю»,
  «Готово, проверить» → «Закончить», no «за пару минут». The site's `CONF` in `js/blocks-extra.js` changes with the redesign.
- Working prototype `drafts/ui-mock/proto/` (index.html, proto.css, art.js, app.js, views.js, data.js): one demo test,
  five screens by hash (#home #test #end #summary #mistakes), state in localStorage. Pre-check strips show progress
  (answered / not), never correctness.
- Cell sprite changed to 7×8 with a 1-pixel tip (mock 18, Mark's sketch): odd width lets a row above sit exactly 3 px over,
  so neighbours share edges like a real honeycomb (the old 8×8 needed a 3.5 px shift and edges drifted). Step 6 in a strip,
  rows 5 apart in a heap. «Проверить самому» mark = 1×2 violet bar in the centre. Rejected: 9×9 (reads as a circle),
  Mark's 11×12 (strips do not fit a phone at P = 4), 8 wide (2-pixel tip again). Checked: all screens 0 canvases off grid, no horizontal overflow at 375 px.
  Open: comb strips on other screens need smaller cells; per screen keep one P.
- Rejected mock 9: it changed the cell shape to 25x22.
- One pixel grid (`mock9.html`): every drawn thing (logo bee, hero, legend, comb strips) uses one art pixel
  P = 4 CSS px, integer scale only, and is shifted 0–3 px after layout onto the page-wide 4 px grid (checked:
  16 canvases, 0 off grid). Size comes from more pixels, never bigger ones. Measured: the Unbounded 600 44 px
  heading stem is 8 px, so big cells have a 2-pixel (8 px) outline. Big cell 25x22 px (stairs 2:1), tiled
  with shared edges (x step 24, row step 17, half offset 12) via an id map; legend cell 7x5, 1-pixel outline.
  Rejected mock 8: fractional scale (12.8 px) gave uneven pixels and an outline heavier than the heading.
- Cells: one chunky style everywhere, replacing `pxCell` in the summary and mistakes page too.
  States: correct violet, partial lower half violet, guess lime, wrong white, self-check white with a violet
  dot, unanswered pale-lilac outline with no fill. The hero is a 4-3-2 heap of them with a legend.
- The bee is mirrored and flies left, toward the heading in the centre, with a dotted trail behind it.
- Topic field: no fixed «например: …». The placeholder types real topics from many subjects one by one;
  erase and type the next one with no «О чём тест?» in between; a fixed topic under reduced motion;
  «О чём тест?» only while focused.
- Home first screen (`mock5.html`, after Craftsmen): left — heading, short mono lead, the topic field joined
  with «Сделать промт», links «Уже есть ответ ИИ» / «Продолжить …»; right — one large pixel picture: a heap of
  comb cells (white, one lime, one violet, ink outlines) with our bee above it. Phone: picture on top, smaller.
  Below the first screen: my tests and mistakes as in mock 4.
- Home order: «Продолжить» (the unfinished test) first, then «Новый тест», «Мои тесты» on the right.
- The only art is our two-colour bee (`icons/bee.svg`, lime + ink, lilac wings): logo, a large bee with a dotted
  flight trail on the home page, the bee in the transition. No hives, flowers or scenes.
- Phone: the violet column becomes a violet header; in a test a second darker bar holds the pages as comb strips
  (tap = open the page); back / draft / next sit in a bottom bar.
- Transition: a wave of violet comb cells closes the page behind the flying bee and opens the new one, ~0.4 s,
  off with prefers-reduced-motion. No dissolve band (looked burnt).
- Rejected: a top-down apiary map (`mock.html`, game-like); a shaded lawn under paper sheets (`mock2.html`);
  the lime editorial copy with a dissolve band (`mock3.html`, not violet, copied the reference 1:1).
- Known: the pixel font draws «К» with a stray mark at large sizes; check the glyph before using it for titles.
- Home: one field «О чём тест?» + «Сделать промт», «Вставить ответ ИИ» as a link; name auto from the topic,
  model and «заменить» hidden (asked only on a name clash); «Мои тесты» on the first screen.
- Test end: one main action «Проверить себя», AI review and files under «ещё».
- Page transition: a bee flies across, ~0.4 s (View Transitions), off with prefers-reduced-motion.

## Later items (after 1–7)
8. **Edit a test** — fix a prompt, an option or the key of an imported test; rebuild its JSON.
   Check: an edited test passes validation with 0 errors.
9. **For a teacher, still serverless** — «Поделиться» packs the test without its key into a link (compressed
   JSON after `#`) or a file; the student sends back an answers file or code; the teacher's browser checks the
   files with the key and shows a group summary (scores, items everyone failed, confident mistakes).
   Check: 3 answer files give the right scores.
10. **Official integration point** — a deployment config (not the test, not the link: a link could otherwise
    send answers anywhere) may set a submit URL. Off by default. The student sees «Ответы уйдут на <host>»
    and presses the button. Payload = the existing answers JSON, documented. The integrator runs the server.
    Check: empty config → no network request on submit.

## License
MPL 2.0 from 2026-12-14 (decided by the author): the core stays open (changed project files are published
under MPL), embedding in closed systems is allowed. Versions up to commit 3064032 remain MIT.

### Ported to the site (2026-12-15)
- `css/redesign.css` loads after `theme.css` on all three pages: Unbounded (vendored woff2, OFL), lilac palette, pill buttons, frameless tasks.
- `js/cells.js` holds the pixel art (7×8 cell, strips, heap, confidence dots, home picture); `pxCell` in `js/review.js` now draws the same cell.
- Results = heap (task 1 bottom left, click → row flashes) + list with not-counted tasks first; the rest folds into «Остальные N».
- Launcher rows show the result strip; shared packages map folder → test id through `localStorage['testshell:folders']` (written by the shell).
- Finish tab is «Закончить» / «Итоги»; self-check button «Проверить», AI part «Или разобрать с ИИ».
- Not ported from the prototype yet: the separate end screen with missing tasks, the page-progress strips in the test header, the phone dock.
