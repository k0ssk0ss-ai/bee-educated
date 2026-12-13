# Bee Educated (тест-оболочка) — план (2026-12-13)

## Цель
Лёгкая офлайн-оболочка: ИИ собирает «пакет» (вводные + задания), ученик проходит
в браузере (ПК/планшет), оболочка выдаёт ИИ результат в понятном ему виде,
ИИ возвращает разбор, оболочка показывает его поверх ответов.

## Ресёрч — что есть и чего нет
| Проект | Что берём | Почему не целиком |
|---|---|---|
| LiaScript (md-курсы) | идея «текст + квизы в markdown» | нет рисования, нет выгрузки для ИИ |
| H5P / Lumi | набор типов, интерактивное видео с вопросами на таймкоде, пакет = JSON + assets | тяжёлый (PHP/Moodle), ответы в xAPI, ИИ их неудобно читать |
| QTI 3 / Moodle Cloze / GIFT | модель данных: item / interaction / response, синтаксис пропусков | XML, избыточно |
| quizdown-js, mkdocs-quiz, rquiz | простые MC/cloze из markdown | только автопроверка, без развёрнутых ответов |
| Obsidian quiz-maker | генерация вопросов ИИ | проверка самим учеником |
| Excalidraw / tldraw | рисование | React, тяжело; берём perfect-freehand (штрих) + свой canvas |
| KaTeX + MathLive | формулы в тексте + ввод формул учеником | — |
| PDF.js / PyMuPDF | вырезки из PDF | вырезаем заранее в PNG (PyMuPDF), в оболочке PDF.js не нужен |
Вывод: готового «оболочка для ИИ-проверки с рисованием» нет — собираем своё
из лёгких библиотек, модель данных — по мотивам QTI/H5P.

## Модель
Пакет `пакет/` = `test.json` + `assets/` (png, mp4-вырезки). Ключи ответов —
отдельный `key.json`, в пакет НЕ кладётся (оболочке ключ не нужен; закрытый
тест не выдаёт результат до разбора ИИ).

test.json: `{id, title, mode: open|closed, pages:[{id, title, gate, blocks:[...]}]}`
- `gate`: `free` | `after_submit` (страница откроется после сдачи предыдущей)
  | `after_review` (после разбора ИИ).
- Блоки-материал: `text` (markdown + $LaTeX$), `image`, `pdf`
  {file, page, rect:[x0,y0,x1,y1] в долях страницы 0..1} — оболочка сама
  рендерит кусок через PDF.js, кнопка «открыть страницу целиком»;
  `pdf_crop` (готовый png) — запасной вариант для телефона. `video` {src: local|youtube|rutube|iframe,
  start, end, role: intro|explain}, `note` (подсказка, скрыта до запроса).
- Блоки-задания (у всех `id`, `points?`, `draw: true` = холст поверх/под):
  `choice` {multiple: bool, options}, `cloze` (текст с `[[1]]`, поле или
  выпадающий список), `open` (текст + MathLive-формулы), `draw` (чистый
  лист / по картинке-подложке), `order`, `match` — последние два в фазе 3.
- Смешанная страница = несколько блоков разных типов подряд.
- `palette` (на уровне теста / страницы / задания): кнопки на экранной
  панели. Виды: `latex` с местами для ввода (`\frac{#?}{#?}`, `\sqrt{#?}`,
  `\int_{#?}^{#?}`), `text` (⇒, ∴, «Ответ:»), `template` — многострочный
  шаблон решения (Дано / Найти / Решение с пустыми ячейками), `stamp` —
  векторная заготовка для холста (оси, треугольник, окружность).
  Основа — экранная клавиатура MathLive (свои раскладки). В выгрузке
  формулы идут как LaTeX-текст, а не картинки.

## PDF по координатам — детали
- Координаты в долях страницы (не зависят от масштаба).
- Чтобы ИИ не угадывал рамку: `tools/pdf_grid.py` рисует страницу с сеткой
  10×10 → ИИ видит, какие клетки взять; плюс в оболочке режим «выделить
  область» → копирует готовый `rect` в буфер.
- PDF.js из file:// в Chrome не грузит файлы → оболочка запускается
  через `tools/serve.py` (локальный сервер одной командой) или PDF
  выбирается кнопкой «открыть папку пакета».

