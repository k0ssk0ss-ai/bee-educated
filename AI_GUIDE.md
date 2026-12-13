# How an AI should work with this shell — evidence-based guide

The reference behind the rules: why the shell and the prompt work the way they do. To make a test or check
answers, follow `.claude/skills/bee-test/SKILL.md` (it uses `PROMPT_CHAT.md`, the same rules a chat bot gets);
look things up here when a case is not covered. `AUTHORING.md` is the format reference (what JSON to write).

Evidence marks (checked 2026-12-13):
- **[v]** confirmed from the abstract, the publisher/PubMed record or an official page;
- **[s]** confirmed only through secondary sources or citing papers — the idea is safe, the exact number less so.
Claims that could not be confirmed were removed, not kept with a caveat.

---

## 1. What works, and how the shell applies it

| Technique | Evidence | In the shell |
|---|---|---|
| **Retrieval practice** — recalling beats rereading | Rowland 2014: 61 studies, g ≈ 0.50 vs restudy; larger for recall than recognition; feedback increases it **[s]**. Roediger & Karpicke 2006: restudy wins at 5 min, testing wins at 2 days and 1 week **[v]**. Dunlosky et al. 2013: practice testing — high utility **[v]** | The whole shell. Recall formats (`cloze` without options, short `open`) for core facts; feedback after every attempt |
| **Spacing** | Cepeda et al. 2008, n > 1350: the best gap is ~20–40 % of the time until the test for a 1-week horizon, ~5–10 % for 1 year; too long hurts less than too short **[v]**. Dunlosky 2013: distributed practice — high utility **[v]** | Re-test schedule (§7) |
| **Successive relearning** — retrieve to a criterion, then relearn in later sessions | the Rawson & Dunlosky line of work; the first session is usually run to 1 or 3 correct recalls per item **[s]** | An item stays in re-tests until it is right in 3 separate sessions |
| **Interleaving** — mix problem types | Brunmair & Richter 2019: g = 0.42; stronger when categories look alike and material is complex; caution for expository texts and words **[v]**. Dunlosky 2013: moderate **[v]** | Mix easily-confused types on one page; not for vocabulary |
| **Self-explanation, elaborative interrogation** | Dunlosky 2013: moderate utility, little classroom evidence yet **[v]**. Bisra et al. 2018: 64 studies; «why?» prompts g ≈ 0.56 **[s]** | `open` «объясните, почему…»; the «почему» tier of two-tier items |
| **Worked examples** | Barbieri et al. 2023 (maths): g = 0.48 **[s]** | `cloze` over a solution with steps removed one by one, then a full `open` |
| **Pretesting** | Kornell, Hays & Bjork 2009: failed retrieval attempts improve later learning **[v]**. Pan & Carpenter 2023 (review): works when the learner then studies the right answers **[s]** | 2–4 questions before the material; material `show: after_submit` |
| **Retrieval vs making a concept map while reading** | Karpicke & Blunt 2011, *Science*: retrieval practice beat concept mapping, also on inference questions and even on a concept-map final test **[v]** | `draw` «нарисуйте схему по памяти», then the original `after_submit` |
| **Competitive multiple-choice** | Little et al. 2012; Little & Bjork 2015: plausible lures also improve recall of the related, untested facts **[v]**. Smith & Karpicke 2014: MC ≈ short answer in 3 of 4 experiments; short answer better when first-attempt success was high **[v]** | MC with lures built from real errors; recall first when the student already knows some of it |
| **Confidence + hypercorrection** | Butterfield & Metcalfe 2001: high-confidence errors are corrected more often after feedback **[s]**; Metcalfe 2017: errors followed by corrective feedback help learning **[v]**. Certainty-based marking (Gardner-Medwin, UCL): right 1/2/3, wrong 0/−2/−6, thresholds p = 0.67 and 0.8 **[v]** | The 1–5 scale on every task; confident errors get the most feedback and are re-tested first |
| **AI that gives answers harms learning** | Bastani et al. 2025, *PNAS*: plain GPT-4 raised practice scores 48 %, but the exam without AI was 17 % worse than control; a hint-only tutor removed the harm **[v]** | Hints are graded nudges; in chat ask for an attempt before explaining |

