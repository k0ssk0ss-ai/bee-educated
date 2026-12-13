// «Спорное задание»: the student says the task itself is wrong (two defensible answers, missing data,
// a wrong key) and why. A small «i» badge next to the task title opens a panel with what it means and a field.
// Allowed at any time, also after the self-check — that is when a bad key shows.
// Stored in state.disputes[id] = {text, at}; js/export.js puts these first in the text for the AI,
// so the chat that wrote the test sees its own mistakes and can avoid them in the next test.
import { el } from './md.js';

const ABOUT = 'Если задание кажется неверным — два защитимых ответа, не хватает условия, ошибка в задании или в ответе ИИ — ' +
  'напишите, что не так и какой ответ вы считаете верным. В тексте для ИИ спорные задания идут первыми: ' +
  'ИИ разберёт, кто прав, и не повторит такую формулировку в следующих тестах этого чата.';

// -> {badge, panel}: badge goes into the task head, panel right after it
export function disputeControl(id, disputes, save) {
  const badge = el('button', 'dispute-badge', 'i');
  badge.type = 'button';
  const panel = el('div', 'dispute-panel');
  panel.hidden = true;
  const sync = () => {
    const d = disputes[id];
    badge.classList.toggle('on', !!d);
    badge.title = d ? `Вы оспорили задание: ${d.text}` : 'Спорное задание? Нажмите, чтобы написать, что не так';
    badge.setAttribute('aria-label', badge.title);
    badge.setAttribute('aria-expanded', String(!panel.hidden));
  };
  const close = () => { panel.hidden = true; sync(); };
  const open = () => {
    const d = disputes[id];
    panel.replaceChildren();
    const ta = el('textarea', 'dispute-input');
    ta.rows = 3;
    ta.placeholder = 'Что не так и какой ответ верный';
    ta.value = d?.text || '';
    const ok = el('button', 'primary small', d ? 'Сохранить' : 'Отметить спорным');
    ok.onclick = () => {
      const t = ta.value.trim();
      if (t) disputes[id] = { text: t, at: Date.now() }; else delete disputes[id];
      save();
      close();
    };
    const row = el('div', 'row');
    row.append(ok);
    if (d) {
      const off = el('button', 'ghost small', 'Снять отметку');
      off.onclick = () => { delete disputes[id]; save(); close(); };
      row.append(off);
    }
    const cancel = el('button', 'ghost small', 'Закрыть');
    cancel.onclick = close;
    row.append(cancel);
    ta.onkeydown = e => { if (e.key === 'Escape') close(); };
    panel.append(el('p', 'dispute-title', d ? 'Вы оспорили это задание' : 'Спорное задание'), el('p', 'dispute-about', ABOUT), ta, row);
    panel.hidden = false;
    sync();
    ta.focus();
  };
  badge.onclick = () => (panel.hidden ? open() : close());
  sync();
  return { badge, panel };
}
