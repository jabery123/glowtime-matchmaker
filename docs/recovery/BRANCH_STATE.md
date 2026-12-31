# وضعیت شاخه‌ها و بازیابی — ۳۱ دسامبر ۲۰۲۶

این فایل مرجع بازیابی است: اگر در جریان ادغام یا رفع تعارض چیزی گم شد، با SHA‌های زیر می‌توان همان وضعیت را دقیقاً برگرداند. مرجع اصلی همچنان GitHub است؛ این فایل فقط ثبت نقطه‌های امن است.

شاخه توسعه (مبنا): `preview/salonos-orchid-integration` @ `e6b41a0be6`

## شاخه‌های دارای تغییر ارزشمند و ادغام‌نشده

| شاخه | SHA | نسبت به توسعه | محتوا | اقدام |
| --- | --- | --- | --- | --- |
| `task/phase1-auth-digits-booking-hardening` (PR22) | `7267bba109` | ۰ عقب / ۶ جلو | Migration 0021، اعداد فارسی رمز، ظرفیت ایستگاه، ساعات با زمان پاک‌سازی، تداخل رزرو مشتری | ادغام (تأیید مالک گرفته شده) |
| `task/phase1-homepage-content-management` (PR23) | `4897149019` | ۰ عقب / ۲ جلو | CMS صفحه اصلی، Migration 0022، پنل ادمین | اصلاح سپس ادغام |
| `docs/refresh-master-roadmap-2026-12-31` (PR21) | `f2c632b526` | ۰ عقب / ۵ جلو | فقط مستندات (MASTER_PLAN، roadmap، PROJECT_GUIDE) | ادغام با رفع تعارض |
| `integration/salonos-complete-baseline` | `599854920d` | ۳۶ عقب / ۴ جلو | مستندات ADM-006 (۴ کامیت مستنداتی) | استخراج مستندات |
| `release/salonos-phase1-handover` | `22556d0f22` | ۳۲ عقب / ۲۰ جلو | همان مستندات ADM-006 با ۲۰ کامیت (نسخه بزرگ‌تر) | استخراج مستندات، سپس بایگانی |
| `task/mobile-identity-otp-migration` (PR14) | `615276db3c` | ۷۱ عقب / ۱۵ جلو | هویت موبایل با OTP، ۶۷ فایل؛ `drizzle/migrations/0019_mobile_identity.sql` | بازطراحی و شماره‌گذاری مجدد، بدون ادغام کورکورانه |
| `deploy/arvan-vps` | `3882ac1e0d` | ۱۴۴ عقب / ۱۴ جلو | Dockerfile، compose، Nitro standalone برای VPS | تصمیم مالک (خط انتشار) |

## شاخه‌های ادغام‌شده (بدون تغییر باقی‌مانده)

- `integration/salonos-clean-consolidated` — ۰ کامیت جلوتر (PR20 ادغام شد)
- `task/phase3-crm-customer-foundation` — ۰ کامیت جلوتر (بسته شد)
- `task/sec-002-active-specialist-access` — ۰ کامیت جلوتر (بسته شد)
- `fix/mobile-identity-copy-and-docs` — پایه PR14 است؛ تا تعیین تکلیف PR14 نگه داشته شود

## نقشه PRها

- PR22 — آماده ادغام (CI سبز، Draft برداشته شد، تأیید مالک)
- PR23 — CI قرمز؛ دلایل: (۱) `src/components/home/HomeSections.tsx:2` ماژول `@/components/ui/image` را ایمپورت می‌کند که در مخزن وجود ندارد، (۲) Migration 0022 در `drizzle/migrations/meta/_journal.json` ثبت نشده، (۳) پایه آن 0021 را ندارد
- PR21 — تنها مستندات؛ تنها در برابر توسعه بدون تعارض است و پس از PR22 در `docs/PROJECT_MASTER_PLAN.md` و `roadmap.md` تعارض پیدا می‌کند
- PR14 — باز؛ شماره 0019 تکراری با `0019_active_specialist_read_access.sql`؛ روی هیچ محیطی اجرا نشده

