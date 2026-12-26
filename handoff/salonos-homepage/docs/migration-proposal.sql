-- پیشنهاد مایگریشن. اجرا نشده است.
-- طبق AGENTS.md پروژه، تغییر دیتابیس باید به Lovable داده شود و مستقیم روی Supabase اعمال نشود.
-- این فایل فقط برای مستندسازی نیازهاست.

alter table public.salons add column if not exists image_url text;
alter table public.salons add column if not exists tagline text;
alter table public.salons add column if not exists featured boolean not null default false;

-- بقیه‌ی مقادیر کارت از داده‌ی موجود محاسبه می‌شوند و ستون تازه لازم ندارند:
-- price_from        = min(specialist_services.price)
-- specialists_count = count(specialists)
-- services          = اسلاگ خدمت‌های فعال سالن
