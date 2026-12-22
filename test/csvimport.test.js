import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayFromISO as D, CALENDARS } from '../www/js/calendars.js';
import { parseCSV, parseDate, parseAmount, importCSV } from '../www/js/csvimport.js';
import { allRows, toCSV } from '../www/js/report.js';
import { instalments, pay } from '../www/js/tracking.js';

let n = 0;
const opts = { makeId: () => `id${++n}`, todayISO: '2026-12-22', prefs: { lang: 'fa', displayCalendar: 'jalali', currency: 'IRT' } };

test('CSV: separators, quotes, BOM and formula guards', () => {
  assert.deepEqual(parseCSV('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
  assert.deepEqual(parseCSV('a;b;c\n1;2;3'), [['a', 'b', 'c'], ['1', '2', '3']]);
  assert.deepEqual(parseCSV('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCSV("a,b\n'=1+1,'-5")[1], ['=1+1', '-5']);
});

test('dates and amounts in Persian or Latin digits, either calendar', () => {
  assert.equal(parseDate('۱۴۰۵/۱۰/۱۵').iso, '2027-01-05');
  assert.equal(parseDate('1405-10-15').cal, 'jalali');
  assert.deepEqual([parseDate('2026-01-05 00:00:00').iso, parseDate('2026.1.5').cal], ['2026-01-05', 'gregorian']);
  for (const bad of ['', 'abc', '1405/13/01', '1405/07/31', '2026-02-30', '15/10/1405', '0001-01-01']) assert.equal(parseDate(bad), null, bad);
  assert.equal(parseAmount('۲٬۵۰۰٬۰۰۰ تومان'), 2500000);
  assert.equal(parseAmount('2,500,000'), 2500000);
  assert.equal(parseAmount('12.5'), 12.5);
  for (const bad of ['', '0', 'x', '-3']) assert.equal(parseAmount(bad), null, bad);
});

test('monthly rows become one commitment with paid marks, records and a changed amount', () => {
  const csv = [
    'نام,دسته,تاریخ سررسید,مبلغ سررسید,وضعیت,تاریخ پرداخت,مبلغ پرداخت‌شده,ارز',
    'وام ماشین,وام و قسط,1405/07/15,2500000,پرداخت‌شده,1405/07/14,2500000,تومان',
    'وام ماشین,وام و قسط,1405/08/15,2500000,پرداخت‌شده,1405/08/20,2600000,تومان',
    'وام ماشین,وام و قسط,1405/09/15,2800000,معوق,,,تومان',
    'وام ماشین,وام و قسط,1405/10/15,2500000,آینده,,,تومان',
  ].join('\n');
  const r = importCSV(csv, opts);
  assert.equal(r.commitments.length, 1);
  assert.deepEqual(r.skipped, []);
  const c = r.commitments[0];
  assert.deepEqual([c.name, c.category, c.frequency, c.calendar, c.payDay, c.total, c.amount, c.currency], ['وام ماشین', 'loan', 'monthly', 'jalali', 15, 4, 2500000, 'IRT']);
  assert.equal(c.first, '2026-10-07'); // 15 Mehr 1405
  assert.deepEqual(c.amounts, { 2: 2800000 });
  assert.deepEqual(c.marks, { 0: 'paid', 1: 'paid' });
  assert.equal(c.records[1].amount, 2600000);
  assert.equal(c.records[1].on, '2026-11-11'); // 20 Aban 1405
  const T = D('2026-12-22');
  const states = instalments(c, T).map(e => e.state);
  assert.deepEqual(states, ['paid', 'paid', 'open', 'future']);
});

test('one row is a one-off, the category is read from words', () => {
  const r = importCSV('Name,Category,Due date,Amount\nRent cheque,Cheque,2027-01-20,8000000\nCar insurance,insurance,2027-03-01,12000000', opts);
  assert.deepEqual(r.commitments.map(c => [c.name, c.category, !!c.once, c.total]), [['Rent cheque', 'cheque', true, 1], ['Car insurance', 'insurance', true, 1]]);
  assert.equal(r.commitments[0].calendar, 'gregorian');
});

test('rows that follow no schedule become separate one-offs; bad rows are named and skipped', () => {
  const r = importCSV('name,due date,amount\nloan,1405/10/01,100\nloan,1405/10/09,100\nloan,1405/12/29,100\n,1405/10/01,5\nx,nope,5\ny,1405/10/01,0', opts);
  assert.equal(r.commitments.length, 3);
  assert.equal(r.split, 1);
  assert.ok(r.commitments.every(c => c.once && c.total === 1));
  assert.deepEqual(r.skipped.map(s => [s.line, s.why]), [[5, 'name'], [6, 'date'], [7, 'amount']]);
});

test('weekly, yearly and daily schedules are recognised', () => {
  const f = (rows) => importCSV(`name,date,amount\n${rows.join('\n')}`, opts).commitments[0];
  assert.deepEqual([f(['a,2027-01-04,1', 'a,2027-01-11,1', 'a,2027-01-18,1']).frequency, f(['a,2027-01-04,1', 'a,2027-01-11,1']).payDay], ['weekly', 1]);
  assert.deepEqual(f(['b,2027-03-20,1', 'b,2028-03-20,1']).payDay, { m: 3, d: 20 });
  assert.equal(f(['c,2027-01-04,1', 'c,2027-01-05,1']).frequency, 'daily');
  assert.equal(f(['d,2027-01-31,1', 'd,2027-02-28,1', 'd,2027-03-31,1']).frequency, 'monthly'); // the end of each month
});

test('a header without name, due date and amount is refused', () => {
  assert.throws(() => importCSV('a,b,c\n1,2,3', opts), /header/);
  assert.throws(() => importCSV('', opts), /header/);
});

test("the report's own CSV export comes back in as the same payments", () => {
  const c = { id: 'x', name: 'وام ماشین', amount: 2500000, currency: null, frequency: 'monthly', calendar: 'jalali', payDay: 15, total: 6, apr: null,
    settleDays: 0, borrowed: null, borrowedOn: null, countFrom: 'start', first: '2026-08-06', askFrom: '2026-08-06', extra: [], category: 'loan', amounts: { 3: 2700000 } };
  const T = D('2026-12-22');
  pay(c, 0, 2500000, '2026-08-06', '2026-08-06');
  pay(c, 1, 2550000, '2026-09-10', '2026-09-10');
  const rows = allRows([c], T);
  // the same columns and formats reports.js writes
  const j = n => { const x = CALENDARS.jalali.toParts(n); return `${x.y}/${String(x.m).padStart(2, '0')}/${String(x.d).padStart(2, '0')}`; };
  const csv = toCSV(['نام', 'دسته', 'شماره', 'تاریخ سررسید', 'مبلغ سررسید', 'وضعیت', 'تاریخ پرداخت', 'مبلغ پرداخت‌شده', 'ارز'],
    rows.map(r => [c.name, 'وام و قسط', r.k + 1, j(r.day), r.amount, r.state === 'paid' ? 'پرداخت‌شده' : r.state === 'open' ? 'معوق' : 'آینده',
      r.state === 'paid' ? j(r.paidOn) : '', r.state === 'paid' ? r.paidAmount : '', 'تومان']));
  const back = importCSV(csv, opts).commitments[0];
  assert.deepEqual([back.total, back.frequency, back.payDay, back.amount], [6, 'monthly', 15, 2500000]);
  assert.deepEqual(back.amounts, { 3: 2700000 });
  assert.deepEqual(back.marks, { 0: 'paid', 1: 'paid' });
  assert.equal(back.records[1].amount, 2550000);
  assert.deepEqual(instalments(back, T).map(e => e.state), instalments(c, T).map(e => e.state));
});
