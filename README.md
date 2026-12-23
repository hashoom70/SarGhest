# سرِ قسط · SarGhest

برنامهٔ متن‌باز و کاملاً آفلاین برای یادآوری و پیگیری اقساط و پرداخت‌ها در اندروید. بدون دسترسی به اینترنت.

## امکانات

- **تقویم شمسی واقعی**: انتخابگر تاریخ شمسی (بدون تاریخ میلادی)، پیش‌فرض فارسی و شمسی؛ میلادی و قمری هم هست.
- **دسته‌بندی**: وام بانکی (با انتخاب بانک از فهرست بانک‌های ایرانی: چند حرف از اسمش را بنویس، مثلاً «م» یا «ملل»، و از نتیجه انتخاب کن. لوگوها همراه برنامه نیست؛ اگر خودت فایلشان را در `www/banks/` بگذاری نشان داده می‌شود، راهنما در [docs/bank-logos.md](docs/bank-logos.md))، بدهی (قسط فروشگاه، قرض و سایر بدهی‌ها)، قبض، بیمه، چک، اشتراک، پرداخت عمومی.
- **فرم ثبت ساده**: برای وام فقط مبلغ وام، مبلغ قسط، تعداد و **یک تاریخ** (تاریخ اولین قسط) لازم است و هر ماه همان روز یادآوری می‌شود؛ روز ماه جدا ندارد. مبلغ وام و مبلغ قسط هنگام نوشتن **به حروف** هم نوشته می‌شود («پنجاه میلیون تومان»؛ «۵۰/۰۰۰/۰۰۰» هم خوانده می‌شود). سود، تاریخ دریافت متفاوت، تقویم و شیوهٔ شمارش زیر «گزینه‌های بیشتر» است.
- **اقساط گذشته را می‌پرسد**: اگر اولین قسط گذشته باشد، بعد از ذخیره برای هر قسط گذشته می‌پرسد «پرداخت شد یا نشد» و چیزی را خودش پرداخت‌شده فرض نمی‌کند. جواب‌نداده‌ها در معوق‌ها می‌مانند. با عوض کردن تاریخ اولین قسط، جواب‌ها روی تاریخ خودشان می‌مانند.
- **«۵ روز مانده»**: کنار هر سررسید و قسط بعدی نوشته می‌شود (امروز، فردا، n روز مانده یا n روز گذشته).
- **پرداخت یک‌باره** (مثل چک) و **بدون تاریخ پایان** (مثل قبض و اشتراک).
- **مبلغ متغیر**: مبلغ سررسید هر پرداخت را جدا (یا «از این پرداخت به بعد») عوض کن؛ برای سودی که آخر سال اضافه می‌شود.
- **مبلغ و تاریخ واقعی هر پرداخت** جدا از وضعیت «پرداخت شد».
- **یادآور ماندگار** با «پرداخت شد»، «پرداخت نشد» و «تعویق» (۱ روز، ۷ روز، ۲ هفته، ۳ هفته).
- **یادآوری جدا برای هر قسط**: هنگام ثبت یا ویرایش هر مورد چند زمان را با هم انتخاب کن (روز سررسید، ۱، ۲، ۳، ۵، ۷ یا ۱۴ روز قبل) و ساعتش را بگذار؛ در هر زمان یک یادآور تازه می‌آید. تنظیمات برنامه فقط پیش‌فرضِ موردهای تازه است.
- **تاریخچهٔ پرداخت** برای هر مورد: تاریخ پرداخت، تاریخ ثبت، مبلغ و حذف؛ و فهرست آخرین پرداخت‌ها در گزارش.
- **یادداشت** (اختیاری) برای هر مورد. فایل و عکس پیوست ندارد و برنامه هیچ دسترسی به حافظه، دوربین، میکروفون، مکان یا مخاطبین نمی‌خواهد.
- **ویجت صفحهٔ اصلی** گوشی: تعداد پرداخت‌های معوق و سررسیدهای بعدی.
- **صفحهٔ اول**: پرداخت‌های این ماه (پرداخت‌شده و نشده)، بخش جدا برای معوق ماه‌های قبل، جست‌وجو و فیلتر دسته.
- **نمودار و گزارش**: خلاصهٔ این ماه، پیش‌بینی ماه آینده، روند پرداخت ماهانه، جمع هر دسته و پیشرفت هر وام، برای همه یا هر دسته و هر مورد جدا؛ خروجی **CSV** و **PDF**.
- **مشخصات وام**: تعداد اقساط، قسط اول و آخر، کل بازپرداخت، مبلغ هر قسط، پرداخت‌شده و مانده.
- **قفل با کد ۴ رقمی یا الگو** که هنگام وارد کردن پنهان است: از کد فقط نقطه‌ها پر می‌شوند و از الگو هیچ مسیری کشیده یا نشان داده نمی‌شود. پنج بار اشتباه، وقفهٔ ۳۰ ثانیه‌ای و بعد بیشتر می‌شود.
- **اثر انگشت یا چهره** (با کتابخانهٔ AndroidX Biometric؛ اندروید ۶ به بالا، هر چه گوشی پشتیبانی کند): بعد از گذاشتن قفل، خودکار پیشنهاد می‌شود. اگر گوشی اثر انگشت یا چهره‌ای ثبت نکرده باشد، دلیلش با کد وضعیت اندروید در تنظیمات نوشته می‌شود و دکمهٔ رفتن به تنظیمات گوشی هست.
- **تم** روشن، تیره، مشکی یا مثل سیستم، با چند رنگ آماده و رنگ دلخواه.
- پشتیبان‌گیری و بازیابی، **ورود از فایل CSV** (ستون‌های نام، تاریخ سررسید و مبلغ لازم‌اند؛ دسته، وضعیت، تاریخ و مبلغ پرداخت و واحد پول اختیاری‌اند؛ تاریخ شمسی یا میلادی؛ فایلِ خروجی CSV خود برنامه هم پذیرفته می‌شود)، پاک کردن همهٔ اطلاعات، و بخش ارتباط با ما (mrkave24@gmail.com). ورود CSV فقط اضافه می‌کند و چیزی را جایگزین نمی‌کند؛ ردیف‌هایی که الگوی منظم ندارند به‌صورت پرداخت یک‌باره ثبت می‌شوند.

