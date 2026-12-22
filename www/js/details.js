// The page of one commitment: what is left, every instalment, extra repayments.

import { status, payoff } from './schedule.js';
import { dayFromISO } from './calendars.js';
import { tracked, categoryOf } from './tracking.js';
import { push } from './nav.js';
import { state, actions, $, esc, curOf, findC, setTitle, openSheet, CATEGORY_ICON } from './ui.js';
import { openPayment } from './paysheet.js';
import { view } from './home.js';
import { openHistory } from './history.js';
import { paymentLog } from './report.js';

let detailId = null;
let showAll = false; // until another commitment is opened

export const detailsId = () => detailId;

export function openDetails(id) {
  if (id !== detailId) showAll = false;
  detailId = id;
  renderDetails();
  push($('details'));
}

export function tickColumns(n) {
  return n <= 12 ? n : n <= 40 ? 12 : n <= 50 ? 13 : n <= 60 ? 15 : 20;
}

export function renderDetails() {
  const c = findC(detailId);
  if (!c) return;
  const { t, num, money, date } = state.I;
  const s = tracked(c, state.todayN);
  const cur = curOf(c);
  const category = categoryOf(c);
  const finite = !c.endless && !c.once;
  setTitle('details', c.name);
  $('repayBtn').hidden = !(category === 'loan' && finite && !status(c, state.todayN).done);

  const hot = c.apr && c.apr === view.hottest && !s.done;
  const badges = [`${CATEGORY_ICON[category]} ${t.cat[category]}`, c.once ? t.onceLabel : c.endless ? t.endlessLabel : null]
    .filter(Boolean).join(' · ');
  const rate = c.apr ? t.apr(num(c.apr, 2)) + (hot ? t.hottest : '') : category === 'loan' && finite ? t.noInterest : '';

  const recordedCount = paymentLog(c, state.todayN).filter(p => p.recorded).length;
  const firstFuture = s.all.find(e => e.state === 'future')?.k;
  const progress = !finite ? '' : `<div role="img" aria-label="${esc(t.progressLabel(num(s.paid), num(s.total)))}">${
    s.total <= 120
      ? `<div class="ticks" style="grid-template-columns:repeat(${tickColumns(s.total)},1fr)">${
          s.all.map(e => `<i class="${e.state === 'open' ? 'o' : e.state === 'paid' ? 'p' : e.k === firstFuture ? 'n' : ''}"></i>`).join('')}</div>`
      : `<div class="bar"><i style="inline-size:${(100 * s.paid) / s.total}%"></i></div>`}</div>`;

  const po = c.apr && finite ? payoff(c, state.todayN, c.settleDays || 0) : null;
  const nums = !finite ? '' : `<div class="nums">
      <div><b>${money(s.owed, cur, true)}</b>${c.apr ? t.owedLeft : t.amountLeft}</div>
      ${c.apr ? `<div><b>${money(s.principal, cur, true)}</b>${t.principalLeft}</div>
      <div><b>${money(s.interest, cur)}</b>${t.interestLeft}</div>` : ''}
    </div>
    <div class="last">${t.next}: <b>${s.next != null ? date(s.next, c.calendar) : s.done ? t.finished : '—'}</b></div>
    <div class="last">${t.lastPaid}: <b>${s.lastPaid != null ? date(s.lastPaid, c.calendar) : t.nonePaid}</b></div>
    ${po ? `<div class="last">${t.payoffNow}: <b><bdi>${money(po.amount + s.overdue, cur, true)}</bdi></b>${
      po.saved > 0.005 ? `<small class="sub">${t.payoffSaves(`<bdi>${money(po.saved, cur, true)}</bdi>`)}</small>` : ''}</div>` : ''}`;

  const info = c.once ? [] : c.endless ? [
    [t.startedOn, date(s.firstDay, c.calendar)],
    [t.eachTime, money(s.amount, cur, true)],
    [t.paidCountLabel, num(s.paid)],
    [t.paidSum, money(s.paidTotal, cur, true)],
  ] : [
    [t.infoCount, num(s.total)],
    [t.infoFirst, date(s.firstDay, c.calendar)],
    [t.infoLast, date(s.end, c.calendar)],
    [t.infoTotal, money(s.repayTotal, cur, true)],
    [t.infoEach, money(s.amount, cur, true)],
    [t.infoPaid, num(s.paid)],
    [t.infoLeft, num(s.remaining)],
  ];

  $('detailsBody').innerHTML = `
    <p class="rate">${esc(badges)}${rate ? ` <span class="${hot ? 'hot' : ''}">— ${rate}</span>` : ''}</p>
    ${progress}
    ${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}
    ${c.image ? `<button type="button" class="thumb" data-act="image" aria-label="${esc(t.imageAlt)}"><img src="${c.image}" alt=""></button>` : ''}
    <button type="button" class="secondary wide" data-act="history">${esc(t.historyBtn(recordedCount ? num(recordedCount) : ''))}</button>
    ${renderOpen(c, cur, s)}
    ${nums}
    ${info.length ? `<h3 class="form-group">${category === 'loan' && finite ? t.infoTitle : t.infoGeneral}</h3>
    <dl class="info-list">${info.map(([k, v]) => `<div><dt>${k}</dt><dd><bdi>${v}</bdi></dd></div>`).join('')}</dl>` : ''}
    ${renderSchedule(c, cur, s)}
    ${renderExtras(c, cur)}`;
}

