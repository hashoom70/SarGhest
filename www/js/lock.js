// PIN and fingerprint / face lock. The PIN is kept as a salted SHA-256 hash under its own storage key,
// so it is not in backups. The fingerprint or face is checked by Android; the app only learns "yes".

import { loadRaw, saveRaw } from './store.js';
import { Biometric } from './native.js';
import { state, $, esc, openSheet } from './ui.js';
import { back } from './nav.js';

const KEY = 'sarghest-lock';
const AWAY_MS = 60_000;   // locks again after this long in the background
const FREE_TRIES = 5;

let cfg = null;           // { salt, hash, len, biometric, fails, until }
let locked = false;
let hiddenAt = 0;
let skip = false;
let finger = false;       // the phone can do it
let reason = 'none';      // why not: none (no sensor), enroll (nothing registered), busy, update, unknown

const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
async function hash(pin, salt) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`)));
}
const persist = () => saveRaw(KEY, JSON.stringify(cfg));
/** Persian and Arabic digits typed on a phone keyboard count the same. */
const digits = s => String(s).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x06f0).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x0660);

export const hasLock = () => !!cfg;
export const isLocked = () => locked;
export const fingerprintAvailable = () => finger;
export const fingerprintReason = () => reason;
export const fingerprintOn = () => !!cfg?.biometric;
/** The next time the app comes back to the front (a file picker, the share sheet) does not lock it. */
export const skipNext = () => { skip = true; };

export async function initLock() {
  try { cfg = JSON.parse((await loadRaw(KEY)) || 'null'); } catch { cfg = null; }
  if (cfg && !(cfg.salt && cfg.hash)) cfg = null;
  await checkBiometric();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (!cfg || locked) return;
    if (skip) { skip = false; return; }
    if (Date.now() - hiddenAt > AWAY_MS) lockNow();
  });
  if (cfg) lockNow();
}

/** Ask the phone again: a fingerprint or face may have been registered since the last time. */
export async function checkBiometric() {
  if (!Biometric) { finger = false; reason = 'none'; return; }
  try {
    const r = await Biometric.isAvailable();
    finger = !!r.available;
    reason = r.reason || (finger ? 'ok' : 'unknown');
  } catch { finger = false; reason = 'unknown'; }
}

/** Open the phone's screen for registering a fingerprint or face. */
export async function enrollBiometric() {
  skip = true;
  try { await Biometric?.enroll(); } catch { skip = false; }
}

/** Try the sensor once, to be sure it works before it becomes a way in. */
export async function testFingerprint() {
  const { t } = state.I;
  skip = true;
  try {
    await Biometric.authenticate({ title: t.fingerPrompt, cancel: t.fingerCancel });
    return true;
  } catch { return false; } finally { skip = false; }
}

export async function setPin(pin) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  cfg = { salt, hash: await hash(pin, salt), len: pin.length, biometric: cfg?.biometric && finger ? true : false, fails: 0, until: 0 };
  await persist();
}

export async function removeLock() {
  cfg = null;
  await saveRaw(KEY, 'null');
  if (locked) unlock();
}

/** The stored lock is already gone (erase all data): forget it here too. */
export function forgetLock() {
  cfg = null;
  if (locked) unlock();
}

export async function setFingerprint(on) {
  if (!cfg) return;
  cfg.biometric = !!on && finger;
  await persist();
}

async function check(pin) {
  return (await hash(digits(pin), cfg.salt)) === cfg.hash;
}

/** Wait for a wrong-PIN penalty to pass: how many seconds are left. */
const waitLeft = () => Math.max(0, Math.ceil(((cfg?.until || 0) - Date.now()) / 1000));

// --- keypad ---------------------------------------------------------------------

/**
 * A PIN keypad in `root`. `onSubmit(pin)` runs on OK, or by itself at `len` digits when given.
 * Returns {message(text), reset(), busy(bool)}.
 */
function keypad(root, { title, hint = '', len = 0, onSubmit, extra = '' }) {
  const { t, num } = state.I;
  let pin = '';
  let blocked = false;
  root.innerHTML = `
    <h2 class="pad-title">${esc(title)}</h2>
    <p class="pad-msg" role="status" aria-live="polite">${esc(hint)}</p>
    <div class="pad-dots" aria-hidden="true">${Array.from({ length: len || 8 }, () => '<i></i>').join('')}</div>
    <div class="pad-keys">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button type="button" data-d="${d}">${num(d)}</button>`).join('')}
      <button type="button" data-del aria-label="${esc(t.pinDel)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 5H9l-6 7 6 7h12Z"/><path d="M13 9.5l5 5M18 9.5l-5 5"/></svg></button>
      <button type="button" data-d="0">${num(0)}</button>
      <button type="button" data-ok aria-label="${esc(t.pinOk)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
    </div>
    ${extra}`;
  const dots = [...root.querySelectorAll('.pad-dots i')];
  const msg = root.querySelector('.pad-msg');
  const draw = () => dots.forEach((d, i) => d.classList.toggle('on', i < pin.length));
  const submit = () => { if (!blocked && pin) onSubmit(pin); };
  const add = d => {
    if (blocked || pin.length >= 8) return;
    pin += d;
    draw();
    if (len && pin.length === len) submit();
  };
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.d != null) add(b.dataset.d);
    else if (b.hasAttribute('data-del')) { pin = pin.slice(0, -1); draw(); }
    else if (b.hasAttribute('data-ok')) submit();
  };
  const onKey = e => {
    if (!root.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (/^[0-9۰-۹٠-٩]$/.test(e.key)) add(digits(e.key));
    else if (e.key === 'Backspace') { pin = pin.slice(0, -1); draw(); }
    else if (e.key === 'Enter') submit();
  };
  document.addEventListener('keydown', onKey);
  return {
    message(text, bad = false) { msg.textContent = text; msg.classList.toggle('bad', bad); },
    reset() { pin = ''; draw(); },
    busy(b) { blocked = b; root.classList.toggle('busy', b); },
  };
}

