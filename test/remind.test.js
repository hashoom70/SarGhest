import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayFromISO as D } from '../www/js/calendars.js';
import { cleanDays, defaultsOf, remindOf } from '../www/js/remind.js';
import { pay, unpay } from '../www/js/tracking.js';
import { allRows, paymentLog, recordedLog, monthSummary } from '../www/js/report.js';
import { parseImport } from '../www/js/store.js';

const loan = (more = {}) => ({
  id: 'a', name: 'x', amount: 100, frequency: 'monthly', calendar: 'gregorian', payDay: 10,
  total: 6, apr: null, first: '2026-01-10', askFrom: '2026-03-01', ...more,
});
const doc = (c, prefs = {}) => ({
  app: 'ghest', version: 1, prefs: { lang: 'fa', displayCalendar: 'jalali', currency: 'IRT', theme: 'system', ...prefs },
  commitments: [{ ...loan(), calendar: 'gregorian', ...c }],
});

test('reminder days: each once, earliest first, only 0..30', () => {
  assert.deepEqual(cleanDays([1, 7, 3, 0, 3, -1, 40, 2.5]), [7, 3, 1, 0]);
  assert.deepEqual(cleanDays(null), []);
});

test('the app-wide default accepts the old single number and the new list', () => {
  assert.deepEqual(defaultsOf({}), { days: [0], hour: 9, minute: 0 });
  assert.deepEqual(defaultsOf({ remindDays: 3, remindHour: 8, remindMinute: 30 }), { days: [3], hour: 8, minute: 30 });
  assert.deepEqual(defaultsOf({ remindDays: [1, 7, 0] }), { days: [7, 1, 0], hour: 9, minute: 0 });
  assert.deepEqual(defaultsOf({ remindDays: [] }).days, []);
});

test('a commitment uses its own reminders, else the app-wide ones', () => {
  const prefs = { remindDays: [1], remindHour: 20, remindMinute: 15 };
  assert.deepEqual(remindOf(loan(), prefs), { days: [1], hour: 20, minute: 15 });
  assert.deepEqual(remindOf(loan({ remind: { days: [0, 3, 7, 1], hour: 7, minute: 5 } }), prefs), { days: [7, 3, 1, 0], hour: 7, minute: 5 });
  assert.deepEqual(remindOf(loan({ remind: { days: [] } }), prefs).days, []);
});

test('backups keep reminders, note, picture and the day a payment was recorded', () => {
  const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const out = parseImport(JSON.stringify(doc({
    remind: { days: [0, 1, 3, 7], hour: 7, minute: 30 }, note: '  شمارهٔ قرارداد ۱۲  ', image: img,
    marks: { 2: 'paid' }, records: { 2: { amount: 100, on: '2026-03-12', at: '2026-03-14' } },
  }, { remindDays: [3, 0] })));
  const c = out.commitments[0];
  assert.deepEqual(c.remind, { days: [7, 3, 1, 0], hour: 7, minute: 30 });
  assert.equal(c.note, 'شمارهٔ قرارداد ۱۲');
  assert.equal(c.image, img);
  assert.deepEqual(c.records[2], { amount: 100, on: '2026-03-12', at: '2026-03-14' });
  assert.deepEqual(out.prefs.remindDays, [3, 0]);
  // an old backup: one number, no reminders of its own
  assert.equal(parseImport(JSON.stringify(doc({}, { remindDays: 2 }))).prefs.remindDays, 2);
});

test('malformed reminders, notes and pictures are refused', () => {
  for (const bad of [
    { remind: { days: [1, 99] } }, { remind: { days: 'x' } }, { remind: { days: [1], hour: 24 } },
    { note: 5 }, { note: 'x'.repeat(1001) }, { image: 'data:text/html;base64,AAAA' }, { image: 'http://x/y.jpg' },
    { records: { 2: { amount: 1, on: '2026-03-12', at: 'soon' } } },
  ]) assert.throws(() => parseImport(JSON.stringify(doc(bad))), /invalid backup/, JSON.stringify(bad).slice(0, 40));
});

test('pay() remembers when it was first recorded, and a later change keeps that day', () => {
  const c = loan();
  pay(c, 2, 100, '2026-03-12', '2026-03-14');
  assert.equal(c.records[2].at, '2026-03-14');
  pay(c, 2, 120, '2026-03-12', '2026-04-01');
  assert.deepEqual(c.records[2], { amount: 120, on: '2026-03-12', at: '2026-03-14' });
});

test('the payment log lists paid instalments newest first, with the recorded ones marked', () => {
  const T = D('2026-04-15');
  const c = loan({ extra: [] });
  pay(c, 2, 130, '2026-03-20', '2026-03-21');
  const log = paymentLog(c, T);
  assert.deepEqual(log.map(p => p.k), [2, 1, 0]); // 2 was paid 20 March, 0 and 1 count as paid by themselves
  assert.deepEqual(log.map(p => p.recorded), [true, false, false]);
  assert.equal(log[0].amount, 130);
  assert.equal(recordedLog([c], T).length, 1);
  unpay(c, 2, D('2026-03-10'), T);
  assert.equal(recordedLog([c], T).length, 0);
});

test('month summary: paid and unpaid totals with counts, this month and next', () => {
  const T = D('2026-04-15');
  const c = loan();
  pay(c, 3, 100, '2026-04-10', '2026-04-10');
  const rows = allRows([c], T);
  const now = monthSummary(rows, T, 'gregorian', 0);
  assert.deepEqual([now.y, now.m, now.paid, now.nPaid, now.unpaid, now.nUnpaid, now.sum], [2026, 4, 100, 1, 0, 0, 100]);
  const next = monthSummary(rows, T, 'gregorian', 1);
  assert.deepEqual([next.m, next.paid, next.unpaid, next.nUnpaid], [5, 0, 100, 1]);
});
