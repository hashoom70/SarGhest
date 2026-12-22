# سرِ قسط · SarGhest

برنامهٔ متن‌باز و کاملاً آفلاین برای یادآوری و پیگیری اقساط و پرداخت‌ها در اندروید. بدون دسترسی به اینترنت.

## امکانات

- **تقویم شمسی واقعی**: انتخابگر تاریخ شمسی (بدون تاریخ میلادی)، پیش‌فرض فارسی و شمسی؛ میلادی و قمری هم هست.
- **دسته‌بندی**: وام و قسط، قبض، بیمه، چک، اشتراک، پرداخت عمومی.
- **پرداخت یک‌باره** (مثل چک) و **بدون تاریخ پایان** (مثل قبض و اشتراک).
- **مبلغ متغیر**: مبلغ سررسید هر پرداخت را جدا (یا «از این پرداخت به بعد») عوض کن؛ برای سودی که آخر سال اضافه می‌شود.
- **مبلغ و تاریخ واقعی هر پرداخت** جدا از وضعیت «پرداخت شد».
- **یادآور ماندگار** با «پرداخت شد»، «پرداخت نشد» و «تعویق» (۱ روز، ۷ روز، ۲ هفته، ۳ هفته).
- **یادآوری جدا برای هر قسط**: هنگام ثبت یا ویرایش هر مورد چند زمان را با هم انتخاب کن (روز سررسید، ۱، ۲، ۳، ۵، ۷ یا ۱۴ روز قبل) و ساعتش را بگذار؛ در هر زمان یک یادآور تازه می‌آید. تنظیمات برنامه فقط پیش‌فرضِ موردهای تازه است.
- **تاریخچهٔ پرداخت** برای هر مورد: تاریخ پرداخت، تاریخ ثبت، مبلغ و حذف؛ و فهرست آخرین پرداخت‌ها در گزارش.
- **یادداشت و تصویر پیوست** (اختیاری) برای هر مورد؛ تصویر روی خود گوشی کوچک می‌شود و در پشتیبان هم می‌آید.
- **ویجت صفحهٔ اصلی** گوشی: تعداد پرداخت‌های معوق و سررسیدهای بعدی.
- **صفحهٔ اول**: پرداخت‌های این ماه (پرداخت‌شده و نشده)، بخش جدا برای معوق ماه‌های قبل، جست‌وجو و فیلتر دسته.
- **نمودار و گزارش**: خلاصهٔ این ماه، پیش‌بینی ماه آینده، روند پرداخت ماهانه، جمع هر دسته و پیشرفت هر وام، برای همه یا هر دسته و هر مورد جدا؛ خروجی **CSV** و **PDF**.
- **مشخصات وام**: تعداد اقساط، قسط اول و آخر، کل بازپرداخت، مبلغ هر قسط، پرداخت‌شده و مانده.
- **قفل PIN و اثر انگشت یا چهره** (با کتابخانهٔ AndroidX Biometric؛ اندروید ۶ به بالا، هر چه گوشی پشتیبانی کند). روشن کردن آن یک بار تأیید می‌خواهد و اگر چیزی ثبت نشده باشد دکمهٔ رفتن به تنظیمات گوشی هست.
- **تم** روشن، تیره، مشکی یا مثل سیستم، با چند رنگ آماده و رنگ دلخواه.
- پشتیبان‌گیری و بازیابی، پاک کردن همهٔ اطلاعات، و بخش ارتباط با ما (mrkave24@gmail.com).

## Credits and licence

Based on [Ghest](https://github.com/margani/ghest) by margani (version 1.0.10), licensed
GPL-3.0-only; this project keeps that licence. Changes since: instalment reminders and
tracking, categories, one-off and open-ended payments, variable amounts with actual amount and
date, per-item reminders (several times before the due date), payment history, notes and a
picture per item, a Solar Hijri date picker, reports and charts, CSV and PDF export, a home
screen widget, PIN and fingerprint/face lock, themes, new name and icon, build workflow.

Bundled: Vazirmatn font (SIL OFL 1.1), jalaali-js (MIT).

## Notes

- Updating from 1.0.0: the app switches to Persian and Solar Hijri once. A commitment that was
  Gregorian keeps its first payment date and takes its pay day from that date in Solar Hijri.
- The PIN is kept hashed, apart from the backup file; the backup does not contain it. If it is
  forgotten, erasing the app's data is the only way back in.
- The fingerprint is checked by Android and only answers yes or no to the app.
- Exact reminder times use the alarm permission Android grants to the app; without it a reminder
  can come a few minutes late.

## Build

GitHub Actions (`.github/workflows/build.yml`) builds the APK and attaches it to a release.
Locally: JDK 21 and the Android SDK, then `npm ci && npm run apk`. Tests: `npm test`.

The APK is signed with a public debug key (`android/app/debug.keystore`) so that updates
install over each other. Only install APKs from this repository's releases.