Not supported by a found study, used as plain retrieval practice only: picture occlusion,
drawing from memory as a separate technique.

---

## 2. Spec: what the AI needs to make a test (short prompt)

A test is only as good as its brief. Ask for, or infer and state back, these lines:

```
Тема / источник: <файл, страницы, ссылка; или «по программе X»>
Цель: <экзамен и дата | понять тему | повторение>
Уровень: <что уже знает; что путает>
Объём: <N заданий / минут>, страницы по <темам | типам>
Форматы: <по умолчанию — по §4>
Ответы: <единицы, точность, допустимые формы записи>
Нельзя: <темы вне программы, формулировки «по памяти конспекта»>
```

If a line is missing and matters (the source, the date of the exam), ask one question;
otherwise choose and say what you chose in `intro`.

---

## 3. Making a test without defects

The main risk is a broken item: two right answers, a wrong key, an answer given away by form.
Steps, in order:

1. **Sources first.** Bank tasks with a key (ФИПИ, past papers) beat invented ones. Invent only
   what the sources do not cover, and say which items are invented.
2. **Outcomes.** 5–15 lines «умеет …» with a checkable verb; every task serves one.
3. **Key and rubric before the stem is final.** Every numeric answer is **computed by code**
   (python), not in the head; the code goes into the make-script next to the key.
4. **Write the items** (§5 rules).
5. **Machine checks:** `python tools/validate.py packages/<id> --key keys/<id>.key.json` —
   errors must be 0; warnings (`⚠`, from `tools/audit.py`: key longest, word echo, absolutes
   only in distractors, «всё из перечисленного», open answer without rubric, decimal with one
   spelling) must each be fixed or consciously accepted.
6. **Solve it as the student**, blind to the key: answer every item from the stem alone; any
   item with a second defensible answer is rewritten, not explained away.
7. **Look at it in the shell**: pictures, pins, covers, axes; nothing on screen gives the answer.
8. Keep a make-script (`keys/<id>.make.py` style) so fixes regenerate the package and key together.

---

## 4. Formats: when to use which