## Выход для ИИ (п. 4) — главное
`result/` (zip или папка):
- `answers.json` — по каждому заданию: id, тип, текст вопроса, варианты с
  буквами (в порядке, как видел ученик), ответ, время, сколько раз менял,
  взял ли подсказку.
- `drawings/<id>.png` + `<id>.strokes.json` (вектор, порядок штрихов).
- `for_ai.md` — готовое к вставке в чат: вопрос → ответ ученика → ссылка на
  рисунок, без ключей. ИИ читает его + key.json.
Разбор от ИИ: `review.json` {by_id: {verdict, score, comment, marks:[{x,y,text}]}, summary, next_steps}
→ оболочка загружает и показывает комментарии и пометки прямо на рисунках.

## Модули (~≤400 строк каждый)
- `shell.html` — каркас, загрузка пакета, страницы, гейты, автосейв (localStorage)
- `js/blocks-material.js`, `js/blocks-task.js` — рендер блоков
- `js/video.js` — local/YouTube IFrame API (start/end)/Rutube embed (t=, postMessage)/iframe
- `js/draw.js` — холст: перо, ластик, линия/стрелка, текст, цвета, undo, слой поверх блока
- `js/export.js` — answers.json, png, for_ai.md, zip; импорт review.json
- `js/pdf.js` — рендер куска PDF по rect, режим выделения области
- `js/palette.js` — панель шаблонов/символов, вставка в поле или на холст
- `vendor/` — katex, mathlive, pdf.js, perfect-freehand, jszip (локально, без сети)
- `tools/validate.py` — проверка test.json по схеме
- `tools/pdf_crop.py` (PyMuPDF: стр + рамка → png), `tools/clip.py` (ffmpeg/yt-dlp → mp4-вырезка)
- `AUTHORING.md` — короткая шпаргалка для ИИ: все типы блоков с примером

## Фазы и проверка числом
1. MVP: text/image/LaTeX, choice, cloze, open, страницы, автосейв, экспорт answers.json + for_ai.md.
   ✓ validate.py на примере — 0 ошибок; пример с 3 типами экспортирует все id.
2. Рисование (отдельный лист + поверх блока), PNG+strokes.
   ✓ после экспорта число png = числу заданий с draw.
3. Видео (4 источника), pdf_crop/clip, гейты closed/after_review, импорт review.json.
   ✓ все 4 вида видео стартуют с start на тестовом пакете.
4. order/match, подсказки.
MathLive + palette переезжают в фазу 1 (для математики без них никак),
`pdf` по координатам — в фазу 1 вместо pdf_crop.

## Открытые вопросы
- На чём проходить: ПК мышью или планшет/телефон со стилусом (влияет на draw.js).
- Где вести: эта папка или отдельный git-репозиторий.

## Статус (2026-12-13)
Фаза 1 готова. Запуск: `python tools/serve.py` (или preview «testshell»).
Проверено числом в браузере: 5/5 заданий и 3/3 пропуска в выгрузке, утечек
ключа 0, keys/ отдаёт 403, PDF-фрагменты рисуются, rect из pdf_grid
совпадает с показом, шаблоны вставляются в textarea и в MathLive.
Решения: ключ вне пакета (keys/, не отдаётся сервером); open = textarea с
markdown+$LaTeX$, MathLive только для format: formula; шаблоны (template)
в поле формулы не показываются; \placeholder{} в выгрузке → \square;
«изменения» = клики или серии ввода с паузой > 5 с.
Библиотеки (vendor/, из npm): katex 0.19.1, mathlive 0.111.4, pdfjs-dist 6.5.438, marked 18.4.1.

