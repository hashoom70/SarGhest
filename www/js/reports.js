// Reports: payments by month, totals per category, progress per item, and the CSV and PDF files.

import { CALENDARS, isoFromDay } from './calendars.js';
import { tracked, categoryOf, CATEGORIES } from './tracking.js';
import { allRows, monthly, byCategory, exportRows, toCSV, total, valueOf, monthSummary, recordedLog } from './report.js';
import { paymentRow } from './history.js';
import { shareText } from './store.js';
import { Printer } from './native.js';
import { skipNext } from './lock.js';
import { push } from './nav.js';
import { state, $, esc, curOf, setTitle, select, CATEGORY_ICON } from './ui.js';
import { currencyOrder } from './home.js';

const rep = { cat: 'all', id: 'all', cur: null, table: false, sel: null, recent: 10 };
const BEFORE = 6, AFTER = 5;

export function openReports() {
  rep.sel = BEFORE;
  rep.recent = 10;
  renderReports();
  push($('reports'));
}

/** What the filters leave: the commitments, the currency in use, and every instalment of them. */
function scope() {
  const { doc, todayN } = state;
  const byCat = doc.commitments.filter(c => rep.cat === 'all' || categoryOf(c) === rep.cat);
  const curs = currencyOrder(new Set(byCat.map(curOf)));
  const cur = curs.includes(rep.cur) ? rep.cur : curs.includes(doc.prefs.currency) ? doc.prefs.currency : curs[0];
  const items = byCat.filter(c => curOf(c) === cur && (rep.id === 'all' || c.id === rep.id));
  return { byCat, curs, cur, items, rows: allRows(items, todayN) };
}

