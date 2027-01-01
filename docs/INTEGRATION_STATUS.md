# وضعیت یکپارچه‌سازی و محیط‌ها — SalonOS

> Snapshot خواندنی GitHub: 2027-01-01 (به‌روزرسانی پس از ادغام PR #25)  
> این سند وضعیت را از شواهد قابل مشاهده در GitHub ثبت می‌کند. وضعیت VPS، Supabase و Production در مواردی که صریحاً «تأییدنشده» آمده، از این snapshot قابل اثبات نیست.

## 1. مرجع فعلی کد و PR

| مورد | مقدار | وضعیت |
|---|---|---|
| Repository | jabery123/glowtime-matchmaker | عمومی؛ دسترسی خواندن/نوشتن GitHub متصل است |
| Default branch | main | SHA مشاهده‌شده: 4244136؛ محتوای سند مادر در این branch پیدا نشد؛ مرجع اجرایی تلقی نشود |
| خط مبنای یکپارچه‌سازی اخیر | integration/phase1-pr22-pr23 | HEAD snapshot: `3178660e9432469a26bb01dae2df73b1d5ff123e`; fetch live ref before next task |
| PR یکپارچه | #24 | Ready for review، باز، Merge نشده؛ HEAD=3178660e؛ 86 commit ahead / 0 behind نسبت به Preview |
| Base PR #24 | preview/salonos-orchid-integration | SHA: e6b41a0be6f19f279c31ccbedf72c2ab83daa6c4 |
| فاصله PR #24 از Preview | 86 commits ahead، صفر behind | مقایسه مستقیم GitHub پس از ادغام اسناد و Phase 3 spec |
| شاخه Preview | preview/salonos-orchid-integration | ref به e6b41a0 در بررسی GitHub resolve شد |
| PR اسناد/حاکمیت | #25 | با موفقیت در integration ادغام شد؛ merge commit `760ef10e645900dfbc97e9d77dcdc584406d0a2b`؛ شاخه موقت مستندات هنوز موجود و حذف‌نشده است |

**قانون:** PR #25 فقط در شاخه integration ادغام شده است. PR #24 هنوز Draft و Merge‌نشده است؛ هیچ‌یک از تغییرات آن در Preview/VPS موجود فرض نشود. هیچ Deploy یا Migration محیطی انجام نشده است.

## 2. PRهای باز مشاهده‌شده

| PR | Branch | وضعیت | تصمیم/اقدام |
|---|---|---|---|
| #14 | task/mobile-identity-otp-migration | Draft، باز، 15 commit، 66 فایل | مسیر OTP سخت‌گیرانه با سیاست فعلی مالک تعارض دارد؛ فعلاً کاندیدای انتقال انتخابی فقط پس از تصمیم SMS/هویت |
| #21 | docs/refresh-master-roadmap-2026-12-31 | Closed، غیرMerged؛ محتوا با اسناد PR25 و backlog جاری جایگزین شد | شاخه موقت candidate حذف است؛ branch ref هنوز حذف نشده |
| #22 | task/phase1-auth-digits-booking-hardening | باز، غیر Draft، 6 commit، 13 فایل | تغییرات 0021 و ارقام؛ در PR24 یکپارچه شده؛ بعد از تأیید PR24 باید با توضیح بسته شود |
| #23 | task/phase1-homepage-content-management | Draft، باز، 4 commit، 14 فایل | HOME-CMS؛ در PR24 یکپارچه شده؛ بعد از تأیید PR24 باید با توضیح بسته شود |
| #24 | integration/phase1-pr22-pr23 | Ready for review، باز، 63 commits، 42 فایل؛ CI run #262 موفق | یکپارچه‌سازی PR22/23 + اصلاحات؛ Merge به Preview هنوز انجام نشده |
| #25 | docs/salonos-operating-system-2027-01-01 | **Merged**؛ merge commit `760ef10e645900dfbc97e9d77dcdc584406d0a2b` | اسناد حاکمیتی/منطق محصول در integration ثبت شدند؛ branch موقت هنوز حذف نشده است |

تعداد ahead/behind و SHA از اطلاعات فعلی PR #24 و مقایسه GitHub ثبت شده است. وضعیت CI باید با run واقعی همان SHA اثبات شود.

## 3. وضعیت CI

- اجرای workflow روی SHA قدیمی `0c35cf54`: run `53002332429` با نتیجه failure؛ Vitest و Production build موفق، TypeScript ناموفق با TS2322 برای `review_required`؛ PGlite و ESLint skip شدند. اصلاح نوع در commit `e0b9c8e60b0980033fc7f96a699c41307851df35` ثبت شده است. برای این SHA جدید هنوز run یا status تازه‌ای در GitHub برنگشته؛ بنابراین CI فعلاً **Pending / اثبات‌نشده** است.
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


## 9. به‌روزرسانی اجرایی پس از PR #25 و اصلاح TypeScript

- PR #25 با merge commit `760ef10e645900dfbc97e9d77dcdc584406d0a2b` در `integration/phase1-pr22-pr23` ادغام شد.
- اصلاح TypeScript در commit `e0b9c8e60b0980033fc7f96a699c41307851df35` فقط union نوع `Result` را با مقدار `review_required` که از قبل در منطق سرور و UI مصرف می‌شد هم‌راستا کرد.
- Backup جدید از همین HEAD ساخته شد: `backup/2027-01-01-post-pr25-pr24-type-fix`.
- مقایسه تازه Preview با integration: `integration/phase1-pr22-pr23` برابر 59 commit ahead و صفر behind نسبت به `preview/salonos-orchid-integration @ e6b41a0` است.
- روی SHA جدید هنوز workflow run یا combined status در GitHub مشاهده نشده است؛ هیچ تستی بعد از اصلاح ادعا نمی‌شود.
- ابزار GitHub متصل عملیات Delete Ref ندارد؛ شاخه‌های اضافی و PRهای جایگزین‌شده هنوز حذف/بسته نشده‌اند. برای حذف واقعی branch، دسترسی Delete Ref لازم است.

- آخرین HEAD پس از تکمیل اسناد: `b474f8ae29ea6dbad11b56e490e4de987ba53364`؛ backup نهایی `backup/2027-01-01-governance-final` از همین SHA ساخته شد.


## 10. CI و وضعیت PR پس از اصلاح قالب‌بندی — 2027-01-01

- PR #24 از Draft خارج شد و اکنون Ready for review است؛ هنوز Merge نشده است.
- اجرای CI #254 با run `53146020858` روی SHA `a29055f768d47692a3aa8d3d0bead52c2feca563` موفق شد: Vitest، Build، TypeScript، PGlite و ESLint.
- اجرای CI #262 با run `53146353317` روی SHA `c35a3369063bbbefcced9a576e38b02c9b4f1d65` و اجرای جدیدتر #270 با run `53146543925` روی SHA `69447fd53e41e08d6dacea66e30822a453c95045` هر دو موفق شدند: همه مراحل فوق موفق.
- هر دو اجرای موفق PGlite در workflow فعلی فقط check-0018، check-0019 و check-0020 را اجرا می‌کنند؛ 0021 و 0022 را پوشش نمی‌دهند.
- PR #21 بسته شد؛ PRهای #22 و #23 تا پذیرش PR #24 باز مانده‌اند تا مسیر جایگزین پیش از پذیرش نهایی از دست نرود.
- `integration/phase1-pr22-pr23` اکنون 86 commit ahead و صفر behind نسبت به Preview است. PR #25 در این branch ادغام شده، اما Preview/VPS هنوز روی نسخه قبلی‌اند.
- موجودی GitHub در این snapshot: 24 branch. هیچ branch ref حذف نشده؛ ابزار Delete Ref در اتصال فعلی وجود ندارد.

- آخرین CI #285 با run `53146886001` روی SHA `3178660e9432469a26bb01dae2df73b1d5ff123e` موفق شد. پس از این snapshot، فقط اصلاح وضعیت/هندآف اسناد انجام می‌شود.
