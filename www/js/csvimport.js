// Reads a CSV file, one row per payment, into commitments. The report's own CSV export is accepted
// as it is. Nothing here touches the phone's storage: the file comes from Android's file picker.
// Pure functions.

import { CALENDARS, isoFromDay, weekday } from './calendars.js';
import { parseImport } from './store.js';

export const MAX_ROWS = 5000;
const MAX_NAME = 100;

const latin = s => String(s ?? '').replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x06f0).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x0660);
/** Compare words loosely: Latin digits, lower case, no spaces, half-spaces or punctuation, one kind of ی and ک. */
const norm = s => latin(s).toLowerCase().replace(/[\u200c\u200f\u200e\s_\-.:'"()]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');

/** The rows of CSV text as arrays of cells; the separator (, ; or tab) is found from the first line. */
export function parseCSV(text) {
  const s = String(text).replace(/^\uFEFF/, '');
  const head = s.split(/\r?\n/, 1)[0];
  const [delim] = [',', ';', '\t'].map(d => [d, head.split(d).length - 1]).sort((a, b) => b[1] - a[1])[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  // A spreadsheet-safe export puts ' before = + - @; take it off again.
  return rows.map(r => r.map(c => c.trim().replace(/^'(?=[=+\-@])/, ''))).filter(r => r.some(c => c !== ''));
}

const HEAD = {
  name: ['نام', 'عنوان', 'نامتعهد', 'شرح', 'name', 'title', 'description', 'item', 'payee'],
  category: ['دسته', 'دستهبندی', 'نوع', 'category', 'type'],
  due: ['تاریخسررسید', 'سررسید', 'duedate', 'due', 'تاریخقسط', 'تاریخ', 'date'],
  amount: ['مبلغسررسید', 'مبلغقسط', 'مبلغ', 'amountdue', 'amount', 'price', 'مقدار', 'قیمت'],
  status: ['وضعیت', 'status'],
  paidOn: ['تاریخپرداخت', 'تاریخپرداختشده', 'datepaid', 'paidon', 'paiddate', 'paymentdate'],
  paidAmount: ['مبلغپرداختشده', 'مبلغپرداختی', 'amountpaid', 'paidamount'],
  currency: ['ارز', 'واحدپولی', 'واحد', 'currency', 'unit'],
};

/** Column index of each field the first row names. */
function columns(header) {
  const names = header.map(norm);
  const at = {};
  for (const [field, words] of Object.entries(HEAD)) {
    for (const w of words) {
      const i = names.indexOf(w);
      if (i >= 0 && !Object.values(at).includes(i)) { at[field] = i; break; }
    }
  }
  return at;
}

/** {n, iso, cal} for 1405/10/15 or 2026-01-05 (also with . and Persian digits); null when it is no date. */
export function parseDate(raw) {
  const m = /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(latin(raw).trim().split(/[ T]/)[0]);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const cal = y >= 1200 && y < 1700 ? 'jalali' : y >= 1900 && y < 2200 ? 'gregorian' : null;
  if (!cal || mo < 1 || mo > 12 || d < 1 || d > CALENDARS[cal].monthLength(y, mo)) return null;
  const n = CALENDARS[cal].fromParts(y, mo, d);
  return { n, iso: isoFromDay(n), cal };
}

/** A money amount with or without separators and a unit word ("2,500,000 تومان"); null when none. */
export function parseAmount(raw) {
  const m = /^\d+(\.\d+)?/.exec(latin(raw).replace(/[٬,،\s\u00a0]/g, '').replace('٫', '.'));
  const v = m ? Number(m[0]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : null;
}

const CURRENCY = { تومان: 'IRT', toman: 'IRT', irt: 'IRT', ریال: 'IRR', rial: 'IRR', دلار: 'USD', یورو: 'EUR', پوند: 'GBP' };
function parseCurrency(raw) {
  const w = norm(raw);
  if (!w) return null;
  if (CURRENCY[w]) return CURRENCY[w];
  const code = String(raw).trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

const CATEGORY = [
  ['insurance', ['بیمه', 'insurance']], ['cheque', ['چک', 'cheque', 'check']],
  ['subscription', ['اشتراک', 'subscription']], ['bill', ['قبض', 'bill', 'utilit']],
  ['debt', ['بدهی', 'قرض', 'بدهکار', 'debt']],
  ['loan', ['وام', 'قسط', 'loan', 'instal', 'mortgage']],
];
function parseCategory(raw) {
  const w = norm(raw);
  if (!w) return null;
  return CATEGORY.find(([, words]) => words.some(k => w.includes(k)))?.[0] ?? 'other';
}

const NOT_PAID = ['پرداختنشده', 'پرداختنشد', 'معوق', 'باز', 'آینده', 'unpaid', 'notpaid', 'overdue', 'open', 'future', 'pending', 'no', 'false', '0', 'خیر', 'نه'];
/** true paid, false not paid, null no word to go by. */
function parseStatus(raw) {
  const w = norm(raw);
  if (!w) return null;
  if (NOT_PAID.includes(w) || w.includes('نشده') || w.includes('notpaid')) return false;
  return ['پرداخت', 'paid', 'yes', 'true', '1', 'done', 'بله', 'تسویه', '✓', '✔'].some(k => w.includes(k)) ? true : null;
}

/**
 * Rows of a parsed CSV as payments. `{rows, skipped}`: skipped rows are {line, why} with why one of
 * name, date, amount. Throws 'header' when the first row lacks the name, due date and amount columns.
 */
export function readRows(table) {
  const at = columns(table[0] || []);
  if (at.name == null || at.due == null || at.amount == null) throw new Error('header');
  const rows = [], skipped = [];
  table.slice(1, MAX_ROWS + 1).forEach((cells, i) => {
    const line = i + 2;
    const get = f => (at[f] == null ? '' : cells[at[f]] ?? '');
    const name = get('name').slice(0, MAX_NAME);
    const due = parseDate(get('due'));
    const amount = parseAmount(get('amount'));
    if (!name) return skipped.push({ line, why: 'name' });
    if (!due) return skipped.push({ line, why: 'date' });
    if (!amount) return skipped.push({ line, why: 'amount' });
    const paidOn = parseDate(get('paidOn'));
    const paidAmount = parseAmount(get('paidAmount'));
    const status = parseStatus(get('status'));
    rows.push({
      line, name, due, amount, cat: parseCategory(get('category')), cur: parseCurrency(get('currency')),
      paid: status ?? !!(paidOn || paidAmount), paidOn: paidOn?.iso ?? null, paidAmount,
    });
  });
  return { rows, skipped };
}

/** How the dates of one group repeat, or null when they follow no schedule the app knows. */
function schedule(group) {
  const cal = group[0].due.cal;
  const ns = group.map(r => r.due.n);
  const gaps = ns.slice(1).map((n, i) => n - ns[i]);
  if (gaps.every(g => g === 1)) return { frequency: 'daily', payDay: null, cal };
  if (gaps.every(g => g === 7)) return { frequency: 'weekly', payDay: weekday(ns[0]), cal };
  const C = CALENDARS[cal];
  const parts = ns.map(n => C.toParts(n));
  const day = parts[0].d;
  const onDay = p => p.d === Math.min(day, C.monthLength(p.y, p.m));
  if (!parts.every(onDay)) return null;
  const idx = p => p.y * 12 + p.m;
  const every = k => parts.every((p, i) => i === 0 || idx(p) - idx(parts[i - 1]) === k);
  if (every(1)) return { frequency: 'monthly', payDay: day, cal };
  if (every(12)) return { frequency: 'yearly', payDay: { m: parts[0].m, d: day }, cal };
  return null;
}

const mode = list => {
  const count = new Map();
  for (const v of list) count.set(v, (count.get(v) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0][0];
};

/** One commitment from rows that share a name, category and currency, in date order. */
function commitmentOf(group, sched, { makeId, todayISO }) {
  const base = mode(group.map(r => r.amount));
  const marks = {}, records = {}, amounts = {};
  group.forEach((r, k) => {
    if (r.amount !== base) amounts[k] = r.amount;
    if (!r.paid) return;
    marks[k] = 'paid';
    if (r.paidOn || r.paidAmount) records[k] = { amount: r.paidAmount ?? r.amount, on: r.paidOn ?? r.due.iso, at: todayISO };
  });
  const once = group.length === 1;
  return {
    id: makeId(), name: group[0].name, amount: base, currency: group[0].cur,
    frequency: once ? 'monthly' : sched.frequency, calendar: sched.cal,
    payDay: once ? CALENDARS[sched.cal].toParts(group[0].due.n).d : sched.payDay,
    total: group.length, apr: null, settleDays: 0, borrowed: null, borrowedOn: null, countFrom: 'start',
    first: group[0].due.iso, extra: [], category: group[0].cat ?? (once ? 'other' : 'loan'),
    askFrom: group[0].due.iso, marks, records, amounts, ...(once ? { once: true } : {}),
  };
}

/**
 * Commitments from the CSV text. Rows with the same name, category and currency are one commitment
 * when their dates repeat daily, weekly, monthly or yearly; otherwise each row is a one-off.
 * `{commitments, rows, skipped, split}`: `split` counts the groups that had to be taken apart.
 */
export function importCSV(text, { makeId, todayISO, prefs }) {
  const { rows, skipped } = readRows(parseCSV(text));
  const groups = new Map();
  for (const r of rows) {
    const key = [norm(r.name), r.cat ?? '', r.cur ?? ''].join('\u0000');
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  const commitments = [];
  let split = 0;
  const keep = c => {
    try {
      // The same check a backup goes through, so nothing the app cannot open gets in.
      const doc = { app: 'ghest', version: 1, prefs: { lang: prefs.lang, displayCalendar: prefs.displayCalendar, currency: prefs.currency, theme: 'system' }, commitments: [c] };
      commitments.push(parseImport(JSON.stringify(doc)).commitments[0]);
    } catch (e) { skipped.push({ line: 0, why: 'invalid' }); }
  };
  for (const group of groups.values()) {
    group.sort((a, b) => a.due.n - b.due.n || a.line - b.line);
    const sched = group.length > 1 ? schedule(group) : { cal: group[0].due.cal };
    if (sched) keep(commitmentOf(group, sched, { makeId, todayISO }));
    else {
      split++;
      for (const r of group) keep(commitmentOf([r], { cal: r.due.cal }, { makeId, todayISO }));
    }
  }
  return { commitments, rows: rows.length, skipped, split };
}
