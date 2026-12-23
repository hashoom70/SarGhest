// The home screen: totals, what is due this month, what slipped from earlier months, and the list.

import { tracked, categoryOf, CATEGORIES } from './tracking.js';
import { allRows, homeSections, total, valueOf } from './report.js';
import { state, $, esc, curOf, CATEGORY_ICON, dueIn, catIcon } from './ui.js';
import { openPayment } from './paysheet.js';

export const filter = { q: '', cat: 'all' };
let lateAll = false; // "Show more" on the overdue list
export const view = { hottest: null };

const matches = c => (filter.cat === 'all' || categoryOf(c) === filter.cat)
  && (!filter.q || c.name.toLowerCase().includes(filter.q.toLowerCase()));

export const currencyOrder = set =>
  [...set].sort((a, b) => (b === state.doc.prefs.currency) - (a === state.doc.prefs.currency) || a.localeCompare(b));

/** "1,200 Toman + 30 USD": totals per currency. */
function sumText(rows) {
  const { money } = state.I;
  const by = new Map();
  for (const r of rows) by.set(curOf(r.c), (by.get(curOf(r.c)) || 0) + valueOf(r));
  return currencyOrder(by.keys()).map(cur => money(by.get(cur), cur, true)).join(' + ');
}

export function renderHome() {
  const { doc, I, todayN } = state;
  const { t } = I;
  const all = doc.commitments;
  $('filters').hidden = !all.length;
  $('catChips').innerHTML = ['all', ...CATEGORIES.filter(c => c === filter.cat || all.some(x => categoryOf(x) === c))].map(c =>
    `<button type="button" class="chip${filter.cat === c ? ' on' : ''}" data-cat="${c}" aria-pressed="${filter.cat === c}">${c === 'all' ? esc(t.all) : `${CATEGORY_ICON[c]} ${esc(t.cat[c])}`}</button>`).join('');
  $('search').placeholder = t.searchPh;
  $('search').setAttribute('aria-label', t.searchPh);

  const rows = all.map(c => ({ c, cur: curOf(c), s: tracked(c, todayN) }))
    .sort((a, b) => (a.s.done - b.s.done) || (a.s.done ? b.s.end - a.s.end : a.s.end - b.s.end));
  const shown = rows.filter(r => matches(r.c));

  $('summary').innerHTML = summary(rows);
  const priced = rows.filter(r => !r.s.done && r.c.apr);
  view.hottest = priced.length > 1 ? Math.max(...priced.map(r => r.c.apr)) : null;

  const today = allRows(shown.map(r => r.c), todayN);
  const sec = homeSections(today, todayN, doc.prefs.displayCalendar);
  $('sections').innerHTML = all.length ? late(sec.overdue) + month(sec) : '';

  $('listTitle').hidden = !all.length;
  $('listTitle').textContent = t.allTitle;
  $('list').innerHTML = shown.length ? shown.map(r => row(r)).join('') : all.length ? `<p class="hint">${t.noMatch}</p>` : '';
  $('foot').textContent = all.length ? t.foot : '';
}

function summary(rows) {
  const { t, money, monthYear } = state.I;
  if (!rows.length) return `<div class="empty"><h1>${t.emptyTitle}</h1><p>${t.emptyHint}</p></div>`;
  // Endless commitments (bills, subscriptions) have no balance to count down.
  const active = rows.filter(r => !r.s.done && !r.c.endless);
  const groups = new Map();
  for (const { cur, s, c } of active) {
    const g = groups.get(cur) || { principal: 0, owed: 0, interest: 0, monthly: 0 };
    g.principal += s.principal; g.owed += s.owed; g.interest += s.interest;
    if (!c.once) g.monthly += s.monthly;
    groups.set(cur, g);
  }
  const order = currencyOrder(groups.keys());
  const end = active.length ? Math.max(...active.map(r => r.s.end)) : null;
  const totals = order.map((cur, i) => {
    const g = groups.get(cur);
    const interest = g.interest >= 0.5 ? money(g.interest, cur) : '';
    return `<p class="total${i ? ' more' : ''}">${money(g.owed, cur, true)}</p>
      ${interest ? `<p class="sub">${esc(t.totalSub(interest, money(g.principal, cur, true)))}</p>` : ''}`;
  }).join('');
  const monthly = order.filter(c => groups.get(c).monthly > 0);
  return `<h1>${t.totalTitle}</h1>
    ${active.length ? totals : `<p class="total">${t.allDone}</p>`}
    <div class="facts">
      ${monthly.length ? `<div>${monthly.map(c => `<b>${money(groups.get(c).monthly, c, true)}</b>`).join('')}<span>${t.monthlyFact}</span></div>` : ''}
      ${end != null ? `<div><b>${monthYear(end)}</b><span>${t.endFact}</span></div>` : ''}
    </div>`;
}