| Goal | Format | How in test.json |
|---|---|---|
| A fact, term, formula | **recall first**: `cloze` without options or short `open` | `blanks: {id: {}}`; list accepted spellings in the key |
| A misconception | **MC with competitive lures**, each from a real error | `choice`, 3 options are enough (Rodriguez 2005 **[s]**), 4 if all four work |
| Understanding why | **two-tier**: answer, then reason; right only if both are (Treagust's diagnostic-test line **[s]**) | two `choice` in a row + optional `open` «своя причина» |
| Reasoning, proof | `open` + rubric with independent points (§6) | `format: text` or `formula` |
| Order of steps or events | `order`, always with `top`/`bottom` labels | — |
| Term ↔ meaning, cause ↔ effect | `match` with extra right items | — |
| Parts of a picture | `pins` + `match` / `cloze` | §8 |
| Restore a hidden piece | `covers` + `open` / `cloze` | §8 |
| Draw a graph or a scheme | `draw` on a **ready background** (axes, a map outline, a blank diagram) | `bg: {axes: …}`, §8 |
| Worked-example fading | `cloze` over the solution steps, 2–3 tasks | — |
| Before the topic | pretest page, material `after_submit` | — |
| Several topics | an interleaved page | — |

Recall then recognise: the `open` version on one page, the `choice` version of the same idea on
the next page with `gate: after_submit`.

Showcase of every format with notes: `packages/formats` (built by `tools/make_formats.py`).

### Formats taken from official exams

These exams solved «one clear answer from a short task» at scale; copy the format, not the content.

| Source | Format | What the AI must put in the key / stem |
|---|---|---|
| ЕГЭ part 1 | short answer: a number or a word; a sequence of digits for matching/order | the exact answer form (integer, decimal, units); matching scored 2 / 1 (one error) / 0 in biology lines (ФИПИ analysis 2019 **[s]**) |
| ЕГЭ part 2, AP free response | extended answer scored by criteria; AP DBQ: rows scored separately (thesis 1, context 1, evidence 3, reasoning 2) **[s]** | rubric with independent points and what earns 0 |
| SAT student-produced response | a number without options; fractions and decimals both accepted, ≤ 5 characters **[s]** | every accepted form in the key (`7/2`, `3.5`, `3,5`) |
| PISA | simple MC, complex MC (yes/no per statement), open response coded full / partial / no credit **[s]** | complex MC → `choice multiple`; partial credit described in the rubric |
| Oxford MAT (to 2025), TMUA | MC + long proof questions; long answers must explain the reasoning, partial solutions get partial credit **[v]**; TMUA: 2 × 20 MC, no calculator, no penalty **[v]** | model solution with key steps, each step a rubric point |
| STEP (Cambridge) | 12 long questions, best 6 count, 20 marks each **[v]** | choice of questions = a page of `open` tasks, «решите любые N» in `intro` |
| AQA / IB command words, KMK Anforderungsbereiche I–III | the verb sets the depth: describe → explain → evaluate/justify; AFB I reproduce, II apply/transfer, III judge **[s]** | one command verb per open item; points match the verb |

Defect rule from all of them: the answer form is stated in the stem, and the key is computed and
checked by a second pass (code or a fresh solve) before release.

Official pages: https://www.maths.ox.ac.uk/study-here/undergraduate-study/maths-admissions-test ·
https://esat-tmua.ac.uk/about-the-tests/tmua-test/ · https://www.maths.cam.ac.uk/undergrad/admissions/step ·
ФИПИ specifications https://fipi.ru/ege/demoversii-specifikacii-kodifikatory

---

## 5. Writing items (Haladyna, Downing & Rodriguez 2002: 31 guidelines **[v]**)

Choice items:
- One problem in the stem; answerable without reading the options.
- Every distractor is a named student error («перепутал …»). No joke options, no «все/ничего из перечисленного».
- Options of similar length, grammar and category; no word shared only by the stem and the key.
- No absolutes («всегда», «только») only in distractors. Negation in the stem — **НЕ** in bold.
- Exactly one defensible answer: argue for each distractor before keeping it.

Audit before handing over (automated in `tools/audit.py`, then by eye): key letters balanced;
key is the longest option in ≤ 30 % of items; a «smart guesser» using only form scores ≤ 30 %.

Answers the shell compares by text (`cloze`): list every accepted form in the key (`0,5`, `0.5`,
`1/2`); say units and precision in the stem.

---

## 6. Open questions and rubrics

From teaching-centre guides (Yale Poorvu: up to ~7 criteria, 3–5 levels **[v]**; CMU Eberly,
UW Teaching: rubrics make expectations explicit, keep descriptors brief **[v]**):
- Outcome first, then the question with one command verb (назовите, объясните, сравните, обоснуйте).
  The verb sets the depth: «назовите» — a list; «объясните» — cause and mechanism; «оцените» — a judgement with arguments for both sides.
- Model answer first; check it fits the `rows`.
- Rubric = independent points, each observable: «назван механизм — 1 б.», not «хорошо раскрыто».
- Content apart from form; say which wordings are accepted.
- Write what earns 0: the typical half-answer that sounds right.

---

## 7. After the test: re-test schedule

- Missed items and confident errors (wrong at 4–5) → a re-test package `packages/<id>-r1`, same idea in new wording.
- Gaps (Cepeda 2008 **[v]**): exam in a week → re-test in 1–2 days; in a month → after ~1 week, then ~2 weeks;
  long horizon → 5–10 % of the remaining time, never less than a day.
- An item leaves the cycle after 3 correct answers in separate sessions.
- Mix in 20–30 % of items from earlier topics.

---

## 8. Pictures: pins, covers, ready backgrounds

`image`, `pdf` and `draw` blocks accept:

```json
"pins":   [{ "x": 0.15, "y": 0.86 }, { "x": 0.5, "y": 0.5, "label": "Б" }],
"covers": [{ "rect": [0.50, 0.37, 0.58, 0.47], "label": "А", "style": "box", "reveal": "after_submit" },
           { "rect": [0.60, 0.10, 0.97, 0.22], "label": "Б", "style": "blur" }]
```

- Coordinates are fractions of the picture's width and height, origin top-left (for a pdf block — of the cropped fragment).
- `style`: `box` (hatched plate) or `blur` (shape visible, text unreadable). `reveal`: `after_submit`,
  `after_review` (default), `never`. An opened cover becomes a dashed frame.
- Covers are a study aid, not protection: the file is in the package. A pdf block with covers has no «Вся страница».
- Picking coordinates — never by eye, always in three steps (works for pdf, png, jpg, svg):
  1. `python tools/pdf_grid.py <file> <page>` → page with a 10×10 grid A0…J9; find the figure.
  2. `python tools/pdf_grid.py <file> <page> --cells C3:H6` (or `--rect x0,y0,x1,y1`) → prints the block's
     `rect` and saves the crop with a fine 20×20 grid in fractions of the crop — read pin and cover coordinates from it.
  3. Write the block, then `python tools/pdf_grid.py --preview packages/<id> <page-id>:<block number>` →
     `results/preview/*.png` with pins and covers drawn as the student sees them. Look at it; fix until every
     pin sits on its object and every cover hides its whole label and nothing else.

Ready backgrounds for `draw` — the student draws only what is checked, not the constant part:

```json
"bg": { "axes": { "x": [-4, 4], "y": [-5, 3], "step": 1, "labels": 1, "names": ["x", "y"] } }
"bg": { "numberline": { "from": -5, "to": 5, "step": 1 } }
"bg": { "src": "assets/map-outline.svg" }
```

Axes have equal scale; for_ai.md prints the formula turning `drawing.vector` points into axis
values, so the checker reads the graph by numbers, not by eye. Anything else constant
(a blank circuit, a cell outline, a contour map, a table grid) — draw it as an SVG in `assets/`.
Give a background whenever the constant part would take the student longer than the checked part.

---

## 9. Checking and feedback

Read `results/<id>/for_ai.md`, every `drawings/*.png` and the key. Then, in chat:

1. **Information, not judgement of the person.** High-information feedback has the largest
   effect (Wisniewski, Zierer & Hattie 2020: d = 0.48 overall, 0.99 for high-information
   feedback; rewards/punishment 0.24 **[v]**). Over a third of feedback interventions lowered
   performance, mostly when attention moved to the self (Kluger & DeNisi 1996: d = 0.41 **[v]**).
   Feed up / back / forward at task and process level (Hattie & Timperley 2007 **[s]**).
2. **Comments carry the message, the score is secondary** (Butler 1988: comments alone beat
   grades and grades+comments **[s]**; do not over-read it as «never give scores»).
3. **Per wrong item:** what was asked → what the student did (quote) → where exactly it broke →
   the right idea in 1–3 sentences → what to do next time. One or two key errors per item (Shute 2008 **[s]**).
4. **Order of attention:** wrong at confidence 4–5 first, then wrong at 1–3, then right at 1–2
   (lucky). Right at 4–5 — one line or nothing.
5. **Use the draft** (черновик) and change counts to find where the reasoning broke.
6. **Open answers:** score by rubric point, quote the student's words for each point; when unsure,
   say so. LLM feedback is usable but weaker than an expert's overall (Steiss et al. 2024 **[s]**).
7. **Timing:** correct every error. Delayed feedback can retain better than immediate after MC
   tests (Butler, Karpicke & Roediger 2007 **[s]**) — so give feedback now and re-test the
   missed items later (§7).
8. **Hints before answers** in chat, and the answer only after the student's attempt (Bastani 2025 **[v]**).
9. **End with the plan:** 2–4 next steps and the re-test date.

`review.json` is optional — write it to colour answers, mark drawings or open `after_review` pages.

---

## 10. What to measure

- Delayed results: re-test scores after 1 day / 1 week / 1 month.
- Calibration: accuracy per confidence level (should rise from 1 to 5).
- Error recurrence in re-tests.
- Distractors nobody picks — replace them.
- Items where the student and the key disagree and the student was right — count them: that is the defect rate.
- Write findings next to the key or into the make-script.

---

## Sources

Primary record, abstract or official page **[v]**:
- Rowland C. A. (2014). *Psychol Bull* 140(6), 1432–1463. doi:10.1037/a0037559 — https://pubmed.ncbi.nlm.nih.gov/25150680/ (figures via citing reviews **[s]**)
- Roediger H. L., Karpicke J. D. (2006). Test-enhanced learning. *Psychol Sci* 17(3), 249–255. https://pubmed.ncbi.nlm.nih.gov/16507066/
- Cepeda N. J. et al. (2008). Spacing effects in learning: a temporal ridgeline of optimal retention. *Psychol Sci* 19(11), 1095–1102. https://pubmed.ncbi.nlm.nih.gov/19076480/
- Dunlosky J. et al. (2013). Improving students' learning with effective learning techniques. *Psychol Sci Public Interest* 14(1), 4–58. https://www.psychologicalscience.org/journals/pspi/1529100612453266/
- Brunmair M., Richter T. (2019). Similarity matters: a meta-analysis of interleaved learning. *Psychol Bull* 145(11), 1029–1052. https://pubmed.ncbi.nlm.nih.gov/31556629/
- Kornell N., Hays M. J., Bjork R. A. (2009). *JEP: LMC* 35(4), 989–998. https://pubmed.ncbi.nlm.nih.gov/19586265/
- Karpicke J. D., Blunt J. R. (2011). *Science* 331(6018), 772–775. doi:10.1126/science.1199327
- Little J. L., Bjork E. L., Bjork R. A., Angello G. (2012). *Psychol Sci* 23(11), 1337–1344; Little J. L., Bjork E. L. (2015). *Mem Cognit* 43(1), 14–26.
- Smith M. A., Karpicke J. D. (2014). *Memory* 22(7), 784–802. doi:10.1080/09658211.2013.831454
- Metcalfe J. (2017). Learning from errors. *Annu Rev Psychol* 68, 465–489. https://pubmed.ncbi.nlm.nih.gov/27648988/
- Haladyna T. M., Downing S. M., Rodriguez M. C. (2002). *Appl Meas Educ* 15(3), 309–333.
- Wisniewski B., Zierer K., Hattie J. (2020). The power of feedback revisited. *Front Psychol* 10, 3087. https://www.frontiersin.org/articles/10.3389/fpsyg.2019.03087/full
- Kluger A. N., DeNisi A. (1996). *Psychol Bull* 119(2), 254–284.
- Bastani H. et al. (2025). Generative AI without guardrails can harm learning. *PNAS* 122(26). https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html
- Certainty-based marking (Gardner-Medwin, UCL): https://docs.moodle.org/502/en/Using_certainty-based_marking
- Rubric guides: https://poorvucenter.yale.edu/teaching/teaching-resource-library/rubrics · https://www.cmu.edu/teaching/designteach/teach/rubrics.html · https://teaching.washington.edu/course-design/assessment/rubrics

Through secondary sources **[s]**: Rawson & Dunlosky 2011, *JEP: General* (doi:10.1037/a0023956);
Bisra et al. 2018, *Educ Psychol Rev* 30(3); Barbieri, Clerjuste & Chawla 2023, *Educ Psychol Rev* 35;
Pan & Carpenter 2023, *Educ Psychol Rev* 35; Butterfield & Metcalfe 2001, *JEP: LMC* 27(6);
Treagust 1988, *Int J Sci Educ* 10(2); Rodriguez 2005, *Educ Meas Issues Pract* 24(2);
Hattie & Timperley 2007, *Rev Educ Res* 77(1); Shute 2008, *Rev Educ Res* 78(1);
Butler R. 1988, *Br J Educ Psychol* 58(1); Butler, Karpicke & Roediger 2007, *JEP: Applied* 13(4);
Steiss et al. 2024, *Learn Instr*.
