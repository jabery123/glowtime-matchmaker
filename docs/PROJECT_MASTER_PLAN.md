# SalonOS — PROJECT MASTER PLAN

> **تنها مرجع معتبر وضعیت، اولویت‌ها و برنامه اجرایی پروژه.**
> آخرین به‌روزرسانی: 2026-12-29
> شاخه کاری: `integration/salonos-complete-baseline`
> کد تأییدشده: `fbb412f0025f3ff97b8617411c424d584ada53f8` · CI: `52553118022`؛ مستندات: `ac642b0d3ba0a5990a5522ed8bd0a45ff6f48ca1` · CI: `52553762391`
> مبنای اولیه: `preview/salonos-orchid-integration` در `aff8c130a0a8bd733ace61d1e37e32ac4a411de5`
> آرشیو تاریخچه: `archive/salonos-complete-history` · آخرین Commit آرشیو: `ffe2bfed4254dcea11b685b3c7d41bfb2141fadc` · 249 Commit record

## 1. محصول و معماری فعلی

SalonOS یک SaaS چندمستاجری مدیریت و زمان‌بندی سالن‌های زیبایی است؛ رابط فارسی RTL، تقویم شمسی، قیمت تومان و استفاده موبایل‌محور. هدف Phase 1 عملیاتی‌کردن یک سالن واقعی با رزرو آنلاین و پذیرش در یک تقویم مشترک است.

| لایه | وضعیت واقعی |
|---|---|
| Frontend | TanStack Start 1.168، React 19، TanStack Router |
| زبان و ابزار | TypeScript 5.8، Bun، Vite 8، Tailwind CSS 4، Zod 4 |
| Data fetching | TanStack Query 5 |
| Backend | TanStack Server Functions، middleware احراز هویت، ماژول‌های `.server.ts` |
| Database | Supabase PostgreSQL 17.12؛ RLS، RPC، Trigger و Drizzle migration |
| Scheduling | موتور خالص TypeScript در `src/lib/scheduling/engine.ts` |
| Tests | Vitest، تست‌های PGlite/SQL و Playwright staging scripts |
| Hosting | Nitro Node server، Docker Compose، Arvan VPS و Nginx |
| Environments | Staging جدا از Production؛ هیچ اتصال/تغییر Production در این مأموریت انجام نشده است |

**وابستگی باقی‌مانده:** `vite.config.ts` هنوز از `@lovable.dev/vite-tanstack-config` استفاده می‌کند و لایه preview auth سازگاری Lovable دارد. اپلیکیشن روی Arvan مستقل اجرا شده، اما حذف کامل وابستگی build-time هنوز انجام نشده و در Phase 0 ثبت است.

## 2. تصمیمات قطعی مالک محصول

1. **موبایل و OTP:** حساب با موبایل/رمز قابل استفاده است؛ OTP زیرساخت آماده‌سازی می‌شود، اما تا اتصال واقعی پنل پیامکی تأیید موبایل اجباری نیست. مالک، مدیر مرکزی، مدیر، منشی، متخصص و مشتری نباید به دلیل unverified بودن شماره قفل شوند. هیچ عملیات روزمره‌ای وابسته به SMS نیست.
2. **رزرو مهمان:** رزرو اولیه بدون حساب، ورود یا پیامک فعال باشد. کنترل ظرفیت و نوشتن رزرو اتمیک است. پرداخت موفق بیعانه فقط در فاز پرداخت و طبق قواعد سالن شرط نهایی‌سازی می‌شود.
3. **تأیید نهایی:** قبل از نوشتن رزرو، خلاصه سالن، خدمات، متخصص هر خدمت/عدم ترجیح، تاریخ و ساعت، مدت، قیمت هر خدمت و مجموع، مشتری و شروط بیعانه/لغو نمایش داده شود. ایجاد رزرو فقط پس از تأیید صریح.
4. **زمان‌بندی:** گام شروع یک دقیقه است. اشغال هر متخصص برای هر خدمت برابر مدت خدمت + پاک‌سازی همان اتصال متخصص/خدمت است. رزرو بعدی می‌تواند دقیقاً در busy_end شروع شود؛ گام قدیمی ۱۵/۳۰ دقیقه‌ای نباید مانع شود.
5. **امنیت:** tenant isolation، کنترل سمت سرور، RLS، ظرفیت اتمیک و جلوگیری از رزرو متعارض الزامی‌اند.
6. **مهاجرت هویت:** حساب‌های قدیمی بدون حساب تکراری و بدون از دست‌رفتن عضویت‌ها منتقل شوند؛ هیچ merge خودکاری انجام نشود.
7. **حاکمیت:** GitHub منبع حقیقت است؛ هیچ Migration روی Staging/Production، تغییر Auth/SMS، تغییر Production، Merge به main یا حذف تاریخچه در این مأموریت مجاز نیست.

