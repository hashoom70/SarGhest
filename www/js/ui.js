// Small helpers shared by the screens, and the state they all read.

import { isoFromDay } from './calendars.js';
import { push } from './nav.js';
import { OFFSETS } from './remind.js';
import { bankBadge } from './banks.js';

export const state = { doc: null, I: null, todayN: 0 };
export const actions = {}; // persist, render, applyPrefs… filled in by app.js

export const $ = id => document.getElementById(id);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const CATEGORY_ICON = { loan: '🏦', debt: '🤝', bill: '🧾', insurance: '🛡️', cheque: '📝', subscription: '🔁', other: '📌' };

/** How far a day is from today, in words: "today", "5 days left", "3 days ago", "about 3 months left". */
export function dueIn(day) {
  const { t, num } = state.I;
  const d = day - state.todayN;
  if (d > 60) return t.monthsLeft(num(Math.round(d / 30)));
  return t.dueIn(d, num(Math.abs(d)));
}

/** A commitment's mark: its bank's initial when it has one, otherwise its category's icon. */
export function catIcon(c) {
  const cat = c.category || 'loan';
  if (cat === 'loan' && c.bank) return `<span class="bk"${c.bank === 'other' ? '' : ` data-bank="${esc(c.bank)}"`} aria-hidden="true">${esc(bankBadge(c.bank, state.I.lang))}</span>`;
  return CATEGORY_ICON[cat];
}

export const curOf = c => c.currency || state.doc.prefs.currency;
export const findC = id => state.doc.commitments.find(c => c.id === id);

export function setTitle(page, title) {
  $(page).querySelector('.appbar-title').textContent = title;
}

export function seg(name, options, value) {
  return `<div class="seg" role="radiogroup">${options.map(([v, label]) =>
    `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(value) ? ' checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div>`;
}

export function select(name, options, value) {
  return `<select name="${name}">${options.map(([k, l]) =>
    `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}

// Help sits behind an (i) by the label, not under every input, which crowded the form (#69).
export function field(name, label, control, hint = '') {
  const info = hint ? `<button type="button" class="info" aria-expanded="false" aria-label="${esc(state.I.t.help)}">i</button>` : '';
  return `<div class="field" data-field="${name}"><label>${esc(label)}${info}</label>${control}${hint ? `<small class="hint" data-hint="${name}" hidden>${esc(hint)}</small>` : ''}</div>`;
}

export const text = (name, value, cls = 'num', mode = 'decimal') =>
  `<input type="text" name="${name}" class="${cls}" inputmode="${mode}" autocomplete="off" value="${esc(value ?? '')}">`;

/** A date shown and picked in calendar `cal`; the hidden input holds it as a Gregorian ISO date. */
export function dateField(name, n, cal, { min, max } = {}) {
  const { t, date } = state.I;
  return `<button type="button" class="datebtn" data-date="${name}" data-cal="${cal}"${
    min == null ? '' : ` data-min="${min}"`}${max == null ? '' : ` data-max="${max}"`}>${
    esc(n == null ? t.pickDate : date(n, cal))}</button><input type="hidden" name="${name}" value="${n == null ? '' : isoFromDay(n)}">`;
}

export function showErrors(form, errors) {
  for (const f of form.querySelectorAll('.field.invalid')) {
    f.classList.remove('invalid');
    f.querySelector('.err')?.remove();
  }
  for (const [name, msg] of Object.entries(errors)) {
    const f = form.querySelector(`[data-field="${name}"]`);
    if (!f) continue;
    f.classList.add('invalid');
    f.insertAdjacentHTML('beforeend', `<small class="err">${esc(msg)}</small>`);
  }
  form.querySelector('.invalid')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/** A sheet over the current screen; Back, Escape and a tap outside close it. Returns its body. */
export function openSheet(label) {
  const el = document.createElement('div');
  el.className = 'modal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', label);
  el.innerHTML = '<div class="modal-shade" data-back></div><div class="sheet" tabindex="-1"></div>';
  document.body.append(el);
  const body = el.querySelector('.sheet');
  push(el, body, () => el.remove());
  return body;
}

/** Which days before the due date to remind on (any number of them), and the time of day. */
export function remindControls({ days, hour, minute }) {
  const { t, num, two } = state.I;
  const chips = OFFSETS.map(n =>
    `<label class="chip"><input type="checkbox" name="rd" value="${n}"${days.includes(n) ? ' checked' : ''}><span>${esc(t.daysBefore(n, num(n)))}</span></label>`).join('');
  return `<div class="field" data-field="remindDays"><label>${esc(t.remindDays)}</label>
      <div class="chips" role="group" aria-label="${esc(t.remindDays)}">${chips}</div>
      <small class="hint" style="display:block;margin-top:6px">${esc(days.length ? t.remindPick : t.remindNone)}</small></div>
    <div class="field" data-field="remindTime"><label>${esc(t.remindTime)}</label>
      <div class="split">
        ${select('remindHour', Array.from({ length: 24 }, (_, h) => [h, `${t.hour} ${two(h)}`]), hour)}
        ${select('remindMinute', Array.from({ length: 12 }, (_, i) => [i * 5, `${t.minute} ${two(i * 5)}`]), minute)}
      </div></div>`;
}

/** What remindControls shows, read back from the form around it. */
export function readRemind(form) {
  const days = [...form.querySelectorAll('input[name=rd]:checked')].map(i => +i.value).sort((a, b) => b - a);
  return { days, hour: +form.querySelector('[name=remindHour]').value, minute: +form.querySelector('[name=remindMinute]').value };
}
