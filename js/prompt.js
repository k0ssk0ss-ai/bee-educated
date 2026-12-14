// The chat prompt from PROMPT_CHAT.md: only the parts this test needs, with the settings line.
// Used by the launcher (js/launcher.js) and mirrored in tools/prompt.py for AI agents
// (tests/test_parity.py keeps the two identical).
const SETTINGS_LINE = /^НАСТРОЙКИ:.*$/m;
const PART = /<!-- part:([\w-]+) -->\r?\n([\s\S]*?)<!-- \/part -->(?:\r?\n)?/g;
export const SUBJECTS = { any: 'любой', math: 'математика, физика', chem: 'химия', bio: 'биология, география', hist: 'история',
  soc: 'обществознание, экономика', lit: 'литература', lang: 'языки' };

// which optional parts of PROMPT_CHAT.md this test needs: the AI is not told about what it won't use
export function partsFor(s) {
  const on = new Set([`level-${{ базовый: 'basic', экзамен: 'exam', олимпиадный: 'olymp' }[s.level]}`]);
  if (s.plot !== 'нет') on.add('plot');
  if (s.hard > 0) on.add('hard');
  for (const k of Object.keys(SUBJECTS)) if (s.subject === 'any' || s.subject === k) on.add(`subj-${k}`);
  return on;
}
export function buildPrompt(base, s) {
  const on = partsFor(s);
  base = base.replace(/\r\n/g, '\n').replace(PART, (m, name, body) => (on.has(name) ? body : ''));
  const line = `НАСТРОЙКИ: страниц ${s.pages}; заданий ${s.tasks}; уровень — ${s.level}; ` +
    `сложных заданий — ${s.hard}; сюжет — ${s.plot}; предмет — ${SUBJECTS[s.subject] || 'любой'}.`;
  const out = SETTINGS_LINE.test(base) ? base.replace(SETTINGS_LINE, line) : `${base.trimEnd()}\n\n${line}\n`;
  // the student's idea tags from js/mistakes.js: the AI reuses them, so one thought keeps one tag across tests
  const tags = (s.ideas || []).filter(Boolean);
  const ideas = tags.length ? `\nМЕТКИ УЧЕНИКА (если задание проверяет ту же мысль, ставь "idea" ровно так): ${tags.join('; ')}.\n` : '';
  // topic and settings open the prompt (every rule is read knowing the topic) and are repeated at the end
  return `ТЕМА: ${s.topic.trim()}\n${line}\n\n${out.trimEnd()}\n${ideas}${s.topic.trim()}\n`;
}