## 3. وضعیت فازها

### Phase 0 — زیرساخت، معماری، هویت و دسترسی
**وضعیت: In Progress**

**دارایی‌های موجود:** ساختار TanStack/Supabase، RLS، RPCهای رزرو و عضویت، ورود موبایل+رمز، نقش‌های سالن، ثبت‌نام سالن و پنل مدیر مرکزی، CI و استقرار Preview. Staging migrationهای 0000–0018 را ثبت کرده است.

**باقی‌مانده:** تطبیق hash migrationها با فایل‌ها؛ بررسی هشدارهای امنیتی؛ تعیین تکلیف حساب‌های قدیمی و مسیرهای ایمیل/Google؛ بررسی کامل ورود مدیر مرکزی؛ رفع وابستگی build-time Lovable؛ تست‌های واقعی.

### Phase 1 — راه‌اندازی سالن و عملیات اصلی رزرو
**وضعیت: In Progress**

**موجود در کد:** ثبت سالن و تأیید مرکزی، فیلدهای ثبت‌نام، خدمات/لاین/متخصص، اتصال متخصص به خدمت، قیمت و مدت و cleanup، ساعات سالن و متخصص، مرخصی، اعضا و نقش‌ها، تاریخچه رزرو، رزرو مهمان/مشتری، پنجره تأیید نهایی، ثبت پذیرش حضوری/تلفنی و سقف شش خدمت برای حساب مشتری.

**تأییدشده در شاخه یکپارچه:** داشبورد راه‌اندازی سالن PR #15، دقت شروع یک‌دقیقه‌ای، مرز cleanup و پنجره کاری متخصص. CI کامل روی commit `e3e540d` موفق شده است.

**مانع خروج:** تست مرورگر کامل، تست RLS و جداسازی دو سالن، تست race/concurrency دیتابیس، تأیید عملیات پذیرش و تقویم شمسی، ظرفیت منابع فیزیکی. جدول stations موجود است اما ظرفیت ایستگاه در موتور رزرو enforce نمی‌شود.

### Phase 2 — ارتباطات، پیامک، بیعانه و امور مالی
**وضعیت: Pending Approval**

پنل پیامکی واقعی، OTP عملیاتی در صورت تصمیم نهایی، یادآوری و تغییر وضعیت، بیعانه، پرداخت، استرداد، تطبیق تراکنش، دفتر مالی، سهم و تسویه متخصص هنوز وارد اجرا نشده‌اند. تا اتصال SMS، تأیید موبایل اجباری نمی‌شود.

### Phase 3 — CRM، مشتریان و دایرکتوری
**وضعیت: Pending Approval**

حساب مشتری، رزروهای من و لغو پایه وجود دارد؛ CRM کامل، پرونده تخصصی، باشگاه مشتریان، لیست انتظار، نظرات معتبر، گالری و دایرکتوری عمومی هنوز تکمیل نشده‌اند.

### فازهای بعدی مصوب
Phase 4 خدمات VIP/رزرو پیچیده، Phase 5 مدیریت پیشرفته کسب‌وکار، Phase 6 هوشمندسازی و Phase 7 بازار مستقل متخصصان حفظ می‌شوند و ترتیبشان تغییر نمی‌کند.

## 4. قابلیت‌ها و شواهد

| قابلیت | وضعیت |
|---|---|
| چندسالن، خدمات، متخصصان و پیشنهادهای اختصاصی | Implemented |
| ثبت‌نام سالن، وضعیت‌ها و بازبینی مدیر مرکزی | Implemented؛ مرورگر فعلی تأیید نشده |
| عضویت، نقش‌ها، دعوت و تاریخچه | Implemented؛ تست زنده فعلی لازم |
| ساعات سالن، تعطیلات، ساعات متخصص و مرخصی | Implemented؛ تقویم شمسی نیازمند مرورگر |
| رزرو مهمان و مشتری، RPC اتمیک و کنترل تداخل | Implemented؛ exclusion constraint روی busy_end موجود؛ concurrency واقعی pending |
| پنجره تأیید نهایی رزرو | Integrated via PR #16؛ CI موفق |
| رزرو حضوری/تلفنی پذیرش | Integrated via PR #16؛ browser/RLS acceptance pending |
| داشبورد Setup | **Verified در CI integration** |
| دقت شروع یک‌دقیقه‌ای و cleanup اختصاصی | **Verified در CI integration** |
| ظرفیت stations | پشتیبانی عملیاتی ندارد |
| OTP/SMS | SMS واقعی متصل نیست؛ اجباری نیست؛ Staging policy false |
| پرداخت و حسابداری | Phase 2 |
| CRM و دایرکتوری | Phase 3 |

