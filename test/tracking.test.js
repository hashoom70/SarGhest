import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayFromISO as D, isoFromDay as iso, CALENDARS } from '../www/js/calendars.js';
import { status } from '../www/js/schedule.js';
import { tracked, openItems, reminderItems, pay, unpay, markUnpaid, setAmount } from '../www/js/tracking.js';
import { allRows, homeSections, monthly, byCategory, total, toCSV, monthOf, monthSpan } from '../www/js/report.js';
import { parseImport } from '../www/js/store.js';

const loan = (more = {}) => ({
  id: 'a', name: 'x', amount: 100, frequency: 'monthly', calendar: 'gregorian', payDay: 10,
  total: 12, apr: null, first: '2026-01-10', askFrom: '2026-03-01', ...more,
});
const T = D('2026-04-15');

test('instalments before askFrom count as paid, later ones wait for an answer', () => {
  const s = tracked(loan(), T);
  assert.equal(status(loan(), T).paid, 4);
  assert.deepEqual(s.open.map(e => e.k), [2, 3]);
  assert.equal(s.paid, 2);
  assert.equal(s.remaining, 10);
  assert.equal(s.owed, 1000);
  assert.equal(s.paidTotal, 200);
  assert.equal(s.repayTotal, 1200);
  assert.equal(iso(s.lastPaid), '2026-02-10');
  assert.equal(iso(s.firstDay), '2026-01-10');
});

test('actual amount and date are kept apart from the due amount', () => {
  const c = loan();
  pay(c, 2, 130, '2026-03-20');
  const s = tracked(c, T);
  assert.equal(s.all[2].amount, 100);
  assert.equal(s.all[2].paidAmount, 130);
  assert.equal(iso(s.all[2].paidOn), '2026-03-20');
  assert.equal(s.paidTotal, 330);
  assert.equal(s.repayTotal, 1230);
});

test('one instalment, or all from one on, can have another amount', () => {
  const c = loan();
  setAmount(c, 11, 500);
  assert.equal(tracked(c, T).repayTotal, 1600);
  setAmount(c, 6, 150, true);
  const s = tracked(c, T);
  assert.deepEqual(s.all.map(e => e.amount), [100, 100, 100, 100, 100, 100, 150, 150, 150, 150, 150, 150]);
  setAmount(c, 8, 175);
  assert.equal(tracked(c, T).all[8].amount, 175);
  assert.equal(tracked(c, T).all[9].amount, 150);
});

test('unpay, not paid and paying early', () => {
  const c = loan();
  unpay(c, 0, D('2026-01-10'), T);          // was only assumed paid
  assert.deepEqual(openItems(c, T).map(e => e.k), [0, 2, 3]);
  pay(c, 7, 100, '2026-04-15');             // early
  assert.equal(tracked(c, T).paid, 2);      // k 1 (assumed) and k 7
  unpay(c, 7, D('2026-08-10'), T);
  assert.equal(c.marks[7], undefined);
  markUnpaid(c, 3);
  assert.deepEqual(reminderItems(c, T).filter(e => e.quiet).map(e => e.k), [0, 3]);
});

test('reminders skip paid ones and limit the look-ahead', () => {
  const c = loan({ askFrom: '2026-04-10' });
  assert.equal(reminderItems(c, D('2026-04-10'), 2).length, 3);
  pay(c, 4, 100, '2026-04-10');
  assert.deepEqual(reminderItems(c, D('2026-04-10'), 2).map(e => e.k), [3, 5, 6]);
});

test('home sections: past unpaid apart from this Jalali month', () => {
  const c = loan({ calendar: 'jalali', payDay: 5, first: iso(CALENDARS.jalali.fromParts(1405, 6, 5)), askFrom: '2026-08-01' });
  const today = CALENDARS.jalali.fromParts(1405, 9, 30);
  const s = homeSections(allRows([c], today), today, 'jalali');
  assert.equal(s.overdue.length, 3);
  assert.equal(s.unpaid.length, 1);
  assert.equal(s.paid.length, 0);
  assert.equal(total(s.overdue), 300);
});

