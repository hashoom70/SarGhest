// Adding and changing a commitment, and recording an extra repayment on a loan.

import { CALENDARS, dayFromISO, isoFromDay, weekday } from './calendars.js';
import { status, firstFromStart, firstFromRemaining } from './schedule.js';
import { currencies, parseNumber } from './i18n.js';
import { CATEGORIES, categoryOf, isLoanLike, unanswered, rekey } from './tracking.js';
import { push, back, backThen } from './nav.js';
import { YEAR_RANGE } from './datepicker.js';
import { state, actions, $, esc, field, text, seg, select, dateField, findC, setTitle, showErrors, remindControls, readRemind, openSheet, CATEGORY_ICON } from './ui.js';
import { detailsId } from './details.js';
import { remindOf, defaultsOf } from './remind.js';
import { numberWords } from './words.js';
import { OTHER_BANK, bankLabel, bankShort, bankBadge, findBanks } from './banks.js';
import { openPast } from './pastpay.js';

const CAL_ORDER = ['jalali', 'gregorian', 'hijri'];
const FREQ = ['once', 'daily', 'weekly', 'monthly', 'yearly']; // 'once' is stored as a one-instalment monthly
// "No end date" is stored as a long schedule: at least ten years of it.
export const ENDLESS_TOTAL = { daily: 3650, weekly: 2600, monthly: 600, yearly: 100 };
// What a new commitment of each category usually looks like: [frequency, no end date]
const PRESET = {
  loan: ['monthly', false], debt: ['monthly', false], bill: ['monthly', true], insurance: ['yearly', false],
  cheque: ['once', false], subscription: ['monthly', true], other: ['once', false],
};

let draft = null;
let fromDetails = false; // whether Back from the editor lands on details

export function currencyOptions(selected, withDefault) {
  const { t, currencyName } = state.I;
  const all = currencies().map(code => [code, `${currencyName(code)} (${code})`]);
  const pinned = ['IRT', 'IRR', 'GBP', 'EUR', 'USD'];
  const top = all.filter(([c]) => pinned.includes(c)).sort((a, b) => pinned.indexOf(a[0]) - pinned.indexOf(b[0]));
  const rest = all.filter(([c]) => !pinned.includes(c)).sort((a, b) => a[1].localeCompare(b[1], state.I.lang));
  const opt = ([v, l]) => `<option value="${v}"${v === selected ? ' selected' : ''}>${esc(l)}</option>`;
  const dflt = state.doc.prefs.currency;
  return (withDefault ? `<option value=""${!selected ? ' selected' : ''}>${esc(`${t.dflt} · ${dflt === 'IRT' ? t.toman : dflt}`)}</option>` : '')
    + top.map(opt).join('') + '<option disabled>──────</option>' + rest.map(opt).join('');
}

export function openEditor(id, under = false) {
  const c = id && findC(id);
  const { todayN } = state;
  const cal = c ? c.calendar : state.doc.prefs.displayCalendar;
  const p = CALENDARS[cal].toParts(todayN);
  if (c) {
    const finite = !c.endless && !c.once;
    draft = {
      id: c.id, name: c.name, amount: c.amount, currency: c.currency, calendar: c.calendar, category: categoryOf(c),
      frequency: c.once ? 'once' : c.frequency, endless: !!c.endless,
      total: finite ? c.total : '',
      apr: c.apr ?? '', settleDays: c.settleDays || 0, borrowed: c.borrowed ?? '', borrowedN: c.borrowedOn ? dayFromISO(c.borrowedOn) : null,
      // Reopen the way it was entered: it always came back on Payments left (#63).
      mode: c.countFrom === 'start' ? 'start' : 'remaining', startN: dayFromISO(c.first),
      // The contract's count, not the ledger's: extra repayments shorten the latter.
      remaining: finite ? status({ ...c, extra: [] }, todayN).remaining : '',
      payDay: c.payDay,
      remind: remindOf(c, state.doc.prefs), note: c.note || '',
      bank: c.bank || null,
      // A payout date is only kept when one was given; it follows the first payment until it is picked by hand.
      diffDate: !!c.borrowedOn, borrowedFollow: !c.borrowedOn || c.borrowedOn === c.first,
    };
    // Open the extra options when something in them is in use.
    draft.more = draft.mode === 'remaining' || !!(c.apr || c.settleDays || c.borrowedOn || c.calendar !== state.doc.prefs.displayCalendar
      || (isLoanLike(draft.category) && (c.frequency !== 'monthly' || c.once || c.endless)));
  } else {
    draft = {
      id: null, name: '', amount: '', currency: null, calendar: cal, category: 'loan',
      frequency: 'monthly', endless: false, total: '', apr: '', settleDays: 0, borrowed: '', borrowedN: null,
      mode: 'start', remaining: '', startN: todayN, payDay: p.d,
      remind: defaultsOf(state.doc.prefs), note: '',
      bank: null, diffDate: false, borrowedFollow: true, more: false,
    };
  }
  const own = draft.frequency;
  draft.wd = own === 'weekly' ? draft.payDay : weekday(draft.startN);
  draft.md = own === 'monthly' ? draft.payDay : p.d;
  draft.yd = own === 'yearly' ? draft.payDay : { m: p.m, d: p.d };
  fromDetails = under;
  renderEditor();
  push($('editor'), c ? null : $('editForm').elements.name);
}

