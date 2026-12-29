# SalonOS — فهرست نواقص و وظایف باز

> وضعیت‌ها فقط یکی از این مقادیر است: Completed، Verified، In Progress، Blocked، Pending Approval. مرجع وضعیت و اولویت: `docs/PROJECT_MASTER_PLAN.md`.

| ID | عنوان | فاز | اولویت | وضعیت | وابستگی | ابزار مناسب | معیار پذیرش | PR / Commit |
|---|---|---|---|---|---|---|---|---|
| ARC-001 | موجودی 24 شاخه، 16 PR، Migrationها و snapshot SHAها | 0 | P0 | Verified | دسترسی GitHub | ChatGPT/GitHub | تمام refها و tree SHAها در آرشیو ثبت باشند | archive / ffe2bfed |
| ARC-002 | ساخت Git Bundle یا ZIP آفلاین کامل | 0 | P2 | Blocked | محیط دارای Git و DNS دسترس‌پذیر | Git / ChatGPT Work | bundle با git bundle verify یا ZIPهای SHAدار بازیابی‌پذیر | فعلاً انجام نشده |
| ARC-003 | فهرست کامل Commitهای قابل دسترسی و شاخه‌ای | 0 | P1 | Verified | GitHub compare API | ChatGPT/GitHub | SHA، پیام، تاریخ، tree، parent و منبع تمام commitها در JSON ثبت شود | commit-history.json / 249 records |
| ARC-004 | تطبیق SHA-256 فایل‌های migration با hashهای Drizzle | 0 | P1 | In Progress | دسترسی خواندنی Staging و فایل‌های SQL | ChatGPT/Hark | هر 19 فایل با ردیف ledger تطبیق و اختلاف صفر/مستند شود | journal 0000–0018 |
| STG-001 | موجودی خواندنی Staging و وضعیت Migration 0018 | 0 | P0 | Verified | Supabase read-only | ChatGPT/Supabase | 19 ردیف Drizzle و catalog با شواهد ثبت شود | 2026-12-29 |
| STG-002 | اجرای API integration suite روی Staging و پاک‌سازی داده‌ها | 0/1 | P0 | Verified | کلید Staging و service API | ChatGPT/GitHub Actions | 68 PASS، صفر FAIL، دو SMTP-SKIP؛ پاک‌سازی کاربران/سالن/Storage تأیید شود | run 52560310655 / bdf6aaf |
| SET-001 | داشبورد Setup و معیارهای تکمیل | 1 | P0 | Verified | CI integration | ChatGPT/Base44 | Vitest/TS/Build/ESLint موفق؛ browser جداگانه pending | PR #15 / e3e540d |
| SET-002 | بررسی قواعد درصد Setup و منابع وابسته به خدمت | 1 | P1 | Pending Approval | مدل نیاز منبع و تصمیم ظرفیت | ChatGPT/Hark | هیچ سالن دارای خدمت منبع‌محور به‌اشتباه آماده اعلام نشود | PR #15 |
| SCH-001 | دقت یک‌دقیقه‌ای در findPlans و validatePlan | 1 | P0 | Verified | CI integration | ChatGPT/Hark | شروع‌های دقیقه‌ای؛ 15/30 grid رد نکند؛ تست CI موفق | e3e540d / run 52552435056 |
| SCH-002 | مرز cleanup اختصاصی متخصص/خدمت و پنجره کاری | 1 | P0 | Verified | SCH-001 | ChatGPT/Hark | duration 20 + cleanup 5 → busy_end 10:25؛ شروع 10:25 مجاز؛ cleanup خارج شیفت رد شود | e3e540d |
| DB-001 | هم‌راستاسازی trigger ساعت سالن با busy_end | 1 | P1 | Pending Approval | Migration جدید و تأیید مالک | ChatGPT/Hark | trigger در DB نیز busy_end را داخل ساعت سالن enforce کند | Staging trigger audit |
| BOOK-001 | تست اتمیک رزرو مهمان/مشتری و race condition | 1 | P0 | Blocked | کلید Staging چرخانده شود؛ STAGING_DATABASE_URL لازم است | ChatGPT/Hark | دو درخواست متعارض هم‌زمان حداکثر یک رزرو معتبر بسازند و فقط یک رزرو ثبت شود | exclusion constraint / PR #16 |
| SEC-001 | بررسی RLS خاموش جدول drizzle.__drizzle_migrations | 0 | P0 | Pending Approval | بررسی schema exposure و tooling | ChatGPT/Hark/Supabase | دسترسی API، role grants و نیاز RLS مستند؛ هیچ تغییر بدون مجوز | Staging catalog 2026-12-29 |
| SEC-002 | Audit توابع SECURITY DEFINER و search_path | 0 | P1 | Pending Approval | فهرست advisor و تست role | ChatGPT/Hark | هر تابع anon/auth توجیه و body/permission تست شود | Supabase advisor 2026-12-29 |
| SEC-003 | Leaked Password Protection در Auth | 0 | P2 | Pending Approval | تصمیم مالک و ارزیابی اثر | Supabase | تنظیم فقط پس از تأیید جداگانه تغییر کند | Supabase advisor |
| SEC-007 | چرخش کلید محرمانه Staging و حذف گزارش Actions افشاشده | 0 | P0 | Blocked | اقدام مالک در Supabase و GitHub | Owner / Supabase / GitHub | کلید قبلی revoke؛ `SALONOS_ENV` با کلید جدید؛ run 52560310655 حذف؛ Preview فقط پس از به‌روزرسانی secret redeploy شود | run 52560310655 / workflow staging-e2e |
| AUTH-001 | تثبیت سیاست OTP غیراجباری تا اتصال SMS | 0 | P0 | Verified | تصمیم مالک و Staging setting false | ChatGPT | اسناد مرجع عدم قفل نقش‌ها را یکسان بیان کنند | Staging 2026-12-29 |
| AUTH-002 | مهاجرت امن حساب‌های legacy و حذف مسیرهای ایمیل/Google | 0 | P1 | Blocked | OTP واقعی یا روش اثبات موردتأیید مالک | ChatGPT/Hark | همان user_id و memberships حفظ؛ بدون حساب تکراری؛ تست بازیابی | PR #14 candidate |
| AUTH-003 | تست ورود مدیر مرکزی و بازبینی سالن | 0/1 | P1 | In Progress | چرخش کلید Staging؛ سپس browser | ChatGPT/Hark | admin بدون signup عمومی؛ role server-side؛ review/audit کامل در UI و API | PR #3/#8/#13؛ API tests run 52560310655 |
| PH1-001 | تست مرورگر مسیرهای ثبت‌نام تا رزرو در Staging | 1 | P0 | Blocked | چرخش کلید Staging و `STAGING_DATABASE_URL` | ChatGPT/Hark | تمام مسیرها با حساب تست و evidence؛ داده‌ها پاک‌سازی و ثبت شوند | PR #13/#16؛ workflow staging-e2e |
| PH1-002 | تست tenant isolation با دو سالن | 1 | P0 | In Progress | تکمیل browser و ماتریس RLS | ChatGPT/Hark | هیچ read/write بین سالن‌ها؛ RLS و RPC در همه مسیرهای حساس تست شوند | API suite run 52560310655؛ migrations 0009–0018 |
| PH1-003 | enforce ظرفیت منابع/ایستگاه‌ها | 1 | P1 | Pending Approval | تصمیم مدل منابع و رزرو اتمیک | ChatGPT/Hark یا Base44 | ظرفیت اتاق/صندلی/تخت در پیشنهاد و RPC یکسان enforce شود | stations موجود؛ engine ناقص |
| PH1-004 | تست تقویم شمسی، موبایل و RTL | 1 | P1 | Blocked | چرخش کلید Staging و اجرای مجدد browser workflow | ChatGPT/Lovable | مسیرهای اصلی در موبایل و RTL بدون overflow/تاریخ اشتباه | PR #2/#5/#13 |
| OPS-001 | حذف وابستگی اجباری build-time به Lovable | 0 | P1 | Pending Approval | شناخت config رسمی TanStack/Vite و CI | ChatGPT/Hark | build/deploy بدون package/config Lovable و بدون افت preview auth | package.json / vite.config.ts |
| PH2-001 | اتصال پنل SMS و OTP واقعی | 2 | P1 | Blocked | انتخاب/دسترسی ارائه‌دهنده پیامک | ChatGPT/Hark | ارسال/تأیید/محدودسازی/بازیابی؛ تا آن زمان OTP اجباری نشود | PR #14 research |
| PH2-002 | بیعانه، پرداخت، استرداد و حسابداری | 2 | P1 | Pending Approval | قرارداد سالن و درگاه هر سالن | ChatGPT/Base44 | پرداخت اتمیک، webhook idempotent، دفتر مالی قابل تطبیق | هنوز پیاده‌سازی نشده |
| PH3-001 | CRM، پرونده مشتری، وفاداری و لیست انتظار | 3 | P2 | Pending Approval | تکمیل Phase 1/2 و سیاست حریم خصوصی | Base44/Lovable | داده tenant-scoped، consent و history audit | هنوز پیاده‌سازی نشده |
| PH3-002 | نظرات واقعی، گالری و دایرکتوری | 3 | P2 | Pending Approval | رزرو تأییدشده و storage policy | Base44/Lovable | فقط مشتری مراجعه‌کرده نظر بدهد؛ تصاویر امن و واقعی | هنوز پیاده‌سازی نشده |


