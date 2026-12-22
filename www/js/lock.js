// App lock: a 4-digit code or a pattern, and fingerprint / face. Typing is hidden: the code shows dots
// only, and the pattern leaves no trace on the screen. The secret is kept as a salted SHA-256 hash under
// its own storage key, so it is not in backups. The fingerprint or face is checked by Android; the app
// only learns "yes".

import { loadRaw, saveRaw } from './store.js';
import { Biometric } from './native.js';
import { state, $, esc, openSheet } from './ui.js';
import { back } from './nav.js';

const KEY = 'sarghest-lock';
const AWAY_MS = 60_000;   // locks again after this long in the background
const FREE_TRIES = 5;

let cfg = null;           // { kind: 'pin' | 'pattern', salt, hash, len, biometric, fails, until }
let locked = false;
let hiddenAt = 0;
let skip = false;
let finger = false;       // the phone can do it
let reason = 'none';      // why not: none (no sensor), enroll (nothing registered), busy, update, unknown
let code = null;          // Android's number for that, for the one who has to find out why

export const PIN_LEN = 4;
export const PATTERN_MIN = 4;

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
export const fingerprintCode = () => code;
export const lockKind = () => cfg?.kind || 'pin';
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
  if (!Biometric) { finger = false; reason = 'none'; code = null; return; }
  try {
    const r = await Biometric.isAvailable();
    finger = !!r.available;
    reason = r.reason || (finger ? 'ok' : 'unknown');
    code = r.code ?? null;
  } catch { finger = false; reason = 'unknown'; code = null; }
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

/** Store a new code (digits) or pattern (the dots touched, as digits 0-8) as the lock. */
async function setSecret(kind, secret) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  cfg = { kind, salt, hash: await hash(secret, salt), len: kind === 'pin' ? secret.length : 0, biometric: cfg?.biometric && finger ? true : false, fails: 0, until: 0 };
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

