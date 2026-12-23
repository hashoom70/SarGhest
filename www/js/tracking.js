// What has really been paid, instalment by instalment, on top of schedule.js (whose maths stays
// untouched). Pure functions.
//
// Per commitment, keyed by instalment index k:
//   marks[k]   'paid' | 'unpaid'        the user's own answer
//   records[k] {amount, on, at}         what was actually paid, on which ISO date, and the day it was recorded
//   amounts[k] number                   this one instalment is due for a different amount
//   steps[k]   number                   from this instalment on, the amount is different
// Without an answer, an instalment dated before `askFrom` counts as paid; from `askFrom` on it
// stays open until the user says it was paid.

import { paymentDay, status, ledger, PER_YEAR } from './schedule.js';
import { dayFromISO } from './calendars.js';

export const CATEGORIES = ['loan', 'debt', 'bill', 'insurance', 'cheque', 'subscription', 'other'];
export const categoryOf = c => c.category || 'loan';
/** Bank loans and other debts share what loans have: interest, early payoff, extra repayments. */
export const isLoanLike = category => category === 'loan' || category === 'debt';

/** Day and scheduled amount of every instalment. */
function scheduleOf(c) {
  if (c.extra?.length) {
    const events = ledger(c).events.filter(e => e.k != null);
    return events.map(e => ({ k: e.k, day: e.day, base: e.amount }));
  }
  return Array.from({ length: c.total }, (_, k) => ({ k, day: paymentDay(c, k), base: c.amount }));
}

/** Instalments with their due amount and state on `todayN`: 'paid', 'open' or 'future'. */
export function instalments(c, todayN) {
  const from = c.askFrom == null ? Infinity : dayFromISO(c.askFrom);
  const steps = Object.keys(c.steps || {}).map(Number).sort((a, b) => a - b);
  let si = 0, step = null;
  return scheduleOf(c).map(({ k, day, base }) => {
    while (si < steps.length && steps[si] <= k) step = c.steps[steps[si++]];
    const amount = c.amounts?.[k] ?? step ?? base;
    const mark = c.marks?.[k];
    const paid = mark ? mark === 'paid' : day <= todayN && day < from;
    const rec = paid ? c.records?.[k] : null;
    return {
      k, day, base, amount,
      state: paid ? 'paid' : day <= todayN ? 'open' : 'future',
      paidAmount: paid ? rec?.amount ?? amount : 0,
      paidOn: paid ? (rec?.on ? dayFromISO(rec.on) : day) : null,
    };
  });
}

const sum = (list, key) => list.reduce((a, e) => a + e[key], 0);

/** status() corrected for what was really paid. */
export function tracked(c, todayN) {
  const s = status(c, todayN);
  const all = instalments(c, todayN);
  const paidList = all.filter(e => e.state === 'paid');
  const open = all.filter(e => e.state === 'open');
  const future = all.filter(e => e.state === 'future');
  const overdue = sum(open, 'amount');
  const owed = overdue + sum(future, 'amount');
  const extraPaid = (c.extra || []).filter(e => dayFromISO(e.on) <= todayN).reduce((a, e) => a + e.amount, 0);
  const extraAll = (c.extra || []).reduce((a, e) => a + e.amount, 0);
  const paidTotal = sum(paidList, 'paidAmount') + extraPaid;
  const early = paidList.filter(e => e.day > todayN);
  const principal = c.apr ? Math.min(owed, Math.max(0, s.principal + sum(open, 'base') - sum(early, 'base'))) : owed;
  return {
    ...s,
    all,
    open,
    openK: new Set(open.map(e => e.k)),
    overdue,
    paid: paidList.length,
    remaining: open.length + future.length,
    scheduledPaid: s.paid,
    owed,
    principal,
    interest: owed - principal,
    done: !open.length && !future.length,
    amount: future[0]?.amount ?? open[0]?.amount ?? s.amount,
    next: future[0]?.day ?? null,
    lastPaid: paidList.length ? Math.max(...paidList.map(e => e.paidOn)) : null,
    monthly: future.length ? (future[0].amount * PER_YEAR[c.frequency]) / 12 : 0,
    firstDay: all.length ? all[0].day : paymentDay(c, 0),
    paidTotal,
    // Everything this loan costs: what was paid plus what is still due.
    repayTotal: sum(paidList, 'paidAmount') + owed + extraAll,
  };
}