| ADM-001 | تثبیت ورود مدیر مرکزی و ارائه روش امن provisioning اعتبارنامه؛ شناسایی مسیر واقعی ورود | 0 | P0 | In Progress | بررسی Auth و کد admin route؛ دسترسی امن مالک | ChatGPT/GitHub + مرورگر VPS | مدیر مرکزی بدون signup عمومی با حساب provisionشده وارد شود؛ روش ساخت/بازیابی حساب مستند شود؛ هیچ رمز پیش‌فرض/ثابت در کد نباشد | Master Plan §11 |
| ADM-002 | تکمیل/تأیید صف سالن‌های در انتظار بررسی و گردش‌کار approve/reject/needs_completion | 0/1 | P0 | In Progress | ADM-001 و server-side authorization | ChatGPT/Hark | مدیر pendingها را ببیند، پرونده را باز کند، تکمیل بخواهد/تأیید/رد کند؛ تغییرات audit شوند | Master Plan §11؛ PRهای ثبت‌نام |
| ADM-003 | فهرست و صفحه جزئیات سالن‌های تأییدشده در پنل مرکزی | 1 | P0 | Pending Approval | ADM-001؛ مدل داده سالن | ChatGPT/Lovable | جست‌وجو/فیلتر و نمایش مشخصات، مالک، وضعیت، خدمات، متخصصان و تاریخچه؛ فقط مدیر مرکزی مجاز | Master Plan §11 |
| ADM-004 | فهرست مشتریان در پنل مرکزی با جست‌وجو و حداقل‌سازی داده | 1/3 | P1 | Pending Approval | ADM-001؛ سیاست حریم خصوصی و tenant scope | ChatGPT + Lovable | جست‌وجوی مشتری، نمایش فیلدهای مجاز و خلاصه رزرو؛ عدم افشای یادداشت خصوصی سالن؛ audit برای دسترسی حساس | Master Plan §11 |
| ADM-005 | داشبورد شاخص‌های مدیریت مرکزی و شمارنده‌های واقعی | 0/1 | P1 | Pending Approval | ADM-002/003/004 | Lovable | شمارنده‌ها از queryهای واقعی وضعیت سالن/مشتری تغذیه شوند و با داده تست تطبیق داشته باشند | Master Plan §11 |