/** The amount typed in `name`, in words and the currency's name, under the field. */
function showWords() {
  const f = $('editForm').elements;
  const { lang, currencyName } = state.I;
  const code = f.currency?.value || state.doc.prefs.currency;
  for (const el of $('editForm').querySelectorAll('[data-words]')) {
    const v = parseNumber(f[el.dataset.words]?.value);
    const w = typeof v === 'number' && !Number.isNaN(v) ? numberWords(v, lang) : '';
    el.textContent = w ? `${w} ${currencyName(code)}` : '';
  }
}

function renderEditor(errors = {}) {
  const { t, lang, plain, num, monthNames, weekdays } = state.I;
  const d = draft;
  const C = CALENDARS[d.calendar];
  const months = monthNames(d.calendar).map((n, i) => [i + 1, n]);
  const days = Array.from({ length: 31 }, (_, i) => [i + 1, num(i + 1)]);
  const [yLo, yHi] = YEAR_RANGE[d.calendar];
  const n = v => (v === '' || v == null || Number.isNaN(v) ? v ?? '' : typeof v === 'number' ? plain(v) : v);
  const once = d.frequency === 'once';
  const endless = !once && d.endless;
  const finite = !once && !endless;
  const lender = isLoanLike(d.category);   // bank loans and other debts
  const loan = lender && finite;           // what has a total, interest and a payout

  const payDay = {
    once: '',
    daily: '',
    weekly: field('wd', t.payWeekday, select('wd', weekdays(), d.wd)),
    monthly: field('md', t.payMonthDay, select('md', days, d.md), t.payMonthDayHint),
    yearly: field('yd', t.payYearDay, `<div class="split">${select('ydd', days, d.yd.d)}${select('ydm', months, d.yd.m)}</div>`, t.payMonthDayHint),
  }[d.frequency];
  const freq = field('frequency', t.frequency, select('frequency', FREQ.map(f => [f, t.freq[f]]), d.frequency));
  const startDate = (label, hint) => field('start', label, dateField('start', d.startN, d.calendar,
    { min: C.fromParts(yLo, 1, 1), max: C.fromParts(yHi, 12, 1) }), hint);
  const moneyField = (name, label, value, hint) =>
    field(name, label, `${text(name, value)}<small class="words" data-words="${name}" aria-live="polite"></small>`, hint);

  // One date does it: the pay day of every period is that date's day, so there is no pay-day field,
  // except when counting from the payments left, where there is no date to take it from.
  let when;
  if (once) when = startDate(t.dueDateField);
  else if (endless) when = startDate(t.startDate, t.repeatHint[d.frequency]);
  else {
    const total = field('total', t.total, text('total', n(d.total), 'num', 'numeric'));
    when = d.mode === 'start'
      ? `<div class="split">${total}${startDate(t.firstDate, t.repeatHint[d.frequency])}</div>`
      : `<div class="split">${total}${field('remaining', t.remaining, text('remaining', n(d.remaining), 'num', 'numeric'), t.remainingHint)}</div>${payDay}`;
  }

  const bank = d.category === 'loan'
    ? field('bank', t.bankField, `<button type="button" class="bankbtn" data-bank>${
      d.bank ? `<span class="bk"${d.bank === OTHER_BANK ? '' : ` data-bank="${esc(d.bank)}"`} aria-hidden="true">${esc(bankBadge(d.bank, lang))}</span><span>${esc(bankLabel(d.bank, lang))}</span>` : `<span>${esc(t.bankPick)}</span>`
    }<span class="chev" aria-hidden="true">▾</span></button>`)
    : '';
  const endlessBox = `<label class="check"><input type="checkbox" name="endless"${d.endless ? ' checked' : ''}><span>${esc(t.noEnd)}</span></label>`;
  const more = [
    field('calendar', t.calendar, seg('calendar', CAL_ORDER.map(c => [c, t.cal[c]]), d.calendar), d.calendar === 'hijri' ? t.hijriHint : ''),
    lender ? freq : '',
    lender && !once ? endlessBox : '',
    finite ? field('mode', t.mode, seg('mode', [['start', t.fromStart], ['remaining', t.fromRemaining]], d.mode)) : '',
    loan ? `<h3 class="form-group">${esc(t.interestGroup)}</h3>
      <div class="split">
        ${field('apr', t.aprField, text('apr', n(d.apr)), t.aprHint)}
        ${field('settleDays', t.settleDays, text('settleDays', n(d.settleDays), 'num', 'numeric'), t.settleDaysHint)}
      </div>
      <label class="check"><input type="checkbox" name="diffDate"${d.diffDate ? ' checked' : ''}><span>${esc(t.diffBorrowedOn)}</span></label>
      ${d.diffDate ? field('borrowedOn', t.borrowedOn, dateField('borrowedOn', d.borrowedN, d.calendar, d.startN == null ? {} : { max: d.startN })) : ''}` : '',
  ].join('');

  setTitle('editor', d.id ? t.editTitle : t.newTitle);
  $('editForm').innerHTML = `
    <div class="field" data-field="category"><label>${esc(t.category)}</label>
      <div class="chips" role="radiogroup">${CATEGORIES.map(c => `<label class="chip"><input type="radio" name="category" value="${c}"${c === d.category ? ' checked' : ''}><span>${CATEGORY_ICON[c]} ${esc(t.cat[c])}</span></label>`).join('')}</div>
    </div>
    ${bank}
    ${field('name', t.name, `<input type="text" name="name" value="${esc(d.name)}" placeholder="${esc(d.category === 'debt' ? t.namePhDebt : t.namePh)}" autocomplete="off">`)}
    ${loan ? moneyField('borrowed', t.borrowed, n(d.borrowed), t.borrowedHint) : ''}
    <div class="split">
      ${moneyField('amount', once ? t.amountAny : lender ? t.amount : t.amountEach, n(d.amount), once ? '' : t.variableHint)}
      ${field('currency', t.currency, `<select name="currency">${currencyOptions(d.currency, true)}</select>`)}
    </div>
    ${lender ? '' : freq}
    ${lender || once ? '' : endlessBox}
    ${when}
    <details class="more"${d.more ? ' open' : ''}><summary>${esc(t.moreOptions)}</summary>${more}</details>
    <h3 class="form-group">${esc(t.remindersTitle)}</h3>
    ${remindControls(d.remind)}
    <h3 class="form-group">${esc(t.moreTitle)}</h3>
    ${field('note', t.note, `<textarea name="note" rows="3" maxlength="1000" placeholder="${esc(t.notePh)}">${esc(d.note)}</textarea>`)}
    <div class="actions save-bar">
      <button type="submit" class="primary">${t.save}</button>
      ${d.id ? `<button type="button" class="danger" data-act="delete">${t.del}</button>` : `<button type="button" class="secondary" data-back>${t.cancel}</button>`}
    </div>`;
  showErrors($('editForm'), errors);
  showWords();
}

