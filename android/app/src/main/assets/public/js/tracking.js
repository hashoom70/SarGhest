// Which instalments have really been paid. schedule.js assumes every instalment up to today was
// made; from `askFrom` on, one counts only after the user says so (`marks[k]`: 'paid'|'unpaid').
// Pure functions, on top of schedule.js so its maths stays untouched.

import { paymentDay, payments, ledger, status } from './schedule.js';
import { dayFromISO } from './calendars.js';

const asks = (c, day) => c.askFrom != null && day >= dayFromISO(c.askFrom);

/** Instalments due by `todayN` and not paid, oldest first. */
export function openItems(c, todayN) {
  if (c.askFrom == null) return [];
  return payments(c, todayN)
    .filter(e => e.k != null && asks(c, e.day) && c.marks?.[e.k] !== 'paid')
    .reverse();
}

/** Total of every instalment and extra repayment over the life of the loan. */
export function repayTotal(c) {
  if (!c.extra?.length) return c.amount * c.total;
  return ledger(c).events.reduce((a, e) => a + e.amount, 0);
}

/** status() corrected for unpaid instalments. */
export function tracked(c, todayN) {
  const s = status(c, todayN);
  const open = openItems(c, todayN);
  const openK = new Set(open.map(e => e.k));
  const overdue = open.reduce((a, e) => a + e.amount, 0);
  const last = payments(c, todayN).find(e => e.k != null && !openK.has(e.k));
  return {
    ...s,
    paid: s.paid - open.length,
    remaining: s.remaining + open.length,
    owed: s.owed + overdue,
    principal: s.principal + overdue,
    done: s.done && !open.length,
    lastPaid: last ? last.day : null,
    scheduledPaid: s.paid,
    open,
    openK,
    overdue,
    firstDay: paymentDay(c, 0),
    repayTotal: repayTotal(c),
  };
}

/**
 * What the phone should remind about: instalments already due (except those answered
 * "not paid") and the next `ahead` ones.
 */
export function reminderItems(c, todayN, ahead = 24) {
  if (c.askFrom == null) return [];
  const due = openItems(c, todayN).filter(e => c.marks?.[e.k] !== 'unpaid');
  const wanted = e => e.day > todayN && asks(c, e.day) && !c.marks?.[e.k];
  const future = [];
  if (c.extra?.length) {
    future.push(...ledger(c).events.filter(e => e.k != null && wanted(e)).slice(0, ahead));
  } else {
    for (let k = status(c, todayN).paid; k < c.total && future.length < ahead; k++) {
      const e = { k, day: paymentDay(c, k), amount: c.amount };
      if (wanted(e)) future.push(e);
    }
  }
  return [...due, ...future];
}

/** Record an answer; `value` null forgets it, so the instalment is asked about again. */
export function setMark(c, k, value) {
  const marks = { ...c.marks };
  if (value) marks[k] = value;
  else delete marks[k];
  c.marks = marks;
}