export function openItems(c, todayN) {
  return instalments(c, todayN).filter(e => e.state === 'open');
}

/** Past instalments nobody has answered yet: due before today, neither paid nor marked not paid. */
export function unanswered(c, todayN) {
  return instalments(c, todayN).filter(e => e.state === 'open' && !c.marks?.[e.k]);
}

/**
 * Answers are filed by instalment number, so when the first date moves they must move with it: each
 * stays on its own date. `from` is the commitment as it was; `to` is the new one, with `first` and
 * `total` set, and still holds `from`'s answers. An answer whose date is no longer on the schedule goes.
 */
export function rekey(from, to) {
  if (from.first === to.first) return;
  const oldFirst = dayFromISO(from.first);
  let s = null;
  for (let k = -600; k <= 600 && s === null; k++) if (paymentDay(to, k) === oldFirst) s = k;
  if (!s) return; // not on the new schedule's dates (or unchanged): leave them be
  const move = obj => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [+k + s, v]).filter(([k]) => k >= 0 && k < to.total));
  for (const f of ['marks', 'records', 'amounts', 'steps']) if (to[f] && Object.keys(to[f]).length) to[f] = move(to[f]);
}

/** Answer a due instalment as paid on its due date, with no payment record of its own. */
export function answerPaid(c, k) {
  c.marks = { ...c.marks, [k]: 'paid' };
}

/**
 * What the phone should know about: everything overdue and the next `ahead` instalments.
 * `quiet` ones (answered "not paid") show in the widget but raise no notification.
 */
export function reminderItems(c, todayN, ahead = 24) {
  if (c.askFrom == null) return [];
  const all = instalments(c, todayN).filter(e => e.state !== 'paid');
  const open = all.filter(e => e.state === 'open');
  const future = all.filter(e => e.state === 'future').slice(0, ahead);
  return [...open, ...future].map(e => ({ ...e, quiet: c.marks?.[e.k] === 'unpaid' }));
}

const without = (obj, k) => {
  const next = { ...obj };
  delete next[k];
  return next;
};

/** It was paid: how much, on which ISO date, and (`at`) the ISO day it is being recorded. */
export function pay(c, k, amount, on, at) {
  c.marks = { ...c.marks, [k]: 'paid' };
  const when = c.records?.[k]?.at ?? at; // changing a record later keeps the day it was first made
  c.records = { ...c.records, [k]: { amount, on, ...(when ? { at: when } : {}) } };
}

/** It was not paid after all, or the notification's "not paid". */
export function unpay(c, k, day, todayN) {
  c.records = without(c.records, k);
  // Only where silence would mean "paid" (or a due one to stop asking about) is a mark needed.
  const auto = day <= todayN && (c.askFrom == null || day < dayFromISO(c.askFrom));
  c.marks = auto ? { ...c.marks, [k]: 'unpaid' } : without(c.marks, k);
}

export function markUnpaid(c, k) {
  c.records = without(c.records, k);
  c.marks = { ...c.marks, [k]: 'unpaid' };
}

/** Change what instalment k is due for; `onwards` changes every later one too. */
export function setAmount(c, k, amount, onwards = false) {
  if (!onwards) {
    c.amounts = { ...c.amounts, [k]: amount };
    return;
  }
  const keep = obj => Object.fromEntries(Object.entries(obj || {}).filter(([j]) => +j < k));
  c.amounts = keep(c.amounts);
  c.steps = { ...keep(c.steps), [k]: amount };
}
