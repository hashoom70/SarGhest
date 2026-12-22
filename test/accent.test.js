import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCENTS, accentVars, accentCss, contrast } from '../www/js/accent.js';
import { migrate } from '../www/js/migrate.js';
import { CALENDARS, dayFromISO } from '../www/js/calendars.js';

test('every preset and odd colours stay readable in both themes', () => {
  for (const hex of [...ACCENTS, '#FFFF00', '#000000', '#FFFFFF', '#00FF00', '#FF00FF', '#808080']) {
    const v = accentVars(hex);
    assert.ok(contrast(v.light.paid, '#FFFFFF') >= 4.5, `${hex} light page`);
    assert.ok(contrast(v.dark.paid, '#1B2330') >= 4.5, `${hex} dark page`);
    assert.ok(contrast(v.light.paid, v.light.on) >= 4.5, `${hex} light button`);
    assert.ok(contrast(v.dark.paid, v.dark.on) >= 4.5, `${hex} dark button`);
  }
});

test('the default green adds no override', () => {
  assert.equal(accentCss(ACCENTS[0]), '');
  assert.match(accentCss('#2A6FDB'), /--paid/);
});

test('migration moves a Gregorian commitment to Solar Hijri without moving its first payment', () => {
  const doc = {
    prefs: { lang: 'en', displayCalendar: 'gregorian', currency: 'USD' },
    commitments: [
      { id: 'a', calendar: 'gregorian', frequency: 'monthly', payDay: 25, first: '2026-12-25' },
      { id: 'b', calendar: 'gregorian', frequency: 'yearly', payDay: { m: 3, d: 1 }, first: '2027-03-01' },
      { id: 'c', calendar: 'hijri', frequency: 'monthly', payDay: 3, first: '2026-12-25' },
    ],
  };
  assert.equal(migrate(doc), true);
  assert.equal(doc.prefs.lang, 'fa');
  assert.equal(doc.prefs.displayCalendar, 'jalali');
  assert.equal(doc.prefs.currency, 'USD'); // amounts are in it
  const p = CALENDARS.jalali.toParts(dayFromISO('2026-12-25'));
  assert.equal(doc.commitments[0].calendar, 'jalali');
  assert.equal(doc.commitments[0].payDay, p.d);
  assert.deepEqual(doc.commitments[1].payDay, { m: CALENDARS.jalali.toParts(dayFromISO('2027-03-01')).m, d: CALENDARS.jalali.toParts(dayFromISO('2027-03-01')).d });
  assert.equal(doc.commitments[2].calendar, 'hijri');
  assert.equal(migrate(doc), false); // once only
});
