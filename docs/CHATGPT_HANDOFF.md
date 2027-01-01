# نقطه تحویل و ادامه کار ChatGPT — SalonOS

> آخرین به‌روزرسانی: 2027-01-01  
> **این فایل برای جلوگیری از قطع‌شدن کار با پرشدن ظرفیت چت است.** ادامه کار باید از وضعیت ثبت‌شده در این فایل و اسناد مرجع انجام شود، نه از حافظه ناقص مکالمه.

## نقش ثابت

ChatGPT: Technical Integration Lead / Release Gatekeeper / Hands-on Fixer.  
این نقش فقط متعلق به ChatGPT در همکاری با مالک محصول است؛ سایر AIها مأموریت محدود می‌گیرند.

## ترتیب اجباری شروع چت جدید

1. AGENTS.md
2. docs/CHATGPT_OPERATING_PROTOCOL.md
3. docs/PROJECT_MASTER_PLAN.md
4. docs/PRODUCT_DECISIONS_AND_ROADMAP.md
5. docs/PRODUCT_LOGIC_SPEC.md
6. docs/PROJECT_GUIDE.md
7. مشخصات فاز مرتبط
8. docs/INTEGRATION_STATUS.md و docs/BRANCH_DISPOSITION.md
9. docs/OPEN_ISSUES_AND_TASKS.md
10. docs/DECISIONS_LOG.md و بخش مرتبط docs/ai-work-log.md

ابتدا نقش/هدف و آخرین اقدام را از اسناد مشخص کن؛ سپس فقط فایل‌های لازم برای کار بعدی را بخوان. از مالک نخواه تاریخچه را دوباره تعریف کند.

## Snapshot کار جاری

- Repository: jabery123/glowtime-matchmaker
- خط مبنای کد بررسی‌شده: integration/phase1-pr22-pr23 @ 0c35cf54b0fff0b42cc322f2fcd10dfd64caaa2e
- PR #24: Draft، باز و Merge نشده؛ 10 commit ahead و صفر behind نسبت به Preview @ e6b41a0.
- شاخه Preview: preview/salonos-orchid-integration @ e6b41a0.
- backup جدید ساخته شد: backup/2027-01-01-pr24-head @ 0c35cf54.
- شاخه کاری اسناد: docs/salonos-operating-system-2027-01-01؛ PR #25 به integration/phase1-pr22-pr23 باز و Draft؛ HEAD: live PR #25 head (verify from GitHub before next work).
- GitHub Actions run 53002332429 روی 0c35cf54 failure است: Vitest و Build موفق؛ TypeScript خطای TS2322 در src/lib/registration.server.ts(35,25) برای review_required؛ PGlite و ESLint skip شدند.
- Staging/Production/VPS در این مأموریت تغییر نکرده‌اند. runtime commit VPS به‌صورت مستقیم تأیید نشده است.

## اسناد ایجادشده در این مأموریت

- docs/CHATGPT_OPERATING_PROTOCOL.md — نقش اختصاصی، سلسله‌مراتب اسناد، روش اجرا، قواعد و handoff.
- docs/PRODUCT_LOGIC_SPEC.md — منطق سراسری محصول، ماتریس پایه مجوزها، سناریوهای انتها‌به‌انتها و تصمیم‌های باز (نسخه 0.2).
- docs/INTEGRATION_STATUS.md — وضعیت PRها، branch، CI، Migration و محیط‌ها با تفکیک شواهد.
- docs/BRANCH_DISPOSITION.md — فهرست شاخه‌ها و تعیین تکلیف مرحله‌ای.
- docs/DECISIONS_LOG.md — تصمیمات اجرایی/محصولی ثبت‌شده در 2027-01-01.
- PR #25: https://github.com/jabery123/glowtime-matchmaker/pull/25 — اسناد به شاخه integration می‌روند، بدون deploy.

## وضعیت این مأموریت

**انجام شد:** پروتکل ChatGPT، مشخصات منطق محصول، وضعیت یکپارچه‌سازی، inventory شاخه‌ها، تصمیمات، handoff؛ به‌روزرسانی AGENTS، Master Plan، Project Guide، Product Decisions، roadmap، task register و work log؛ ساخت backup؛ ایجاد PR #25.

**باقی‌مانده:** بررسی قطعات یکتای branchهای موقت؛ تعیین تکلیف/حذف شاخه‌های تکراری؛ رفع خطای TypeScript در PR #24 با مجوز کد؛ پذیرش/ادغام اسناد PR #25 به شاخه integration؛ ادامه پذیرش PR #24.

Merge به Preview و deploy جداگانه و مجوز می‌خواهد.

## ترتیب مأموریت‌های بعدی

**اول:** پذیرش و ادغام PR #25 به شاخه integration پس از بررسی؛ سپس حذف شاخه مستندات.  
**دوم:** branch cleanup با استخراج قطعات یکتا و حذف فقط شاخه‌های اثبات‌شده تکراری.  
**سوم:** تکمیل مدل منطق محصول و تعیین تصمیم‌های باز؛ اولویت اول سیاست رزرو برای دیگران/ضدسوءاستفاده، سپس CRM و حسابداری سبک.  
**چهارم:** پس از تثبیت خط مبنا، ادامه یکپارچه‌سازی/پذیرش PR24 و برنامه استقرار با مجوز مالک.

## محدودیت اجرایی ابزارها

- اتصال GitHub این نشست عملیات delete-ref و ساخت Tag را ارائه نمی‌کند؛ هیچ branchی حذف نشده است. پس از حفظ محتوای یکتا، حذف واقعی نیازمند اتصال دارای مجوز Delete Ref یا اقدام مالک/ادمین است.
- PR #25 باز و Draft است؛ آخرین بررسی وضعیت mergeable=true بود. پیش از هر merge، head و وضعیت mergeability را زنده از GitHub دوباره بخوان.

## ممنوعیت‌های ادامه

- کار را به ممیزی کامل جدید، تست‌های تکراری یا گزارش‌نویسی صرف تبدیل نکن.
- PR24 را merged یا deployed اعلام نکن.
- CMS یا هر route را در VPS موجود فرض نکن.
- 0021/0022 را اجراشده فرض نکن.
- به‌خاطر سه رزرو هم‌زمان، بدون تشخیص دریافت‌کننده واقعی، موتور رزرو را خراب اعلام نکن.
- داده آزمایشی یا تصاویر تکراری را در تجربه عمومی قابل قبول تلقی نکن.
- بدون مجوز جداگانه، کد اجرایی، DB، Auth، Secret، Production یا Deploy را تغییر نده.
- هیچ شاخه یکتا را پیش از استخراج و حفظ فایل/commit ارزشمند حذف نکن.

## معیار پایان مأموریت جاری

اسناد در یک شاخه مشخص و PR قابل بررسی ثبت شده باشند؛ Master Plan و AGENTS به آن‌ها ارجاع دهند؛ branch inventory با شواهد کامل باشد؛ و مالک با یک خلاصه کوتاه بداند چه چیز واقعاً انجام شده، چه چیز هنوز انجام نشده و اقدام بعدی چیست.
