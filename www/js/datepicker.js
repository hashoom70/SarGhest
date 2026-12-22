// A month grid in any of the app's calendars. The WebView's own date picker only knows the
// Gregorian calendar, which showed Gregorian dates to someone working in Solar Hijri.

import { CALENDARS, today, weekday, dayFromISO, isoFromDay } from './calendars.js';
import { LANGS } from './i18n.js';
import { state, esc, openSheet } from './ui.js';
import { back } from './nav.js';

export const YEAR_RANGE = { gregorian: [1900, 2200], jalali: [1280, 1580], hijri: [1320, 1590] };
const NARROW = { fa: ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'], en: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] }; // Sunday first

export function pickDate({ cal, value, min, max }, onPick) {
  const { t, num, plain, monthNames, date } = state.I;
  const C = CALENDARS[cal];
  const [yLo, yHi] = YEAR_RANGE[cal];
  const lo = min ?? C.fromParts(yLo, 1, 1);
  const hi = max ?? C.fromParts(yHi, 12, 1);
  const clamp = n => Math.min(hi, Math.max(lo, n));
  const loP = C.toParts(lo), hiP = C.toParts(hi);
  let chosen = clamp(value ?? today());
  const at = C.toParts(chosen);
  let y = at.y, m = at.m;

  const sheet = openSheet(t.pickDate);
  const start = LANGS[state.I.lang].weekStart;
  const names = monthNames(cal);

  function draw() {
    const index = y * 12 + m - 1;
    const first = C.fromParts(y, m, 1);
    const lead = (weekday(first) - start + 7) % 7;
    const days = Array.from({ length: C.monthLength(y, m) }, (_, i) => {
      const n = first + i;
      const cls = [n === chosen ? 'sel' : '', n === today() ? 'now' : ''].filter(Boolean).join(' ');
      return `<button type="button" data-day="${n}"${cls ? ` class="${cls}"` : ''}${n < lo || n > hi ? ' disabled' : ''}>${num(i + 1)}</button>`;
    }).join('');
    const years = Array.from({ length: hiP.y - loP.y + 1 }, (_, i) => loP.y + i);
    sheet.innerHTML = `
      <p class="cal-picked">${esc(date(chosen, cal))}</p>
      <div class="cal-head">
        <button type="button" class="icon" data-step="-1" aria-label="${esc(t.prevMonth)}"${index <= loP.y * 12 + loP.m - 1 ? ' disabled' : ''}><svg class="prev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
        <select data-part="m" aria-label="${esc(t.month)}">${names.map((n, i) => `<option value="${i + 1}"${i + 1 === m ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <select data-part="y" aria-label="${esc(t.year)}">${years.map(v => `<option value="${v}"${v === y ? ' selected' : ''}>${plain(v)}</option>`).join('')}</select>
        <button type="button" class="icon" data-step="1" aria-label="${esc(t.nextMonth)}"${index >= hiP.y * 12 + hiP.m - 1 ? ' disabled' : ''}><svg class="next" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
      </div>
      <div class="cal-grid">
        ${Array.from({ length: 7 }, (_, i) => `<span class="wd">${NARROW[state.I.lang][(start + i) % 7]}</span>`).join('')}
        ${'<span></span>'.repeat(lead)}${days}
      </div>
      <div class="actions">
        <button type="button" class="secondary" data-today${today() < lo || today() > hi ? ' disabled' : ''}>${esc(t.todayBtn)}</button>
        <button type="button" class="secondary" data-back>${esc(t.cancel)}</button>
      </div>`;
  }

  const done = n => { back(); onPick(n); };
  sheet.addEventListener('click', e => {
    const day = e.target.closest('[data-day]');
    if (day) { done(+day.dataset.day); return; }
    const step = e.target.closest('[data-step]');
    if (step) {
      const i = y * 12 + m - 1 + +step.dataset.step;
      y = Math.floor(i / 12);
      m = (i % 12) + 1;
      draw();
    }
    if (e.target.closest('[data-today]')) done(today());
  });
  sheet.addEventListener('change', e => {
    if (e.target.dataset.part === 'm') m = +e.target.value;
    if (e.target.dataset.part === 'y') y = +e.target.value;
    draw();
  });
  draw();
}

/** Every dateField() button opens the picker in its own calendar. */
export function initDateFields() {
  document.addEventListener('click', e => {
    const b = e.target.closest('button[data-date]');
    if (!b) return;
    const input = b.parentElement.querySelector(`input[name="${b.dataset.date}"]`);
    const { cal, min, max } = b.dataset;
    pickDate({
      cal,
      value: input.value ? dayFromISO(input.value) : null,
      min: min == null ? null : +min,
      max: max == null ? null : +max,
    }, n => {
      input.value = isoFromDay(n);
      b.textContent = state.I.date(n, cal);
      for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
    });
  });
}
