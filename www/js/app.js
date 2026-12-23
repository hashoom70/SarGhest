import { today, isoFromDay, dayFromISO } from './calendars.js';
import { status, allocate } from './schedule.js';
import { LANGS, makeI18n, parseNumber } from './i18n.js';
import { load, save } from './store.js';
import { migrate } from './migrate.js';
import { instalments, reminderItems, pay, markUnpaid } from './tracking.js';
import { allRows } from './report.js';
import { accentCss } from './accent.js';
import { remindOf, defaultsOf } from './remind.js';
import { Reminder } from './reminders.js';
import { Capacitor, registerPlugin, SystemBars } from './vendor/capacitor-core.js';
import { initNav, push, isOpen, depth } from './nav.js';
import { initPwa, applyUpdate, isBrowser, canPromptInstall, promptInstall, requestPersistentStorage } from './pwa.js';
import { state, actions, $, esc, curOf, setTitle } from './ui.js';
import { initDateFields } from './datepicker.js';
import { initLogos } from './logos.js';
import { initLock, hasLock, isLocked } from './lock.js';
import { renderHome, initHome, fitTotals, currencyOrder } from './home.js';
import { openDetails, renderDetails, initDetails } from './details.js';
import { openEditor, initEditor } from './editor.js';
import { openReports, renderReports, initReports } from './reports.js';
import { renderHistory, initHistory } from './history.js';
import { openSettings, renderSettings, initSettings, setBuild } from './settings.js';

const THEME_BG = { light: '#EDF0F3', dark: '#121821', black: '#000000' }; // --bg in app.css, for the toolbar
const deviceDark = matchMedia('(prefers-color-scheme: dark)');
const NativeTheme = Capacitor.isNativePlatform() ? registerPlugin('Theme') : null; // ThemePlugin.java
// Device dark mode. On Android it comes from ThemePlugin: after starting in a forced theme
// the WebView's prefers-color-scheme stays at that value and no longer follows the device.
let systemDark = deviceDark.matches;
const lumpOff = new Set(); // loans unticked on the lump-sum page, for this session

const defaults = () => ({ lang: 'fa', displayCalendar: 'jalali', currency: 'IRT', theme: 'system', v2: true });

// --- boot -----------------------------------------------------------------------

async function init() {
  state.doc = await load(defaults());
  const moved = migrate(state.doc);
  applyPrefs();
  if (adopt() || moved) persist();

  Object.assign(actions, { persist, render, applyPrefs, queueSync, openDetails });
  initDateFields();
  initLogos();
  initHome(openDetails, render);
  initDetails();
  initHistory();
  initEditor();
  initReports();
  initSettings(adoptImport, resetAll);
  await initLock();
  render();
  queueSync();
  pullAnswers();
  Reminder?.addListener('answer', pullAnswers);

  $('addBtn').onclick = () => openEditor(null);
  $('installBtn').onclick = promptInstall;
  $('settingsBtn').onclick = openSettings;
  $('reportsBtn').onclick = openReports;
  $('themeBtn').onclick = () => {
    // Flip what is on screen; System becomes an explicit choice, as if picked in Settings.
    state.doc.prefs.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    persist();
    applyTheme();
  };
  $('lumpBtn').onclick = () => push($('lumpPage'), $('lumpAmount'));
  $('lumpAmount').oninput = renderLump;
  $('lumpCurrency').onchange = renderLump;
  $('lumpRes').onchange = e => {
    const id = e.target.dataset.lump;
    if (!id) return;
    if (e.target.checked) lumpOff.delete(id); else lumpOff.add(id);
    renderLump();
  };
  window.addEventListener('resize', fitTotals);
  document.fonts?.ready.then(fitTotals); // first fit may have measured the fallback font
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (today() !== state.todayN) render();
    pullAnswers();
    queueSync();
  });
  const onSystemTheme = dark => {
    if (dark === systemDark) return;
    systemDark = dark;
    if (state.doc.prefs.theme === 'system') applyTheme();
  };
  if (NativeTheme) NativeTheme.addListener('systemTheme', ({ dark }) => onSystemTheme(dark));
  else deviceDark.addEventListener('change', e => onSystemTheme(e.matches));

  initPwa({
    updateReady: () => { $('updateBtn').hidden = false; },
    installChanged: () => { $('installBtn').hidden = !canPromptInstall(); },
  });
  $('updateBtn').onclick = applyUpdate;

  initNav();
  // Back does nothing while the app is locked, and Android then closes it.
  const navBack = window.ghestBack;
  window.ghestBack = () => !isLocked() && navBack();

  // Stamped by scripts/build-sw.mjs; the service worker answers from the cache of the build
  // that is running, so after Update the shown version changes with it.
  fetch('version.json').then(r => r.json()).then(v => {
    setBuild(v);
    if (isOpen($('settings'))) renderSettings();
  }).catch(e => console.error('version.json', e));
}

