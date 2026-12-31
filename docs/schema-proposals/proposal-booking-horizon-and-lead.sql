-- منبع: PR #15 (base44/phase1-setup-operations، bceb5ce) — فایل اصلی 0019_setup_rules.sql بود؛ برای جلوگیری از تداخل شماره، بدون شماره نگه داشته شده است.
-- وضعیت: فقط پیشنهاد؛ Migration نیست و در هیچ دیتابیسی اجرا نشده است.
-- پیشنهاد. اجرا نشده است. هیچ تغییری روی Staging یا Production اعمال نشده.
-- هدف: تکمیل مرحله‌ی «قواعد رزرو» در داشبورد راه‌اندازی.
-- طبق AGENTS.md، این فایل باید بازبینی و با تأیید صریح اجرا شود.

alter table public.salons add column if not exists booking_horizon_days integer not null default 30;
alter table public.salons add column if not exists booking_min_lead_min integer not null default 0;
alter table public.salons add column if not exists booking_rules_updated_at timestamptz;

alter table public.salons
  add constraint salons_booking_horizon_days_range check (booking_horizon_days between 1 and 365);
alter table public.salons
  add constraint salons_booking_min_lead_min_range check (booking_min_lead_min between 0 and 20160);

-- پس از اعمال، setup.server.ts باید این دو ستون را هم بخواند و setup-status.ts
-- مرحله‌ی booking-rules را به آن‌ها گره بزند. تا آن زمان داشبورد فقط slot_step_min
-- را می‌سنجد و این محدودیت در سند phase-01-setup-dashboard.md ثبت شده است.
