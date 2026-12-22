// Payment history of one commitment: what was paid, when it was paid, when it was recorded.

import { dayFromISO } from './calendars.js';
import { unpay } from './tracking.js';
import { paymentLog } from './report.js';
import { push } from './nav.js';
import { state, actions, $, esc, curOf, findC, setTitle, CATEGORY_ICON } from './ui.js';
import { tracked, categoryOf } from './tracking.js';

let id = null;
let limit = 30;
const STEP = 30;

export const historyId = () => id;

/** One payment as a list row; `name` adds the commitment's name (the report lists several). */
export function paymentRow(p, { name = false, deletable = false } = {}) {
  const { t, money, date } = state.I;
  const c = p.c;
  const cur = curOf(c);
  const sub = p.kind === 'extra' ? t.historyExtra
    : p.recorded && p.at != null ? t.historyRecorded(date(p.at, c.calendar))
    : p.recorded ? '' : t.historyAuto;
  return `<li class="hist">
    <i class="dot${p.recorded ? '' : ' auto'}" aria-hidden="true"></i>
    <span class="pay-what">${name ? `${CATEGORY_ICON[categoryOf(c)]} ${esc(c.name)} · ` : ''}<b>${date(p.on, c.calendar)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
    <b><bdi>${money(p.amount, cur, true)}</bdi></b>
    ${deletable ? `<button type="button" class="icon pay-del" data-del="${p.kind}:${p.kind === 'extra' ? p.i : p.k}" aria-label="${esc(t.historyDel)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5"/></svg></button>` : ''}
  </li>`;
}

export function openHistory(cid) {
  if (cid !== id) limit = STEP;
  id = cid;
  renderHistory();
  push($('history'));
}

export function renderHistory() {
  const c = findC(id);
  if (!c) return;
  const { t, money, num } = state.I;
  const log = paymentLog(c, state.todayN);
  const sum = log.reduce((a, p) => a + p.amount, 0);
  setTitle('history', t.historyTitle);
  const shown = log.slice(0, limit);
  $('historyBody').innerHTML = `
    <p class="hist-name">${CATEGORY_ICON[categoryOf(c)]} ${esc(c.name)}</p>
    <div class="hero">
      <div><span>${esc(t.historyTotal)}</span><b><bdi>${money(sum, curOf(c), true)}</bdi></b></div>
      <em>${esc(t.historyCount(num(log.length)))}</em>
    </div>
    ${log.length ? `<ul class="pays">${shown.map(p => paymentRow(p, { deletable: true })).join('')}</ul>` : `<p class="hint">${esc(t.historyEmpty)}</p>`}
    ${shown.length < log.length ? `<button type="button" class="linkish" data-more>${esc(t.historyMore(num(log.length - shown.length)))}</button>` : ''}`;
}

export function initHistory() {
  $('historyBody').addEventListener('click', e => {
    if (e.target.closest('[data-more]')) { limit += STEP; renderHistory(); return; }
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const c = findC(id);
    if (!c) return;
    const { t, money, date } = state.I;
    const [kind, n] = del.dataset.del.split(':');
    const p = paymentLog(c, state.todayN).find(x => x.kind === kind && (kind === 'extra' ? x.i : x.k) === +n);
    if (!p || !confirm(t.historyDelAsk(money(p.amount, curOf(c), true), date(p.on, c.calendar)))) return;
    if (kind === 'extra') c.extra = c.extra.filter((_, i) => i !== +n);
    else unpay(c, p.k, p.dueDay, state.todayN);
    actions.persist();
    actions.render();
  });
}
