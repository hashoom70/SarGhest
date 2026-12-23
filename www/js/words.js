// A whole number as words, for the amount fields: 50000000 -> "پنجاه میلیون" / "fifty million".
// Pure. Returns '' for anything that is not a non-negative whole number the page can show exactly.

const FA_ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده', 'یازده', 'دوازده', 'سیزده', 'چهارده',
  'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const FA_TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const FA_HUNDREDS = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const FA_SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون', 'کوادریلیون'];

const EN_ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_SCALES = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion'];

/** 1..999 in Persian: "صد و بیست و سه". */
function faGroup(n) {
  const h = Math.floor(n / 100), r = n % 100;
  const out = [];
  if (h) out.push(FA_HUNDREDS[h]);
  if (r < 20) { if (r) out.push(FA_ONES[r]); }
  else {
    out.push(FA_TENS[Math.floor(r / 10)]);
    if (r % 10) out.push(FA_ONES[r % 10]);
  }
  return out.join(' و ');
}

/** 1..999 in English: "one hundred twenty-three". */
function enGroup(n) {
  const h = Math.floor(n / 100), r = n % 100;
  const out = [];
  if (h) out.push(`${EN_ONES[h]} hundred`);
  if (r < 20) { if (r) out.push(EN_ONES[r]); }
  else out.push(r % 10 ? `${EN_TENS[Math.floor(r / 10)]}-${EN_ONES[r % 10]}` : EN_TENS[Math.floor(r / 10)]);
  return out.join(' ');
}

export function numberWords(n, lang = 'fa') {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) return '';
  const fa = lang === 'fa';
  if (n === 0) return fa ? 'صفر' : 'zero';
  const groups = [];
  for (let rest = n, i = 0; rest > 0; rest = Math.floor(rest / 1000), i++) {
    const g = rest % 1000;
    if (!g) continue;
    if (fa) groups.unshift(i === 1 && g === 1 ? FA_SCALES[1] : `${faGroup(g)}${i ? ` ${FA_SCALES[i]}` : ''}`);
    else groups.unshift(`${enGroup(g)}${i ? ` ${EN_SCALES[i]}` : ''}`);
  }
  return groups.join(fa ? ' و ' : ' ');
}
