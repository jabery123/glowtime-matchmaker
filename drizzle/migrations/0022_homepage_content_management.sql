-- 0022: homepage content management for the central admin.
-- One editable draft, one published snapshot, an archive of earlier versions.
-- Salon owners never reach these tables; only a platform admin writes, the public reads published.

create table if not exists public.site_versions (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  published_at timestamptz,
  published_by uuid references auth.users (id) on delete set null
);

create unique index if not exists site_versions_one_draft
  on public.site_versions ((status)) where status = 'draft';
create unique index if not exists site_versions_one_published
  on public.site_versions ((status)) where status = 'published';

create table if not exists public.site_sections (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.site_versions (id) on delete cascade,
  kind text not null,
  title text,
  subtitle text,
  body text,
  image_url text,
  cta_label text,
  cta_href text,
  enabled boolean not null default true,
  sort integer not null default 0,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists site_sections_version_sort
  on public.site_sections (version_id, sort);

create table if not exists public.site_featured_salons (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.site_versions (id) on delete cascade,
  salon_id uuid not null references public.salons (id) on delete cascade,
  tier text not null default 'featured' check (tier in ('featured', 'vip')),
  sort integer not null default 0,
  unique (version_id, salon_id)
);

create table if not exists public.site_content_audit (
  id bigserial primary key,
  actor uuid references auth.users (id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.site_versions enable row level security;
alter table public.site_sections enable row level security;
alter table public.site_featured_salons enable row level security;
alter table public.site_content_audit enable row level security;

drop policy if exists site_versions_read on public.site_versions;
create policy site_versions_read on public.site_versions
  for select using (status = 'published' or public.is_platform_admin());

drop policy if exists site_versions_admin on public.site_versions;
create policy site_versions_admin on public.site_versions
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists site_sections_read on public.site_sections;
create policy site_sections_read on public.site_sections
  for select using (
    public.is_platform_admin()
    or exists (select 1 from public.site_versions v
               where v.id = site_sections.version_id and v.status = 'published')
  );

drop policy if exists site_sections_admin on public.site_sections;
create policy site_sections_admin on public.site_sections
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists site_featured_read on public.site_featured_salons;
create policy site_featured_read on public.site_featured_salons
  for select using (
    public.is_platform_admin()
    or exists (select 1 from public.site_versions v
               where v.id = site_featured_salons.version_id and v.status = 'published')
  );

drop policy if exists site_featured_admin on public.site_featured_salons;
create policy site_featured_admin on public.site_featured_salons
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists site_audit_admin on public.site_content_audit;
create policy site_audit_admin on public.site_content_audit
  for select using (public.is_platform_admin());

create or replace function public.site_publish(p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_draft uuid; v_new uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id into v_draft from public.site_versions where status = 'draft' limit 1;
  if v_draft is null then
    raise exception 'no draft' using errcode = 'P0002';
  end if;

  update public.site_versions set status = 'archived' where status = 'published';

  insert into public.site_versions (status, note, created_by, published_at, published_by)
  values ('published', p_note, auth.uid(), now(), auth.uid()) returning id into v_new;

  insert into public.site_sections
    (version_id, kind, title, subtitle, body, image_url, cta_label, cta_href, enabled, sort, data)
  select v_new, kind, title, subtitle, body, image_url, cta_label, cta_href, enabled, sort, data
  from public.site_sections where version_id = v_draft;

  insert into public.site_featured_salons (version_id, salon_id, tier, sort)
  select v_new, salon_id, tier, sort from public.site_featured_salons where version_id = v_draft;

  insert into public.site_content_audit (actor, action, detail)
  values (auth.uid(), 'publish', jsonb_build_object('version', v_new, 'note', p_note));

  return v_new;
end; $$;

create or replace function public.site_restore(p_version uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_draft uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.site_versions
                 where id = p_version and status in ('published', 'archived')) then
    raise exception 'unknown version' using errcode = 'P0002';
  end if;

  select id into v_draft from public.site_versions where status = 'draft' limit 1;
  if v_draft is null then
    insert into public.site_versions (status, note, created_by) values ('draft', 'restore', auth.uid())
    returning id into v_draft;
  end if;

  delete from public.site_sections where version_id = v_draft;
  delete from public.site_featured_salons where version_id = v_draft;

  insert into public.site_sections
    (version_id, kind, title, subtitle, body, image_url, cta_label, cta_href, enabled, sort, data)
  select v_draft, kind, title, subtitle, body, image_url, cta_label, cta_href, enabled, sort, data
  from public.site_sections where version_id = p_version;

  insert into public.site_featured_salons (version_id, salon_id, tier, sort)
  select v_draft, salon_id, tier, sort from public.site_featured_salons where version_id = p_version;

  insert into public.site_content_audit (actor, action, detail)
  values (auth.uid(), 'restore', jsonb_build_object('from', p_version, 'into', v_draft));
end; $$;

revoke all on function public.site_publish(text) from public;
revoke all on function public.site_restore(uuid) from public;
grant execute on function public.site_publish(text) to authenticated;
grant execute on function public.site_restore(uuid) to authenticated;

do $$
declare v_pub uuid; v_draft uuid;
begin
  if exists (select 1 from public.site_versions) then return; end if;

  insert into public.site_versions (status, note, published_at)
  values ('published', 'initial', now()) returning id into v_pub;
  insert into public.site_versions (status, note) values ('draft', 'initial draft') returning id into v_draft;

  insert into public.site_sections (version_id, kind, title, subtitle, body, enabled, sort, data)
  select v.id, s.kind, s.title, s.subtitle, s.body, true, s.sort, s.data
  from (values
    ('value_strip', 'چرا SalonOS', null, null, 1, '{"items":[{"title":"رزرو چندخدمتی","note":"چند خدمت، یک مراجعه"},{"title":"انتخاب متخصص","note":"یا کاملاً بدون ترجیح"},{"title":"پیشنهاد زمان","note":"زودترین و کوتاه‌ترین"},{"title":"قیمت شفاف","note":"قبل از تأیید رزرو"}]}'::jsonb),
    ('service_lines', 'لاین‌های خدمات زیبایی', 'از مو و ناخن تا پوست و اسپا', 'هر سالن لاین‌های خودش را تعریف می‌کند و مشتری بر همان اساس جست‌وجو می‌کند.', 2, '{"items":[{"title":"مو","note":"کوتاهی، رنگ، کراتین"},{"title":"ناخن","note":"مانیکور، پدیکور، کاشت"},{"title":"پوست و مراقبت","note":"پاکسازی، فیشیال، لیزر"},{"title":"اسپا و بدن","note":"ماساژ، وکس، بدن"}]}'::jsonb),
    ('smart_booking', 'رزرو هوشمند', 'سه پیشنهاد، همیشه با ظرفیت واقعی', 'موتور رزرو ظرفیت ایستگاه، ساعت کاری و مرخصی متخصص را می‌سنجد و بعد پیشنهاد می‌دهد.', 3, '{"items":[{"title":"ارزان‌ترین گزینه","note":"کم‌هزینه‌ترین ترکیب خدمات و متخصص"},{"title":"نزدیک‌ترین زمان آزاد","note":"زودترین زمان قابل رزرو"},{"title":"کوتاه‌ترین حضور","note":"کمترین زمان انتظار در سالن"}]}'::jsonb),
    ('features', 'قابلیت‌های SalonOS', 'یک پنل برای همه‌ی کار روزانه سالن', 'مدیریت نوبت، متخصص، ساعت کاری، قیمت و اعضا، بدون هماهنگی تلفنی.', 4, '{"items":[{"title":"تقویم و نوبت‌ها","note":"نوبت امروز، وضعیت هر مراجعه"},{"title":"متخصص و ساعت کاری","note":"برنامه هفتگی و مرخصی"},{"title":"خدمات و قیمت","note":"مدت و قیمت هر خدمت"},{"title":"اعضا و نقش‌ها","note":"مدیر، پذیرش، متخصص"},{"title":"ظرفیت ایستگاه","note":"چند مشتری هم‌زمان"}]}'::jsonb),
    ('featured_salons', 'سالن‌های منتخب', 'چند سالن، انتخاب‌شده توسط تیم SalonOS', 'فهرست کامل سالن‌ها در صفحه مستقل سالن‌ها است.', 5, '{"limit":3,"allHref":"/salons","allLabel":"دیدن همه سالن‌ها"}'),
    ('activation', 'ثبت سالن در SalonOS', 'از ثبت‌نام تا فعال‌سازی، در چند دقیقه', 'اطلاعات سالن را وارد کنید، مدارک را بفرستید و بعد از تأیید، پنل شما فعال می‌شود.', 6, '{"steps":[{"title":"ثبت‌نام","note":"نام سالن، شهر و شماره تماس"},{"title":"تکمیل اطلاعات","note":"خدمات، متخصص و ساعت کاری"},{"title":"تأیید و فعال‌سازی","note":"بررسی توسط تیم SalonOS"}]}'),
    ('pwa', 'نصب روی گوشی و کامپیوتر', 'بدون فروشگاه اپ، همیشه در دسترس', 'SalonOS یک وب‌اپ نصب‌شدنی است؛ روی اندروید و ویندوز از مرورگر نصب می‌شود.', 7, '{"items":[{"title":"اندروید","note":"منوی مرورگر ← افزودن به صفحه اصلی"},{"title":"ویندوز","note":"آیکن نصب در نوار آدرس کروم یا اِج"}]}'),
    ('final_cta', 'همین حالا شروع کنید', null, 'سالن خود را در SalonOS ثبت کنید یا سالن‌های فعال را ببینید.', 8, '{"primaryLabel":"ثبت سالن","primaryHref":"/auth?next=salon-register","secondaryLabel":"دیدن سالن‌ها","secondaryHref":"/salons"}')
  ) as s(kind, title, subtitle, body, sort, data)
  cross join (values (v_pub), (v_draft)) as v(id);

  insert into public.site_content_audit (action, detail)
  values ('seed', jsonb_build_object('published', v_pub, 'draft', v_draft));
end; $$;
