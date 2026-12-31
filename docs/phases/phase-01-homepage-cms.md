# مدیریت صفحه اصلی (فاز ۱)

شاخه: `task/phase1-homepage-content-management` از `preview/salonos-orchid-integration`.

## چه چیزی ساخته شد

- **مدل داده**: `site_versions`، `site_sections`، `site_featured_salons`، `site_content_audit` در Migration `0022`.
- **انتشار و بازگردانی**: توابع `site_publish` و `site_restore`؛ هر دو `is_platform_admin()` را در دیتابیس
  دوباره بررسی می‌کنند و در `site_content_audit` ثبت می‌شوند.
- **دسترسی**: RLS فقط به مدیر مرکزی اجازه نوشتن می‌دهد؛ بازدیدکننده و مدیر سالن تنها نسخه منتشرشده را می‌خوانند.
- **پنل**: `/admin/homepage` — افزودن، حذف، فعال/غیرفعال، ترتیب، ویرایش، سالن منتخب و VIP، پیش‌نمایش،
  انتشار با یادداشت و بازگردانی نسخه قبلی.
- **صفحه اصلی**: `/` بخش‌ها را از نسخه منتشرشده می‌خواند؛ هیچ سالنی خودکار نمایش داده نمی‌شود.

## توسعه‌پذیری

هر بخش یک ردیف `site_sections` با `kind` و `data` است. افزودن نوع تازه یعنی یک ورودی در `SECTION_KINDS`
و یک شاخه در `HomeSections`؛ بدون تغییر ساختار دیتابیس.

## اجرا نشده

`bunx vitest run`، `bun run lint`، `bun run build` و `drizzle-kit generate` اجرا نشدند.
Migration 0022 روی هیچ محیطی اجرا نشده است. پس از اجرا تایپ‌های Supabase باید بازتولید شوند.