async function check(secret) {
  return (await hash(lockKind() === 'pin' ? digits(secret) : secret, cfg.salt)) === cfg.hash;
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

// --- pattern -----------------------------------------------------------------------

/** The dot between two dots of the 3 x 3 grid that a straight line passes over, or null. */
export function between(a, b) {
  const dr = ((b / 3) | 0) - ((a / 3) | 0), dc = (b % 3) - (a % 3);
  if (a === b || dr % 2 || dc % 2) return null;
  return (((a / 3) | 0) + dr / 2) * 3 + (a % 3) + dc / 2;
}

/**
 * A 3 x 3 pattern pad in `root`: draw with a finger. Nothing is drawn while drawing (only a row of
 * dots counts how many were touched), so nobody can read the pattern off the screen.
 * `onSubmit(secret)` gets the dots in order as digits 0-8. Same interface as keypad().
 */
function patternPad(root, { title, hint = '', onSubmit, extra = '' }) {
  const { t } = state.I;
  root.innerHTML = `
    <h2 class="pad-title">${esc(title)}</h2>
    <p class="pad-msg" role="status" aria-live="polite">${esc(hint)}</p>
    <div class="pad-dots" aria-hidden="true">${'<i></i>'.repeat(9)}</div>
    <div class="pattern" role="application" aria-label="${esc(t.patArea)}">${Array.from({ length: 9 }, () => '<b></b>').join('')}</div>
    ${extra}`;
  const grid = root.querySelector('.pattern');
  const dots = [...root.querySelectorAll('.pad-dots i')];
  const msg = root.querySelector('.pad-msg');
  let seq = [];
  let drawing = false;
  let blocked = false;
  const count = () => dots.forEach((d, i) => d.classList.toggle('on', i < seq.length));
  const dotAt = e => {
    const r = grid.getBoundingClientRect();
    const col = Math.floor(((e.clientX - r.left) / r.width) * 3);
    const row = Math.floor(((e.clientY - r.top) / r.height) * 3);
    if (col < 0 || col > 2 || row < 0 || row > 2) return null;
    // Only close to the middle of a dot counts, so a diagonal swipe does not catch the corners.
    const cx = r.left + ((col + 0.5) * r.width) / 3, cy = r.top + ((row + 0.5) * r.height) / 3;
    return Math.hypot(e.clientX - cx, e.clientY - cy) <= (r.width / 3) * 0.4 ? row * 3 + col : null;
  };
  const touch = e => {
    const n = dotAt(e);
    if (n == null || seq.includes(n)) return;
    const mid = seq.length ? between(seq[seq.length - 1], n) : null;
    if (mid != null && !seq.includes(mid)) seq.push(mid);
    seq.push(n);
    count();
  };
  grid.addEventListener('pointerdown', e => {
    if (blocked) return;
    e.preventDefault();
    drawing = true;
    seq = [];
    msg.classList.remove('bad');
    grid.setPointerCapture?.(e.pointerId);
    touch(e);
  });
  grid.addEventListener('pointermove', e => { if (drawing) touch(e); });
  const end = () => {
    if (!drawing) return;
    drawing = false;
    const done = seq;
    if (!done.length) return;
    if (done.length < PATTERN_MIN) { api.reset(); api.message(t.patShort(state.I.num(PATTERN_MIN)), true); return; }
    onSubmit(done.join(''));
  };
  grid.addEventListener('pointerup', end);
  grid.addEventListener('pointercancel', end);
  const api = {
    message(text, bad = false) { msg.textContent = text; msg.classList.toggle('bad', bad); },
    reset() { seq = []; count(); },
    busy(b) { blocked = b; root.classList.toggle('busy', b); },
  };
  return api;
}

/** The pad that fits `kind`, for the lock screen and for choosing a new lock. */
function padOf(kind, root, opts) {
  return kind === 'pattern' ? patternPad(root, opts) : keypad(root, opts);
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
  const kind = lockKind();
  const enter = kind === 'pattern' ? t.patEnter : t.pinEnter;
  const pad = padOf(kind, root, {
    title: t.lockTitle,
    hint: enter,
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
    if (!left) { pad.busy(false); pad.message(cfg.fails ? (kind === 'pattern' ? t.patWrong : t.pinWrong) : enter, !!cfg.fails); return; }
    pad.busy(true);
    pad.message(t.pinWait(state.I.num(left)), true);
    setTimeout(penalty, 1000);
  };
  if (cfg.fails) penalty();
  root.addEventListener('click', e => { if (e.target.closest('[data-finger]')) fingerprint(); });
  if (useFinger) setTimeout(fingerprint, 250);
}

// --- choosing a lock (from Settings) -----------------------------------------------

/**
 * Ask for the current code or pattern when there is one, then a new one of `kind` ('pin' or
 * 'pattern') twice. Resolves true when it was stored. A fingerprint or face is then offered.
 */
export function chooseLock(kind) {
  const { t } = state.I;
  return new Promise(resolve => {
    const sheet = openSheet(kind === 'pattern' ? t.patSet : t.pinSet);
    let done = false;
    const finish = ok => { if (done) return; done = true; resolve(ok); back(); };
    let first = null;
    const isPin = kind === 'pin';
    const ask = (k, title, hint, onSubmit, len = 0) => padOf(k, sheet, { title, hint, len, onSubmit });
    const note = (text, bad = true) => {
      const m = sheet.querySelector('.pad-msg');
      m.textContent = text;
      m.classList.toggle('bad', bad);
    };
    const stepNew = () => ask(kind, isPin ? t.pinNew : t.patNew, isPin ? '' : t.patHint, secret => {
      first = secret;
      stepAgain();
    }, PIN_LEN);
    const stepAgain = () => ask(kind, isPin ? t.pinAgain : t.patAgain, '', async secret => {
      if (secret !== first) { first = null; stepNew(); note(isPin ? t.pinMismatch : t.patMismatch); return; }
      await setSecret(kind, secret);
      finish(true);
    }, PIN_LEN);
    if (cfg) {
      const cur = lockKind();
      const pad = ask(cur, cur === 'pattern' ? t.patCurrent : t.pinCurrent, '', async secret => {
        if (await check(secret)) { stepNew(); return; }
        pad.reset();
        pad.message(cur === 'pattern' ? t.patWrong : t.pinWrong, true);
      }, cfg.len);
    } else stepNew();
    // Closing the sheet by Back or a tap outside ends the flow too.
    const mo = new MutationObserver(() => { if (!sheet.isConnected) { mo.disconnect(); if (!done) { done = true; resolve(false); } } });
    mo.observe(document.body, { childList: true });
  }).then(async ok => {
    // Offer the fingerprint or face right away: one scan, and it opens the app from now on.
    if (ok && finger && !cfg.biometric && await testFingerprint()) await setFingerprint(true);
    return ok;
  });
}
