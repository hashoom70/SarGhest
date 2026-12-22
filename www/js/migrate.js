// Brings a stored document from an earlier build up to date. Runs once (prefs.v2).

import { CALENDARS, dayFromISO } from './calendars.js';

/**
 * 1.0.0 started with the device's language and calendar, so on a phone not set to Persian the
 * app showed Gregorian dates. Everything moves to Persian and Solar Hijri; a commitment that was
 * Gregorian keeps its first payment and takes its pay day from that date in Solar Hijri.
 * @returns whether anything was changed
 */
export function migrate(doc) {
  if (doc.prefs.v2) return false;
  doc.prefs.v2 = true;
  doc.prefs.lang = 'fa';
  doc.prefs.displayCalendar = 'jalali';
  if (!doc.commitments.length) doc.prefs.currency = 'IRT';
  doc.commitments = doc.commitments.map(c => {
    if (c.calendar !== 'gregorian') return c;
    const p = CALENDARS.jalali.toParts(dayFromISO(c.first));
    const payDay = c.frequency === 'monthly' ? p.d : c.frequency === 'yearly' ? { m: p.m, d: p.d } : c.payDay;
    return { ...c, calendar: 'jalali', payDay };
  });
  return true;
}
