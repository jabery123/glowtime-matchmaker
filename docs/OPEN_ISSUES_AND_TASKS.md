# SalonOS — فهرست نواقص و وظایف باز

> وضعیت‌ها: Completed، Verified، In Progress، Blocked، Pending Approval؛ `Deferred by Owner` فقط برای موردی که مالک صریحاً به تعویق انداخته است. مرجع وضعیت و اولویت: `docs/PROJECT_MASTER_PLAN.md`.

| ID | عنوان | فاز | اولویت | وضعیت | وابستگی | ابزار مناسب | معیار پذیرش | PR / Commit |
|---|---|---|---|---|---|---|---|---|
| ARC-001 | موجودی 24 شاخه، 16 PR، Migrationها و snapshot SHAها | 0 | P0 | Verified | دسترسی GitHub | ChatGPT/GitHub | تمام refها و tree SHAها در آرشیو ثبت باشند | archive / ffe2bfed |
| ARC-002 | ساخت Git Bundle یا ZIP آفلاین کامل | 0 | P2 | Blocked | محیط دارای Git و DNS دسترس‌پذیر | Git / ChatGPT Work | bundle با git bundle verify یا ZIPهای SHAدار بازیابی‌پذیر | فعلاً انجام نشده |
| ARC-003 | فهرست کامل Commitهای قابل دسترسی و شاخه‌ای | 0 | P1 | Verified | GitHub compare API | ChatGPT/GitHub | SHA، پیام، تاریخ، tree، parent و منبع تمام commitها در JSON ثبت شود | commit-history.json / 249 records |
| ARC-004 | تطبیق SHA-256 فایل‌های migration با hashهای Drizzle | 0 | P1 | Verified | دسترسی خواندنی Staging و فایل‌های SQL | ChatGPT/Supabase/GitHub | هر 19 فایل با ردیف ledger تطبیق و اختلاف صفر/مستند شود | Staging ledger + `drizzle/migrations/0000–0018`; 19/19 match on 2026-12-30 |
| STG-001 | موجودی خواندنی Staging و وضعیت Migration 0018 | 0 | P0 | Verified | Supabase read-only | ChatGPT/Supabase | 19 ردیف Drizzle و catalog با شواهد ثبت شود | 2026-12-29 |
| STG-002 | اجرای API integration suite روی Staging و پاک‌سازی داده‌ها | 0/1 | P0 | Verified | کلید Staging و service API | ChatGPT/GitHub Actions | 68 PASS، صفر FAIL، دو SMTP-SKIP؛ پاک‌سازی کاربران/سالن/Storage تأیید شود | run 52560310655 / bdf6aaf |
| SET-001 | داشبورد Setup و معیارهای تکمیل | 1 | P0 | Verified | CI integration | ChatGPT/Base44 | Vitest/TS/Build/ESLint موفق؛ browser جداگانه pending | PR #15 / e3e540d |
| SET-002 | بررسی قواعد درصد Setup و منابع وابسته به خدمت | 1 | P1 | Pending Approval | مدل نیاز منبع و تصمیم ظرفیت | ChatGPT/Hark | هیچ سالن دارای خدمت منبع‌محور به‌اشتباه آماده اعلام نشود | PR #15 |
| SCH-001 | دقت یک‌دقیقه‌ای در findPlans و validatePlan | 1 | P0 | Verified | CI integration | ChatGPT/Hark | شروع‌های دقیقه‌ای؛ 15/30 grid رد نکند؛ تست CI موفق | e3e540d / run 52552435056 |
| SCH-002 | مرز cleanup اختصاصی متخصص/خدمت و پنجره کاری | 1 | P0 | Verified | SCH-001 | ChatGPT/Hark | duration 20 + cleanup 5 → busy_end 10:25؛ شروع 10:25 مجاز؛ cleanup خارج شیفت رد شود | e3e540d |
| DB-001 | هم‌راستاسازی trigger ساعت سالن با busy_end | 1 | P1 | Pending Approval | Migration جدید و تأیید مالک | ChatGPT/Hark | trigger در DB نیز busy_end را داخل ساعت سالن enforce کند | Staging trigger audit |
| BOOK-001 | تست اتمیک رزرو مهمان/مشتری و race condition | 1 | P0 | Blocked | کلید Staging چرخانده شود؛ STAGING_DATABASE_URL لازم است | ChatGPT/Hark | دو درخواست متعارض هم‌زمان حداکثر یک رزرو معتبر بسازند و فقط یک رزرو ثبت شود | exclusion constraint / PR #16 |
| CONS-001 | یکپارچه‌سازی شاخه‌ها و پاک‌سازی مخزن | 0 | P0 | In Progress (PR #24 Ready; CI #277 موفق؛ merge به Preview pending) | gateهای 0021/0022 و station-aware و مجوز مالک برای Preview | ChatGPT/GitHub | یک خط مبنای واحد؛ PRهای جایگزین‌شده پس از پذیرش بسته؛ branchهای زائد پس از حفظ snapshot حذف | `integration/phase1-pr22-pr23` / PR #24 |
| DB-002 | افق رزرو و حداقل فاصله تا نوبت در دیتابیس | 1 | P2 | Pending Approval | تصمیم مالک و Migration جدید | ChatGPT/Hark | ستون‌ها و قید بازه و اتصال به داشبورد راه‌اندازی و موتور | `docs/schema-proposals/proposal-booking-horizon-and-lead.sql` (از PR #15) |
| SEC-001 | بررسی RLS خاموش جدول drizzle.__drizzle_migrations | 0 | P0 | Verified (read-only; no exposure found) | بررسی schema exposure و tooling | ChatGPT/Supabase | schema USAGE و table SELECT privilege برای anon/authenticated false؛ ACL جدول فقط postgres؛ بدون تغییر DB | Staging catalog 2026-12-30 |
| SEC-002 | Audit توابع SECURITY DEFINER و search_path | 0 | P1 | In Progress (اصلاح `is_own_specialist` در شاخه یکپارچه؛ 0019 اعمال نشده) | تأیید مالک برای اعمال 0019 روی Staging | ChatGPT/Hark | 58 تابع فهرست شدند؛ همه search_path ثابت؛ `is_own_specialist` فقط عضویت فعال (`status=active` و `member_is_me`) را می‌پذیرد؛ PGlite `check-0019.mjs` 13/13 | PR #18 → `integration/salonos-clean-consolidated`؛ `drizzle/migrations/0019_active_specialist_read_access.sql` |
| SEC-003 | Leaked Password Protection در Auth | 0 | P2 | Pending Approval | تصمیم مالک و ارزیابی اثر | Supabase | تنظیم فقط پس از تأیید جداگانه تغییر کند | Supabase advisor |
| SEC-007 | چرخش کلید محرمانه Staging و حذف گزارش Actions افشاشده | 0 | P0 | Deferred by Owner (temporary risk accepted) | تصمیم مالک؛ پیش از داده واقعی/Production اجباری | Owner / Supabase / GitHub | کلید قبلی revoke؛ `SALONOS_ENV` با کلید جدید؛ run 52560310655 حذف؛ Preview فقط پس از به‌روزرسانی secret redeploy شود | run 52560310655 / workflow staging-e2e |
| AUTH-001 | تثبیت سیاست OTP غیراجباری تا اتصال SMS | 0 | P0 | Verified | تصمیم مالک و Staging setting false | ChatGPT | اسناد مرجع عدم قفل نقش‌ها را یکسان بیان کنند | Staging 2026-12-29 |
| AUTH-002 | مهاجرت امن حساب‌های legacy و حذف مسیرهای ایمیل/Google | 0 | P1 | Blocked | OTP واقعی یا روش اثبات موردتأیید مالک | ChatGPT/Hark | همان user_id و memberships حفظ؛ بدون حساب تکراری؛ تست بازیابی | PR #14 candidate |
| AUTH-003 | تست ورود مدیر مرکزی و بازبینی سالن | 0/1 | P1 | In Progress | چرخش کلید Staging؛ سپس browser | ChatGPT/Hark | admin بدون signup عمومی؛ role server-side؛ review/audit کامل در UI و API | PR #3/#8/#13؛ API tests run 52560310655 |
| PH1-001 | تست مرورگر مسیرهای ثبت‌نام تا رزرو در Staging | 1 | P0 | Blocked | چرخش کلید Staging و `STAGING_DATABASE_URL` | ChatGPT/Hark | تمام مسیرها با حساب تست و evidence؛ داده‌ها پاک‌سازی و ثبت شوند | PR #13/#16؛ workflow staging-e2e |
| PH1-002 | تست tenant isolation با دو سالن | 1 | P0 | In Progress | تکمیل browser و ماتریس RLS | ChatGPT/Hark | هیچ read/write بین سالن‌ها؛ RLS و RPC در همه مسیرهای حساس تست شوند | API suite run 52560310655؛ migrations 0009–0018 |
| PH1-003 | enforce ظرفیت منابع/ایستگاه‌ها | 1 | P1 | Not Implemented (DB trigger در 0021؛ engine و UI ناقص) | اتصال station_id/capacity به EngineData و پنل کاتالوگ | ChatGPT/GitHub | پیشنهاد زمان و RPC هر دو ظرفیت ایستگاه را رعایت کنند؛ ایستگاه و تخصیص Offer قابل مدیریت باشد | `drizzle/migrations/0021...`; `src/lib/scheduling/engine.ts`; `panel.server.ts` |
| PH1-005 | پذیرش Migration 0021/0022 و HOME-CMS | 1 | P1 | Not Implemented | تست PGlite/RLS/RPC اختصاصی و browser acceptance | ChatGPT/GitHub | 0021 و 0022 در تست ایزوله اعمال شوند؛ publish/restore فقط platform admin؛ route `/admin/homepage` در موبایل/دسکتاپ کار کند | `drizzle/migrations/0021*`, `0022*`; PR #24 |
| PH1-004 | تست تقویم شمسی، موبایل و RTL | 1 | P1 | Blocked | پیش‌نیازهای امن اجرای browser workflow و دسترسی تست | ChatGPT / Browser | مسیرهای اصلی در موبایل و RTL بدون overflow/تاریخ اشتباه | PR #2/#5/#13 |
| OPS-001 | حذف وابستگی build/auth اجباری به Lovable | 0 | P1 | Completed (PR #17 در Preview ادغام شد، 2026-12-30 00:52 UTC) | — | ChatGPT | نصب، build و auth بدون SDK/config/preview broker Lovable؛ حفظ خروجی Docker و native Supabase OAuth | PR #17؛ Preview `27e9443`؛ Deploy run 52649585863 |
| PH2-001 | اتصال پنل SMS و OTP واقعی | 2 | P1 | Blocked | انتخاب/دسترسی ارائه‌دهنده پیامک | ChatGPT/Hark | ارسال/تأیید/محدودسازی/بازیابی؛ تا آن زمان OTP اجباری نشود | PR #14 research |
| PH2-002 | درگاه، پرداخت آنلاین، webhook و استرداد آنلاین | 2 | P1 | Blocked / نیازمند تصمیم ارائه‌دهنده و قرارداد سالن | ارائه‌دهنده پرداخت و سیاست بیعانه/refund | ChatGPT + مالک | پرداخت اتمیک، webhook idempotent، تطبیق تراکنش؛ بدون درگاه تا تصمیم | هنوز پیاده‌سازی نشده؛ حسابداری سبک به Phase 3 منتقل شد |
| PH3-001 | CRM، پرونده مشتری، وفاداری و لیست انتظار | 3 | P2 | In Progress (پایه CRM پیاده‌سازی شده؛ Migration 0020 طبق snapshot قبلی در Staging اعمال شده؛ runtime و consent نیازمند پذیرش) | browser acceptance و سیاست حریم خصوصی/consent | ChatGPT/GitHub | داده tenant-scoped، consent و history audit؛ هیچ ادعای runtime بدون بررسی | `salon_customers`، سوابق از رزرو واقعی، یادداشت خصوصی پذیرش، صفحات `/panel/$slug/customers`; وفاداری، لیست انتظار و نظرسنجی هنوز ساخته نشده |
| PH3-002 | نظرات واقعی، گالری و دایرکتوری | 3 | P2 | Pending Approval | رزرو تأییدشده و storage policy | ابزار توسعه مستقل با تأیید مالک | فقط مشتری مراجعه‌کرده نظر بدهد؛ تصاویر امن و واقعی | هنوز پیاده‌سازی نشده |


## نقطه تحویل 2026-12-30

- نسخه یکپارچه و گزارش تحویل: `docs/RELEASE_HANDOVER.md`؛ شاخه تحویل `release/salonos-phase1-handover`.
- CI آخرین HEAD: run `52628242642` موفق؛ 25 فایل / 263 تست، Build، TypeScript و ESLint موفق.
- اجرای Staging browser run `52628242657`: ارسال ایمیل بازیابی با HTTP 429 محدود شد؛ مراحل ساخت رمز و ورود با رمز جدید موفق‌اند. ارسال ایمیل واقعی در Staging نیازمند SMTP مناسب است و مانع محیطی محسوب می‌شود.
- طبق تصمیم مالک در 2026-12-30، چرخش کلید Staging فعلاً به تعویق افتاده و استفاده محدود پیش‌انتشار بدون داده حساس پذیرفته شده است؛ این تصمیم حادثه را رفع نمی‌کند و پیش از داده واقعی/Production باید rotate/revoke، secret به‌روزرسانی و log حذف شود. workflowهای وابسته به کلید چرخیده‌شده اجرا نشوند.
- PR #16 و قابلیت‌های PR #15 در شاخه تحویل موجودند؛ ادغام مجدد آن‌ها لازم نیست. PR #14 / Migration 0019 به علت تعارض با سیاست OTP غیراجباری کنار گذاشته شد.
- مواردی که برای انتشار عمومی همچنان P0/P1 هستند: پذیرش کامل مرورگر روی HEAD تحویل، تست هم‌زمانی دیتابیس، ماتریس tenant isolation، بررسی توابع SECURITY DEFINER و Trigger مربوط به busy_end.


## استقرار روی VPS — انجام شد (2026-12-30)

- [x] استقرار نسخه تحویل روی Arvan VPS: run `52631560534` موفق.
- [x] ارتقای شاخه deploy از `aff8c130` به `5a145546` به روش Fast-forward، بدون حذف تاریخچه.
- [x] ساخت Docker image و راه‌اندازی container جدید؛ health check محلی HTTP 200 و Nginx فعال.
- [ ] فعال‌سازی HTTPS و گواهی TLS برای hostname آزمایشی یا دامنه نهایی.
- [ ] تست مرورگر از مسیر عمومی روی VPS و پذیرش مسیرهای اصلی در محیط مستقر.
- [ ] تکمیل امنیت و پذیرش Phase 1 طبق فهرست همین سند.


## ADM-01 — تأیید دسترسی اولیه مدیر مرکزی
- **فاز:** Phase 0
- **اولویت:** P0
- **وضعیت:** Pending Approval
- **وابستگی:** شناسه حساب مدیر مرکزی در Staging و تأیید مالک
- **ابزار مناسب:** ChatGPT/Hark با دسترسی خواندنی Supabase و بررسی کد؛ بدون تغییر Auth تا مجوز جداگانه
- **معیار پذیرش:** شماره موبایل/شناسه حساب مجاز مدیر مرکزی مشخص شود؛ ورود از `/auth` و دسترسی `/admin` با حساب واقعی Staging تأیید شود؛ هیچ رمز عبوری در مخزن ثبت نشود.
- **لینک:** `src/routes/_authenticated/admin.index.tsx`, `src/lib/registration.server.ts`

## ADM-02 — پذیرش کامل پنل مدیریت مرکزی سالن‌ها
- **فاز:** Phase 0 / Phase 1
- **اولویت:** P0
- **وضعیت:** In Progress (کد موجود؛ پذیرش مرورگر/نقش واقعی اثبات نشده)
- **وابستگی:** ADM-01، سیاست‌های RLS و audit
- **ابزار مناسب:** ChatGPT/Hark؛ مرورگر برای تست نقش مدیر و کاربر عادی
- **معیار پذیرش:** کارت‌های وضعیت، فیلتر، جست‌وجو، پرونده سالن، مدارک، مالک/اعضا، درخواست تکمیل، تأیید/رد/تعلیق و audit با حساب مدیر واقعی کار کنند؛ کاربر عادی هیچ دسترسی مدیریتی نداشته باشد.
- **لینک:** `/admin`, `/admin/salons/:salonId`, `/admin/fields`

## ADM-03 — فهرست مشتریان و سیاست دسترسی
- **فاز:** Phase 1 (فهرست مشتریان عملیاتی سالن)؛ Phase 3 (CRM کامل)
- **اولویت:** P1
- **وضعیت:** Pending Approval
- **وابستگی:** تعیین اینکه مدیر مرکزی به داده سراسری دسترسی دارد یا فقط آمار/پرونده هر سالن؛ سیاست حریم خصوصی و tenant isolation
- **ابزار مناسب:** ChatGPT برای معماری/امنیت؛ ابزار UI بیرونی فقط در صورت نیاز و با تأیید صریح مالک
- **معیار پذیرش:** فهرست مشتریان سالن در محدوده مجوز owner/manager/receptionist با جست‌وجو و سوابق رزرو؛ عدم نشت بین سالن‌ها؛ دسترسی مرکزی سراسری فقط در صورت تصویب صریح و با audit و حداقل‌سازی اطلاعات.
- **لینک:** `docs/PRODUCT_DECISIONS_AND_ROADMAP.md`, `docs/PROJECT_MASTER_PLAN.md`

## ADM-04 — مستندسازی و نمایش داشبورد مدیر مرکزی
- **فاز:** Phase 1
- **اولویت:** P1
- **وضعیت:** Pending
- **وابستگی:** ADM-02 و تعریف معیارهای عملیاتی
- **ابزار مناسب:** ChatGPT؛ ابزار UI بیرونی فقط در صورت تأیید صریح مالک و بدون وابستگی runtime/build
- **معیار پذیرش:** نمای مدیریتی سالن‌های فعال، در انتظار، نیازمند تکمیل، رد/تعلیق و مسیر ورود به پرونده هر سالن؛ KPIها فقط از داده معتبر محاسبه شوند؛ راهنمای کوتاه عملیاتی مالک (URL ورود، روش احراز هویت، صف تأیید، سالن‌های فعال، بازیابی امن رمز؛ بدون درج secret).
- **نگاشت شناسه‌های قدیمی:** ADMIN-001/ADM-001 → ADM-01؛ ADMIN-002/ADM-002 → ADM-02؛ ADMIN-003..005/ADM-003/ADM-004(مشتریان) → ADM-03؛ ADM-005 (داشبورد) و ADM-004 (راهنما) → ADM-04.
- **لینک:** `src/routes/_authenticated/admin.index.tsx`


| GOV-001 | پروتکل اجرایی اختصاصی ChatGPT و ترتیب مرجع‌خوانی | 0 | P0 | Completed (PR #25 merged) | — | ChatGPT | AGENTS و Master Plan به پروتکل ارجاع دهند؛ نقش فقط برای ChatGPT باشد؛ handoff بین چت‌ها قابل ادامه باشد | merge `760ef10e` |
| GOV-002 | مشخصات جامع منطق محصول و تصمیم‌های باز | 0–7 | P0 | Design baseline documented (نسخه 0.3؛ تصمیم‌های عددی/سیاستی باز) | تصویب سیاست‌های باز توسط مالک | ChatGPT + مالک | همه نقش‌ها/جریان‌ها/مجوزها/حالت‌ها/استثناها/مالی/امنیت و سناریوهای انتهابه‌انتها ثبت؛ موارد باز قطعی فرض نشوند | `docs/PRODUCT_LOGIC_SPEC.md`; `docs/phases/phase-03-crm-accounting.md` |
| INT-001 | تعیین تکلیف همه branchها و خروجی‌های AI | 0 | P0 | تصمیم محتوایی انجام شد؛ حذف refها Blocked by ابزار Delete Ref | اتصال GitHub دارای Delete Ref | ChatGPT/GitHub | هر branch ادغام، نگهداری مرحله‌ای یا حذف مستند؛ هیچ کد یتیم نماند | `docs/BRANCH_DISPOSITION.md`؛ 24 branch مشاهده‌شده |
| INT-002 | رفع مانع TypeScript/ESLint در PR #24 | 1 | P0 | Completed (CI #254، #262 و #270 موفق) | — | ChatGPT/GitHub | Vitest، Build، TypeScript، PGlite 0018–0020 و ESLint سبز | `e0b9c8e6`; run `53146020858`; run `53146353317`; run `53146543925`; run `53146715102` |
| BOOK-004 | تفکیک رزروکننده، حساب‌دار، دریافت‌کننده و پرداخت‌کننده | 1/3 | P1 | Needs Owner Decision | سیاست رزرو برای دیگران و guest identity | ChatGPT + مالک | مدل داده و سیاست overlap مانع رزرو خانواده نشود و ضدسوءاستفاده قابل اعمال باشد | docs/PRODUCT_LOGIC_SPEC.md |
| DATA-001 | واردسازی اطلاعات سالن و سوابق از Excel/CSV | 1/3 | P1 | Planned — نیازمند طراحی جریان import | الگوی فایل واقعی و نگاشت فیلدهای فعلی | ChatGPT + مالک | پیش‌نمایش، نگاشت ستون، اعتبارسنجی، نرمال‌سازی موبایل/تاریخ شمسی، گزارش خطا، تشخیص تکراری، import قابل بازگشت و حفظ tenant | docs/PRODUCT_LOGIC_SPEC.md / Phase 1 data onboarding |
| FIN-003 | زیرساخت دفتر رویدادهای مالی و حسابداری سبک | 3 | P1 | Design documented / implementation not started | تصمیم‌های واحد پول، سهم متخصص، refund و گزارش | ChatGPT + مالک | ledger قابل audit، ثبت درآمد/هزینه/دریافت/بیعانه/سهم/استرداد؛ بدون درگاه یا وصول آنلاین | `docs/phases/phase-03-crm-accounting.md` |


## وضعیت حاکمیت و یکپارچه‌سازی — 2027-01-01

- GOV-001 تکمیل شد: PR #25 با merge commit `760ef10e645900dfbc97e9d77dcdc584406d0a2b` در شاخه integration ادغام شده است.
- INT-002: اصلاح نوع `review_required` در commit `e0b9c8e60b0980033fc7f96a699c41307851df35` انجام شد؛ CI جدید هنوز نتیجه نداده است.
- INT-001: تصمیم محتوایی 22 شاخه در `docs/BRANCH_DISPOSITION.md` ثبت شده؛ حذف واقعی refها به‌علت نبود ابزار Delete Ref هنوز انجام نشده است.


## به‌روزرسانی اجرایی — 2027-01-01

- PR #25 ادغام شد و PR #21 بسته شد؛ PR #24 Ready for review و CI #270 موفق است.
- اصلاح TypeScript و قالب‌بندی کامل شد؛ این وضعیت جایگزین آزمون مستقل 0021/0022 یا پذیرش مرورگر نیست.
- PGlite فعلی فقط 0018–0020 را اجرا می‌کند. ظرفیت ایستگاه در DB 0021 وجود دارد، اما موتور پیشنهاد و UI مدیریت ایستگاه هنوز station-aware نیستند.
- طراحی حسابداری سبک Phase 3 در `docs/phases/phase-03-crm-accounting.md` ثبت شده؛ پیاده‌سازی هنوز شروع نشده است.
- حذف branchها به دلیل نبود ابزار Delete Ref انجام نشده؛ PRهای #22 و #23 تا پذیرش PR #24 باز نگه داشته شده‌اند.