function applyPrefs() {
  const { prefs } = state.doc;
  state.I = makeI18n(prefs.lang, prefs.displayCalendar);
  const root = document.documentElement;
  root.lang = prefs.lang;
  root.dir = state.I.dir;
  document.title = state.I.t.app;
  applyAccent();
  applyTheme();
}

function applyAccent() {
  let el = document.getElementById('accent');
  if (!el) {
    el = document.createElement('style');
    el.id = 'accent';
    document.head.append(el);
  }
  el.textContent = accentCss(state.doc.prefs.accent);
  try { localStorage.setItem('ghest-accent', el.textContent); } catch {} // read by theme.js on the next start
}

function applyTheme() {
  const pref = state.doc.prefs.theme;
  const theme = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref === 'black' ? 'dark' : pref;
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (pref === 'black') root.dataset.black = ''; else delete root.dataset.black;
  const { t } = state.I;
  $('themeBtn').setAttribute('aria-label', t.themeToggle[theme === 'dark' ? 'light' : 'dark']);
  try { localStorage.setItem('ghest-theme', pref); } catch {} // read by theme.js on the next start
  const bg = pref === 'black' ? THEME_BG.black : THEME_BG[theme];
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = bg;
  document.querySelector('meta[name=color-scheme]').content = theme;
  if (NativeTheme) {
    // The night mode gives the system bars the theme's background on WebViews older than 140.
    NativeTheme.set({ theme: pref })
      .then(({ dark }) => { if (dark !== systemDark) { systemDark = dark; if (pref === 'system') applyTheme(); } })
      .catch(e => console.error('native theme', e));
    // Icons: Capacitor's DEFAULT style did not follow the night mode change (white icons on
    // the light bar on the emulator), so set them from the resolved theme.
    SystemBars.setStyle({ style: theme.toUpperCase() }).catch(e => console.error('system bars', e));
  }
}

function persist() {
  save(state.doc).catch(e => console.error('save failed', e));
  requestPersistentStorage();
  queueSync();
}

/** A restored backup becomes the document; an old one is brought up to date first. */
function adoptImport(next) {
  state.doc = next;
  migrate(state.doc);
  adopt();
  persist();
  applyPrefs();
  render();
  history.go(-depth()); // back to the home screen with the imported data
}

/** Erase all data: a fresh document, nothing left in the notifications or the widget. */
async function resetAll() {
  state.doc = { app: 'ghest', version: 1, prefs: defaults(), commitments: [] };
  try { await Reminder?.clear(); } catch (e) { console.error('reminders', e); }
  await save(state.doc);
  applyPrefs();
  render();
  queueSync();
}

// --- reminders --------------------------------------------------------------------

/** Start asking about instalments from today for commitments that don't say since when. */
function adopt() {
  const fresh = state.doc.commitments.filter(c => !c.askFrom);
  for (const c of fresh) c.askFrom = isoFromDay(today());
  return fresh.length > 0;
}