## Статус фазы 2 (2026-12-13) — готова
Рисование мышью: перо, маркер, линия/стрелка (Shift — 45°), прямоугольник, овал, текст,
ластик штрихами, 5 цветов, 3 толщины, отмена/возврат, ползунок стабилизации 0–10
(«ленивая кисть», радиус = уровень × 3 px; общая настройка, запоминается).
Где: задание `draw` (лист в клетку или подложка картинка/PDF), `draw: true` у image/pdf
(пометки по материалу), `draw: true` у open (черновик под ответом).
Выгрузка: zip = for_ai.md + answers.json + drawings/*.png (подложка + штрихи, 1400 px) + вектор в answers.json.
Замер дрожания (ср. |вторая разность| y, px, синусоида с шумом ±4 px): стаб. 0 → 4.68, 4 → 1.31, 10 → 0.86.
Проверено: настоящая мышь (стрелка, текст), Ctrl+Z/Y, zip с 3 png, в png подложки PDF есть текст, утечек ключа 0.

## Статус фазы 3 (2026-12-13) — готова
Видео: файл из пакета (ровно start..end, учёт просмотренных секунд), YouTube (start/end), Rutube (t/stopTime +
перемотка через postMessage), любой iframe. Поле `show` у материала: after_submit / after_review.
Разбор: вставка ответа ИИ целиком (JSON ищется внутри текста/```json), проверка test_id, вердикты,
баллы, комментарии, верные варианты, пропуски с ожидаемым ответом, пометки на рисунках, сводка;
открывает after_review-страницы и блоки; в closed-режиме после разбора ответы закрываются.
Найдено и исправлено: http.server не умеет Range → видео не перематывалось; serve.py теперь отдаёт 206.
Проверено: фрагмент 0:01–0:05 стартует с 1.0 и встаёт на 5.0; разбор → «4 из 12», 3 верных варианта
подсвечены, 1 пропуск красный с «→ 3», 2 пометки на рисунке, неверный test_id отклонён.
Не проверено в этой среде: живые YouTube/Rutube (нет сети в превью) — проверены только адреса встраивания.

## Самодостаточность (для GitHub)
Обязательно: браузер + любой http-сервер (serve.py — только stdlib, или GitHub Pages).
Необязательно: PyMuPDF (pdf_grid, make_example, проверка страниц в validate), ffmpeg + yt-dlp (clip).
README.md, THIRD_PARTY.md (лицензии vendor), .gitignore (свои пакеты/ключи не публикуются).

## Надёжность и мост через папку (2026-12-13)
- Мост: serve.py `POST /api/save?test=id` (zip из buildZip → results/<id>/), `GET /api/review`. Оболочка сохраняет
  при сдаче каждой страницы, опрашивает review.json раз в 8 с, предлагает показать (не применяет сама: closed-режим
  после разбора закрывает ответы). Это замена MCP: ИИ с доступом к файлам читает папку сам.
  Защита: только Content-Type application/zip (чужой сайт упрётся в preflight), Origin = Host, id по regex,
  в zip допускаются лишь for_ai.md, answers.json, drawings/<id>.png; ≤64 МБ.
- Найдено тестами: ключи отдавались по /%6Beys/…, /packages/../keys/…, /./keys/… (проверка шла по сырой строке);
  теперь по разрешённому пути, плюс results/ и dot-папки. Затем: «/» отдавал 403 — исправлено.
- md.js чистит HTML после marked (script/iframe/on*/javascript:) — вставленный чужой разбор не исполнит код.
- Тесты: tests/test_tools.py — 11 тестов, 50+ проверок (subTest); tests/index.html — 29 проверок модулей.

## Фаза 4 (2026-12-13) — готова
- Решение автора: оболочка — только удобная форма; разбор ИИ даёт в чате. review.json стал необязательным
  (подсветка, пометки на рисунках, открытие after_review). Инструкция в for_ai.md и AUTHORING переписана.
- Новые типы: order (перетаскивание мышью + ↑↓, исходный порядок никогда не равен верному, «Порядок такой»),
  match (выпадающий список букв, лишние варианты справа). Модуль js/blocks-extra.js.
- У каждого задания: уверенность — шкала 1–5 после ответа, в выбранном варианте (`confidence:false` отключает) и подсказки `hints`
  по одной, с учётом (сколько и когда). Хранятся в state.items под `id:conf`, `id:hints`.
- Панель формул прячется на страницах без текстовых полей; активная вкладка прокручивается в зону видимости.
- Тесты: Python 11 (вкл. 8 новых дефектов order/match/hints), браузер 33/33. Перетаскивание проверено мышью.

## Prompt length research (2026-12-13) — basis for shortening PROMPT_CHAT.md
- Effective prompt at default settings: ~1,500 words, ~11k chars, roughly 80 separate requirements.
- IFScale 2025 (arxiv 2507.11538): per-instruction accuracy at 10/100/250 instructions — gpt-4.1 98/95/74, claude-3.7 100/95/73, gpt-4o 94/49/22.
  The dominant failure is omission (dropping a rule), not modification. Rules near the start are followed better (primacy).
