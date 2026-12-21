# سرِ قسط · SarGhest

برنامهٔ متن‌باز و کاملاً آفلاین یادآور اقساط برای اندروید.

- یادآور ماندگار روز سررسید (ساعت ۹) با «پرداخت شد»، «پرداخت نشد» و «تعویق» (۱ روز، ۷ روز، ۲ هفته، ۳ هفته)
- مشخصات وام: تعداد اقساط، تاریخ قسط اول و آخر، کل بازپرداخت، مبلغ هر قسط، پرداخت‌شده و مانده
- بدون دسترسی به اینترنت

## Credits and licence

Based on [Ghest](https://github.com/margani/ghest) by margani (version 1.0.10), licensed
GPL-3.0-only; this project keeps that licence. Changes made in December 2026: instalment
reminders, paid / not paid tracking, loan details list, new name and icon, build workflow.

Bundled: Vazirmatn font (SIL OFL 1.1), jalaali-js (MIT).

## Build

GitHub Actions (`.github/workflows/build.yml`) builds the APK and attaches it to a release.
Locally: JDK 21 and the Android SDK, then `npm ci && npm run apk`.

The APK is signed with a public debug key (`android/app/debug.keystore`) so that updates
install over each other. Only install APKs from this repository's releases.
