# SalonOS — Glowtime Matchmaker

سامانه چندمستاجری مدیریت و رزرو سالن‌های زیبایی؛ فارسی، راست‌به‌چپ، موبایل‌محور و مبتنی بر تقویم شمسی.

## مرجع پروژه

- صورت‌جلسه تحویل نسخه یکپارچه: `docs/RELEASE_HANDOVER.md`
- نقشه جامع و وضعیت جاری: `docs/PROJECT_MASTER_PLAN.md`
- وظایف باز: `docs/OPEN_ISSUES_AND_TASKS.md`
- راهنمای فنی: `docs/PROJECT_GUIDE.md`
- قوانین همکاری و امنیت: `AGENTS.md`
- دفتر فعالیت‌ها: `docs/ai-work-log.md`
- آرشیو تاریخچه Git: `archive/salonos-complete-history` (24 شاخه اولیه، 16 PR، 249 رکورد Commit)

GitHub منبع حقیقت کد، Migrationها و مستندات است. توسعه و استقرار Preview مستقل از حساب Lovable انجام می‌شود؛ هرگونه تغییر محیطی یا دیتابیسی تابع مجوز صریح مالک است.

## فناوری

TanStack Start / React 19 / TypeScript / Vite · Bun · Vitest · Supabase PostgreSQL · Drizzle · Nitro Node · Docker Compose · Arvan Preview.

## اجرای محلی

`bun install` سپس `bun run dev`.

## اعتبارسنجی

`bunx vitest run` · `bunx tsc --noEmit -p .` · `bun run lint` · `bun run build`.

مقادیر محیطی را فقط از منبع امن محیط Staging دریافت کنید. هرگز کلیدها یا فایل‌های محیطی را در Git ثبت نکنید.
