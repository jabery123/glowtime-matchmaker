# SalonOS — فهرست کارهای باز و اولویت اجرایی

> مرجع وضعیت و اولویت: `docs/PROJECT_MASTER_PLAN.md`
> نسخه مبنا: Preview `e6b41a0be6f19f279c31ccbedf72c2ab83daa6c4`، مستقر روی VPS.
> وضعیت Migrationهای Staging: 0019 و 0020 اعمال شده‌اند. Production تغییر نکرده است.

| ID | عنوان | فاز | اولویت | وضعیت | معیار خروج / یادداشت |
|---|---|---:|---|---|---|
| QA-01 | پذیرش مرورگر نسخه VPS و دسترسی عمومی | 0/1 | P0 | Open | HTTP/HTTPS عمومی، ورود، ثبت‌نام، پنل مدیر، Setup، رزرو و CRM در مرورگر واقعی؛ evidence لازم |
| SEC-01 | ماتریس RLS و tenant isolation | 0 | P0 | Open | دو سالن و تمام نقش‌ها؛ هیچ read/write غیرمجاز؛ RPCها و SECURITY DEFINER نیز بررسی شوند |
| BOOK-01 | تست race و هم‌زمانی رزرو | 1 | P0 | Open | دو درخواست متعارض هم‌زمان؛ حداکثر یک رزرو موفق؛ تست در PostgreSQL ایزوله |
| CRM-01 | پذیرش CRM و محرمانگی یادداشت | 1/3 | P0 | Open | فهرست/پرونده/سوابق؛ فقط front desk مجاز؛ تست نویسنده/مدیر/نقش‌های دیگر |
| ADM-01 | پذیرش مدیر مرکزی و بازبینی سالن | 0/1 | P0 | Open | حساب مدیر واقعی Staging، نقش سمت سرور، صف و پرونده، approve/reject/audit |
| SEC-007 | چرخش کلید Staging و پاک‌سازی گزارش | 0 | P0 پیش از داده واقعی | Deferred by Owner | کلید قبلی revoke، Secret جدید، پاک‌سازی log؛ قبل از داده واقعی یا Production اجباری |
| DB-001 | هم‌راستایی Trigger ساعت سالن با busy_end | 1 | P1 | Open | DB نیز مدت + cleanup را داخل ساعت سالن enforce کند؛ Migration فقط پس از مجوز |
| PH1-003 | enforce ظرفیت ایستگاه/منابع | 1 | P1 | Not Implemented | engine، پیشنهاد، validate و DB باید ظرفیت یکسان را اتمیک رعایت کنند |
| BOOK-002 | جابه‌جایی اتمیک رزرو | 1 | P1 | Not Implemented | اعتبارسنجی زمان/متخصص/منبع جدید، ثبت تاریخچه و جلوگیری از آزادشدن/گرفتن ناقص ظرفیت |
| DATA-001 | واردسازی CSV/XLSX و نوبت‌های آینده | 1 | P1 | Not Implemented | پیش‌نمایش، mapping، اعتبارسنجی، normalize موبایل، گزارش خطا و جلوگیری از double booking |
| AUTH-002 | مهاجرت حساب‌های قدیمی ایمیل/Google | 0 | P1 | Blocked | حفظ user_id و عضویت؛ بدون حساب تکراری؛ OTP اجباری نشود تا اتصال SMS |
| AUTH-003 | ارزیابی پنل ورود مدیر مرکزی | 0 | P1 | Open | پذیرش role و ثبت audit؛ بدون درج secret یا credential در مخزن |
| PH1-004 | تست تقویم شمسی، موبایل و RTL | 1 | P1 | Open | مسیرهای اصلی بدون تاریخ میلادی ناخواسته، overflow یا شکست چیدمان |
| CRM-02 | فرم مشاوره، ترجیحات و consent | 3 | P2 | Not Implemented | پیوند به salon_customers با tenant isolation و سیاست رضایت |
| CRM-03 | وفاداری و لیست انتظار | 3 | P2 | Not Implemented | قواعد شفاف، جلوگیری از ارسال تکراری و کنترل سالن |
| CRM-04 | نظرات واقعی، گالری و دایرکتوری | 3 | P2 | Not Implemented | نظر فقط از مراجعه واقعی؛ Storage امن و محتوای واقعی |
| PH2-001 | SMS و OTP واقعی | 2 | P2 | Blocked | انتخاب ارائه‌دهنده؛ تا آن زمان OTP اجباری نشود |
| PH2-002 | بیعانه، پرداخت، استرداد و حسابداری | 2 | P2 | Pending Decision | توافق سالن، درگاه، webhook idempotent، ledger و تسویه |
| CODE-01 | تحلیل کد بلااستفاده و تعیین تکلیف شاخه‌ها | 0/1 | P1 | Open | فهرست دقیق unused/deferred/archive؛ بدون حذف یا ادغام خودکار |
| ARC-002 | بسته آفلاین Git bundle/ZIP قابل بازیابی | 0 | P2 | Open | bundle/ZIP با SHA و verify؛ تاریخچه حفظ شود |

## کارهای انجام‌شده و خارج از فهرست باز

- PR #20 با Merge Commit `904228474d77d7c7d3137a4504a12a02a1e5776b` در Preview ادغام شد.
- Deploy Commit `e6b41a0be6f19f279c31ccbedf72c2ab83daa6c4` با run 52909730512 موفق شد.
- Migration 0019 و 0020 روی Staging اعمال شدند.
- CRM در Build نسخه VPS روشن شد.
- CI run 52909730449 موفق شد.
- PRهای #18 و #19 با محتوای PR20 جایگزین شدند؛ شاخه‌های SEC-002 و CRM دیگر منبع کار جاری نیستند.
- Production و `main` دست‌نخورده باقی ماندند.

## قواعد

- هر مدل فقط یک ID یا بسته کاری مشخص را برعهده بگیرد.
- ابتدا گزارش و شواهد؛ اصلاح کد فقط با مجوز صریح مالک و روی شاخه اختصاصی.
- هیچ Migration روی Staging/Production، تغییر Secret، Merge به Preview یا Deploy از این فهرست مجوز خودکار نمی‌گیرد.
- یافته‌های قبلاً حل‌شده دوباره audit نشوند مگر شواهد جدیدی وجود داشته باشد.