export function renderReports() {
  const { doc, I, todayN } = state;
  const { t, num } = I;
  const cal = doc.prefs.displayCalendar;
  const { byCat, curs, cur, items, rows } = scope();
  if (rep.id !== 'all' && !items.some(c => c.id === rep.id)) rep.id = 'all';
  setTitle('reports', t.reportsTitle);

  const present = CATEGORIES.filter(c => doc.commitments.some(x => categoryOf(x) === c));
  const names = byCat.filter(c => curOf(c) === cur).map(c => [c.id, c.name]);
  const filters = `
    <div class="chips" id="repCats">${['all', ...present].map(c =>
      `<button type="button" class="chip${rep.cat === c ? ' on' : ''}" data-rcat="${c}" aria-pressed="${rep.cat === c}">${c === 'all' ? esc(t.all) : `${CATEGORY_ICON[c]} ${esc(t.cat[c])}`}</button>`).join('')}</div>
    <div class="rep-selects">
      <select name="id" aria-label="${esc(t.fWhich)}"><option value="all">${esc(t.allItems)}</option>${names.map(([id, n]) => `<option value="${esc(id)}"${id === rep.id ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
      ${curs.length > 1 ? select('cur', curs.map(c => [c, c === 'IRT' ? t.toman : c]), cur).replace('<select', `<select aria-label="${esc(t.fCurrency)}"`) : ''}
    </div>`;

  if (!doc.commitments.length || !rows.length) {
    $('reportsBody').innerHTML = `${filters}<p class="hint" style="margin-top:20px">${t.noData}</p>`;
    return;
  }

  const money = v => I.money(v, cur, true);
  const paid = rows.filter(r => r.state === 'paid');
  const open = rows.filter(r => r.state === 'open');
  const left = rows.filter(r => r.state !== 'paid' && !r.c.endless);
  const extra = items.reduce((a, c) => a + (c.extra || []).filter(e => e.on <= isoFromDay(todayN)).reduce((x, e) => x + e.amount, 0), 0);
  const mon = monthly(rows, todayN, cal, BEFORE, AFTER);
  if (rep.sel == null || rep.sel >= mon.length) rep.sel = BEFORE;

  const cats = rep.cat === 'all' ? byCategory(rows, todayN, cal, BEFORE, AFTER) : [];
  const finite = items.filter(c => !c.endless && !c.once);

  const now = monthSummary(rows, todayN, cal, 0);
  const nextM = monthSummary(rows, todayN, cal, 1);
  const monthName = m => I.monthYear(CALENDARS[cal].fromParts(m.y, m.m, 1), cal);
  const log = recordedLog(items, todayN);

  $('reportsBody').innerHTML = `${filters}
    <div class="hero">
      <div><span>${esc(t.thisMonth)} • ${esc(monthName(now))}</span><b><bdi>${money(now.sum)}</bdi></b></div>
    </div>
    <h3 class="form-group">${t.monthSummary}</h3>
    <div class="tiles">
      <div><span>${t.monthPaidTile}</span><b><bdi>${money(now.paid)}</bdi></b><small>${esc(monthName(now))}</small></div>
      <div class="${now.nUnpaid ? 'bad' : ''}"><span>${t.monthUnpaidTile}</span><b><bdi>${money(now.unpaid)}</bdi></b><small>${esc(t.upcomingN(num(now.nUnpaid)))}</small></div>
    </div>
    <div class="tile wide-tile"><span>${t.nextMonthTitle}</span><b><bdi>${money(nextM.sum)}</bdi></b><small>${esc(monthName(nextM))}${nextM.nUnpaid ? ` · ${esc(t.upcomingN(num(nextM.nUnpaid)))}` : ''}</small></div>
    <h3 class="form-group">${t.statsTitle}</h3>
    <div class="stats">
      <div><b>${money(total(paid) + extra)}</b><span>${t.statPaid}</span></div>
      <div class="${open.length ? 'bad' : ''}"><b>${money(total(open))}</b><span>${t.statOverdue}${open.length ? ` · ${num(open.length)}` : ''}</span></div>
      <div><b>${money(total(left))}</b><span>${t.statLeft}</span></div>
    </div>
    <div class="rep-head">
      <h3 class="form-group">${t.monthlyTitle}</h3>
      <div class="seg mini-seg" role="radiogroup">
        <label><input type="radio" name="view" value="chart"${rep.table ? '' : ' checked'}><span>${t.chartView}</span></label>
        <label><input type="radio" name="view" value="table"${rep.table ? ' checked' : ''}><span>${t.tableView}</span></label>
      </div>
    </div>
    <p class="hint">${t.chartHint}</p>
    <div class="legend"><span><i class="sw paid"></i>${t.legendPaid}</span><span><i class="sw open"></i>${t.legendUnpaid}</span></div>
    ${rep.table ? monthTable(mon) : `${chart(mon, cal)}<p class="readout" id="readout" aria-live="polite">${readout(mon[rep.sel], cal)}</p>`}
    ${cats.length > 1 ? `<h3 class="form-group">${t.catTitle}</h3>${categoryBars(cats, money)}` : ''}
    ${finite.length ? `<h3 class="form-group">${t.progressTitle}</h3>${progressList(finite)}` : ''}
    ${log.length ? `<h3 class="form-group">${t.recentTitle}</h3>
      <ul class="pays">${log.slice(0, rep.recent).map(p => paymentRow(p, { name: true })).join('')}</ul>
      ${log.length > rep.recent ? `<button type="button" class="linkish" data-more>${esc(t.historyMore(num(log.length - rep.recent)))}</button>` : ''}` : ''}
    <h3 class="form-group">${t.csvBtn} / ${t.pdfBtn}</h3>
    <div class="actions"><button type="button" class="secondary" data-csv>${t.csvBtn}</button><button type="button" class="secondary" data-pdf>${t.pdfBtn}</button></div>
    <p class="hint" style="margin-top:8px">${t.exportNote}</p>`;
}

const niceMax = v => {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map(m => m * p).find(m => m >= v);
};

function readout(m, cal) {
  const { I } = state;
  const { cur } = scope();
  const name = I.monthYear(CALENDARS[cal].fromParts(m.y, m.m, 1), cal);
  return esc(I.t.monthReadout(name, I.money(m.paid, cur, true), I.money(m.unpaid, cur, true)));
}

/** A rectangle with the two upper corners rounded; `r` 0 gives a plain one. */
function bar(x, y, w, h, r) {
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function chart(mon, cal) {
  const { I } = state;
  const { num, compact, plain, t } = I;
  const rtl = I.dir === 'rtl';
  const W = 340, H = 196, AX = rtl ? 70 : 44, EDGE = 6, T = 10, B = 34;
  // The value axis sits at the start of the reading direction, months run the way text does.
  const x0 = rtl ? EDGE : AX, x1 = rtl ? W - AX : W - EDGE;
  const ph = H - T - B;
  const top = niceMax(Math.max(1, ...mon.map(m => m.paid + m.unpaid)));
  const step = (x1 - x0) / mon.length, bw = Math.min(22, step * 0.62);
  const y = v => T + ph - (ph * v) / top;
  const colX = i => (rtl ? x1 - (i + 1) * step : x0 + i * step);
  const grid = [0, top / 2, top].map(v => `<line x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}" class="grid"/>
    <text x="${rtl ? x1 + 6 : x0 - 6}" y="${y(v) + 4}" text-anchor="${rtl ? 'start' : 'end'}" class="axis">${compact(v)}</text>`).join('');
  const cols = mon.map((m, i) => {
    const x = colX(i) + (step - bw) / 2;
    const hp = (ph * m.paid) / top, hu = (ph * m.unpaid) / top;
    const gap = hp > 0 && hu > 0 ? 2 : 0;
    const year = i === 0 || m.m === 1 ? `<text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle" class="axis">${plain(m.y)}</text>` : '';
    return `<g>
      ${i === rep.sel ? `<rect x="${colX(i)}" y="${T}" width="${step}" height="${ph}" class="sel"/>` : ''}
      ${hp > 0 ? `<path d="${bar(x, y(m.paid), bw, Math.max(hp, 1), hu > 0 ? 0 : 4)}" class="c-paid"/>` : ''}
      ${hu > 0 ? `<path d="${bar(x, y(m.paid + m.unpaid), bw, Math.max(hu - gap, 1), 4)}" class="c-open"/>` : ''}
      <text x="${x + bw / 2}" y="${H - B + 14}" text-anchor="middle" class="axis${i === rep.sel ? ' on' : ''}">${num(m.m)}</text>
      ${year}
      <rect x="${colX(i)}" y="${T}" width="${step}" height="${H - T}" class="hit" data-i="${i}" tabindex="0" role="button" aria-label="${readout(m, cal)}"/>
    </g>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(t.monthlyTitle)}">${grid}${cols}</svg>`;
}