/** Instalments that are due and not paid, each with its button. */
function renderOpen(c, cur, s) {
  const { t, num, money, date } = state.I;
  if (!s.open.length) return '';
  return `<div class="overdue"><b>${t.openTitle(num(s.open.length))}</b>
    <ul class="pays">${s.open.map(e => `<li>
      <span class="pay-what">${date(e.day, c.calendar)}<small><bdi>${money(e.amount, cur, true)}</bdi>${c.marks?.[e.k] === 'unpaid' ? ` — ${t.markedUnpaid}` : ''}</small></span>
      <button type="button" class="mark" data-act="pay" data-k="${e.k}">${t.payBtn}</button>
    </li>`).join('')}</ul></div>`;
}

const AROUND = 3; // instalments shown each side of today until "Show all"

function renderSchedule(c, cur, s) {
  const { t, num, money, date } = state.I;
  const paid = s.all.filter(e => e.state === 'paid');
  const future = s.all.filter(e => e.state === 'future');
  // An endless commitment has hundreds of instalments ahead; a year of them is plenty.
  const full = c.endless ? [...paid, ...s.open, ...future.slice(0, 12)] : s.all;
  const short = [...paid.slice(-AROUND), ...s.open, ...future.slice(0, AROUND)];
  const shown = (showAll ? full : short).slice().sort((a, b) => a.k - b.k);
  const row = e => {
    const what = e.state === 'paid'
      ? `${t.paidLine(date(e.paidOn, c.calendar))}${Math.abs(e.paidAmount - e.amount) > 0.005 ? ` — ${t.wasDue(money(e.amount, cur, true))}` : ''}`
      : e.state === 'open' ? (c.marks?.[e.k] === 'unpaid' ? t.markedUnpaid : t.stateOpen) : t.waiting;
    return `<li><button type="button" class="sched ${e.state}" data-act="row" data-k="${e.k}">
      <span class="st" aria-hidden="true">${e.state === 'paid' ? '✓' : e.state === 'open' ? '!' : ''}</span>
      <span class="pay-what">${c.once ? '' : `${num(e.k + 1)}. `}${date(e.day, c.calendar)}<small>${what}</small></span>
      <b><bdi>${money(e.state === 'paid' ? e.paidAmount : e.amount, cur, true)}</bdi></b>
    </button></li>`;
  };
  return `<h3 class="form-group">${t.scheduleTitle}</h3>
    <p class="hint">${t.tapHint}</p>
    <ul class="pays">${shown.map(row).join('')}</ul>
    ${shown.length < full.length ? `<button type="button" class="linkish" data-act="all">${t.showAll(num(full.length))}</button>` : ''}`;
}

function renderExtras(c, cur) {
  const { t, money, date } = state.I;
  if (!c.extra?.length) return '';
  return `<h3 class="form-group">${t.extrasTitle}</h3><ul class="pays">${c.extra.map((e, i) => `<li class="extra">
      <span class="pay-what">${date(dayFromISO(e.on), c.calendar)}<small>${e.effect === 'payment' ? t.effectPayment : t.effectTerm}</small></span>
      <b><bdi>${money(e.amount, cur, true)}</bdi></b>
      <button type="button" class="icon pay-del" data-act="del-extra" data-i="${i}" aria-label="${esc(t.remove)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </li>`).join('')}</ul>`;
}

export function initDetails() {
  $('detailsBody').addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const k = +act.dataset.k;
    if (act.dataset.act === 'all') { showAll = true; renderDetails(); }
    if (act.dataset.act === 'history') openHistory(detailId);
    if (act.dataset.act === 'image') {
      const c = findC(detailId);
      const sheet = openSheet(state.I.t.imageAlt);
      sheet.innerHTML = `<img class="full" src="${c.image}" alt="${esc(state.I.t.imageAlt)}">`;
    }
    if (act.dataset.act === 'pay') openPayment(detailId, k, { paying: true });
    if (act.dataset.act === 'row') openPayment(detailId, k);
    if (act.dataset.act === 'del-extra') {
      const { t, money, date } = state.I;
      const c = findC(detailId);
      const x = c.extra[+act.dataset.i];
      if (!confirm(t.confirmDelExtra(money(x.amount, curOf(c), true), date(dayFromISO(x.on), c.calendar)))) return;
      c.extra = c.extra.filter((_, i) => i !== +act.dataset.i);
      actions.persist();
      actions.render();
    }
  });
}
