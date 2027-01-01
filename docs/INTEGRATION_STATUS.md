# وضعیت یکپارچه‌سازی و محیط‌ها — SalonOS

> Snapshot خواندنی GitHub: 2027-01-01  
> این سند وضعیت را از شواهد قابل مشاهده در GitHub ثبت می‌کند. وضعیت VPS، Supabase و Production در مواردی که صریحاً «تأییدنشده» آمده، از این snapshot قابل اثبات نیست.

## 1. مرجع فعلی کد و PR

| مورد | مقدار | وضعیت |
|---|---|---|
| Repository | jabery123/glowtime-matchmaker | عمومی؛ دسترسی خواندن/نوشتن GitHub متصل است |
| Default branch | main | SHA مشاهده‌شده: 4244136؛ محتوای سند مادر در این branch پیدا نشد؛ مرجع اجرایی تلقی نشود |
| خط مبنای یکپارچه‌سازی اخیر | integration/phase1-pr22-pr23 | HEAD: 0c35cf54b0fff0b42cc322f2fcd10dfd64caaa2e |
| PR یکپارچه | #24 | Draft، باز، Merge نشده |
| Base PR #24 | preview/salonos-orchid-integration | SHA: e6b41a0be6f19f279c31ccbedf72c2ab83daa6c4 |
| فاصله PR #24 از Preview | 10 commits ahead، صفر behind | مقایسه مستقیم GitHub |
| شاخه Preview | preview/salonos-orchid-integration | ref به e6b41a0 در بررسی GitHub resolve شد |
| شاخه مستندات این مأموریت | docs/salonos-operating-system-2027-01-01 | PR #25 باز و Draft به مقصد integration/phase1-pr22-pr23؛ HEAD: live PR #25 head (verify from GitHub before next work) |

**قانون:** تا زمانی که PR #24 پذیرفته و ادغام نشده، تغییرات آن در Preview/VPS موجود فرض نشود. هیچ Merge یا Deploy در این مأموریت انجام نشده است.

## 2. PRهای باز مشاهده‌شده

| PR | Branch | وضعیت | تصمیم/اقدام |
|---|---|---|---|
| #14 | task/mobile-identity-otp-migration | Draft، باز، 15 commit، 66 فایل | مسیر OTP سخت‌گیرانه با سیاست فعلی مالک تعارض دارد؛ فعلاً کاندیدای انتقال انتخابی فقط پس از تصمیم SMS/هویت |
| #21 | docs/refresh-master-roadmap-2026-12-31 | Draft، باز، 5 commit، 5 فایل | اسناد قدیمی‌تر را به‌روز می‌کند؛ با اسناد جدید و PR24 تطبیق داده شود؛ ادغام خودکار نشود |
| #22 | task/phase1-auth-digits-booking-hardening | باز، غیر Draft، 6 commit، 13 فایل | تغییرات 0021 و ارقام؛ در PR24 یکپارچه شده؛ بعد از تأیید PR24 باید با توضیح بسته شود |
| #23 | task/phase1-homepage-content-management | Draft، باز، 4 commit، 14 فایل | HOME-CMS؛ در PR24 یکپارچه شده؛ بعد از تأیید PR24 باید با توضیح بسته شود |
| #24 | integration/phase1-pr22-pr23 | Draft، باز، 10 commit، 32 فایل | شاخه یکپارچه کد برای پذیرش؛ شامل 0021، 0022 و اصلاحات مرتبط |
| #25 | docs/salonos-operating-system-2027-01-01 | Draft، باز، 13 فایل؛ head/mergeability از PR زنده بررسی شود | اسناد حاکمیتی/منطق محصول؛ مقصد integration/phase1-pr22-pr23؛ بدون تغییر کد اجرایی |

تعداد ahead/behind و SHA از اطلاعات فعلی PR #24 و مقایسه GitHub ثبت شده است. وضعیت CI باید با run واقعی همان SHA اثبات شود.

## 3. وضعیت CI

- اجرای workflow روی commit فعلی PR24 یعنی 0c35cf54: run 53002332429 با نتیجه failure. Job اصلی: Vitest موفق، Production build موفق، TypeScript ناموفق؛ PGlite و ESLint به‌دلیل توقف TypeScript skip شدند. خطا: src/lib/registration.server.ts(35,25): TS2322 — مقدار review_required در نوع خروجی مجاز نیست. این خطا از log واقعی Actions خوانده شد.
- گزارش Hark در تاریخ 2026-12-31 درباره runهای قرمز/خطای TypeScript باید با صفحه Actions و SHA دقیق تطبیق داده شود؛ این snapshot به‌تنهایی آن را نه تأیید و نه رد می‌کند.
- CI موفق commit قدیمی‌تر، اثبات سبز بودن HEAD فعلی نیست.
- اجرای مجدد CI فقط در صورت تغییر کد/نیاز پذیرش یا پس از رفع خطای مشخص انجام شود؛ تکرار بی‌دلیل ممنوع است.

## 4. Migration و محیط‌ها