function monthTable(mon) {
  const { I } = state;
  const { cur } = scope();
  const cal = state.doc.prefs.displayCalendar;
  return `<table class="rep-table"><thead><tr><th>${I.t.colMonth}</th><th>${I.t.legendPaid}</th><th>${I.t.legendUnpaid}</th></tr></thead><tbody>${mon.map(m => `<tr>
    <td>${esc(I.monthYear(CALENDARS[cal].fromParts(m.y, m.m, 1), cal))}</td>
    <td><bdi>${I.money(m.paid, cur, true)}</bdi></td><td><bdi>${I.money(m.unpaid, cur, true)}</bdi></td></tr>`).join('')}</tbody></table>`;
}

function categoryBars(cats, money) {
  const { t } = state.I;
  const max = Math.max(...cats.map(([, v]) => v), 1);
  return `<ul class="hbars">${cats.map(([c, v]) => `<li>
    <span class="hb-name">${CATEGORY_ICON[c]} ${esc(t.cat[c])}</span>
    <span class="hb-track"><i style="inline-size:${Math.max(2, (100 * v) / max)}%"></i></span>
    <b><bdi>${money(v)}</bdi></b></li>`).join('')}</ul>`;
}

function progressList(items) {
  const { t, num, money } = state.I;
  const { todayN } = state;
  return `<ul class="hbars prog">${items.map(c => {
    const s = tracked(c, todayN);
    return `<li><span class="hb-name">${esc(c.name)}</span>
      <span class="hb-track"><i style="inline-size:${(100 * s.paid) / s.total}%"></i></span>
      <b>${t.of(num(s.paid), num(s.total))}</b>
      <small>${t.statPaid}: <bdi>${money(s.paidTotal, curOf(c), true)}</bdi></small></li>`;
  }).join('')}</ul>`;
}

// --- files -------------------------------------------------------------------------

const ymd = (n, cal) => {
  const p = CALENDARS[cal].toParts(n);
  return `${p.y}/${String(p.m).padStart(2, '0')}/${String(p.d).padStart(2, '0')}`; // Latin digits: spreadsheets read them
};
const round = v => Math.round(v * 100) / 100;

function csvText() {
  const { t } = state.I;
  const cal = state.doc.prefs.displayCalendar;
  const { rows, cur } = scope();
  const lines = exportRows(rows, state.todayN).map(r => [
    r.c.name, t.cat[r.category], r.c.once ? '' : r.k + 1, ymd(r.day, cal), round(r.amount), t.st[r.state],
    r.state === 'paid' ? ymd(r.paidOn, cal) : '', r.state === 'paid' ? round(r.paidAmount) : '', cur,
  ]);
  return toCSV(t.csvCols, lines);
}

