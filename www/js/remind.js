// When to remind about an instalment: how many days before it is due (several at once) and at what
// time of day. Each commitment can choose its own; the Settings values are only what a new one
// starts with, and what an old one that never chose falls back to. Pure functions.

export const OFFSETS = [0, 1, 2, 3, 5, 7, 14];
export const MAX_OFFSETS = 8;

/** Whole days 0..30, each once, earliest reminder (most days before) first. */
export function cleanDays(list) {
  return [...new Set((list || []).filter(n => Number.isInteger(n) && n >= 0 && n <= 30))].sort((a, b) => b - a).slice(0, MAX_OFFSETS);
}

/** The app-wide choice. `prefs.remindDays` was a single number before several could be picked. */
export function defaultsOf(prefs) {
  const d = prefs.remindDays;
  return {
    days: cleanDays(Array.isArray(d) ? d : [d ?? 0]),
    hour: prefs.remindHour ?? 9,
    minute: prefs.remindMinute ?? 0,
  };
}

/** What applies to commitment `c`: its own choice, or the app-wide one. */
export function remindOf(c, prefs) {
  const base = defaultsOf(prefs);
  const r = c.remind;
  if (!r) return base;
  return { days: cleanDays(r.days), hour: r.hour ?? base.hour, minute: r.minute ?? base.minute };
}
