// Persistence and backup. On Android, data lives in SharedPreferences via
// @capacitor/preferences, which survives WebView cache clears. In a desktop
// browser (development), localStorage stands in.
//
// The stored document and the export file are the same shape:
//   { app: 'ghest', version: 1, prefs: {lang, displayCalendar, currency, theme}, commitments: [...] }

import { FREQUENCIES } from './schedule.js';
import { CATEGORIES } from './tracking.js';
import { cleanBank } from './banks.js';
import { CALENDARS, dayFromISO, isoFromDay } from './calendars.js';
import { LANGS } from './i18n.js';
import { cleanDays, MAX_OFFSETS } from './remind.js';
import { Capacitor, registerPlugin } from './vendor/capacitor-core.js';

const KEY = 'ghest';
const VERSION = 1;
export const THEMES = ['system', 'light', 'dark', 'black'];

const native = Capacitor.isNativePlatform();
const Preferences = native ? registerPlugin('Preferences') : null;
const Filesystem = native ? registerPlugin('Filesystem') : null;
const Share = native ? registerPlugin('Share') : null;

export async function load(defaults) {
  let raw = null;
  try {
    raw = native ? (await Preferences.get({ key: KEY })).value : localStorage.getItem(KEY);
  } catch {}
  if (raw) {
    try {
      const doc = validate(JSON.parse(raw));
      // Pictures are no longer kept (an older version could attach one): validate() left them out, so
      // write the clean document back and they are gone from storage too.
      if (raw.includes('"image"')) await save(doc);
      return doc;
    } catch (e) { console.error('stored data invalid', e); }
  }
  return { app: 'ghest', version: VERSION, prefs: { ...defaults }, commitments: [] };
}

/** A value kept apart from the document, so it is not in backups (the app lock). */
export async function loadRaw(key) {
  try { return native ? (await Preferences.get({ key })).value : localStorage.getItem(key); } catch { return null; }
}

export async function saveRaw(key, value) {
  if (native) await Preferences.set({ key, value });
  else localStorage.setItem(key, value);
}

/** Everything the app has stored, for "erase all data". */
export async function eraseAll() {
  if (native) await Preferences.clear();
  else {
    for (const k of Object.keys(localStorage)) {
      if (k === KEY || k.startsWith('ghest-') || k.startsWith('sarghest-')) localStorage.removeItem(k);
    }
  }
}

export async function save(doc) {
  const raw = JSON.stringify(doc);
  if (native) await Preferences.set({ key: KEY, value: raw });
  else localStorage.setItem(KEY, raw);
}

/** Hand the backup to the system share sheet (Android) or download it (browser). */
export async function exportFile(doc, todayISO) {
  await shareText(`sarghest-${todayISO}.json`, JSON.stringify(doc, null, 2), 'application/json');
}

export async function shareText(name, data, type) {
  if (native) {
    const { uri } = await Filesystem.writeFile({ path: name, data, directory: 'CACHE', encoding: 'utf8' });
    await Share.share({ title: name, files: [uri] });
    return;
  }
  // Mobile browsers: hand the file to the share sheet, like the Android app does.
  const file = new File([data], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: name });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Parse and validate an imported backup. Throws on anything malformed. */
export function parseImport(text) {
  return validate(JSON.parse(text));
}

const isISO = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && isoFromDay(dayFromISO(s)) === s;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isCurrency = v => typeof v === 'string' && /^[A-Z]{3}$/.test(v);
// Own keys only (#92): a plain lookup also finds 'constructor' and the like on Object.prototype,
// and a backup holding one was accepted, then crashed every launch.
const isKey = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

const isMoney = v => typeof v === 'number' && v > 0 && isFinite(v);
/** An object keyed by instalment index whose values all pass `ok`. */
const isByK = (o, ok) => typeof o === 'object' && !Array.isArray(o) && Object.entries(o).every(([k, v]) => /^\d+$/.test(k) && ok(v));

const isDays = v => Array.isArray(v) && v.length <= MAX_OFFSETS && v.every(n => isInt(n, 0, 30));
const MAX_NOTE = 1000;

/** Settings added by SarGhest, kept only when well formed. */
function extraPrefs(p) {
  return {
    ...(typeof p.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.accent) ? { accent: p.accent } : {}),
    ...(isInt(p.remindDays, 0, 30) ? { remindDays: p.remindDays } : {}),
    ...(isDays(p.remindDays) ? { remindDays: cleanDays(p.remindDays) } : {}),
    ...(isInt(p.remindHour, 0, 23) ? { remindHour: p.remindHour } : {}),
    ...(isInt(p.remindMinute, 0, 59) ? { remindMinute: p.remindMinute } : {}),
    ...(p.v2 ? { v2: true } : {}),
  };
}

function fail(msg) { throw new Error(`invalid backup: ${msg}`); }