/** One instalment due on the home screen, with the Pay button when it is unpaid. */
function dueRow(r, { dateOnly = false } = {}) {
  const { t, money, date } = state.I;
  const c = r.c;
  const paid = r.state === 'paid';
  const sub = paid ? t.paidLine(date(r.paidOn, c.calendar)) : `${t.dueOnShort(date(r.day, c.calendar))} · ${dueIn(r.day)}${c.marks?.[r.k] === 'unpaid' ? ` · ${t.markedUnpaid}` : ''}`;
  return `<li class="due ${paid ? 'done' : r.state}">
    <button type="button" class="due-main" data-row data-id="${esc(c.id)}" data-k="${r.k}">
      <span class="ic" aria-hidden="true">${catIcon(c)}</span>
      <span class="due-what"><b>${esc(c.name)}</b><small>${sub}</small></span>
      <b class="due-amt"><bdi>${money(valueOf(r), curOf(c), true)}</bdi></b>
    </button>
    ${paid ? '' : `<button type="button" class="mark" data-pay data-id="${esc(c.id)}" data-k="${r.k}">${t.payBtn}</button>`}
  </li>`;
}

const LATE_SHOWN = 6;

function late(rows) {
  const { t, num } = state.I;
  if (!rows.length) return '';
  const list = lateAll ? rows : rows.slice(0, LATE_SHOWN);
  return `<div class="block late">
    <h2>${t.lateTitle(num(rows.length))}</h2>
    <p class="sub">${sumText(rows)}</p>
    <ul class="dues">${list.map(r => dueRow(r)).join('')}</ul>
    ${list.length < rows.length ? `<button type="button" class="linkish" data-more>${t.showMore}</button>` : ''}
  </div>`;
}

function month({ unpaid, paid }) {
  const { t, num, monthYear } = state.I;
  const { todayN, doc } = state;
  const title = t.monthTitle(monthYear(todayN, doc.prefs.displayCalendar));
  if (!unpaid.length && !paid.length) return `<div class="block"><h2>${title}</h2><p class="hint">${t.nothingMonth}</p></div>`;
  const group = (label, list) => list.length ? `<h3>${label} · ${num(list.length)}<span>${sumText(list)}</span></h3><ul class="dues">${list.map(r => dueRow(r)).join('')}</ul>` : '';
  const every = unpaid.length + paid.length;
  return `<div class="block">
    <h2>${title}</h2>
    <p class="sub">${t.monthLine(num(paid.length), num(every))}</p>
    <div class="mini" aria-hidden="true"><i style="inline-size:${(100 * paid.length) / every}%"></i></div>
    ${group(t.monthDue, unpaid)}${group(t.monthPaid, paid)}
  </div>`;
}

/** One compact row on the home screen: what matters at a glance. */
function row({ c, cur, s }) {
  const { t, num, money, monthYear, date } = state.I;
  const category = categoryOf(c);
  const hot = c.apr && c.apr === view.hottest && !s.done;
  let meta, amount = '', bar = '', next = '';
  if (c.endless) {
    meta = s.next != null ? `${t.nextOn(date(s.next, c.calendar))} · ${dueIn(s.next)}` : t.endlessLabel;
    amount = money(s.amount, cur);
  } else if (c.once) {
    meta = s.done ? t.finishedOn(date(s.lastPaid ?? s.firstDay, c.calendar)) : `${t.dueOnShort(date(s.firstDay, c.calendar))} · ${dueIn(s.firstDay)}`;
    amount = s.done ? '' : money(s.owed, cur);
  } else {
    meta = s.done ? t.finishedOn(monthYear(s.end, c.calendar)) : t.leftEnds(num(s.remaining), num(s.total), monthYear(s.end, c.calendar));
    amount = s.done ? '' : money(s.owed, cur);
    bar = `<span class="mini" aria-hidden="true"><i style="inline-size:${(100 * s.paid) / s.total}%"></i></span>`;
    if (!s.done && s.next != null) next = `<span class="lr-next">${esc(t.nextPay(date(s.next, c.calendar), dueIn(s.next)))}</span>`;
  }
  const late = s.open.length ? `<span class="lr-late">${esc(t.openTitle(num(s.open.length)))}</span>` : '';
  return `<button type="button" class="card loan-row${hot ? ' hot' : ''}${s.done ? ' done' : ''}" data-id="${esc(c.id)}">
    <span class="lr-top"><span class="name"><span aria-hidden="true">${catIcon(c)}</span> ${esc(c.name)}</span><span class="lr-amt">${amount}</span></span>
    ${bar}<span class="lr-meta">${esc(meta)}</span>${next}${late}
  </button>`;
}

/** Shrink the big totals to one line; the system font scale can make them wider than the screen. */
export function fitTotals() {
  for (const el of document.querySelectorAll('.total')) {
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    for (let i = 0; i < 6 && el.scrollWidth > el.clientWidth; i++) {
      size *= (el.clientWidth / el.scrollWidth) * 0.98;
      el.style.fontSize = `${size}px`;
    }
  }
}

export function initHome(openDetails, rerender) {
  const onRow = e => {
    const pay = e.target.closest('[data-pay]');
    if (pay) { openPayment(pay.dataset.id, +pay.dataset.k, { paying: true }); return; }
    const due = e.target.closest('[data-row]');
    if (due) { openPayment(due.dataset.id, +due.dataset.k, { details: true }); return; }
    if (e.target.closest('[data-more]')) { lateAll = true; rerender(); return; }
    const card = e.target.closest('[data-id]');
    if (card) openDetails(card.dataset.id);
  };
  $('sections').onclick = onRow;
  $('list').onclick = onRow;
  $('search').oninput = e => { filter.q = e.target.value.trim(); rerender(); };
  $('catChips').onclick = e => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    filter.cat = b.dataset.cat;
    rerender();
  };
}
