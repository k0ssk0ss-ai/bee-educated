// Unit tests for the shell modules. Open tests/index.html through tools/serve.py.
// Result also lands in window.__results = { pass, fail, failures } for automated runs.
import { renderMd, hash } from '../js/md.js';
import { parseReview } from '../js/review.js';
import { parseTime, embedUrl, detect } from '../js/video.js';
import { orderOptions, normalizeBlock, TASK_TYPES } from '../js/blocks-task.js';
import { buildResult, buildForAi, drawingsOf } from '../js/export.js';
import { shuffled, orderStart } from '../js/blocks-extra.js';
import { describeOverlay } from '../js/overlay.js';
import { axesSvg, describeTemplate } from '../js/templates.js';
import { matches } from '../js/match.js';
import { compile } from '../js/expr.js';
import { buildPrompt, partsFor } from '../js/launcher.js';
import { keyToReview } from '../js/selfcheck.js';
import { normalizeDiagram, parseTree, describeDiagram } from '../js/diagram.js';
import { chartSvg } from '../js/chart.js';
import * as M from '../js/mistakes.js';

const T = [];
const test = (name, fn) => T.push({ name, fn });
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'ложно'); };
const throws = (fn, re) => { try { fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error(`не та ошибка: ${e.message}`); return; } throw new Error('ошибки не было'); };

const mini = { id: 't-1', pages: [{ id: 'p', blocks: [{ type: 'choice', id: 'q1' }, { type: 'open', id: 'q2' }] }] };
const R = { schema: 'testshell-review/1', test_id: 't-1', items: { q1: { verdict: 'correct', score: 1, max: 1 } } };

// ---- review parsing
test('разбор: чистый JSON', () => eq(parseReview(JSON.stringify(R), mini).warn, []));
test('разбор: в ```json и с текстом вокруг', () => {
  const r = parseReview(`Вот разбор:\n\`\`\`json\n${JSON.stringify(R, null, 2)}\n\`\`\`\nУдачи {не json}`, mini);
  eq(r.review.items.q1.verdict, 'correct');
});
test('разбор: текст вокруг без ограды', () => eq(parseReview(`Итог: ${JSON.stringify(R)} — всё.`, mini).review.test_id, 't-1'));
test('разбор: чужой тест отклоняется', () => throws(() => parseReview(JSON.stringify({ ...R, test_id: 'x' }), mini), /для теста «x»/));
test('разбор: битый JSON', () => throws(() => parseReview('{"items": {q1}}', mini), /разбор с ошибкой/));
test('разбор: нет JSON', () => throws(() => parseReview('просто текст', mini), /не нашёл разбор/));
test('разбор: нет items', () => throws(() => parseReview('{"a":1}', mini), /items/));
test('разбор: предупреждения', () => {
  const w = parseReview(JSON.stringify({ items: { q9: {}, q2: { verdict: 'good' } } }), mini).warn.join(' | ');
  ok(w.includes('q9') && w.includes('good') && w.includes('schema'), w);
});