function validate(doc) {
  if (!doc || doc.app !== 'ghest') fail('not a ghest file');
  if (doc.version !== VERSION) fail(`unsupported version ${doc.version}`);
  const p = doc.prefs || {};
  if (!isKey(LANGS, p.lang) || !isKey(CALENDARS, p.displayCalendar) || !isCurrency(p.currency)) fail('prefs');
  // Backups made before the theme setting have no `theme`; they follow the device.
  if (p.theme != null && !THEMES.includes(p.theme)) fail('prefs');
  if (!Array.isArray(doc.commitments)) fail('commitments');
  const ids = new Set();
  const commitments = doc.commitments.map((c, i) => {
    const bad = what => fail(`commitment ${i}: ${what}`);
    if (typeof c.id !== 'string' || !c.id || ids.has(c.id)) bad('id');
    ids.add(c.id);
    if (typeof c.name !== 'string' || !c.name.trim()) bad('name');
    if (typeof c.amount !== 'number' || !(c.amount > 0) || !isFinite(c.amount)) bad('amount');
    if (c.currency != null && !isCurrency(c.currency)) bad('currency');
    if (!FREQUENCIES.includes(c.frequency)) bad('frequency');
    if (!isKey(CALENDARS, c.calendar)) bad('calendar');
    const ok = {
      daily: () => c.payDay === null,
      weekly: () => isInt(c.payDay, 0, 6),
      monthly: () => isInt(c.payDay, 1, 31),
      yearly: () => c.payDay && isInt(c.payDay.m, 1, 12) && isInt(c.payDay.d, 1, 31),
    }[c.frequency]();
    if (!ok) bad('payDay');
    if (!isInt(c.total, 1, 100000)) bad('total');
    if (c.apr != null && !(typeof c.apr === 'number' && c.apr >= 0 && c.apr < 1000)) bad('apr');
    if (c.settleDays != null && !isInt(c.settleDays, 0, 365)) bad('settleDays');
    if (!isISO(c.first)) bad('first');
    if (c.countFrom != null && !['start', 'remaining'].includes(c.countFrom)) bad('countFrom');
    // Extra repayments (#75): a list of {on, amount, effect}. Their dates are not checked against the
    // loan's: editing the loan can move its first payment, and a failed check here loses all stored data.
    if (c.extra != null && (!Array.isArray(c.extra) || c.extra.some(e => !e || !isISO(e.on)
      || typeof e.amount !== 'number' || !(e.amount > 0) || !isFinite(e.amount) || !['term', 'payment'].includes(e.effect)))) bad('extra');
    // The amount borrowed may stand alone (shown on the loan's page); a payout date needs it, and
    // payoff() uses them only as a pair. The payout can't follow the first payment.
    if ((c.borrowed ?? null) !== null && (typeof c.borrowed !== 'number' || !(c.borrowed > 0) || !isFinite(c.borrowed))) bad('borrowed');
    if ((c.borrowedOn ?? null) !== null) {
      if ((c.borrowed ?? null) === null) bad('borrowed');
      if (!isISO(c.borrowedOn) || c.borrowedOn > c.first) bad('borrowedOn');
    }
    // Reminder answers: shape only (a failed check here would load the app empty).
    if (c.askFrom != null && !isISO(c.askFrom)) bad('askFrom');
    if (c.marks != null && (typeof c.marks !== 'object' || Array.isArray(c.marks)
      || !Object.entries(c.marks).every(([k, v]) => /^\d+$/.test(k) && ['paid', 'unpaid'].includes(v)))) bad('marks');
    if (c.category != null && !CATEGORIES.includes(c.category)) bad('category');
    for (const f of ['amounts', 'steps']) if (c[f] != null && !isByK(c[f], isMoney)) bad(f);
    if (c.records != null && !isByK(c.records, r => r && isMoney(r.amount) && isISO(r.on) && (r.at == null || isISO(r.at)))) bad('records');
    if (c.remind != null && !(typeof c.remind === 'object' && isDays(c.remind.days)
      && (c.remind.hour == null || isInt(c.remind.hour, 0, 23)) && (c.remind.minute == null || isInt(c.remind.minute, 0, 59)))) bad('remind');
    if (c.note != null && !(typeof c.note === 'string' && c.note.length <= MAX_NOTE)) bad('note');
    return {
      ...(c.askFrom ? { askFrom: c.askFrom } : {}), ...(c.marks ? { marks: { ...c.marks } } : {}),
      ...(c.category ? { category: c.category } : {}), ...(cleanBank(c.bank) ? { bank: cleanBank(c.bank) } : {}), ...(c.endless ? { endless: true } : {}),
      ...(c.once ? { once: true } : {}),
      ...(c.amounts ? { amounts: { ...c.amounts } } : {}), ...(c.steps ? { steps: { ...c.steps } } : {}),
      ...(c.records ? { records: Object.fromEntries(Object.entries(c.records).map(([k, r]) => [k, { amount: r.amount, on: r.on, ...(r.at ? { at: r.at } : {}) }])) } : {}),
      ...(c.remind ? { remind: { days: cleanDays(c.remind.days), hour: c.remind.hour ?? 9, minute: c.remind.minute ?? 0 } } : {}),
      ...(c.note && c.note.trim() ? { note: c.note.trim() } : {}),
      id: c.id, name: c.name.trim(), amount: c.amount, currency: c.currency ?? null,
      frequency: c.frequency, calendar: c.calendar,
      payDay: c.frequency === 'yearly' ? { m: c.payDay.m, d: c.payDay.d } : c.payDay,
      total: c.total, apr: c.apr || null, settleDays: c.settleDays || 0,
      borrowed: c.borrowed ?? null, borrowedOn: c.borrowedOn ?? null,
      countFrom: c.countFrom === 'start' ? 'start' : 'remaining', first: c.first,
      extra: (c.extra || []).map(e => ({ on: e.on, amount: e.amount, effect: e.effect })),
    };
  });
  return {
    app: 'ghest', version: VERSION,
    prefs: { lang: p.lang, displayCalendar: p.displayCalendar, currency: p.currency, theme: p.theme ?? 'system', ...extraPrefs(p) },
    commitments,
  };
}