| Migration | وضعیت ثبت‌شده در اسناد/گزارش قبلی | وضعیت در این snapshot |
|---|---|---|
| 0000–0018 | پایه پروژه؛ قبلاً در Staging تطبیق شده | از نو روی دیتابیس query نشده |
| 0019 | ثبت‌شده در Staging طبق اسناد | از نو query نشده |
| 0020 | ثبت‌شده در Staging طبق اسناد | از نو query نشده |
| 0021 | در PR24 و journal؛ اجرا نشده طبق گزارش‌های اخیر | اجرای واقعی Staging/Production در این snapshot تأیید نشده |
| 0022 | در PR24 و journal؛ اجرا نشده طبق گزارش‌های اخیر | اجرای واقعی Staging/Production در این snapshot تأیید نشده |

- Supabase Staging ref در اسناد قبلی: hafrlbsrjbusxciaidjb.
- هیچ Migration، SQL تغییردهنده، Auth setting یا Secret در این مأموریت اجرا/تغییر نشده است.
- وضعیت Production در این snapshot بررسی نشده است.
- Migrationهای 0021 و 0022 نباید صرفاً به‌دلیل وجود در branch یا CI به محیط واقعی اعمال‌شده تلقی شوند.

## 5. قابلیت‌های کلیدی مرتبط با خط مبنا

| قابلیت | محل/وضعیت کد | وضعیت محیط/پذیرش |
|---|---|---|
| ورود موبایل/رمز و نرمال‌سازی ارقام | تغییرات در PR24 | تست/پذیرش runtime فعلی نیازمند اثبات |
| کنترل ظرفیت ایستگاه و cleanup تا پایان ساعت | Migration 0021 در PR24 | Staging اعمال نشده طبق گزارش؛ موتور پیشنهاد هنوز station-aware نیست |
| کنترل هم‌پوشانی مشتری حساب‌دار | Migration 0021 در PR24؛ مهمان‌ها از قید فعلی مستثنا هستند | نیازمند تصمیم رزرو برای دیگران؛ محیط واقعی تأیید نشده |
| CMS صفحه اصلی | route و server functions در PR24، Migration 0022 | در شاخه موجود؛ روی VPS اثبات نشده؛ مسیر /admin/homepage در گزارش Hark روی VPS 404 بوده |
| CRM | پایه PR20/0020 و feature flag | فعال‌بودن runtime باید با build/env و DB بررسی شود |
| مدیریت پنل مرکزی | بخشی از کد در شاخه‌ها | هر route فقط پس از بررسی runtime قابل ادعاست |
| تصاویر سالن‌ها | گزارش قبلی: تصویرهای hardcoded/تکراری و داده آزمایشی | رفع کامل در runtime اثبات نشده؛ ممنوعیت‌های پروتکل لازم‌الاجرا هستند |

## 6. محیط استقرار

- سابقه مستند قبلی، Preview را به Arvan VPS متصل می‌داند.
- Hark در گزارش 2026-12-31، VPS را روی e6b41a0 گزارش کرده؛ این با base SHA PR24 هم‌راستاست.
- در این snapshot دسترسی مستقیم به متادیتای deployment یا خود VPS برای اثبات commit در حال اجرا انجام نشده است.
- بنابراین وضعیت دقیق runtime VPS: **نیازمند تأیید مستقیم deployment metadata یا endpoint/build SHA**.
- Production: **بررسی نشده**.
- هیچ ادعایی درباره وجود قابلیت جدید در نسخه مستقر مجاز نیست تا SHA و مسیر واقعی تأیید شوند.

## 7. تناقضات اسناد که باید اصلاح شوند

1. سربرگ فعلی Master Plan هنوز شاخه مرجع قدیمی integration/salonos-clean-consolidated و HEAD قدیمی را نام می‌برد، در حالی که بخش 0.1 خود همان سند integration/phase1-pr22-pr23 را با SHA دیگری مرجع می‌داند.
2. Master Plan در بخش 0.1، SHA 648662 را نوشته؛ HEAD فعلی PR #24 طبق GitHub برابر 0c35cf54 است.
3. ادعای CI سبز در متن Master Plan باید با وضعیت run روی 0c35cf54 تطبیق داده شود؛ combined status فعلاً خالی برگشت.
4. branch main به‌عنوان default branch گزارش می‌شود، اما سند مادر از آن خوانده نشد؛ محتوای واقعی و جایگاه آن باید در مرحله branch cleanup مشخص شود.
5. شاخه deploy و فایل workflow باید از نظر وجود و یکسانی با Preview مقایسه شوند؛ وجود workflow در مخزن به معنی deploy شدن HEAD فعلی نیست.

## 8. محدودیت‌های این snapshot

- این سند جایگزین query زنده Supabase، deployment metadata یا browser acceptance نیست.
- اطلاعات Staging و VPS که به گزارش‌های قبلی استناد دارند، با برچسب «گزارش قبلی» حفظ شده‌اند.
- هر تغییر وضعیت باید با SHA، محیط، زمان و شاهد مستقیم ثبت شود.