## نقطه تحویل 2026-12-30

- نسخه یکپارچه و گزارش تحویل: `docs/RELEASE_HANDOVER.md`؛ شاخه تحویل `release/salonos-phase1-handover`.
- CI آخرین HEAD: run `52628242642` موفق؛ 25 فایل / 263 تست، Build، TypeScript و ESLint موفق.
- اجرای Staging browser run `52628242657`: ارسال ایمیل بازیابی با HTTP 429 محدود شد؛ مراحل ساخت رمز و ورود با رمز جدید موفق‌اند. ارسال ایمیل واقعی در Staging نیازمند SMTP مناسب است و مانع محیطی محسوب می‌شود.
- کلید Staging برای استفاده محدود پیش‌انتشار با پذیرش ریسک مالک ادامه می‌یابد؛ پیش از داده واقعی/Production باید rotate شود. این مورد مانع تحویل شاخه نیست، اما مانع ورود داده واقعی است.
- PR #16 و قابلیت‌های PR #15 در شاخه تحویل موجودند؛ ادغام مجدد آن‌ها لازم نیست. PR #14 / Migration 0019 به علت تعارض با سیاست OTP غیراجباری کنار گذاشته شد.
- مواردی که برای انتشار عمومی همچنان P0/P1 هستند: پذیرش کامل مرورگر روی HEAD تحویل، تست هم‌زمانی دیتابیس، ماتریس tenant isolation، بررسی توابع SECURITY DEFINER و Trigger مربوط به busy_end.


