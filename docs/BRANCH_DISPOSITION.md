# تعیین تکلیف شاخه‌های SalonOS

> Snapshot از GitHub در 2027-01-01؛ به‌روزرسانی پس از Merge PR #25 و اصلاح PR #24  
> **این فهرست، نقشه پاک‌سازی است؛ حذف شاخه فقط پس از حفظ هر محتوای یکتا و بررسی PR مرتبط انجام می‌شود.** هیچ شاخه‌ای صرفاً به‌خاطر نام حذف نمی‌شود.

## 1. اصول

1. خط مبنای یکپارچه‌سازی جاری در این snapshot: integration/phase1-pr22-pr23؛ HEAD نهایی باید از PR #24/branch تازه در پایان مأموریت دوباره خوانده شود.
2. preview/salonos-orchid-integration شاخه متصل به مسیر استقرار قبلی است؛ شاخه کاری روزمره نیست.
3. archive/salonos-complete-history آرشیو تاریخی است و باید حفظ شود.
4. هیچ قابلیت از branch جداگانه، بدون بررسی diff، وابستگی، migration و وضعیت runtime به‌عنوان قابلیت مبنا پذیرفته نمی‌شود.
5. شاخه‌ای که فقط از خط مبنا عقب است و commit یکتا ندارد، پس از بررسی PR/ارجاعات قابل حذف است.
6. شاخه دارای commit یکتا باید: (الف) قطعه مفیدش به خط مبنا منتقل شود، (ب) برای مرحله مشخص نگه داشته شود، یا (ج) پس از ثبت SHA و دلیل، آرشیو و حذف شود.
7. شاخه‌های task باید بعد از ادغام یا رد قطعات، بسته/حذف شوند؛ هیچ task branch بدون مالک و مقصد باقی نماند.

## 2. فهرست 20 شاخه اولیه به‌علاوه چهار شاخه جدید (backupها و مستندات)

