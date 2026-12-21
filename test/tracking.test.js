import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayFromISO as D, isoFromDay as iso } from '../www/js/calendars.js';
import { status } from '../www/js/schedule.js';
import { openItems, tracked, reminderItems, setMark, repayTotal } from '../www/js/tracking.js';
import { parseImport } from '../www/js/store.js';

const loan = (more = {}) => ({
  id: 'a', name: 'x', amount: 100, frequency: 'monthly', calendar: 'gregorian', payDay: 10,
  total: 12, apr: null, first: '2026-01-10', askFrom: '2026-03-01', ...more,
});

test('instalments before askFrom count as paid, later ones wait for an answer', () => {
  const s = tracked(loan(), D('2026-04-15'));
  assert.equal(status(loan(), D('2026-04-15')).paid, 4);
  assert.deepEqual(s.open.map(e => e.k), [2, 3]);
  assert.equal(s.paid, 2);
  assert.equal(s.remaining, 10);
  assert.equal(s.owed, 1000);
  assert.equal(iso(s.lastPaid), '2026-02-10');
  assert.equal(iso(s.firstDay), '2026-01-10');
  assert.equal(iso(s.end), '2026-12-10');
  assert.equal(s.repayTotal, 1200);
});

test('a commitment without askFrom behaves as before', () => {
  const c = loan({ askFrom: undefined });
  assert.equal(tracked(c, D('2026-04-15')).paid, 4);
  assert.deepEqual(reminderItems(c, D('2026-04-15')), []);
});

test('paid, not paid and undo', () => {
  const c = loan(), today = D('2026-04-15');
  setMark(c, 2, 'paid');
  assert.deepEqual(openItems(c, today).map(e => e.k), [3]);
  setMark(c, 3, 'unpaid');
  assert.deepEqual(openItems(c, today).map(e => e.k), [3]); // still owed
  assert.equal(reminderItems(c, today)[0].k, 4);             // but not nagged about
  setMark(c, 3, null);
  assert.equal(reminderItems(c, today)[0].k, 3);
});

test('a finished schedule is not done while something is unpaid', () => {
  const c = loan({ total: 3 });
  assert.equal(tracked(c, D('2027-01-01')).done, false);
  setMark(c, 2, 'paid');
  assert.equal(tracked(c, D('2027-01-01')).done, true);
});

test('due today is asked about today, and the look-ahead is limited', () => {
  const c = loan({ askFrom: '2026-04-10' });
  assert.equal(openItems(c, D('2026-04-10')).length, 1);
  assert.equal(reminderItems(c, D('2026-04-10'), 2).length, 3);
});

test('extra repayments: total includes them', () => {
  const c = loan({ extra: [{ on: '2026-02-01', amount: 300, effect: 'term' }] });
  assert.equal(repayTotal(c), 1200);
});

test('answers survive backup validation', () => {
  const c = loan({ currency: null, marks: { 2: 'paid' } });
  const doc = { app: 'ghest', version: 1, prefs: { lang: 'fa', displayCalendar: 'jalali', currency: 'IRT' }, commitments: [c] };
  const got = parseImport(JSON.stringify(doc)).commitments[0];
  assert.equal(got.askFrom, '2026-03-01');
  assert.deepEqual(got.marks, { 2: 'paid' });
});