test('monthly and category totals', () => {
  const rows = allRows([loan(), loan({ id: 'b', category: 'bill' })], T);
  const m = monthly(rows, T, 'gregorian', 3, 1);
  assert.deepEqual(m.map(x => x.paid), [200, 200, 0, 0, 0]);
  assert.deepEqual(m.map(x => x.unpaid), [0, 0, 200, 200, 200]);
  assert.deepEqual(byCategory(rows, T, 'gregorian', 3, 1), [['loan', 500], ['bill', 500]]);
  assert.deepEqual(monthOf(T, 'gregorian', 9), { y: 2027, m: 1 });
  assert.deepEqual(monthSpan('gregorian', { y: 2026, m: 2 }).map(iso), ['2026-02-01', '2026-02-28']);
});

test('CSV escapes quotes and formulas', () => {
  assert.equal(toCSV(['a'], [['=1+1'], ['x,"y"']]), '\uFEFFa\r\n\'=1+1\r\n"x,""y"""');
});

test('new fields survive backup validation, bad ones are refused', () => {
  const c = loan({ currency: null, category: 'bill', endless: true, marks: { 2: 'paid' }, records: { 2: { amount: 5, on: '2026-03-01' } }, amounts: { 3: 7 }, steps: { 4: 9 } });
  const doc = extra => JSON.stringify({ app: 'ghest', version: 1, prefs: { lang: 'fa', displayCalendar: 'jalali', currency: 'IRT', theme: 'black', accent: '#aa3366', remindDays: 3, remindHour: 20, remindMinute: 30, v2: true }, commitments: [{ ...c, ...extra }] });
  const got = parseImport(doc({}));
  assert.equal(got.commitments[0].category, 'bill');
  assert.equal(got.commitments[0].endless, true);
  assert.deepEqual(got.commitments[0].records, { 2: { amount: 5, on: '2026-03-01' } });
  assert.deepEqual(got.commitments[0].steps, { 4: 9 });
  assert.equal(got.prefs.accent, '#aa3366');
  assert.equal(got.prefs.remindDays, 3);
  assert.equal(got.prefs.theme, 'black');
  assert.throws(() => parseImport(doc({ amounts: { 1: -1 } })));
  assert.throws(() => parseImport(doc({ records: { 1: { amount: 1, on: 'x' } } })));
  assert.throws(() => parseImport(doc({ category: 'zzz' })));
});

test('rekey: answers stay on their dates when the first date moves', async () => {
  const { rekey, instalments } = await import('../www/js/tracking.js');
  const { dayFromISO } = await import('../www/js/calendars.js');
  const base = { amount: 100, frequency: 'monthly', calendar: 'gregorian', payDay: 15, total: 6, apr: null, settleDays: 0, extra: [], category: 'loan' };
  const old = { ...base, first: '2026-03-15', marks: { 0: 'paid', 1: 'paid', 2: 'unpaid' }, records: { 1: { amount: 90, on: '2026-04-16' } }, amounts: { 3: 120 }, steps: {} };
  // The first date moves a month earlier: every answer moves one place on.
  const earlier = { ...base, first: '2026-02-15', marks: { ...old.marks }, records: { ...old.records }, amounts: { ...old.amounts }, steps: {} };
  rekey(old, earlier);
  assert.deepEqual(earlier.marks, { 1: 'paid', 2: 'paid', 3: 'unpaid' });
  assert.deepEqual(Object.keys(earlier.records), ['2']);
  assert.deepEqual(earlier.amounts, { 4: 120 });
  // The instalment of 15 April is still the one marked paid with 90.
  const at = k => instalments({ ...earlier, askFrom: '2026-02-15' }, dayFromISO('2026-12-01')).find(e => e.k === k);
  assert.equal(at(2).paidAmount, 90);
  // A month later: the answer for the dropped instalment goes, the rest move back.
  const later = { ...base, first: '2026-04-15', marks: { ...old.marks }, records: { ...old.records }, amounts: {}, steps: {} };
  rekey(old, later);
  assert.deepEqual(later.marks, { 0: 'paid', 1: 'unpaid' });
  assert.deepEqual(Object.keys(later.records), ['0']);
  // Same date, or a date that is not on the new grid: nothing moves.
  const same = { ...base, first: old.first, marks: { ...old.marks }, records: {}, amounts: {}, steps: {} };
  rekey(old, same);
  assert.deepEqual(same.marks, old.marks);
  const off = { ...base, payDay: 3, first: '2026-02-03', marks: { ...old.marks }, records: {}, amounts: {}, steps: {} };
  rekey(old, off);
  assert.deepEqual(off.marks, old.marks);
});