## دستورهای بازیابی

```sh
git fetch --all --prune
# ساخت نسخه پشتیبان محلی از هر شاخه قبل از ادغام
git branch backup/pr22 7267bba109
git branch backup/pr23 4897149019
git branch backup/pr21 f2c632b526
git branch backup/adm006-baseline 599854920d
git branch backup/adm006-handover 22556d0f22
git branch backup/pr14 615276db3c
# بازگردانی یک فایل به وضعیت یک شاخه
git restore --source=4897149019 -- src/components/home/HomeSections.tsx
```

## ترتیب Migration

| idx در Journal | فایل |
| --- | --- |
| ۲۱ | `0021_booking_capacity_cleanup_customer_overlap.sql` (در PR22) |
| ۲۲ | `0022_homepage_content_management.sql` (در PR23) |

هیچ Migration تازه‌ای روی Staging یا Production اجرا نشده و نمی‌شود تا مالک صریحاً اجازه دهد.

## اصلاح‌های لازم PR23 (پیش از ادغام)

نتیجه بازتولید گام‌های CI روی یک checkout جدا از همین شاخه (بدون دست‌زدن به شاخه واقعی):

1. `src/components/home/HomeSections.tsx:2` ماژول `@/components/ui/image` را ایمپورت می‌کند که در مخزن وجود ندارد؛ جای آن یک `<img loading="lazy" className="... object-cover">` ساده. با همین یک اصلاح: Vitest سبز شد — ۲۷ فایل / ۲۷۷ تست موفق.
2. `src/components/home/HomeSections.tsx:3` از `@/components/site/SalonCard` نام `SectionCard` را ایمپورت می‌کند، اما آن فایل فقط default export به نام `SalonCard` دارد (props: `salon`, `serviceNames`). Build با `MISSING_EXPORT` شکست می‌خورد. یا باید `SalonCard` با یک prop اختیاری `vip` توسعه یابد، یا کارت بخش «سالن‌های منتخب» در همان فایل ساخته شود. همچنین برای رفع `TS7016` یک اعلان ماژول در `src/types/homepage.d.ts` لازم است.
3. `drizzle/migrations/meta/_journal.json` — افزودن مدخل `0022_homepage_content_management` بعد از 0021 (`idx: 22` پس از ادغام 0021؛ روی شاخه تنها `idx: 21`).
4. TypeScript (پس از build که `routeTree.gen.ts` را می‌سازد) ۱۵ خطا در فایل‌های تازه دارد؛ دسته‌بندی‌شده:
   - `src/lib/site-content.server.ts:219,227` — `patch["enabled"]` و `patch["data"]` (قانون `noPropertyAccessFromIndexSignature`).
   - `src/lib/site-sections.ts:64` — `note: undefined` با `exactOptionalPropertyTypes`؛ باید کلید فقط وقتی رشته است ست شود.
   - `src/lib/site-content.functions.ts:36,49,72` — `context` ممکن است undefined باشد؛ `title?: string` با `title?: string | null` ناسازگار است؛ `changes` با `exactOptionalPropertyTypes` ناسازگار است.
   - `src/routes/_authenticated/admin.homepage.tsx:68,85,97,114,365,395` — دسترسی `RESULT_ERROR.failed` از index signature، `HomeSection | undefined` در `SectionForm`، `data` روی `OptionalFetcherDataOptions`، و دسترسی به عنصر آرایه بدون بررسی undefined.
   - `src/routes/index.tsx:75,87` — لینک به `/salons` در حالی که چنین مسیری در برنامه وجود ندارد (مسیرهای موجود: `/`، `/auth`، `/salon/$slug`، `/bookings`، `/admin/*`، `/panel/*`). این یک شکاف محصولی است و نیاز به تصمیم مالک دارد: ساخت صفحه فهرست سالن‌ها، یا تغییر مقصد دکمه‌ها به لنگر همان صفحه.
5. اجرای Vitest + Build + Typecheck + ESLint فایل‌های تغییرکرده پیش از ادغام.