- ManyIFEval 2025 (arxiv 2509.21051): all-rules-met rate with 1 vs 10 instructions — GPT-4o 0.94→0.21, o3-mini 1.00→0.78. Reasoning models degrade less.
- Same Task, More Tokens 2024 (arxiv 2402.14848): accuracy 0.92→0.68 from 250 to 3000 tokens of padding alone.
- Huang 2023 (arxiv 2310.01798): self-correction without external feedback does not help. Matches the GPT trial ("checked in my head").
- Anthropic guide: positive wording with a reason generalizes; diverse examples; no CAPS/MUST on new models. OpenAI GPT-4.1 guide: repeat key rules at the end of a long prompt.
- Decision: fewer, principle-level rules with a reason; visible checks (plan) instead of mental ones; leave to the program what it does or checks; grading instructions travel with the export, not the generation prompt.
- v2 written (v1 kept in docs/PROMPT_CHAT.v1.md, launcher `?prompt=v1`). Default settings, subject «любой»: v1 1,605 words / 81 rule statements outside the code samples; v2 1,483 / 54 (−8% words, −33% statements). Words fell little: most of the text is the JSON spec and the sample, which stay.
  Changes: quality rules moved up, front-loaded and written as principles with reasons; letter-position rule dropped (the program shuffles); visual and plot duplicates merged; grading section moved into the export (js/export.js); 3-line recheck before НАСТРОЙКИ.
  Pending: same topic through v1 and v2 in 2 models; compare audit warnings and content defects.
- Topic + settings now open the prompt and are repeated at the end (js/launcher.js buildPrompt), for v1 and v2 alike: rules are read knowing the topic; start and end are the best-followed positions.
- Trial «Движение: графики» on v2 (GPT and DeepSeek, raw replies), 2026-12-13:
  - Shell fixes it forced: a graph without step now gets an automatic one (autoStep: 1 up to 40 cells, else 1/2/5·10^k at most 20; mirrored in validate.py/validate.js); a line chart over numeric x is drawn to scale and, when x starts at 0, with y from zero (v(t) areas read true).
  - GPT: audit 2 warnings (q11). By hand: q6 has two defensible answers (speed 2 vs projection −2); compound options (q6, q7) give the key by majority (each right part appears in 3 of 4 options); dead distractors (q3 г, q5 г, q11 г); average speed checked 4 times, q11 answers q12; «условные данные» stamped on 11 plain problems.
  - DeepSeek: audit 1 warning (q10). By hand: q12 key wrong (path = area «с учётом знака» gives displacement); q3≈q11 and q7≈q9 check one idea twice; q8 order ambiguous (scale before points?); q10 dead distractors; q2 cloze too narrow; 6 of 14 one-step tasks at exam level.
  - Both wrote a plan check that declares no repeats while repeating ideas: a mental check, as Huang 2023 predicts.
  - Applied: prompt rule 1 now marks «условные данные» only where invented data looks real; choice options hold one value (compound options give the key by part frequency). Audit gained `converges` (Python + JS, parity-tested): flags GPT q6, q7; no false hits on the 16 local packages.
- Agent mode rebuilt (2026-12-13): skill `.claude/skills/bee-test/SKILL.md` (AGENTS.md points other agents to it). Same rules and pipeline as the site: `tools/prompt.py` (mirror of `js/prompt.js`, parity-tested) → draft in `drafts/` → `tools/import_chat.py [--assets]` → ONE revision pass (audit warnings + student's-eye review) → re-import → link. Decision (author): no stacked checks — blind solve, fact check, browser look only on request; they cost turns. Student memory: `student/notes.md` (git-ignored). AI_GUIDE.md is now reference, not required reading. Not yet tried on a real topic.
- Agent trial, same topic and settings (Claude via bee-test, 2026-12-13): import 0 errors, 0 audit warnings on the first draft; the revision pass changed 2 items (a CAPS negation, a number that echoed another task). By hand: every idea checked once (area: recalled in 2, computed in 5, used as a tool in 12 and 14), 4 of 14 one-step, 3 hard at the end, «условные данные» not stamped, distractors named by error. GPT: 2 warnings + 2 compound items + a two-answer item; DeepSeek: 1 warning + a wrong key. Cost: one prompt read, one draft, one revision, two imports.