let syncTimer;
// Deferred, so a language change has rebuilt `I` before the texts are written.
function queueSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncReminders().catch(e => console.error('reminders', e)), 50);
}

/** What the home screen widget shows: how many are overdue and the next few. */
function widgetData() {
  const { doc, I } = state;
  const { t, num, money, date } = I;
  if (hasLock()) return { title: t.app, head: t.widgetLocked, lines: [] }; // the widget is on the home screen, locked or not
  const open = allRows(doc.commitments, today()).filter(r => r.state !== 'paid');
  const late = open.filter(r => r.state === 'open').length;
  return {
    title: t.app,
    head: !doc.commitments.length ? t.widgetEmpty : late ? t.widgetOverdue(num(late)) : t.widgetNone,
    late: late > 0,
    lines: open.slice(0, 3).map(r => `${r.c.name} · ${date(r.day, r.c.calendar)} · ${money(r.amount, curOf(r.c))}`),
  };
}

async function syncReminders() {
  if (!Reminder) return;
  const { doc, I } = state;
  const { t, money, date } = I;
  const p = doc.prefs;
  const items = doc.commitments.flatMap(c => {
    const r = remindOf(c, p);
    return reminderItems(c, today()).map(e => {
      const amount = money(e.amount, curOf(c), true), due = date(e.day, c.calendar);
      return {
        key: `${c.id}|${e.k}`,
        title: c.name,
        text: t.reminderText(amount, due),
        // One text per reminder day: "3 days to go", "due today", or "overdue".
        texts: Object.fromEntries([...r.days.map(n => [String(n), t.reminderIn(n, I.num(n), amount, due)]), ['over', t.reminderOver(amount, due)]]),
        date: isoFromDay(e.day),
        offsets: r.days,
        hour: r.hour,
        minute: r.minute,
        quiet: e.quiet,
      };
    });
  });
  await Reminder.sync({
    items,
    labels: t.notif,
    config: { days: defaultsOf(p).days[0] ?? 0, hour: defaultsOf(p).hour, minute: defaultsOf(p).minute },
    widget: widgetData(),
  });
}

/** Take in what was answered on the notifications while the app was closed. */
async function pullAnswers() {
  if (!Reminder) return;
  try {
    const { answers } = await Reminder.getAnswers();
    const keys = Object.keys(answers);
    if (!keys.length) return;
    const now = today();
    for (const key of keys) {
      const cut = key.lastIndexOf('|');
      const c = state.doc.commitments.find(x => x.id === key.slice(0, cut));
      const k = +key.slice(cut + 1);
      const e = c && instalments(c, now).find(x => x.k === k);
      if (!e) continue;
      const a = answers[key];
      const v = typeof a === 'string' ? a : a.v;
      const on = typeof a === 'string' || !a.on ? isoFromDay(now) : a.on;
      if (v === 'paid') pay(c, k, e.amount, on > isoFromDay(now) ? isoFromDay(now) : on, isoFromDay(now));
      else markUnpaid(c, k);
    }
    await save(state.doc); // stored before the phone forgets the answer
    render();
    await syncReminders();
    await Reminder.ack({ keys });
  } catch (e) {
    console.error('reminder answers', e);
  }
}

// --- main screen -----------------------------------------------------------------

function render() {
  state.todayN = today();
  const { t } = state.I;
  $('brand').textContent = t.app;
  for (const [id, label] of [['settingsBtn', t.settings], ['reportsBtn', t.reports], ['addBtn', t.add], ['installBtn', t.installBtn],
    ['lumpBtn', t.lumpTitle], ['editBtn', t.edit], ['repayBtn', t.addRepay]]) {
    $(id).setAttribute('aria-label', label);
    $(id).title = label;
  }
  $('updateBtn').textContent = t.updateBtn;
  setTitle('lumpPage', t.lumpTitle);
  setTitle('settings', t.settings);
  for (const b of document.querySelectorAll('[data-back]')) b.setAttribute('aria-label', t.back);
  $('lumpHint').textContent = t.lumpHint;
  $('lumpLabel').textContent = t.lumpLabel;

  renderHome();
  fitTotals();
  if (isOpen($('details'))) renderDetails(); // after an edit, or the date rolled over while it was open
  if (isOpen($('history'))) renderHistory();
  if (isOpen($('reports'))) renderReports();
  renderLump();
}