## Credits and licence

Based on [Ghest](https://github.com/margani/ghest) by margani (version 1.0.10), licensed
GPL-3.0-only; this project keeps that licence. Changes since: instalment reminders and
tracking, categories, one-off and open-ended payments, variable amounts with actual amount and
date, per-item reminders (several times before the due date), payment history, notes, a
Solar Hijri date picker, reports and charts, CSV and PDF export, CSV import, a home screen
widget, a hidden 4-digit code or pattern lock with fingerprint/face, a one-date loan form with
the amount in words, a bank picker and a debts category, questions about past instalments instead
of assuming them paid, "N days left" on every due date, themes, new name and icon, build workflow.

Bundled: Vazirmatn font (SIL OFL 1.1), jalaali-js (MIT).

## Notes

- Updating from 1.0.0: the app switches to Persian and Solar Hijri once. A commitment that was
  Gregorian keeps its first payment date and takes its pay day from that date in Solar Hijri.
- The code or pattern is kept as a salted hash, apart from the backup file; the backup does not
  contain it. If it is forgotten, erasing the app's data is the only way back in. A longer PIN
  from 1.2.0 keeps working until you pick a new lock.
- Picture attachments were removed in 1.3.0. Pictures saved by an older version are deleted from
  the app's data the first time 1.3.0 starts (a backup file made earlier may still hold them).
- The manifest removes the storage, media, camera, microphone, location and contacts permissions,
  and `scripts/check-apk.sh` fails the build if any of them (or INTERNET) is in the final APK.
  Backup, restore and CSV import use Android's system file picker, which needs no permission.
- The fingerprint is checked by Android and only answers yes or no to the app.
- Exact reminder times use the alarm permission Android grants to the app; without it a reminder
  can come a few minutes late.

## Build

GitHub Actions (`.github/workflows/build.yml`) builds the APK and attaches it to a release.
Locally: JDK 21 and the Android SDK, then `npm ci && npm run apk`. Tests: `npm test`.

The APK is signed with a public debug key (`android/app/debug.keystore`) so that updates
install over each other. Only install APKs from this repository's releases.