function pdfHtml() {
  const { I, todayN, doc } = state;
  const { t, money, date, monthYear } = I;
  const cal = doc.prefs.displayCalendar;
  const { rows, cur, items } = scope();
  const shown = exportRows(rows, todayN).slice(0, 600);
  const mon = monthly(rows, todayN, cal, BEFORE, AFTER);
  const cell = v => `<td>${v}</td>`;
  return `<!doctype html><html lang="${I.lang}" dir="${I.dir}"><head><meta charset="utf-8"><title>${esc(t.pdfTitle)}</title><style>
    body{font-family:sans-serif;font-size:12px;color:#111;margin:0}
    h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 6px}p{margin:0 0 4px;color:#444}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:4px 6px;text-align:start}th{background:#eee}
    tr{page-break-inside:avoid}.paid{color:#1a6b3a}.open{color:#b3261e}
  </style></head><body>
    <h1>${esc(t.app)} — ${esc(t.pdfTitle)}</h1>
    <p>${esc(t.pdfDate(date(todayN, cal)))}</p>
    <p>${esc(items.map(c => c.name).join('، '))}</p>
    <h2>${esc(t.monthlyTitle)}</h2>
    <table><tr><th>${esc(t.colMonth)}</th><th>${esc(t.legendPaid)}</th><th>${esc(t.legendUnpaid)}</th></tr>${mon.map(m => `<tr>${
      cell(esc(monthYear(CALENDARS[cal].fromParts(m.y, m.m, 1), cal)))}${cell(money(m.paid, cur, true))}${cell(money(m.unpaid, cur, true))}</tr>`).join('')}</table>
    <h2>${esc(t.scheduleTitle)}</h2>
    <table><tr>${[t.csvCols[0], t.csvCols[1], t.csvCols[2], t.csvCols[3], t.csvCols[4], t.csvCols[5], t.csvCols[6], t.csvCols[7]].map(h => `<th>${esc(h)}</th>`).join('')}</tr>${shown.map(r => `<tr>
      ${cell(esc(r.c.name))}${cell(esc(t.cat[r.category]))}${cell(r.c.once ? '' : I.num(r.k + 1))}${cell(esc(date(r.day, cal)))}${cell(money(r.amount, cur, true))}
      <td class="${r.state === 'paid' ? 'paid' : r.state === 'open' ? 'open' : ''}">${esc(t.st[r.state])}</td>
      ${cell(r.state === 'paid' ? esc(date(r.paidOn, cal)) : '')}${cell(r.state === 'paid' ? money(r.paidAmount, cur, true) : '')}</tr>`).join('')}</table>
  </body></html>`;
}

async function exportPdf() {
  const html = pdfHtml();
  const name = `sarghest-report-${isoFromDay(state.todayN)}`;
  if (Printer) {
    skipNext();
    await Printer.print({ html, name });
    return;
  }
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;inset-inline-start:-9999px;inline-size:800px;block-size:600px;border:0';
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.append(frame);
}

export function initReports() {
  const body = $('reportsBody');
  body.addEventListener('click', async e => {
    const { t } = state.I;
    if (e.target.closest('[data-more]')) { rep.recent += 20; renderReports(); return; }
    const cat = e.target.closest('[data-rcat]');
    if (cat) { rep.cat = cat.dataset.rcat; rep.id = 'all'; renderReports(); return; }
    const hit = e.target.closest('.hit');
    if (hit) {
      rep.sel = +hit.dataset.i;
      renderReports();
      body.querySelector(`.hit[data-i="${rep.sel}"]`)?.focus({ preventScroll: true });
      return;
    }
    try {
      if (e.target.closest('[data-csv]')) {
        skipNext();
        await shareText(`sarghest-report-${isoFromDay(state.todayN)}.csv`, csvText(), 'text/csv');
      }
      if (e.target.closest('[data-pdf]')) await exportPdf();
    } catch (err) {
      if (!/cancel/i.test(String(err?.message ?? err))) alert(e.target.closest('[data-pdf]') ? t.printFailed : t.exportFailed);
    }
  });
  body.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('hit')) { e.preventDefault(); e.target.dispatchEvent(new Event('click', { bubbles: true })); }
  });
  body.addEventListener('change', e => {
    if (e.target.name === 'id') rep.id = e.target.value;
    else if (e.target.name === 'cur') rep.cur = e.target.value;
    else if (e.target.name === 'view') rep.table = e.target.value === 'table';
    else return;
    renderReports();
  });
}
