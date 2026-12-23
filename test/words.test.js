import test from 'node:test';
import assert from 'node:assert/strict';
import { numberWords } from '../www/js/words.js';
import { parseNumber } from '../www/js/i18n.js';
import { BANKS, BANK_IDS, cleanBank, bankLabel, bankBadge } from '../www/js/banks.js';

test('Persian words', () => {
  const fa = n => numberWords(n, 'fa');
  assert.equal(fa(50000000), 'پنجاه میلیون');
  assert.equal(fa(1250000), 'یک میلیون و دویست و پنجاه هزار');
  assert.equal(fa(1000), 'هزار');
  assert.equal(fa(2500), 'دو هزار و پانصد');
  assert.equal(fa(1001000), 'یک میلیون و هزار');
  assert.equal(fa(123), 'صد و بیست و سه');
  assert.equal(fa(100), 'صد');
  assert.equal(fa(19), 'نوزده');
  assert.equal(fa(0), 'صفر');
  assert.equal(fa(3000000000), 'سه میلیارد');
  assert.equal(fa(1000000000000), 'یک تریلیون');
  assert.equal(fa(2400000), 'دو میلیون و چهارصد هزار');
});

test('English words', () => {
  const en = n => numberWords(n, 'en');
  assert.equal(en(50000000), 'fifty million');
  assert.equal(en(1250000), 'one million two hundred fifty thousand');
  assert.equal(en(21), 'twenty-one');
  assert.equal(en(1000), 'one thousand');
  assert.equal(en(0), 'zero');
});

test('no words for what is not a whole non-negative number', () => {
  for (const v of [-5, 1.5, NaN, Infinity, null, undefined, '12', 2 ** 60]) assert.equal(numberWords(v, 'fa'), '');
});

test('amounts grouped by hand are read as typed', () => {
  assert.equal(parseNumber('۵۰/۰۰۰/۰۰۰'), 50000000);
  assert.equal(parseNumber('50/000'), 50000);
  assert.equal(parseNumber('50.000.000'), 50000000);
  assert.equal(parseNumber('50,000,000'), 50000000);
  assert.equal(parseNumber('۵۰٬۰۰۰'), 50000);
  assert.equal(parseNumber('1.234'), 1.234);   // one group of three after a dot stays a decimal
  assert.equal(parseNumber('12.5'), 12.5);
  assert.equal(parseNumber('۱۲٫۵'), 12.5);
  assert.ok(Number.isNaN(parseNumber('50/00')));
  assert.equal(parseNumber(''), null);
});

test('banks: unique ids, names, badges, unknown ids ignored', () => {
  assert.equal(new Set(BANK_IDS).size, BANK_IDS.length);
  assert.ok(BANKS.length >= 20);
  assert.equal(cleanBank('melli'), 'melli');
  assert.equal(cleanBank('other'), 'other');
  assert.equal(cleanBank('nope'), null);
  assert.equal(cleanBank(5), null);
  assert.equal(bankLabel('melli', 'fa'), 'بانک ملی');
  assert.equal(bankLabel('melli', 'en'), 'Melli Bank');
  assert.equal(bankLabel('nope', 'fa'), '');
  assert.equal(bankBadge('mellat', 'fa'), 'م');
  assert.equal(bankBadge('mellat', 'en'), 'M');
});

test('bank search: a few letters, Persian or English', async () => {
  const { findBanks, bankLabel } = await import('../www/js/banks.js');
  const m = findBanks('م');
  assert.deepEqual(m.slice(0, 2), ['melli', 'mellat']);
  assert.ok(m.includes('mellal') && m.includes('maskan') && m.includes('mehr'));
  assert.equal(findBanks('ملل')[0], 'mellal');
  assert.equal(findBanks('بانک ملت')[0], 'mellat');
  assert.deepEqual(findBanks('mel').slice(0, 3), ['melli', 'mellat', 'mellal']);
  assert.equal(findBanks('پست بانک')[0], 'postbank');   // the half-space in پست‌بانک and a plain space are the same
  assert.deepEqual(findBanks('ي'), findBanks('ی'));       // Arabic yeh reads as Persian yeh
  assert.equal(findBanks('  ')[0], 'melli');             // nothing typed: all, in order
  assert.equal(findBanks('zzzz').length, 0);
  assert.equal(findBanks('').length, BANKS.length);
  assert.equal(bankLabel('mellal', 'fa'), 'مؤسسه ملل');
  assert.equal(bankLabel('melli', 'fa'), 'بانک ملی');
});