// ---- video
test('время: форматы', () => eq([parseTime('1:20'), parseTime('1:02:03'), parseTime(5), parseTime(''), parseTime(null), parseTime('0:07.5')], [80, 3723, 5, null, null, 7.5]));
test('видео: тип по ссылке', () => eq(['https://youtu.be/dQw4w9WgXcQ', 'https://rutube.ru/video/0123456789abcdef0123456789abcdef/', 'https://x.ru/a.mp4?s=1', 'assets/a.mp4', 'https://vk.com/video_ext.php?oid=1'].map(detect), ['youtube', 'rutube', 'file', 'file', 'iframe']));
test('видео: YouTube — все виды ссылок', () => {
  for (const s of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://youtu.be/dQw4w9WgXcQ?si=x', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://www.youtube.com/live/dQw4w9WgXcQ'])
    eq(embedUrl({ src: s, start: '1:20', end: 185.2 }), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=80&end=186', s);
});
test('видео: YouTube без id → null', () => eq(embedUrl({ src: 'https://www.youtube.com/watch?x=1' }), null));
test('видео: Rutube с приватным ключом', () => eq(embedUrl({ src: 'https://rutube.ru/video/private/0123456789abcdef0123456789abcdef/?p=AbC-1', start: 30 }), 'https://rutube.ru/play/embed/0123456789abcdef0123456789abcdef?p=AbC-1&t=30'));
test('видео: чужой плеер как есть', () => eq(embedUrl({ src: 'https://vk.com/video_ext.php?oid=1&id=2' }), 'https://vk.com/video_ext.php?oid=1&id=2'));

// ---- choices
const opts = { id: 'q', options: 'abcdefg'.split('').map(id => ({ id })) };
test('перемешивание: одинаково при повторе', () => eq(orderOptions('t', opts).map(o => o.id), orderOptions('t', opts).map(o => o.id)));
test('перемешивание: это перестановка', () => eq(orderOptions('t', opts).map(o => o.id).sort().join(''), 'abcdefg'));
test('перемешивание: другой тест — другой порядок', () => ok(['t', 'u', 'v', 'w'].map(s => orderOptions(s, opts).map(o => o.id).join('')).some((x, _, a) => x !== a[0])));
test('перемешивание: shuffle:false', () => eq(orderOptions('t', { ...opts, shuffle: false }).map(o => o.id).join(''), 'abcdefg'));

test('порядок: никогда не показывается верным', () => {
  for (let n = 2; n <= 6; n++) for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    const items = Array.from({ length: n }, (_, i) => ({ id: `s${i}` }));
    ok(orderStart(seed, { id: 'q', items }).join() !== items.map(i => i.id).join(), `${n}/${seed}`);
  }
});
test('порядок: shuffled стабилен', () => eq(shuffled('x', [1, 2, 3, 4, 5]), shuffled('x', [1, 2, 3, 4, 5])));

// ---- markdown + math
test('md: формула → KaTeX', () => ok(renderMd('a $x^2$ b').includes('class="katex"')));
test('md: $ внутри `кода` не формула', () => { const h = renderMd('`$x$`'); ok(h.includes('<code>$x$</code>'), h); });
test('md: пропуск [[id]]', () => eq(renderMd('a [[b1]] c', { inline: true, blank: id => `<i>${id}</i>` }), 'a <i>b1</i> c'));
test('md: битая формула не роняет', () => ok(renderMd('$\\frac{$').length > 0));
test('md: скрипты и обработчики вырезаются', () => {
  const h = renderMd('<img src=x onerror="alert(1)"> <script>alert(2)</script> [a](javascript:alert(3))');
  ok(!/onerror|<script|javascript:/i.test(h), h);
});
test('hash: стабилен', () => eq([hash('abc'), hash('abc') === hash('abd')], [hash('abc'), false]));

// ---- export of the example package
const ex = await (await fetch('../packages/example/test.json')).json();
ex.pages.forEach(p => { p.blocks = p.blocks.map(normalizeBlock); });
const key = JSON.stringify(await (await fetch('../keys/example-01.key.json')).json().catch(() => ({}))).slice(0, 0);
const st = { startedAt: Date.now(), pages: {}, items: { 'q1:conf': { value: 2 }, 'q4:hints': { value: [{ at: 1 }] }, q9: { value: ['s1', 's3', 's2', 's4'] }, q10: { value: { l1: 'r1', l3: 'r2' } }, q1: { value: 'a', changes: 1 }, q3: { value: { kind: 'квадратное', x1: '2' }, changes: 2 }, q4: { value: 'ответ $4/3$', changes: 1 }, [`_draft:${ex.pages[0].id}:text`]: { value: 'сначала степени' }, [`_draft:${ex.pages[0].id}:draw`]: { value: { strokes: [{ t: 'pen', pts: [[0, 0], [1, 1]] }] } } }, media: {} };
const res = buildResult(ex, st), md = buildForAi(ex, res);
const ids = ex.pages.flatMap(p => p.blocks.filter(b => TASK_TYPES.includes(b.type)).map(b => b.id));
test('выгрузка: все задания на месте', () => eq(res.pages.flatMap(p => p.items.map(i => i.id)), ids));
test('выгрузка: счёт ответов', () => eq([res.totals.tasks, res.totals.answered], [ids.length, 5]));
test('выгрузка: в тексте для ИИ есть каждое задание и шаблон разбора', () => { for (const id of ids) ok(md.includes(id), id); ok(md.includes('testshell-review/1')); });
test('выгрузка: ключей нет', () => ok(!/rubric|"correct"\s*:\s*true|"why"/.test(JSON.stringify(res)), 'в answers.json что-то из ключа'));
const it = id => res.pages.flatMap(p => p.items).find(i => i.id === id);
test('выгрузка: уверенность и подсказки', () => {
  eq([it('q1').confidence, it('q2').confidence, it('q4').hints.used, it('q4').hints.total], [2, null, 1, 2]);
  ok(/уверенность: 2\/5 \(скорее наугад\)/.test(md) && /подсказок: 1 из 2/.test(md));
});
test('выгрузка: порядок и пары', () => {
  eq(it('q9').answer.map(o => o.id), ['s1', 's3', 's2', 's4']);
  eq(it('q10').pairs.map(p => p.right), ['r1', null, 'r2']);
  ok(md.includes('**Порядок ученика:**') && md.includes('**Пары ученика:**'));
  ok(!JSON.stringify(res).includes('коэффициенты →'), 'утёк why из ключа');
});
test('выгрузка: черновик страницы', () => {
  const d = res.pages[0].draft;
  eq([d.text, d.drawing, res.pages[1].draft], ['сначала степени', `drawings/draft-${ex.pages[0].id}.png`, null]);
  ok(md.includes('**Черновик ученика**') && md.includes('> сначала степени'));
  ok(drawingsOf(ex, st).some(x => x.key === `draft-${ex.pages[0].id}`));
});
test('метки: описание для ИИ', () => {
  const d = describeOverlay({ pins: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.5, label: 'Б' }], covers: [{ rect: [0, 0, 0.5, 0.5], style: 'blur', label: 'А', reveal: 'after_submit' }] });
  ok(d.includes('точки: 1 (0.1, 0.2), Б (0.5, 0.5)') && d.includes('«А» [0, 0, 0.5, 0.5] размыто, откроется после сдачи'), d);
  ok(md.includes('[Картинка: assets/triangle.svg'), 'картинка с метками в for_ai');
});
test('макет осей: svg и перевод координат', () => {
  const svg = axesSvg({ x: [-4, 4], y: [-5, 3] });
  ok(svg.startsWith('<svg') && svg.includes('width="368"'), 'размер: (8+1.2)*40');
  eq(describeTemplate({ axes: { x: [-4, 4], y: [-5, 3] } }), 'Макет: оси координат: x от -4 до 4, y от -5 до 3, масштаб по осям одинаковый. Перевод точки рисунка (u, v из drawing.vector) в координаты: x = −7.667 + u·15.333, y = 3.6 − v·15.333');
  ok(describeTemplate({ numberline: { from: 1800, to: 1900, step: 10 } }).includes('x = 1794 + u·112'), 'числовая прямая: шаг 10');
});
const MC = await (await fetch('fixtures/match_cases.json')).json();
test('сверка пропусков: общие случаи с Python', () => {
  for (const [a, acc, want] of MC.cases) eq(matches(a, acc), want, `${a} ~ ${acc}:`);
});
test('формулы графика: значения и отказы', () => {
  eq(compile('100-2*x')(25), 50); eq(compile('-x^2')(2), -4); eq(compile('2^-1')(0), 0.5); eq(compile('3,5*x')(2), 7);
  for (const bad of ['alert(1)', 'x+', '((x)', '2x', 'x;y', 'constructor']) throws(() => compile(bad));
});
test('график: кривые, точки и заливка в svg', () => {
  const svg = axesSvg({ x: [0, 50], y: [0, 100], step: 5, ystep: 10, curves: [{ fn: '100-2*x', label: 'D' }], points: [[20, 60, 'E']], fill: [{ fn: '100-2*x', to_fn: '60', from: 0, to: 20 }] });
  ok(/<path d="M[^"]+" fill="none"/.test(svg), 'нет кривой'); ok(svg.includes('>D<') && svg.includes('>E<'), 'нет подписей');
  ok(svg.includes('fill-opacity'), 'нет заливки');
  ok(describeTemplate({ axes: { x: [0, 50], y: [0, 100], step: 5, ystep: 10, curves: [{ fn: '100-2*x', label: 'D' }] } }).includes('D: y = 100-2*x'), 'нет описания');
});
const PROMPT = await (await fetch('../PROMPT_CHAT.md')).text();
test('конструктор промта: схема и ключ всегда, тема в конце', () => {
  for (const level of ['базовый', 'экзамен', 'олимпиадный']) for (const plot of ['нет', 'сквозной']) for (const subject of ['any', 'math', 'hist', 'lit']) for (const hard of [0, 3]) {
    const t = buildPrompt(PROMPT, { pages: 5, tasks: 14, level, hard, plot, subject, topic: 'Тема X' });
    for (const ty of ['choice', 'cloze', 'open', 'order', 'match']) ok(t.includes(`"type":"${ty}"`), `${ty} пропал (${level}/${plot}/${subject})`);
    ok(t.includes('## Задания и ответы') && t.includes('## Образец записи') && t.includes('## Качество'), 'пропали задания, образец или правила');
    ok(!t.includes('<!--'), 'остались метки частей');
    ok(t.trimEnd().endsWith('ТЕМА (тема, класс или экзамен, что уже пройдено):\nТема X'), 'тема не в конце');
    ok(t.startsWith('ТЕМА: Тема X\nНАСТРОЙКИ: страниц 5;'), 'тема и настройки не в начале');
    eq(t.includes('**Сюжет:**'), plot !== 'нет', 'сюжет');
    for (const tool of ['"type":"graph"', '"type":"diagram"', '"type":"chart"', '"type":"quote"', '"type":"draw"']) ok(t.includes(tool), `${tool} пропал (${subject})`);
    eq(t.includes('**Сложное задание**'), hard > 0, 'сложные');
  }
  ok(partsFor({ level: 'базовый', plot: 'нет', hard: 0, subject: 'lit' }).size === 2, 'лишние части для литературы');
});
test('самопроверка: ключ → разбор без баллов', () => {
  const t = { id: 's', pages: [{ id: 'p', blocks: [
    { type: 'choice', id: 'c', options: [{ id: 'a' }, { id: 'b' }] },
    { type: 'cloze', id: 'z', md: '[[x]] [[y]]' },
    { type: 'order', id: 'o', items: [{ id: 's1', md: 'A' }, { id: 's2', md: 'B' }] },
    { type: 'match', id: 'm', left: [{ id: 'l1', md: 'L1' }, { id: 'l2', md: 'L2' }], right: [{ id: 'r1', md: 'R1' }, { id: 'r2', md: 'R2' }] },
    { type: 'open', id: 'w' }] }] };
  const key = { items: { c: { correct: ['b'], why: 'потому' }, z: { blanks: { x: ['средств* платеж*'], y: ['25'] } }, o: { correct: ['s1', 's2'] },
    m: { correct: { l1: 'r1', l2: 'r2' } }, w: { answer: 'образец', rubric: '1 б.' } } };
  const res = { pages: [{ items: [
    { id: 'c', selected: [{ id: 'a' }] }, { id: 'z', blanks: [{ id: 'x', answer: 'Средства платёжа' }, { id: 'y', answer: '25,0' }] },
    { id: 'o', answer: [{ id: 's2' }, { id: 's1' }] }, { id: 'm', pairs: [{ left: 'l1', right: 'r1' }, { left: 'l2', right: 'r1' }] },
    { id: 'w', answer: 'мой ответ', answered: true }] }] };
  const r = keyToReview(t, key, res).items;
  eq([r.c.verdict, r.z.verdict, r.o.verdict, r.m.verdict, r.w.verdict], ['wrong', 'correct', 'wrong', 'partial', 'self']);
  ok(r.w.comment.includes('образец') && r.o.comment.includes('1. A'), 'нет образца/порядка');
  ok(Object.values(r).every(i => i.score === undefined), 'баллов быть не должно');
});
test('схема: пропуск делает задание, дерево и описание', () => {
  const n = normalizeDiagram({ type: 'diagram', id: 'd', kind: 'cycle', items: ['Испарение', '[[a]]'] });
  eq(n.type, 'cloze'); ok(n.md.includes('[[a]]') && n.diagram, 'нет пропуска/схемы');
  eq(normalizeDiagram({ type: 'diagram', kind: 'process', items: 'А → Б' }).type, 'diagram');
  const t = parseTree(['Власть: законодательная; исполнительная', 'исполнительная: правительство']);
  eq([t.label, t.children.length, t.children[1].children[0].label], ['Власть', 2, 'правительство']);
  ok(describeDiagram({ kind: 'venn', sets: ['A', 'B'], left: ['x'], both: ['y'], right: ['z'] }).includes('общее: y'), 'венн');
  const res = buildResult({ id: 't', pages: [{ id: 'p', blocks: [n] }] }, { pages: {}, items: { d: { value: { a: 'осадки' } } } });
  eq(res.pages[0].items[0].blanks[0].answer, 'осадки');
});
test('диаграмма: столбцы, линии, запятая в числах', () => {
  const bar = chartSvg({ kind: 'bar', rows: [['Год', 'A', 'B'], ['2019', 1, '2,5'], ['2020', 3, -1]] });
  eq((bar.match(/<rect x="\d/g) || []).length >= 4, true); ok(bar.includes('>A<') && bar.includes('>B<'), 'нет легенды');
  ok(chartSvg({ kind: 'line', rows: [['М', 'Цена'], ['янв', 80], ['фев', 84]] }).includes('<polyline'), 'нет линии');
});
test('ключи не отдаются сервером (под serve.py; на Pages ключи образцов открыты)', async () => {
  const bridge = await fetch('../api/ping').then(r => r.ok).catch(() => false);
  eq((await fetch('../keys/example-01.key.json')).status, bridge ? 403 : 200);
});
test('импорт в браузере: образец из промта', async () => {
  const { importReply } = await import('../js/importer.js');
  const P = await (await fetch('../PROMPT_CHAT.md')).text();
  const r = importReply(P.slice(P.indexOf('## Образец записи'), P.indexOf('## Какие задания')), 'sample');
  eq([r.ok, r.tasks, r.errors.length, r.warnings.length], [true, 6, 0, 0]);
});
void key;

// ---- mistake journal (js/mistakes.js); the real journal is put back after each test
const jtest = (name, fn) => test(name, async () => {
  const keep = localStorage.getItem('testshell:mistakes');
  localStorage.removeItem('testshell:mistakes');
  try { await fn(); } finally { keep === null ? localStorage.removeItem('testshell:mistakes') : localStorage.setItem('testshell:mistakes', keep); }
});
test('ошибки: вид по вердикту и уверенности', () => eq(
  [['wrong', 5], ['partial', 4], ['wrong', 3], ['wrong', null], ['correct', 2], ['correct', 3], ['correct', null], ['unanswered', 5], ['self', 1]].map(([v, c]) => M.kindOf(v, c)),
  ['confident', 'confident', 'wrong', 'wrong', 'guess', null, null, null, null]));
const jt = { id: 'jt', title: 'Тест', pages: [{ title: 'Скорость', blocks: [
  { type: 'choice', id: 'q1', prompt: 'Что $v$?', options: [{ id: 'a', md: 'путь' }, { id: 'b', md: 'скорость' }] },
  { type: 'cloze', id: 'q2', md: '2+2=[[x1]]' }, { type: 'open', id: 'q3', prompt: 'Почему?' }] }] };
const jres = { pages: [{ items: [
  { id: 'q1', num: 1, type: 'choice', confidence: 5, selected: [{ id: 'a' }], options_shown: [{ id: 'a', text: 'путь' }, { id: 'b', text: 'скорость' }] },
  { id: 'q2', num: 2, type: 'cloze', confidence: 1, blanks: [{ id: 'x1', answer: '4' }] },
  { id: 'q3', num: 3, type: 'open', confidence: 3, answer: 'так' }] }] };
const jkey = { items: { q1: { correct: ['b'], idea: 'путь ≠ скорость' }, q2: { blanks: { x1: ['4'] }, idea: 'сложение' }, q3: { answer: 'потому' } } };
jtest('ошибки: запись из разбора, замена при повторной проверке', () => {
  const rv = { items: { q1: { verdict: 'wrong', correct: ['b'] }, q2: { verdict: 'correct' }, q3: { verdict: 'correct' } } };
  eq(M.recordReview(jt, rv, jres, jkey, 'self'), 2);
  const r = M.loadJournal().records.find(x => x.id === 'jt:q1');
  eq([r.kind, r.idea, r.answer, r.expected, r.prompt, r.page], ['confident', 'путь ≠ скорость', 'путь', 'скорость', 'Что v?', 'Скорость']);
  M.recordReview(jt, { items: { ...rv.items, q1: { verdict: 'correct' } } }, jres, null, 'self');
  eq(M.loadJournal().records.map(x => [x.id, x.idea]), [['jt:q2', 'сложение']], 'исправленное уходит, метка без ключа сохраняется');
});
jtest('ошибки: метки, похожие, объединение по ответу ИИ, разделение', () => {
  const j = { records: ['Знак скорости', 'знак скоростей', 'перевод единиц', 'единицы СИ'].map((idea, i) => ({ id: `t:${i}`, idea, at: i, kind: 'wrong' })), merges: {} };
  eq(M.similarPairs(j).length, 1);
  eq(M.applyMergeReply(j, 'Вот:\n```json\n{"единицы СИ": "перевод единиц", "нет такой": "x", "Знак скорости": "знак скоростей"}\n```'), 2);
  eq(M.tagList(j).length, 2);
  M.splitTag(j, 'перевод единиц');
  eq(M.tagList(j).length, 3);
  throws(() => M.applyMergeReply(j, 'не знаю'), /JSON/);
  ok(M.mergePrompt(['a', 'b']).includes('- b'));
  ok(M.drillTopic(j.records.slice(0, 1), j).includes('[знак скоростей]'));
});

// ---- run
let pass = 0; const failures = [];
const out = document.getElementById('out');
for (const t of T) {
  try { await t.fn(); pass++; out.insertAdjacentHTML('beforeend', `<div class="ok">✓ ${t.name}</div>`); }
  catch (e) { failures.push(`${t.name}: ${e.message}`); out.insertAdjacentHTML('beforeend', `<div class="bad">✗ ${t.name}</div><pre>${e.message.replace(/</g, '&lt;')}</pre>`); }
}
document.getElementById('sum').innerHTML = `<b class="${failures.length ? 'bad' : 'ok'}">${pass} из ${T.length} прошли</b>`;
window.__results = { pass, fail: failures.length, failures };