// --- the lock screen ---------------------------------------------------------------

export function lockNow() {
  if (!cfg) return;
  locked = true;
  document.body.classList.add('locked');
  drawLock();
}

function unlock() {
  locked = false;
  document.body.classList.remove('locked');
  $('lock').hidden = true;
  $('lock').innerHTML = '';
}

async function fingerprint() {
  if (!Biometric || !cfg?.biometric) return;
  const { t } = state.I;
  try {
    await Biometric.authenticate({ title: t.fingerPrompt, cancel: t.fingerCancel });
    unlock();
  } catch { /* cancelled or not recognised: the keypad is still there */ }
}

function drawLock() {
  const { t } = state.I;
  const root = $('lock');
  root.hidden = false;
  const useFinger = !!cfg.biometric && finger;
  const pad = keypad(root, {
    title: t.lockTitle,
    hint: t.pinEnter,
    len: cfg.len,
    extra: useFinger ? `<button type="button" class="linkish pad-finger" data-finger>${esc(t.fingerBtn)}</button>` : '',
    async onSubmit(pin) {
      if (waitLeft()) return;
      if (await check(pin)) {
        cfg.fails = 0;
        cfg.until = 0;
        persist();
        unlock();
        return;
      }
      cfg.fails = (cfg.fails || 0) + 1;
      if (cfg.fails >= FREE_TRIES) cfg.until = Date.now() + Math.min(900, 30 * 2 ** (cfg.fails - FREE_TRIES)) * 1000;
      persist();
      pad.reset();
      penalty();
    },
  });
  const penalty = () => {
    const left = waitLeft();
    if (!left) { pad.busy(false); pad.message(cfg.fails ? t.pinWrong : t.pinEnter, !!cfg.fails); return; }
    pad.busy(true);
    pad.message(t.pinWait(state.I.num(left)), true);
    setTimeout(penalty, 1000);
  };
  if (cfg.fails) penalty();
  root.addEventListener('click', e => { if (e.target.closest('[data-finger]')) fingerprint(); });
  if (useFinger) setTimeout(fingerprint, 250);
}

// --- setting a PIN (from Settings) -------------------------------------------------

/** Ask for the current PIN when one is set, then a new one twice. Resolves true when it was stored. */
export function choosePin() {
  const { t } = state.I;
  return new Promise(resolve => {
    const sheet = openSheet(t.pinSet);
    let done = false;
    const finish = ok => { if (done) return; done = true; resolve(ok); back(); };
    let first = null;
    const ask = (title, hint, onSubmit, len = 0) => keypad(sheet, { title, hint, len, onSubmit });
    const stepNew = () => {
      const pad = ask(t.pinNew, '', pin => {
        if (pin.length < 4) { pad.reset(); pad.message(t.pinShort, true); return; }
        first = pin;
        stepAgain();
      });
    };
    const stepAgain = () => {
      const pad = ask(t.pinAgain, '', async pin => {
        if (pin !== first) { first = null; stepNew(); sheet.querySelector('.pad-msg').textContent = t.pinMismatch; sheet.querySelector('.pad-msg').classList.add('bad'); return; }
        await setPin(pin);
        finish(true);
      });
    };
    if (cfg) {
      const pad = ask(t.pinCurrent, '', async pin => {
        if (await check(pin)) { stepNew(); return; }
        pad.reset();
        pad.message(t.pinWrong, true);
      }, cfg.len);
    } else stepNew();
    // Closing the sheet by Back or a tap outside ends the flow too.
    const mo = new MutationObserver(() => { if (!sheet.isConnected) { mo.disconnect(); if (!done) { done = true; resolve(false); } } });
    mo.observe(document.body, { childList: true });
  });
}