// --- lump sum ----------------------------------------------------------------------

function renderLump() {
  const { doc, I, todayN } = state;
  const { t, money } = I;
  const eligible = doc.commitments.filter(c => c.apr && !status(c, todayN).done);
  $('lumpBtn').hidden = !eligible.length;
  if (!eligible.length) return;

  const curs = currencyOrder(new Set(eligible.map(curOf)));
  const sel = $('lumpCurrency');
  const prev = sel.value;
  sel.hidden = curs.length < 2;
  sel.innerHTML = curs.map(c => `<option value="${esc(c)}">${c === 'IRT' ? esc(t.toman) : esc(c)}</option>`).join('');
  sel.value = curs.includes(prev) ? prev : curs[0];

  const x = parseNumber($('lumpAmount').value);
  const cur = sel.value;
  const mine = eligible.filter(c => curOf(c) === cur);
  // Every loan is listed in paying order, unticked ones too so they can be ticked back.
  const order = allocate(mine, todayN, 0).rows.map(r => r.c);
  const a = allocate(mine.filter(c => !lumpOff.has(c.id)), todayN, x > 0 ? x : 0);
  const got = new Map(a.rows.map(r => [r.c.id, r]));
  const line = c => {
    const g = got.get(c.id);
    if (!g) return t.lumpOff;
    if (!(x > 0)) return '';
    if (!g.r) return t.lumpNone;
    return `${t.lumpGive(`<bdi>${money(g.give, cur, true)}</bdi>`)}${t.lumpSep}${t.monthsSooner(g.r.monthsCut, I.num(g.r.monthsCut))}${g.r.settles ? t.settles : ''}`;
  };
  $('lumpRes').innerHTML = order.map(c => {
    const g = got.get(c.id);
    return `<label class="opt${g?.r ? ' best' : ''}${g ? '' : ' off'}">
      <input type="checkbox" data-lump="${esc(c.id)}"${g ? ' checked' : ''}>
      <div class="opt-name">${esc(c.name)}<small>${line(c)}</small></div>
      <div class="save">${g?.r ? money(g.r.saved, cur) : ''}</div>
    </label>`;
  }).join('') + (x > 0 && a.rows.length ? `<div class="opt total"><div>${t.lumpTotal}${
    a.left > 0.005 ? `<small>${t.lumpLeft(`<bdi>${money(a.left, cur, true)}</bdi>`)}</small>` : ''}</div><div class="save">${money(a.saved, cur)}</div></div>` : '');
}

// Help behind (i) opens as a tooltip over the form (#82): text under the field pushed everything
// below it down, and in a two-column row it shifted the other column too.
function onInfoClick(e) {
  const form = e.currentTarget;
  const open = form.querySelector('.tip');
  const info = e.target.closest('button.info');
  if (open) {
    open.remove();
    form.querySelector('button.info[aria-expanded=true]')?.setAttribute('aria-expanded', 'false');
    if (!info || open.dataset.for === info.closest('.field').dataset.field) return;
  }
  if (!info) return;
  const field = info.closest('.field');
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.dataset.for = field.dataset.field;
  tip.textContent = field.querySelector('small.hint').textContent;
  const f = form.getBoundingClientRect(), b = info.getBoundingClientRect();
  tip.style.top = `${b.bottom - f.top + 8}px`;
  tip.style.setProperty('--arrow', `${b.left + b.width / 2 - f.left}px`);
  form.append(tip);
  info.setAttribute('aria-expanded', 'true');
}
for (const id of ['editForm', 'repayForm', 'settingsBody']) $(id).addEventListener('click', onInfoClick);

init();
