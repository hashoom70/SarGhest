// Settings: language, appearance, reminders, app lock, backup, erase all data, contact.

import { LANGS } from './i18n.js';
import { exportFile, parseImport, eraseAll } from './store.js';
import { ACCENTS } from './accent.js';
import { isoFromDay, today } from './calendars.js';
import { hasLock, fingerprintAvailable, fingerprintReason, fingerprintOn, setFingerprint, testFingerprint, enrollBiometric, checkBiometric, removeLock, forgetLock, choosePin, skipNext } from './lock.js';
import { defaultsOf } from './remind.js';
import { isBrowser, iosManualInstall } from './pwa.js';
import { push, back, isOpen } from './nav.js';
import { state, actions, $, esc, field, seg, select, setTitle, remindControls, readRemind } from './ui.js';
import { currencyOptions } from './editor.js';

export const CONTACT = 'mrkave24@gmail.com';
const CAL_ORDER = ['jalali', 'gregorian', 'hijri'];
let build = null; // version.json

export const setBuild = b => { build = b; };

const versionHtml = () => {
  if (!build) return '';
  const host = location.hostname;
  const env = host.startsWith('ghest-sandbox.') ? 'sandbox' : host === 'localhost' && isBrowser ? 'dev' : '';
  const detail = [build.version, env, env && build.build.slice(0, 8)].filter(Boolean).join(' · ');
  return `${esc(state.I.t.version)} <bdi dir="ltr">${esc(detail)}</bdi>`;
};

/** The fingerprint / face switch, or what stops it: no sensor, nothing registered yet… */
function biometricRow() {
  const { t } = state.I;
  const ok = fingerprintAvailable();
  const why = { none: t.biometricNone, enroll: t.biometricEnroll, busy: t.biometricBusy, update: t.biometricUpdate }[fingerprintReason()] || t.biometricNo;
  return `<label class="check"><input type="checkbox" name="finger"${fingerprintOn() && ok ? ' checked' : ''}${ok ? '' : ' disabled'}><span>${esc(t.biometricLabel)}</span></label>
    ${ok ? '' : `<p class="hint">${esc(why)}</p>`}
    ${!ok && fingerprintReason() === 'enroll' ? `<div class="actions" style="margin-top:8px"><button type="button" class="secondary" data-act="enroll">${esc(t.biometricEnrollBtn)}</button></div>` : ''}`;
}

export function renderSettings() {
  const { doc, I } = state;
  const { t, num, two } = I;
  const p = doc.prefs;
  const accent = (p.accent || ACCENTS[0]).toUpperCase();
  const custom = !ACCENTS.includes(accent);
  setTitle('settings', t.settings);
  $('settingsBody').innerHTML = `
    ${field('lang', t.language, seg('lang', [['fa', 'فارسی'], ['en', 'English']], p.lang))}
    ${field('displayCalendar', t.displayCalendar, seg('displayCalendar', CAL_ORDER.map(c => [c, t.cal[c]]), p.displayCalendar), t.displayCalendarHint)}
    ${field('currency', t.defaultCurrency, `<select name="currency">${currencyOptions(p.currency, false)}</select>`)}

    <h3 class="form-group">${t.appearance}</h3>
    ${field('theme', t.themeLabel, seg('theme', ['system', 'light', 'dark', 'black'].map(v => [v, t.theme[v]]), p.theme))}
    <div class="field" data-field="accent"><label>${esc(t.accentLabel)}</label>
      <div class="swatches" role="radiogroup" aria-label="${esc(t.accentLabel)}">${ACCENTS.map((c, i) =>
        `<label class="swatch"><input type="radio" name="accent" value="${c}"${c === accent ? ' checked' : ''}><i style="background:${c}"></i><span class="sr">${esc(t.accentNames[i])}</span></label>`).join('')}
        <label class="swatch custom${custom ? ' on' : ''}"><input type="color" name="accentCustom" value="${custom ? accent.toLowerCase() : '#888888'}"><i${custom ? ` style="background:${accent}"` : ''}></i><span class="sr">${esc(t.accentCustom)}</span></label>
      </div>
    </div>

    <h3 class="form-group">${t.remindersTitle}</h3>
    <p class="hint">${t.remindDefaultHint}</p>
    ${remindControls(defaultsOf(p))}
    <p class="hint">${t.remindHint}</p>

    <h3 class="form-group">${t.securityTitle}</h3>
    <div class="actions" style="margin-top:8px">
      <button type="button" class="secondary" data-act="pin">${hasLock() ? t.pinChange : t.pinSet}</button>
      ${hasLock() ? `<button type="button" class="danger" data-act="unpin">${t.pinRemove}</button>` : ''}
    </div>
    ${hasLock() ? biometricRow() : ''}
    <p class="hint" style="margin-top:8px">${t.pinHint}</p>

    <h3 class="form-group">${t.backup}</h3>
    <p class="hint">${isBrowser ? t.backupHintWeb : t.backupHint}</p>
    <div class="actions" style="margin-top:8px">
      <button type="button" class="primary" data-act="export">${t.exportBtn}</button>
      <button type="button" class="secondary" data-act="import">${t.importBtn}</button>
    </div>
    ${iosManualInstall ? `<h3 class="form-group">${t.installTitle}</h3><p class="hint">${t.installIos}</p>` : ''}

    <h3 class="form-group">${t.contactTitle}</h3>
    <p class="hint">${t.contactText}</p>
    <p class="mail"><bdi dir="ltr">${CONTACT}</bdi></p>
    <div class="actions" style="margin-top:8px">
      <a class="btn primary" href="mailto:${CONTACT}?subject=${encodeURIComponent(t.contactSubject)}" data-act="mail">${t.contactBtn}</a>
      <button type="button" class="secondary" data-act="copy">${t.contactCopy}</button>
    </div>

    <h3 class="form-group">${t.eraseTitle}</h3>
    <p class="hint">${t.eraseText}</p>
    <div class="actions" style="margin-top:8px"><button type="button" class="danger" data-act="erase">${t.eraseBtn}</button></div>

    <p class="about">${isBrowser ? t.aboutWeb : t.about}</p>
    <p class="about" id="versionLine">${versionHtml()}</p>`;
}

