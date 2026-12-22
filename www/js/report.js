// Numbers behind the home page, the report page and the CSV/PDF files. Pure functions.

import { CALENDARS, dayFromISO } from './calendars.js';
import { instalments, categoryOf } from './tracking.js';

/** {y, m} of the calendar month `offset` months after the one holding day `n`. */
export function monthOf(n, cal, offset = 0) {
  const p = CALENDARS[cal].toParts(n);
  const i = p.y * 12 + p.m - 1 + offset;
  return { y: Math.floor(i / 12), m: (i % 12) + 1 };
}

/** First and last day number of a calendar month. */
export function monthSpan(cal, { y, m }) {
  const C = CALENDARS[cal];
  const first = C.fromParts(y, m, 1);
  return [first, first + C.monthLength(y, m) - 1];
}

/** Every instalment of every commitment, tagged with the commitment, oldest first. */
export function allRows(commitments, todayN) {
  return commitments
    .flatMap(c => instalments(c, todayN).map(e => ({ ...e, c, category: categoryOf(c) })))
    .sort((a, b) => a.day - b.day);
}

/** Past unpaid (before this month) and this month's instalments, unpaid and paid. */
export function homeSections(rows, todayN, cal) {
  const [first, last] = monthSpan(cal, monthOf(todayN, cal));
  const month = rows.filter(r => r.day >= first && r.day <= last);
  return {
    overdue: rows.filter(r => r.state === 'open' && r.day < first),
    unpaid: month.filter(r => r.state !== 'paid'),
    paid: month.filter(r => r.state === 'paid'),
  };
}

export const valueOf = r => (r.state === 'paid' ? r.paidAmount : r.amount);
export const total = rows => rows.reduce((a, r) => a + valueOf(r), 0);

/** Paid and unpaid per due month, `before` months back to `after` months ahead. */
export function monthly(rows, todayN, cal, before = 6, after = 5) {
  return Array.from({ length: before + after + 1 }, (_, i) => {
    const month = monthOf(todayN, cal, i - before);
    const [first, last] = monthSpan(cal, month);
    const mine = rows.filter(r => r.day >= first && r.day <= last);
    return {
      ...month,
      first,
      paid: total(mine.filter(r => r.state === 'paid')),
      unpaid: total(mine.filter(r => r.state !== 'paid')),
    };
  });
}

/** Totals per category over the same window, biggest first. */
export function byCategory(rows, todayN, cal, before = 6, after = 5) {
  const [first] = monthSpan(cal, monthOf(todayN, cal, -before));
  const [, last] = monthSpan(cal, monthOf(todayN, cal, after));
  const sums = new Map();
  for (const r of rows) {
    if (r.day >= first && r.day <= last) sums.set(r.category, (sums.get(r.category) || 0) + valueOf(r));
  }
  return [...sums].sort((a, b) => b[1] - a[1]);
}

/** Rows worth listing in a file: everything, but endless ones only a year ahead. */
export function exportRows(rows, todayN) {
  return rows.filter(r => !r.c.endless || r.day <= todayN + 366);
}

/** `header` and `lines` as CSV text that Excel opens with Persian intact. */
export function toCSV(header, lines) {
  const cell = v => {
    let s = String(v ?? '');
    // A leading = + - @ makes a spreadsheet run the text as a formula.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [header, ...lines].map(l => l.map(cell).join(',')).join('\r\n');
}

/**
 * Payments of one commitment, newest first: instalments that count as paid (`recorded` when the user
 * made the record, otherwise they were counted automatically) and extra repayments.
 */
export function paymentLog(c, todayN) {
  const paid = instalments(c, todayN).filter(e => e.state === 'paid').map(e => {
    const rec = c.records?.[e.k];
    return {
      kind: 'inst', c, k: e.k, on: e.paidOn, amount: e.paidAmount, due: e.amount, dueDay: e.day,
      at: rec?.at ? dayFromISO(rec.at) : null, recorded: !!rec,
    };
  });
  const extra = (c.extra || []).map((x, i) => ({ kind: 'extra', c, i, on: dayFromISO(x.on), amount: x.amount, at: null, recorded: true }));
  return [...paid, ...extra].sort((a, b) => b.on - a.on || (b.k ?? 0) - (a.k ?? 0));
}

/** The payments the user recorded, across several commitments, newest first. */
export function recordedLog(commitments, todayN) {
  return commitments
    .flatMap(c => paymentLog(c, todayN).filter(p => p.recorded))
    .sort((a, b) => b.on - a.on);
}

/** One calendar month, `offset` months from today's: totals and counts of what is paid and not yet. */
export function monthSummary(rows, todayN, cal, offset = 0) {
  const month = monthOf(todayN, cal, offset);
  const [first, last] = monthSpan(cal, month);
  const mine = rows.filter(r => r.day >= first && r.day <= last);
  const paid = mine.filter(r => r.state === 'paid');
  const unpaid = mine.filter(r => r.state !== 'paid');
  return { ...month, paid: total(paid), unpaid: total(unpaid), nPaid: paid.length, nUnpaid: unpaid.length, sum: total(mine) };
}