## استقرار روی VPS — انجام شد (2026-12-30)

- [x] استقرار نسخه تحویل روی Arvan VPS: run `52631560534` موفق.
- [x] ارتقای شاخه deploy از `aff8c130` به `5a145546` به روش Fast-forward، بدون حذف تاریخچه.
- [x] ساخت Docker image و راه‌اندازی container جدید؛ health check محلی HTTP 200 و Nginx فعال.
- [ ] فعال‌سازی HTTPS و گواهی TLS برای hostname آزمایشی یا دامنه نهایی.
- [ ] تست مرورگر از مسیر عمومی روی VPS و پذیرش مسیرهای اصلی در محیط مستقر.
- [ ] تکمیل امنیت و پذیرش Phase 1 طبق فهرست همین سند.


## پنل مدیریت مرکزی پلتفرم

| ID | عنوان | فاز | اولویت | وضعیت | وابستگی | ابزار مناسب | معیار پذیرش | PR / Commit |
|---|---|---|---|---|---|---|---|---|
| ADMIN-001 | تحویل دسترسی امن مدیر مرکزی و تعیین شماره ورود | 0 | P0 | Blocked | بررسی تنظیم امن allowlist/provision حساب؛ بدون افشای secret | ChatGPT + مالک/مدیر زیرساخت | مالک با شماره موبایل مجاز و رمز معتبر وارد شود؛ حساب از مسیر امن تحویل شود؛ هیچ credential در Git نباشد | مسیرهای `/admin` و server-side admin guard |
| ADMIN-002 | پذیرش مرورگری داشبورد بررسی سالن‌ها | 0/1 | P1 | In Progress | ADMIN-001 و محیط Preview | ChatGPT | pending در فیلتر «در انتظار بررسی»، approved در «فعال»؛ جزئیات، تصمیم و audit عملیاتی تأیید شوند | `src/routes/_authenticated/admin.index.tsx`; `admin.salons.$salonId.tsx` |
| ADMIN-003 | فهرست سراسری مشتریان برای مدیر پلتفرم | 0/3 | P2 | Pending Approval | تعیین دامنه دسترسی، حداقل‌سازی داده و سیاست حریم خصوصی | ChatGPT برای طراحی/امنیت؛ Lovable برای UI پس از تصویب | جست‌وجو و فیلتر مشتریان در سطح پلتفرم، نمایش حداقلی اطلاعات، audit و عدم افشای داده‌های غیرضروری؛ مستقل از CRM سالن | در کد فعلی route سراسری تأیید نشده |
| ADMIN-004 | مستندسازی و تست مسیر مشاهده مشتریان هر سالن | 1 | P1 | Pending Approval | شناسایی routeهای رزرو/مشتری و ماتریس نقش‌ها | ChatGPT/Hark | مالک/مدیر/پذیرش فقط مشتریان همان salon_id را ببینند؛ RLS و تست دو سالن موفق | بررسی مسیرهای فعلی رزرو و RLS |


| ADM-001 | تعیین و تحویل امن حساب ورود مدیر مرکزی (موبایل/رمز و platform-admin allowlist) | 0 | P0 | In Progress | وجود حساب مالک/مدیر مجاز و بررسی provisioning سمت سرور | ChatGPT + مالک | ورود از /auth و دسترسی /admin با حساب واقعی؛ کاربر عادی ممنوع؛ credential خارج از Git به مالک تحویل شود | /admin; registration.server.ts |
| ADM-002 | پذیرش کامل پنل سالن‌های منتظر و تأییدشده | 0/1 | P0 | In Progress | ADM-001 و Staging browser access | ChatGPT/Hark | pending_review در فیلتر پیش‌فرض؛ approved در فیلتر فعال؛ جزئیات، مالک/اعضا، مدارک، تصمیم/دلیل، audit و refresh صحیح | /admin; /admin/salons/:salonId; PR #3/#8/#13 |
| ADM-003 | طراحی و ساخت فهرست مرکزی مشتریان | 3 (پیش‌نیاز پایه در 1) | P1 | Pending Approval | تصمیم دامنه دسترسی مدیر مرکزی در برابر مدیر سالن؛ سیاست حریم خصوصی | ChatGPT معماری؛ Lovable در صورت UI مستقل بزرگ | جست‌وجوی مشتری، پروفایل و سوابق مجاز؛ هیچ نشت داده بین سالن‌ها؛ audit دسترسی حساس | فعلاً مسیر مرکزی موجود نیست |
| ADM-004 | راهنمای عملیاتی مالک برای پنل مرکزی | 0/1 | P1 | Pending Approval | تکمیل ADM-001 و ADM-002 | ChatGPT | URL ورود، روش احراز هویت، مسیر صف تأیید، فهرست سالن فعال و مشتریان، راه امن بازیابی رمز؛ بدون درج secret | docs/PROJECT_MASTER_PLAN.md |