## 5. دیتابیس و Backend

- جداول مهم: `salons`, `lines`, `services`, `specialists`, `specialist_services`, `work_hours`, `work_days`, `time_off`, `stations`, `salon_members`, `bookings`, `booking_items`, `salon_registration_fields`, `salon_registration_values`, `salon_field_reviews`, `admin_audit_log`.
- ثبت رزرو از RPCهای `create_booking` و `create_customer_booking` و مسیر سرور عبور می‌کند؛ این RPCها فقط برای service_role قابل اجرا هستند، نه anon/authenticated. سرور پیش از فراخوانی آن‌ها plan را دوباره validate می‌کند.
- جدول `booking_items` دارای exclusion constraint روی specialist و بازه `[start_min,busy_end_min)` است؛ این قفل اتمیک تداخل همان متخصص را می‌گیرد. تست concurrency واقعی هنوز اجرا نشده است.
- Trigger ساعت سالن در DB فعلاً `end_min` خدمت را بررسی می‌کند نه `busy_end_min`. موتور سرور cleanup را داخل پنجره متخصص کنترل می‌کند؛ parity دیتابیس/موتور نیازمند Migration آینده و مجوز جداگانه است.
- `booking_requires_verified_phone=false` در Staging؛ رزرو و استفاده عملیاتی به OTP وابسته نیست.
- نقش‌ها و دسترسی‌ها در RPC/RLS بررسی می‌شوند؛ UI به‌تنهایی مرز امنیت نیست.
- توابع عمومی حساس، SECURITY DEFINER و search_path نیازمند audit هستند.
- جدول Drizzle migration ledger در Staging RLS خاموش دارد، اما query دسترسی anon/authenticated را نشان نداد؛ دسترسی API هنوز اثبات نشده است.

## 6. وضعیت Migrationها

- شاخه مبنا 19 فایل Drizzle و journal شماره 0000 تا 0018 دارد.
- Staging `drizzle.__drizzle_migrations` دارای 19 ردیف است؛ زمان‌های ثبت‌شده با `when`های journal منطبق‌اند.
- Supabase CLI ledger یک رکورد 0018 نشان می‌دهد؛ این جدول جدا از Drizzle ledger است و نباید با آن اشتباه شود.
- 0009–0014 نسخه‌های پورت‌شده قابلیت‌های Hark روی زنجیره main هستند؛ شماره‌های قدیمی 0007–0012 را دوباره اعمال نکنید.
- 0015–0017 اصلاح مجوزهای Supabase و محدودیت Storage هستند.
- 0018 فرانت‌دسک و دعوت حسابی در Staging موجود است.
- PR #14 migration 0019_mobile_identity اجرا نشده است. PR #15 فایل docs/schema-proposals/0019_setup_rules.sql فقط پیشنهاد است؛ هیچ‌کدام در این مأموریت اجرا نمی‌شوند.
- وضعیت Production از منبع مستقیم بررسی نشده؛ گزارش تاریخی 0000–0008 اثبات فعلی محسوب نمی‌شود.

## 7. تست‌ها و شواهد اجرا

**Integration branch — تأییدشده:**
- GitHub Actions run `52552435056` روی commit `e3e540d`: 25 فایل تست و 263 تست موفق.
- Production Build موفق.
- TypeScript موفق.
- ESLint changed files موفق.
- شامل تست‌های جدید دقت یک‌دقیقه‌ای، پذیرش شروع خارج از grid قدیمی، cleanup=duration+cleanup، مرز busy_end، محدودیت cleanup به پنجره کاری و Setup status.

**Source preview:**
- Branch CI: Vitest، Production Build، TypeScript و changed-file ESLint موفق.
- Arvan preview deployment: بررسی کلید Staging، SSH deployment و HTTP health check مسیر root موفق.
- PR #16: 24 فایل تست / 249 تست، TypeScript، Build و ESLint موفق.
- PR #9: تست Staging تاریخی 68 pass، 0 fail، 2 skipped.
- PR #12: تست مرورگر Staging تاریخی 33/33؛ قبل از اجرای Migration 0018.

**هنوز تأیید نشده:**
- مرورگر کامل در شاخه یکپارچه.
- ثبت‌نام/ورود، ایجاد سالن، بررسی مدیر مرکزی و تأیید سالن در سناریوی end-to-end فعلی.
- تست رزرو مهمان/مشتری، پذیرش، لغو، هم‌زمانی دیتابیس و tenant isolation روی HEAD جاری.
- Auth recovery واقعی با SMS؛ SMTP ایمیل نیز در سابقه محدودیت داشته است.
- Production migration/Auth state.
- تست PR #15 در شاخه اصلی؛ PR هیچ CI run نداشت.