export function openSettings() {
  renderSettings();
  push($('settings'));
}

export function initSettings(onImported, resetAll) {
  const body = $('settingsBody');
  // Back from the phone's own fingerprint/face screen: it may have a new one now.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !hasLock()) return;
    const before = fingerprintAvailable();
    await checkBiometric();
    if (before !== fingerprintAvailable() && isOpen($('settings'))) renderSettings();
  });
  body.addEventListener('change', e => {
    const { name, value } = e.target;
    const p = state.doc.prefs;
    if (name === 'lang') { p.lang = value; p.displayCalendar = LANGS[value].calendar; }
    else if (name === 'displayCalendar') p.displayCalendar = value;
    else if (name === 'currency') p.currency = value;
    else if (name === 'theme') p.theme = value;
    else if (name === 'accent' || name === 'accentCustom') p.accent = value.toUpperCase();
    else if (name === 'rd' || name === 'remindHour' || name === 'remindMinute') {
      const r = readRemind(body);
      p.remindDays = r.days;
      p.remindHour = r.hour;
      p.remindMinute = r.minute;
    }
    else if (name === 'finger') { toggleFingerprint(e.target); return; }
    else return;
    actions.persist();
    actions.applyPrefs();
    actions.render();
    renderSettings();
  });

  /** Turning it on needs one good scan, so a sensor that does not work never locks anyone out of it. */
  const toggleFingerprint = async box => {
    if (!box.checked) { await setFingerprint(false); return; }
    if (await testFingerprint()) { await setFingerprint(true); return; }
    box.checked = false;
    await setFingerprint(false);
    alert(state.I.t.biometricFail);
  };

  body.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const { t } = state.I;
    if (act === 'enroll') await enrollBiometric();
    if (act === 'import') { skipNext(); $('importFile').click(); }
    if (act === 'export') {
      try {
        skipNext();
        await exportFile(state.doc, isoFromDay(today()));
      } catch (err) {
        if (!/cancel/i.test(String(err?.message ?? err))) alert(t.exportFailed);
      }
    }
    if (act === 'pin') { await choosePin(); actions.queueSync(); renderSettings(); }
    if (act === 'unpin') {
      // Only someone who can unlock the app can take the lock off: it is open, so they did.
      await removeLock();
      actions.queueSync();
      renderSettings();
    }
    if (act === 'copy') {
      try { await navigator.clipboard.writeText(CONTACT); e.target.textContent = t.copied; } catch { /* nothing to copy with */ }
    }
    if (act === 'erase' && confirm(t.eraseAsk1) && confirm(t.eraseAsk2)) {
      await eraseAll();
      forgetLock();
      await resetAll();
      back(); // out of Settings, onto an empty home screen
      alert(state.I.t.erased);
    }
  });

  $('importFile').onchange = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { t } = state.I;
    let next;
    try {
      next = parseImport(await file.text());
    } catch (err) {
      console.error(err);
      alert(t.importBad);
      return;
    }
    if (!confirm(t.importConfirm(next.commitments.length))) return;
    onImported(next);
  };
}
