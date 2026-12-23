// The banks (and credit institutions) a loan can be taken from, by name only: [id, Persian, English].
// The picker shows a plain badge with the first letter, in the app's own colours; the banks' real
// logos are their trademarks and are not drawn here.

export const BANKS = [
  ['melli', 'ملی', 'Melli'], ['mellat', 'ملت', 'Mellat'], ['tejarat', 'تجارت', 'Tejarat'],
  ['saderat', 'صادرات', 'Saderat'], ['sepah', 'سپه', 'Sepah'], ['refah', 'رفاه کارگران', 'Refah Kargaran'],
  ['maskan', 'مسکن', 'Maskan'], ['keshavarzi', 'کشاورزی', 'Keshavarzi'],
  ['sanat-madan', 'صنعت و معدن', 'Industry and Mine'], ['tosee-saderat', 'توسعه صادرات', 'Export Development'],
  ['tosee-taavon', 'توسعه تعاون', 'Cooperative Development'], ['postbank', 'پست‌بانک', 'Post Bank'],
  ['parsian', 'پارسیان', 'Parsian'], ['pasargad', 'پاسارگاد', 'Pasargad'], ['saman', 'سامان', 'Saman'],
  ['eghtesad-novin', 'اقتصاد نوین', 'Eghtesad Novin'], ['karafarin', 'کارآفرین', 'Karafarin'],
  ['sina', 'سینا', 'Sina'], ['shahr', 'شهر', 'Shahr'], ['day', 'دی', 'Day'], ['ayandeh', 'آینده', 'Ayandeh'],
  ['iran-zamin', 'ایران زمین', 'Iran Zamin'], ['sarmayeh', 'سرمایه', 'Sarmayeh'],
  ['gardeshgari', 'گردشگری', 'Gardeshgari'], ['hekmat', 'حکمت ایرانیان', 'Hekmat Iranian'],
  ['middle-east', 'خاورمیانه', 'Middle East'], ['mehr', 'قرض‌الحسنه مهر ایران', 'Mehr Iran'],
  ['resalat', 'قرض‌الحسنه رسالت', 'Resalat'],
  // Merged into other banks since, but old loans still carry their names.
  ['mellal', 'ملل', 'Mellal'], ['kosar', 'کوثر', 'Kosar'], ['ansar', 'انصار', 'Ansar'],
  ['ghavamin', 'قوامین', 'Ghavamin'], ['mehr-eghtesad', 'مهر اقتصاد', 'Mehr Eghtesad'],
];

// Credit institutions rather than banks.
const INSTITUTIONS = new Set(['mellal', 'kosar', 'ghavamin']);

export const OTHER_BANK = 'other';
export const BANK_IDS = [...BANKS.map(b => b[0]), OTHER_BANK];

/** The id if it names a known bank, otherwise null. */
export const cleanBank = id => (typeof id === 'string' && BANK_IDS.includes(id) ? id : null);

/** "بانک ملی" / "Melli Bank"; the empty string for no bank or an unknown id. */
export function bankLabel(id, lang = 'fa') {
  if (id === OTHER_BANK) return lang === 'fa' ? 'بانک دیگر' : 'Other bank';
  const b = BANKS.find(x => x[0] === id);
  if (!b) return '';
  if (INSTITUTIONS.has(id)) return lang === 'fa' ? `مؤسسه ${b[1]}` : `${b[2]} Credit Institution`;
  return lang === 'fa' ? `بانک ${b[1]}` : `${b[2]} Bank`;
}

/** The short name on the picker's tile: "ملی". */
export function bankShort(id, lang = 'fa') {
  if (id === OTHER_BANK) return lang === 'fa' ? 'دیگر' : 'Other';
  const b = BANKS.find(x => x[0] === id);
  return b ? (lang === 'fa' ? b[1] : b[2]) : '';
}

/** One letter for the badge. */
export const bankBadge = (id, lang = 'fa') => [...bankShort(id, lang)][0] || '';

const norm = s => String(s ?? '').toLowerCase()
  .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ؤ/g, 'و').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
  .replace(/[\u200c\u200f\u064b-\u065f]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * The bank ids matching what was typed, best first: names that start with it, then names with a
 * word that starts with it, then names that contain it. Persian or English; "بانک" in front is ignored.
 * Nothing typed: every bank, in the list's order.
 */
export function findBanks(query) {
  const q = norm(query).replace(/^(بانک|موسسه|bank)\s*/, '');
  if (!q) return BANKS.map(b => b[0]);
  const hits = [];
  BANKS.forEach((b, i) => {
    let best = null;
    for (const name of [norm(b[1]), norm(b[2])]) {
      const rank = name.startsWith(q) ? 0 : name.split(' ').some(w => w.startsWith(q)) ? 1 : name.includes(q) ? 2 : null;
      if (rank !== null && (best === null || rank < best)) best = rank;
    }
    if (best !== null) hits.push([best, i, b[0]]);
  });
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(h => h[2]);
}
