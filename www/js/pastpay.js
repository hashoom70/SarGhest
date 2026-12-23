// Right after a schedule is saved with dates already behind it: ask, instalment by instalment,
// whether each was paid. Nothing is assumed. What stays unanswered shows up as overdue.

import { unanswered, answerPaid, markUnpaid } from './tracking.js';
import { back } from './nav.js';
import { state, actions, esc, seg, findC, curOf, openSheet, catIcon } from './ui.js';

export function openPast(id) {
  const c = findC(id);
  if (!c) return;
  const { t, num, money, date } = state.I;
  const rows = unanswered(c, state.todayN).filter(e => e.day < state.todayN);
  if (!rows.length) return;
  const cur = curOf(c);
  const sheet = openSheet(t.pastTitle);
  sheet.innerHTML = `<form novalidate>
    <h2 class="sheet-title">${catIcon(c)} ${esc(c.name)}</h2>
    <p class="hint">${esc(t.pastIntro(num(rows.length)))}</p>
    <div class="past-all">
      <button type="button" class="secondary" data-all="paid">${esc(t.pastAllPaid)}</button>
      <button type="button" class="secondary" data-all="unpaid">${esc(t.pastNonePaid)}</button>
    </div>
    <ul class="past-list">${rows.map(e => `<li>
      <span class="pay-what">${esc(date(e.day, c.calendar))}<small><bdi>${money(e.amount, cur, true)}</bdi></small></span>
      ${seg(`a${e.k}`, [['paid', t.pastYes], ['unpaid', t.pastNo]], '')}
    </li>`).join('')}</ul>
    <p class="hint" data-keep></p>
    <div class="actions">
      <button type="submit" class="primary">${esc(t.pastSave)}</button>
      <button type="button" class="secondary" data-back>${esc(t.pastLater)}</button>
    </div>
  </form>`;

  const form = sheet.querySelector('form');
  const answer = e => form.elements[`a${e.k}`].value;
  const refresh = () => {
    const left = rows.filter(e => !answer(e)).length;
    form.querySelector('[data-keep]').textContent = left ? t.pastKeep(num(left)) : '';
  };
  form.addEventListener('change', refresh);
  form.addEventListener('click', ev => {
    const all = ev.target.closest('[data-all]');
    if (!all) return;
    for (const e of rows) form.querySelector(`input[name="a${e.k}"][value="${all.dataset.all}"]`).checked = true;
    refresh();
  });
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const target = findC(id);
    if (target) {
      for (const e of rows) {
        const a = answer(e);
        if (a === 'paid') answerPaid(target, e.k);
        else if (a === 'unpaid') markUnpaid(target, e.k);
      }
      actions.persist();
      actions.render();
    }
    back();
  });
  refresh();
}