/** Read the form back into `draft` (raw where unparseable, so it re-renders as typed). */
function collect() {
  const f = $('editForm').elements;
  const d = draft;
  const val = name => (f[name] ? f[name].value : undefined);
  const numOr = s => { const v = parseNumber(s); return v === null ? '' : Number.isNaN(v) ? s : v; };
  d.name = val('name');
  d.amount = numOr(val('amount'));
  d.currency = val('currency') || null;
  if (f.total) d.total = numOr(val('total'));
  if (f.borrowed) d.borrowed = numOr(val('borrowed'));
  if (f.apr) {
    d.apr = numOr(val('apr'));
    d.settleDays = numOr(val('settleDays'));
    d.diffDate = f.diffDate.checked;
  }
  if (f.borrowedOn) d.borrowedN = val('borrowedOn') ? dayFromISO(val('borrowedOn')) : null;
  const more = $('editForm').querySelector('details.more');
  if (more) d.more = more.open;
  if (f.endless) d.endless = f.endless.checked;
  if (f.wd) d.wd = +val('wd');
  if (f.md) d.md = numOr(val('md'));
  if (f.ydd) d.yd = { d: numOr(val('ydd')), m: +val('ydm') };
  if (f.remaining) d.remaining = numOr(val('remaining'));
  if (f.start) d.startN = val('start') ? dayFromISO(val('start')) : null;
  if (f.remindHour) d.remind = readRemind($('editForm'));
  if (f.note) d.note = val('note');
}

