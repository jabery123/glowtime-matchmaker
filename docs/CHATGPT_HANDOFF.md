# نقطه تحویل و ادامه کار ChatGPT — SalonOS

> آخرین به‌روزرسانی: 2027-01-01 — پس از ادغام PR #25 و اصلاح TypeScript  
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
- خط مبنای کد بررسی‌شده: integration/phase1-pr22-pr23؛ آخرین snapshot پیش از sync نهایی `3178660e9432469a26bb01dae2df73b1d5ff123e`؛ SHA زنده را پیش از ادامه از GitHub بخوان
- PR #24: Ready for review، باز و Merge‌نشده؛ 86 commit ahead و صفر behind نسبت به Preview @ e6b41a0. PR #25 به integration ادغام شده و اصلاح type نیز روی integration ثبت شده است.
- شاخه Preview: preview/salonos-orchid-integration @ e6b41a0.
- backup جدید ساخته شد: backup/2027-01-01-pr24-head @ 0c35cf54.
- PR #25 ادغام شد: merge commit `760ef10e645900dfbc97e9d77dcdc584406d0a2b`.
- اصلاح TypeScript در `src/lib/registration.server.ts` با commit `e0b9c8e60b0980033fc7f96a699c41307851df35` انجام شد؛ union `Result` اکنون `review_required` را می‌پذیرد.
- Backup تازه: `backup/2027-01-01-post-pr25-pr24-type-fix` @ `e0b9c8e6`.
- GitHub Actions run #254 (`53146020858`) و run #262 (`53146353317`) موفق‌اند؛ Vitest، Build، TypeScript، PGlite checks و ESLint همگی pass. PGlite فقط 0018–0020 را پوشش می‌دهد.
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


## آخرین تغییرات و نقطه ادامه — 2027-01-01

1. PR #25 ادغام شد؛ merge commit `760ef10e645900dfbc97e9d77dcdc584406d0a2b`.
2. خطای نوع `review_required` در `src/lib/registration.server.ts` اصلاح شد؛ commit `e0b9c8e60b0980033fc7f96a699c41307851df35`.
3. Backup تازه از HEAD اصلاح‌شده ساخته شد: `backup/2027-01-01-post-pr25-pr24-type-fix`.
4. مقایسه integration با Preview: 50 commit ahead، صفر behind. PR #24 هنوز Draft و merge نشده است.
5. PR #24 از Draft خارج شده و CI موفق است؛ قبل از Merge به Preview، station-aware scheduling/UI، تست مستقل 0021/0022 و browser acceptance HOME-CMS باید تعیین تکلیف شوند. Merge/Deploy فقط پس از مجوز صریح مالک.
6. پاک‌سازی branchها: تصمیم محتوایی در `docs/BRANCH_DISPOSITION.md` ثبت شده؛ حذف واقعی به‌دلیل نبود عملیات Delete Ref در اتصال فعلی انجام‌نشده است. هیچ branchی را حذف‌شده فرض نکن.

- Backup نهایی `backup/2027-01-01-governance-final` به آخرین snapshot پیش از sync نهایی به‌روزرسانی شد؛ SHA زنده در شروع چت بعدی باید از GitHub خوانده شود.

- مشخصات اجرایی Phase 3 (CRM + حسابداری سبک) در `docs/phases/phase-03-crm-accounting.md` ایجاد شد؛ این فقط طراحی است و هنوز کد حسابداری پیاده‌سازی نشده است.

- PR #21 بسته شده است؛ PRهای #22 و #23 تا پذیرش PR #24 باز می‌مانند. حذف branchها هنوز به ابزار Delete Ref نیاز دارد.
- Phase 3 accounting spec: `docs/phases/phase-03-crm-accounting.md`؛ طراحی ثبت شده، پیاده‌سازی کد حسابداری شروع نشده.

- آخرین snapshot verified: `d1f0566226da498d928d586ccd8c813fddec46f2`؛ CI run #277 موفق. آخرین backup باید با همین snapshot هم‌تراز شود.

- آخرین CI run #285 (`53146886001`) روی snapshot `3178660e` موفق؛ PGlite پوشش 0021/0022 ندارد.