| شاخه | HEAD | نسبت به integration/phase1-pr22-pr23 @ 0c35cf5 | کارکرد/دارایی مشاهده‌شده | تصمیم فعلی |
|---|---|---:|---|---|
| archive/salonos-complete-history | ffe2bfed | آرشیو تاریخی | 249 رکورد commit و inventory شاخه/PR/migration | **حفظ دائمی؛ فقط خواندنی** |
| backup/2026-12-31-integration-phase1-pr22-pr23 | 9fe8741c | 2 commit عقب | backup قدیمی، دو commit از HEAD فعلی عقب است | پس از تأیید backup جدید، حذف |
| backup/2027-01-01-pr24-head | 0c35cf54 | هم‌تراز | backup تازه از HEAD PR24 پیش از اسناد جدید | **حفظ تا تثبیت baseline** |
| base44/salonos-homepage | b3b2d255 | 1 جلو / 154 عقب | 18 فایل handoff شامل کامپوننت‌های بصری صفحه اصلی و قرارداد داده | **نگهداری موقت برای استخراج طراحی**؛ مقصد: Phase 1 HOME-CMS/صفحه عمومی؛ فقط reference، نه merge مستقیم |
| deploy/arvan-vps | 3882ac1e | 14 جلو / 154 عقب | نسخه قدیمی Dockerfile/compose/workflow؛ SHA فایل deploy workflow و Dockerfile با Preview فعلی متفاوت است، اما Preview نسخه جدیدتر را دارد | **کاندید حذف پس از ثبت این نتیجه**؛ مسیر جاری استقرار در preview و integration موجود است؛ این branch منبع deploy نباشد |
| docs/salonos-operating-system-2027-01-01 | c440a959 (PR #25 head) | PR #25 در integration ادغام شده | اسناد پروتکل، منطق محصول، وضعیت و handoff اکنون در baseline هستند | **کاندید حذف؛ فقط پس از تأیید وجود همه فایل‌ها در integration و داشتن backup؛ هنوز حذف نشده** |
| docs/refresh-master-roadmap-2026-12-31 | f2c632b5 | 5 جلو / 10 عقب | نسخه اسناد Master Plan، Guide، task list، work log و roadmap | PR #21 باز؛ **محتوای یکتا با اسناد جدید تطبیق داده شود**؛ پس از ادغام اطلاعات لازم، branch/PR بسته شود |
| experiment/ai-comparison-archive | 6ca3d6ff | 13 جلو / 220 عقب | 13 فایل تحقیق/گزارش AI و context/prompt فارسی | **نگهداری فقط تا استخراج دانش مفید**؛ مقصد: آرشیو پژوهش/پروتکل؛ نقش ChatGPT از این branch به همه AIها تعمیم داده نشود |
| fix/mobile-identity-copy-and-docs | ba96d3ea | 4 جلو / 81 عقب | branch قدیمی؛ فایل panel آن نسبت به baseline فعلی 260 خط اختلاف ساختاری دارد و بر پایه کد قدیمی است؛ work log آن تأیید read-only migration 0018 را ثبت کرده | **کاندید حذف پس از اطمینان از ثبت نتیجه 0018 در اسناد جاری؛ هیچ کد UI از آن منتقل نشود** |
| integration/phase1-pr22-pr23 | 69447fd5 (latest verified snapshot) | 76 جلو / 0 عقب از Preview | PR22/23 + اسناد PR25 + اصلاح type + Phase3 spec | **خط مبنای کاری فعلی؛ PR #24 Ready for review و CI #277 موفق، هنوز Merge نشده** |
| integration/salonos-clean-consolidated | b3c0a5c9 | 12 commit عقب، بدون commit یکتا | خط مبنای یکپارچه قدیمی‌تر | پس از بررسی نبود PR/ارجاع فعال، **حذف؛ محتوا در HEAD فعلی موجود است** |
| integration/salonos-complete-baseline | 59985492 | 4 جلو / 46 عقب | تغییرات مستنداتی قدیمی در Master Plan/Guide/Tasks/Decisions | **استخراج هر تصمیم یکتای باقی‌مانده**؛ سپس حذف، نه خط مبنای کد |
| main | 4244136a | 12 جلو / 217 عقب | default branch GitHub؛ دو فایل یکتای عملیاتی: .github/workflows/arvan-domain-check.yml و .github/workflows/salonos-preflight.yml؛ سند مادر در آن پیدا نشد | **حفظ به‌عنوان default branch فعلی؛ baseline محصول نیست. مقصد آینده: Phase 0/Release readiness؛ پیش از استفاده، هر workflow با Secrets/مسیر VPS و سیاست فعلی compare شود.** |
| preview/salonos-orchid-integration | e6b41a0b | 10 commit عقب، بدون commit یکتا | شاخه Preview و مبنای PR24؛ در اسناد مسیر deploy به VPS | **حفظ؛ شاخه انتشار، نه شاخه توسعه روزانه** |
| project-initialization | eabc88b3 | 13 جلو / 217 عقب؛ فقط 1 commit جلوتر از main | دو workflow آن در main موجود است؛ تنها فایل یکتای آن docs/recovery/BRANCH_STATE.md است | **کاندید حذف پس از حفظ snapshot بازیابی**؛ workflowها از main هستند و نباید دوباره ادغام شوند |
| qa/staging-contract-ci-2026-12-20 | 9bfc6f12 | 4 جلو / 158 عقب | نسخه قدیمی .github/workflows/branch-ci.yml؛ current integration workflow دارای checks جدیدتر است | **کاندید حذف؛ workflow قدیمی مبنای CI نیست** |
| release/salonos-phase1-handover | 22556d0f | 20 جلو / 42 عقب | اسناد تحویل/وضعیت/کارنامه Phase 1؛ تغییرات دیده‌شده مستنداتی است | **استخراج فقط اطلاعات یکتا و هنوز معتبر**؛ سپس حذف؛ برای کدنویسی جدید استفاده نشود |
| task/mobile-identity-otp-migration | 615276db | PR #14 | OTP سخت‌گیرانه، legacy migration، audit و 66 فایل تغییر | **حفظ موقت تا تصمیم SMS/هویت**؛ با سیاست OTP غیراجباری فعلی تعارض دارد؛ merge ممنوع |
| task/phase1-auth-digits-booking-hardening | 7267bba1 | PR #22 | ارقام فارسی/عربی، Migration 0021 و booking hardening | در PR #24 ادغام شده؛ پس از پذیرش PR24، PR/branch بسته و حذف شود |
| task/phase1-homepage-content-management | 85411f85 | PR #23 | CMS و Migration 0022 | در PR #24 ادغام شده؛ پس از پذیرش PR24، PR/branch بسته و حذف شود |
| task/phase3-crm-customer-foundation | b8c0798b | 32 commit عقب، بدون commit یکتا | پایه CRM قدیمی‌تر | پس از بررسی PR/ارجاعات، **حذف؛ baseline فعلی جلوتر است** |
| task/sec-002-active-specialist-access | 1b696582 | 29 commit عقب، بدون commit یکتا | اصلاح SEC-002 قدیمی‌تر | پس از بررسی PR/ارجاعات، **حذف؛ baseline فعلی جلوتر است** |

## 3. اولویت پاک‌سازی

### P0 — تثبیت مرجع و backup
- backup/2027-01-01-pr24-head ساخته شد از SHA `0c35cf54`؛ backup تازه‌تر `backup/2027-01-01-post-pr25-pr24-type-fix` از SHA `e0b9c8e6` ساخته شد.
- PR #25 با merge commit `760ef10e645900dfbc97e9d77dcdc584406d0a2b` در integration ادغام شد؛ branch مستندات موقت هنوز حذف نشده است.
- خط مبنای کاری برای این مأموریت docs/salonos-operating-system-2027-01-01 است که از همان SHA ساخته شده.
- PR #24 هنوز Draft است؛ هیچ Deploy انجام نشده. اصلاح type در commit `e0b9c8e6` انجام شد، اما CI تازه هنوز در GitHub قابل مشاهده نیست.

### P1 — استخراج قطعات یکتا
1. مقایسه workflow استقرار در deploy/arvan-vps با نسخه موجود در Preview و integration.
2. مقایسه workflow CI در qa/staging-contract-ci با baseline.
3. خواندن کامل handoff/salonos-homepage/README.md، docs/data-contract.md، src/components/home/* و src/components/site/* و ارزیابی عناصر بصری قابل استفاده در Phase 1 HOME-CMS؛ تصاویر خارجی/تکراری مستقیم استفاده نشوند.
4. استخراج نکات معتبر از ai-experiments/project-context/FINDINGS_REGISTER.fa.md و PROJECT_CONTEXT.fa.md؛ OPERATING_PROMPT.fa.md سند قدیمی است و نقش عمومی تعریف‌شده در آن با پروتکل اختصاصی ChatGPT تعارض دارد، پس مرجع اجرا نیست.
5. اصلاح تک‌خطی branch fix منتقل نشود؛ کد branch قدیمی و ساختار آن با baseline فعلی متفاوت است. فقط سابقه read-only Staging 0018 در صورت نیاز نگهداری شود.
6. نیاز ADM-006 از integration/salonos-complete-baseline در Master Plan فعلی لحاظ شود؛ docs/RELEASE_HANDOVER.md در release/salonos-phase1-handover سند تاریخی و دارای چند ادعای منسوخ است، نه مرجع وضعیت جاری.

### P2 — حذف شاخه‌های تکراری
پس از بررسی PRها و اطمینان از اینکه commit یکتا یا فایل ارزشمند باقی نمانده:
- integration/salonos-clean-consolidated
- task/phase3-crm-customer-foundation
- task/sec-002-active-specialist-access
- backup/2026-12-31-integration-phase1-pr22-pr23
- task/phase1-auth-digits-booking-hardening و task/phase1-homepage-content-management پس از پذیرش PR24
- fix/mobile-identity-copy-and-docs، integration/salonos-complete-baseline و release/salonos-phase1-handover پس از انتقال اطلاعات لازم
- branchهای موقت deploy، qa، project-initialization، experiment و base44 پس از استخراج یا رد صریح محتوای یکتا

**ممنوع:** حذف PR14 یا branch آن پیش از تصمیم درباره OTP/SMS و مهاجرت هویت؛ حذف archive/salonos-complete-history؛ حذف Preview؛ حذف PR24 قبل از تعیین تکلیف قابلیت‌های 0021/0022.

### محدودیت اجرای حذف در اتصال فعلی
در ابزار GitHub متصل به این نشست، عملیات حذف branch/ref یا ساخت Tag آرشیوی در دسترس نیست؛ فقط خواندن refها و ایجاد/به‌روزرسانی فایل/branch/PR ممکن است. بنابراین حذف‌های بالا هنوز اجرا نشده‌اند و نباید حذف‌شده گزارش شوند. برای اجرای واقعی حذف، باید اتصال GitHub با عملیات Delete Ref فراهم شود یا مالک/ادمین از GitHub استفاده کند؛ پیش از آن، محتوای ارزشمند و SHAها در این سند ثبت می‌مانند.

## 4. قانون نگهداری قابلیت‌های آینده

هر branch یا فایل نگهداری‌شده باید چهار فیلد داشته باشد:
- مرحله مقصد در Master Plan؛
- مسیر دقیق فایل/پوشه/commit؛
- قابلیت قابل استفاده و وابستگی‌ها؛
- شرط ورود به مرحله: قبل از کدنویسی، فایل/branch دوباره خوانده و با baseline همان روز compare شود؛ اگر معتبر بود قطعه انتخابی منتقل شود، در غیر این صورت حذف شود.

وجود یک branch در این فهرست به معنی تأیید کیفیت، امنیت، سازگاری یا آمادگی آن برای merge نیست.


## 5. وضعیت نهایی اقدامات پاک‌سازی در این اتصال

- تعداد branchهای قابل مشاهده پیش از ساخت backup تازه 22 بود؛ با ساخت backupهای `backup/2027-01-01-post-pr25-pr24-type-fix` و `backup/2027-01-01-governance-final` تعداد فعلی 24 است.
- مقایسه مستقیم هر شاخه با baseline نشان داد `task/phase3-crm-customer-foundation` و `task/sec-002-active-specialist-access` و `task/phase1-auth-digits-booking-hardening` نسبت به integration فقط عقب هستند و commit جلوتر ندارند؛ قابلیت‌های آن‌ها در خط مبنا یا PR24 جمع شده‌اند.
- `base44/salonos-homepage` یک commit و 18 فایل handoff یکتا دارد؛ فقط مرجع بصری/ساختاری برای HOME-CMS فاز 1 نگه داشته شود، نه کد قابل کپی مستقیم. قرارداد داده‌اش به ستون‌های image_url/tagline/featured فرضی متکی است که در مدل فعلی وجودشان تأیید نشده.
- `experiment/ai-comparison-archive` شامل 13 commit/11 فایل پژوهشی تاریخی است؛ یافته‌ها مربوط به بررسی 2026-12-17 و قدیمی‌اند. هیچ موردی بدون تطبیق با سورس فعلی نباید باگ جاری فرض شود. فقط F-06 rate-limit/anti-abuse، گذار وضعیت DB و نیاز به import داده قدیمی به backlog فعلی منتقل/بازبینی شوند.
- `deploy/arvan-vps`، `qa/staging-contract-ci-2026-12-20` و `project-initialization` فایل‌های workflow/recovery یکتا دارند، اما نسخه‌های آن‌ها از مسیر فعلی قدیمی‌اند؛ نگهداری برای اجرای آینده لازم نیست. اطلاعات بازیابی/تصمیم در این سند ثبت شد.
- `docs/refresh-master-roadmap-2026-12-31` و `integration/salonos-complete-baseline` و `release/salonos-phase1-handover` اسناد تاریخی/تکراری دارند؛ مرجع جاری Master Plan و OPEN_ISSUES در baseline جدید است. موارد یکتای DATA-001 و تحویل Phase 1 باید در backlog حفظ شوند.
- `task/mobile-identity-otp-migration` و PR #14 تنها شاخه‌ای است که به‌دلیل سیاست فعلی عدم الزام OTP تا اتصال SMS باید موقتاً نگه داشته شود؛ merge ممنوع تا تصمیم SMS/هویت.
- `archive/salonos-complete-history`, `preview/salonos-orchid-integration`, `main`, `integration/phase1-pr22-pr23` و backup تازه حفظ شوند.

**محدودیت اجرا:** ابزار GitHub این نشست `delete_ref`/حذف branch ندارد. بنابراین هیچ شاخه‌ای حذف نشده و PRهای جایگزین‌شده نیز هنوز بسته نشده‌اند. فهرست بالا تصمیم نهایی محتوایی است؛ حذف واقعی نیازمند مجوز/اتصال GitHub دارای Delete Ref است.

- آخرین backup `backup/2027-01-01-post-pr25-pr24-type-fix` از `e0b9c8e6` ساخته شد؛ اسناد پس از آن روی integration تکمیل شده‌اند، بنابراین برای پایان این موج اسنادی باید backup جدید از HEAD نهایی ساخته شود.

- فهرست تازه GitHub در پایان این موج 24 branch را برگرداند؛ آخرین backup `backup/2027-01-01-governance-final` به `69447fd5` fast-forward شد.

- PR #21 با وضعیت Closed/Unmerged بسته شد؛ شاخه آن فقط کاندید حذف است.
- PR #24 اکنون Ready for review است؛ CI run #262 موفق. PRهای #22 و #23 تا پذیرش PR #24 باز نگه داشته می‌شوند.
- آخرین backup branch `backup/2027-01-01-governance-final` باید به HEAD نهایی پس از اسناد به‌روزرسانی شود؛ ابزار update_ref در دسترس است و از force update استفاده نخواهد شد.

- CI #270 روی snapshot `69447fd5` موفق شد؛ PGlite هنوز فقط 0018–0020 را پوشش می‌دهد.

- آخرین snapshot تأییدشده در integration: `d1f0566226da498d928d586ccd8c813fddec46f2`؛ PR #24 با 81 commit ahead و 0 behind، Ready for review است.