/** The pay day follows the date picked for the first instalment. */
function payDayFrom(d) {
  const p = CALENDARS[d.calendar].toParts(d.startN ?? state.todayN);
  d.md = p.d;
  d.yd = { m: p.m, d: p.d };
  d.wd = weekday(d.startN ?? state.todayN);
}

function validateDraft() {
  const { t, num } = state.I;
  const d = draft, e = {};
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const once = d.frequency === 'once';
  const finite = !once && !d.endless;
  if (!String(d.name).trim()) e.name = t.err.required;
  if (d.amount === '') e.amount = t.err.required;
  else if (!(d.amount > 0)) e.amount = t.err.positive;
  if (d.frequency === 'monthly' && !isInt(d.md, 1, 31)) e.md = t.err.range(num(1), num(31));
  if (d.frequency === 'yearly' && !isInt(d.yd.d, 1, 31)) e.yd = t.err.range(num(1), num(31));
  if ((!finite || d.mode === 'start') && d.startN == null) e.start = t.err.date;
  if (!finite) return e;
  if (d.total === '') e.total = t.err.required;
  else if (!isInt(d.total, 1, 100000)) e.total = Number.isInteger(d.total) ? t.err.positive : t.err.integer;
  if (d.mode === 'remaining') {
    const top = Number.isInteger(d.total) ? d.total : 100000;
    if (d.remaining === '') e.remaining = t.err.required;
    else if (!isInt(d.remaining, 0, top)) e.remaining = t.err.range(num(0), num(top));
  }
  if (!isLoanLike(d.category)) return e;
  if (d.apr !== '' && !(d.apr >= 0 && d.apr < 1000)) e.apr = t.err.nonneg;
  if (d.settleDays !== '' && !isInt(d.settleDays, 0, 365)) e.settleDays = t.err.range(num(0), num(365));
  if (d.borrowed !== '' && !(d.borrowed > 0)) e.borrowed = t.err.positive;
  if (d.diffDate && d.borrowed === '') e.borrowed = t.err.required;
  if (d.diffDate && d.borrowedN == null) e.borrowedOn = t.err.required;
  return e;
}

function onChange(e) {
  const { name } = e.target;
  if (!['category', 'frequency', 'calendar', 'mode', 'endless', 'start', 'diffDate', 'borrowedOn'].includes(name)) return;
  const prevCal = draft.calendar;
  collect();
  const d = draft;
  if (name === 'category') {
    d.category = e.target.value;
    if (!d.id) [d.frequency, d.endless] = PRESET[d.category];
  } else if (name === 'calendar') {
    d.calendar = e.target.value;
    // The same real-world day, with pay days re-expressed in the new calendar.
    if (prevCal !== d.calendar) payDayFrom(d);
  } else if (name === 'start') {
    payDayFrom(d);
    if (d.diffDate && d.borrowedFollow) d.borrowedN = d.startN;
  } else if (name === 'diffDate') {
    // The payout date starts out as the first payment's date.
    if (d.diffDate && (d.borrowedFollow || d.borrowedN == null)) { d.borrowedN = d.startN ?? state.todayN; d.borrowedFollow = true; }
  } else if (name === 'borrowedOn') {
    d.borrowedFollow = false;
  } else if (name === 'frequency' || name === 'mode') {
    d[name] = e.target.value;
  }
  renderEditor();
}