هیچ تست اجرا‌نشده‌ای موفق محسوب نمی‌شود. اجرای تستی که داده Staging می‌سازد/پاک می‌کند نیازمند مجوز جداگانه است.

## 8. نواقص امنیتی و فنی اولویت‌دار

1. Supabase advisor: RLS خاموش روی `drizzle.__drizzle_migrations` (Critical). privilege query فعلی دسترسی anon/auth را نشان نداد؛ بررسی exposure و ابزار migration لازم است.
2. چهار تابع SECURITY DEFINER قابل فراخوانی anon و 44 تابع قابل فراخوانی authenticated؛ دسترسی عمومی برخی توابع خواندنی عمدی است اما همه باید body/permission audit شوند.
3. چهار تابع با search_path mutable؛ بررسی و در صورت نیاز Migration اصلاحی.
4. Leaked Password Protection در Auth غیرفعال است؛ تغییر تنظیمات نیازمند تأیید مالک.
5. وابستگی build-time `@lovable.dev/vite-tanstack-config` و سازگاری preview auth باید از پروژه مستقل شود.
6. ظرفیت stations در engine و RPC enforce نمی‌شود.
7. Trigger ساعت سالن باید در Migration آینده با busy_end هم‌راستا شود.

## 9. وظایف باز و اولویت‌ها

مرجع اجرایی کامل، شناسه‌ها، وابستگی‌ها و معیار پذیرش: `docs/OPEN_ISSUES_AND_TASKS.md`. این سند مرجع نهایی وضعیت است؛ وظایف در roadmapهای قدیمی کپی نشوند.

## 10. ابزار مناسب برای مأموریت‌ها

- **ChatGPT / Hark:** معماری، ادغام، رفع خطا، امنیت، Migration review، تست و کنترل کیفیت.
- **Base44:** فقط قابلیت بزرگ و مستقل که واقعاً در مخزن وجود ندارد؛ از محیط قبلی در صورت دسترسی استفاده شود.
- **Lovable:** فقط تکمیل UI/گردش‌کار بزرگ موجود در صورت نیاز؛ وابستگی اجباری پروژه نیست.
- **GitHub:** منبع حقیقت؛ همه تغییرات روی شاخه مستقل و PR. هیچ ابزار حق جایگزینی کامل پروژه بدون بررسی ندارد.

دستور اجباری برای پرامپت‌های Base44 و Lovable:
> اگر به GitHub و مخزن اصلی دسترسی نوشتن داری، تغییرات را روی شاخه کاری مستقل ثبت کن و PR بساز. اگر دسترسی نوشتن نداری، سورس کامل و تغییرات را به شکل ZIP قابل بررسی تحویل بده. در هیچ شرایطی کل پروژه را بدون بررسی جایگزین نکن.

## 11. فاصله تا فازهای بعدی

- **ورود به Phase 2:** Phase 1 باید با یک سالن پایلوت و تست‌های browser/RLS/concurrency بدون نقص بحرانی تأیید شود؛ سپس پنل SMS و قواعد OTP/بیعانه/پرداخت با تصمیم جداگانه آماده شوند.
- **ورود به Phase 3:** هویت مشتری و رزروهای پایدار Phase 1 و رویدادهای مالی/ارتباطی موردنیاز تثبیت شوند؛ سپس CRM، پرونده مشتری، وفاداری و دایرکتوری ساخته شوند.
- پیامک عملیاتی، پرداخت یا CRM نباید برای پنهان‌کردن نواقص Phase 0/1 زودتر آغاز شوند.

## 12. نقطه ادامه

1. تکمیل audit توابع/RLS و تطبیق hash migrationها فقط خواندنی.
2. تست مرورگر و tenant isolation؛ اجرای تست‌های Staging که داده می‌نویسند تا مجوز جداگانه متوقف بماند.
3. طراحی و اجرای concurrency test در محیط ایزوله.
4. پس از تأیید مالک، طراحی Migration برای DB trigger busy_end و بررسی امنیت جدول Drizzle.
5. Git Bundle/ZIP آفلاین هنوز ساخته نشده است؛ آرشیو فعلی شامل SHA/Tree و 249 رکورد Commit قابل بازیابی از GitHub است.
5. ادامه بررسی full commit history و تهیه Git Bundle/ZIP در محیط دارای Git/DNS.

**آخرین به‌روزرسانی:** 2026-12-29 · **کد تأییدشده:** `fbb412f0025f3ff97b8617411c424d584ada53f8`.