## پنل مدیریت مرکزی سایت — وظایف افزوده‌شده در 2026-12-30

| ID | عنوان | فاز | اولویت | وضعیت | وابستگی | ابزار مناسب | معیار پذیرش | PR / Commit |
|---|---|---|---|---|---|---|---|---|
| ADMIN-001 | تحویل دسترسی امن مدیر مرکزی و تعیین شناسه/شماره ورود مالک | 0 | P0 | Blocked | بررسی حساب provision شده و Auth؛ دسترسی خواندنی Staging | ChatGPT + مالک | مالک با حساب مجاز وارد شود؛ شناسه و روش تعیین/بازیابی رمز امن تحویل شود؛ هیچ credential در Git نباشد | مسیر `/admin`؛ بررسی کد/Auth لازم |
| ADMIN-002 | پذیرش مرورگری صف سالن‌های در انتظار تأیید | 0/1 | P0 | In Progress | ADMIN-001 و Preview browser | ChatGPT/Hark | سالن pending در `/admin` قابل مشاهده و بازشدن باشد؛ تصمیم تأیید/رد/تکمیل با audit ثبت شود | `admin.index`, `admin.salons.$salonId` |
| ADMIN-003 | فهرست سالن‌های تأییدشده و فعال | 1 | P1 | Pending Approval | بررسی UI و وضعیت‌های واقعی سالن | ChatGPT | فهرست/فیلتر Approved/Active با نام، slug، شهر، مالک، تاریخ تأیید و وضعیت؛ جزئیات و audit | `admin.index`, `admin.salons.$salonId` |
| ADMIN-004 | تعیین و تست دسترسی مشتریان هر سالن | 1 | P1 | Pending Approval | route inventory و ماتریس نقش/RLS | ChatGPT/Hark | owner/manager/receptionist فقط مشتریان همان salon_id را ببینند؛ تست دو سالن و audit موفق | بررسی routes و RLS |
| ADMIN-005 | تصمیم و در صورت تصویب، فهرست سراسری مشتریان در Platform Admin | 3 یا عملیات پشتیبانی | P2 | Pending Approval | use case، حداقل‌سازی داده و حریم خصوصی | ChatGPT برای امنیت؛ Lovable برای UI | فقط داده لازم، جست‌وجو/فیلتر کنترل‌شده و audit؛ بدون گسترش ناخواسته CRM | route سراسری فعلاً تأیید نشده |

یادداشت: routeهای `/admin`، `admin.salons.$salonId` و `/admin/fields` در اسناد/دفتر فعالیت گزارش شده‌اند؛ این امر محل دقیق فیلترهای Pending/Approved، اعتبار credential مدیر یا وجود فهرست مشتریان را اثبات نمی‌کند. هیچ username/password پیش‌فرضی نباید حدس زده شود.

| ADMIN-005 | مدیریت کاربران و اعضای پلتفرم/اعضای سالن در پنل مرکزی | 0/1 | P1 | Pending Approval | تعریف ماتریس دسترسی و اتصال به داده‌های موجود | ChatGPT برای مجوز/RLS؛ Lovable برای UI در صورت نیاز | فهرست و جست‌وجوی کاربران و اعضا، نقش/وضعیت/عضویت‌ها؛ هیچ تغییر نقش حساس بدون مجوز و audit؛ عدم افشای داده بین سالن‌ها | بررسی routeها و schema فعلی |
| ADMIN-006 | داشبورد شاخص‌های مدیریتی مرکزی | 0/1 | P1 | Pending Approval | تثبیت queryهای امن و تعریف شاخص‌ها | ChatGPT برای backend/security؛ Lovable برای UI در صورت نیاز | شمارنده‌های واقعی pending/approved/rejected/suspended salons، مشتریان و فعالیت‌ها؛ محاسبه سمت سرور و کنترل دسترسی | بخش 11 در PROJECT_MASTER_PLAN |