function onSubmit(e) {
  e.preventDefault();
  collect();
  const errors = validateDraft();
  if (Object.keys(errors).length) { renderEditor(errors); return; }
  const d = draft;
  const { todayN } = state;
  const old = d.id ? findC(d.id) : null;
  const once = d.frequency === 'once';
  const endless = !once && d.endless;
  const finite = !once && !endless;
  const frequency = once ? 'monthly' : d.frequency;
  const loan = isLoanLike(d.category) && finite;
  const mode = finite ? d.mode : 'start';
  const payDay = once ? CALENDARS[d.calendar].toParts(d.startN).d : { daily: null, weekly: d.wd, monthly: d.md, yearly: d.yd }[frequency];
  const c = {
    id: d.id || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`),
    name: d.name.trim(),
    amount: d.amount,
    currency: d.currency,
    frequency,
    calendar: d.calendar,
    payDay,
    total: once ? 1 : endless ? ENDLESS_TOTAL[frequency] : d.total,
    category: d.category,
    ...(d.category === 'loan' && d.bank ? { bank: d.bank } : {}),
    ...(endless ? { endless: true } : {}),
    ...(once ? { once: true } : {}),
    apr: loan && d.apr ? d.apr : null,
    settleDays: loan ? d.settleDays || 0 : 0,
    borrowed: loan && d.borrowed !== '' ? d.borrowed : null,
    // The amount borrowed stands on its own; a payout date is kept only when it was asked for.
    borrowedOn: loan && d.borrowed !== '' && d.diffDate && d.borrowedN != null ? isoFromDay(d.borrowedN) : null,
    countFrom: mode,
    extra: loan ? old?.extra || [] : [],
    marks: old?.marks || {},
    records: old?.records || {},
    amounts: old?.amounts || {},
    // A new regular amount replaces the "from here on" changes made earlier.
    steps: old && old.amount === d.amount ? old.steps || {} : {},
    remind: d.remind,
    ...(d.note.trim() ? { note: d.note.trim() } : {}),
  };
  c.first = once ? isoFromDay(d.startN)
    : mode === 'start' ? firstFromStart(c, isoFromDay(d.startN)) : firstFromRemaining(c, d.remaining, todayN);
  // Instalments before `askFrom` that nobody answered count as paid. "Payments left" already counts
  // today's as made, so asking starts tomorrow. A schedule counted from its start date asks about
  // every one of its past instalments instead of assuming they were paid.
  if (old && !once) rekey(old, c); // answers stay on their dates when the first date moves
  const askDay = mode === 'remaining' ? todayN + 1 : finite ? Math.min(dayFromISO(c.first), todayN) : todayN;
  c.askFrom = old?.askFrom ? (finite && mode === 'start' && isoFromDay(askDay) < old.askFrom ? isoFromDay(askDay) : old.askFrom) : isoFromDay(askDay);
  // A one-off is something still to pay, even when its date has passed.
  if (once && c.first < c.askFrom) c.askFrom = c.first;
  // Known only once the first payment is: import rejects a payout after it, so the editor must too.
  if (c.borrowedOn && c.borrowedOn > c.first) {
    renderEditor({ borrowedOn: state.I.t.err.afterFirst });
    return;
  }
  const before = old ? unanswered(old, todayN).filter(x => x.day < todayN).length : 0;
  const i = state.doc.commitments.findIndex(x => x.id === c.id);
  if (i >= 0) state.doc.commitments[i] = c; else state.doc.commitments.push(c);
  actions.persist();
  actions.render(); // also refreshes the details page underneath, which Back returns to
  // Past instalments with no answer yet are asked about now, rather than assumed paid.
  if (unanswered(c, todayN).filter(x => x.day < todayN).length > before) backThen(() => openPast(c.id));
  else back();
}

/** The bank picker: type a few letters and pick; a plain tile per bank (its initial, or a logo file the user added). */
function openBankPicker() {
  collect();
  const { t, lang } = state.I;
  const sheet = openSheet(t.bankSheet);
  const tile = id => `<button type="button" class="bank-tile${draft.bank === id ? ' on' : ''}" data-id="${esc(id)}"><span class="bk"${id === OTHER_BANK ? '' : ` data-bank="${esc(id)}"`} aria-hidden="true">${esc(bankBadge(id, lang))}</span><span>${esc(bankShort(id, lang))}</span></button>`;
  sheet.innerHTML = `<h2 class="sheet-title">${esc(t.bankSheet)}</h2>
    <input type="search" class="bank-search" placeholder="${esc(t.bankSearch)}" autocomplete="off" enterkeyhint="search">
    <p class="hint bank-none" hidden>${esc(t.bankNoMatch)}</p>
    <div class="bank-grid"></div>
    <button type="button" class="linkish" data-id="">${esc(t.bankNone)}</button>`;
  const grid = sheet.querySelector('.bank-grid');
  const draw = q => {
    const ids = findBanks(q);
    grid.innerHTML = ids.concat(OTHER_BANK).map(tile).join('');
    sheet.querySelector('.bank-none').hidden = ids.length > 0;
  };
  draw('');
  sheet.querySelector('.bank-search').addEventListener('input', e => draw(e.target.value));
  sheet.addEventListener('click', e => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    const prev = draft.bank;
    draft.bank = b.dataset.id || null;
    // A name that was never typed, or is still the previous bank's, follows the choice.
    const auto = id => (id ? t.bankLoanName(bankLabel(id, lang)) : '');
    if (!draft.name.trim() || draft.name === auto(prev)) draft.name = auto(draft.bank);
    back();
    renderEditor();
  });
}

// --- extra repayment (#75) ------------------------------------------------------

let repay = null; // { on, amount, effect } as typed

function openRepay() {
  repay = { on: state.todayN, amount: '', effect: 'term' };
  renderRepay();
  push($('repayPage'), $('repayForm').elements.amount);
}

function renderRepay(errors = {}) {
  const { t, plain } = state.I;
  const c = findC(detailsId());
  const start = dayFromISO(c.borrowedOn || c.first);
  setTitle('repayPage', t.addRepay);
  $('repayForm').innerHTML = `
    <div class="split">
      ${field('amount', t.repayAmount, text('amount', typeof repay.amount === 'number' ? plain(repay.amount) : repay.amount))}
      ${field('on', t.repayDate, dateField('on', repay.on, c.calendar, { min: start, max: state.todayN }))}
    </div>
    ${field('effect', t.repayEffect, seg('effect', [['term', t.effectTerm], ['payment', t.effectPayment]], repay.effect), t.repayEffectHint)}
    <div class="actions save-bar">
      <button type="submit" class="primary">${t.save}</button>
      <button type="button" class="secondary" data-back>${t.cancel}</button>
    </div>`;
  showErrors($('repayForm'), errors);
}

function onRepaySubmit(e) {
  e.preventDefault();
  const { t } = state.I;
  const f = $('repayForm').elements;
  const c = findC(detailsId());
  const v = parseNumber(f.amount.value);
  repay = { amount: v === null || Number.isNaN(v) ? f.amount.value : v, on: f.on.value ? dayFromISO(f.on.value) : null, effect: f.effect.value };
  const errors = {};
  if (repay.amount === '') errors.amount = t.err.required;
  else if (!(repay.amount > 0)) errors.amount = t.err.positive;
  if (repay.on == null) errors.on = t.err.required;
  else if (repay.on > state.todayN) errors.on = t.err.future;
  else if (repay.on < dayFromISO(c.borrowedOn || c.first)) errors.on = t.err.beforeLoan;
  if (Object.keys(errors).length) { renderRepay(errors); return; }
  c.extra = [...(c.extra || []), { on: isoFromDay(repay.on), amount: repay.amount, effect: repay.effect }];
  actions.persist();
  actions.render();
  back();
}

export function initEditor() {
  const form = $('editForm');
  form.addEventListener('change', onChange);
  form.addEventListener('submit', onSubmit);
  form.addEventListener('input', e => { if (['amount', 'borrowed'].includes(e.target.name)) showWords(); });
  form.addEventListener('change', e => { if (e.target.name === 'currency') showWords(); });
  form.addEventListener('click', e => {
    if (e.target.closest('[data-bank]')) { openBankPicker(); return; }
    if (e.target.closest('[data-act=delete]') && confirm(state.I.t.confirmDelete(draft.name))) {
      state.doc.commitments = state.doc.commitments.filter(c => c.id !== draft.id);
      actions.persist();
      actions.render();
      back(fromDetails ? 2 : 1); // the details page of a deleted commitment has nothing to show
    }
  });
  $('repayForm').addEventListener('submit', onRepaySubmit);
  $('editBtn').onclick = () => openEditor(detailsId(), true);
  $('repayBtn').onclick = openRepay;
}
