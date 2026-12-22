// One instalment: what it is due for, and what was actually paid, when.

import { instalments, pay, unpay, setAmount, categoryOf } from './tracking.js';
import { parseNumber } from './i18n.js';
import { dayFromISO, isoFromDay } from './calendars.js';
import { back, backThen } from './nav.js';
import { state, actions, esc, field, text, seg, dateField, findC, openSheet, showErrors, CATEGORY_ICON } from './ui.js';

/**
 * @param paying  opened from a "Pay" button: "paid" is preselected
 * @param details offer the way to the commitment's own page
 */
export function openPayment(id, k, { paying = false, details = false } = {}) {
  const c = findC(id);
  const e = c && instalments(c, state.todayN).find(x => x.k === k);
  if (!e) return;
  const { t, num, plain, date } = state.I;
  const paid = paying || e.state === 'paid';
  const sheet = openSheet(c.name);
  sheet.innerHTML = `<form novalidate>
    <h2 class="sheet-title">${CATEGORY_ICON[categoryOf(c)]} ${esc(c.name)}</h2>
    <p class="hint">${c.once ? '' : `${esc(t.payNo(num(k + 1)))} — `}${esc(t.dueOn(date(e.day, c.calendar)))}</p>
    ${field('due', c.once ? t.amountAny : t.dueAmount, text('due', plain(e.amount)))}
    ${c.once ? '' : `<label class="check"><input type="checkbox" name="onwards"><span>${esc(t.onwards)}</span></label>`}
    ${field('state', t.stateLabel, seg('state', [['paid', t.statePaid], ['open', t.stateOpen]], paid ? 'paid' : 'open'))}
    <div class="paid-fields"${paid ? '' : ' hidden'}>
      ${field('amount', t.paidAmount, text('amount', plain(e.state === 'paid' ? e.paidAmount : e.amount)))}
      ${field('on', t.paidOn, dateField('on', e.state === 'paid' ? e.paidOn : state.todayN, c.calendar, { max: state.todayN }))}
    </div>
    <div class="actions">
      <button type="submit" class="primary">${esc(t.save)}</button>
      <button type="button" class="secondary" data-back>${esc(t.cancel)}</button>
    </div>
    ${details ? `<button type="button" class="linkish" data-open-details>${esc(t.allInstalments)}</button>` : ''}
  </form>`;

  const form = sheet.querySelector('form');
  const f = form.elements;
  // The actual amount follows the due amount until it is changed by hand.
  let followed = f.amount.value === f.due.value;
  form.addEventListener('input', ev => {
    if (ev.target === f.amount) followed = false;
    if (ev.target === f.due && followed) f.amount.value = f.due.value;
  });
  form.addEventListener('change', ev => {
    if (ev.target.name === 'state') form.querySelector('.paid-fields').hidden = f.state.value !== 'paid';
  });
  form.addEventListener('click', ev => {
    if (ev.target.closest('[data-open-details]')) backThen(() => actions.openDetails(id));
  });
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const now = f.state.value === 'paid';
    const due = parseNumber(f.due.value);
    const amount = parseNumber(f.amount.value);
    const errors = {};
    const check = (name, v) => {
      if (v === null) errors[name] = t.err.required;
      else if (!(v > 0)) errors[name] = t.err.positive;
    };
    check('due', due);
    if (now) {
      check('amount', amount);
      if (!f.on.value) errors.on = t.err.required;
      else if (dayFromISO(f.on.value) > state.todayN) errors.on = t.err.future;
    }
    if (Object.keys(errors).length) { showErrors(form, errors); return; }
    const target = findC(id);
    if (!target) { back(); return; }
    const onwards = !!f.onwards?.checked;
    if (due !== e.amount || onwards) setAmount(target, k, due, onwards);
    if (now) pay(target, k, amount, f.on.value, isoFromDay(state.todayN));
    else if (e.state === 'paid') unpay(target, k, e.day, state.todayN);
    actions.persist();
    actions.render();
    back();
  });
}
