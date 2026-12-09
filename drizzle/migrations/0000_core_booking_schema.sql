create extension if not exists btree_gist with schema extensions;

create table public.salons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  tagline text not null default '',
  phone text not null default '',
  address text not null default '',
  city text not null default '',
  slot_step_min integer not null default 15 check (slot_step_min between 5 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.lines (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null,
  sort integer not null default 0,
  is_active boolean not null default true
);
create index lines_salon_idx on public.lines (salon_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  line_id uuid not null references public.lines(id) on delete cascade,
  name text not null,
  zone text not null check (zone in ('hair','face','hands','feet','body')),
  allows_parallel boolean not null default true,
  sort integer not null default 0,
  is_active boolean not null default true
);
create index services_salon_idx on public.services (salon_id);
create index services_line_idx on public.services (line_id);

create table public.specialists (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null,
  title text not null default '',
  is_active boolean not null default true
);
create index specialists_salon_idx on public.specialists (salon_id);

create table public.specialist_services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  duration_min integer not null check (duration_min > 0),
  cleanup_min integer not null default 0 check (cleanup_min >= 0),
  price integer not null check (price >= 0),
  is_active boolean not null default true,
  unique (specialist_id, service_id)
);
create index specialist_services_salon_idx on public.specialist_services (salon_id);
create index specialist_services_service_idx on public.specialist_services (service_id);

create table public.work_hours (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_min integer not null check (start_min between 0 and 1440),
  end_min integer not null check (end_min between 0 and 1440),
  check (end_min > start_min)
);
create index work_hours_salon_idx on public.work_hours (salon_id);
create index work_hours_specialist_idx on public.work_hours (specialist_id);

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  specialist_id uuid not null references public.specialists(id) on delete cascade,
  day date not null,
  start_min integer not null default 0,
  end_min integer not null default 1440,
  reason text not null default '',
  check (end_min > start_min)
);
create index time_off_lookup_idx on public.time_off (salon_id, day);
create index time_off_specialist_idx on public.time_off (specialist_id);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  code text not null unique,
  customer_name text not null,
  customer_phone text not null,
  day date not null,
  status text not null default 'confirmed' check (status in ('confirmed','checked_in','in_progress','completed','cancelled','no_show')),
  total integer not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index bookings_salon_day_idx on public.bookings (salon_id, day);
create index bookings_phone_idx on public.bookings (customer_phone);

create table public.booking_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  service_id uuid not null references public.services(id),
  specialist_id uuid not null references public.specialists(id),
  day date not null,
  start_min integer not null,
  end_min integer not null,
  busy_end_min integer not null,
  price integer not null,
  is_active boolean not null default true,
  check (end_min > start_min and busy_end_min >= end_min),
  constraint booking_items_no_specialist_overlap exclude using gist (
    specialist_id with =,
    day with =,
    int4range(start_min, busy_end_min) with &&
  ) where (is_active)
);
create index booking_items_booking_idx on public.booking_items (booking_id);
create index booking_items_salon_day_idx on public.booking_items (salon_id, day);
create index booking_items_service_idx on public.booking_items (service_id);

grant select on public.salons, public.lines, public.services, public.specialists, public.specialist_services, public.work_hours to anon, authenticated;
grant all on public.salons, public.lines, public.services, public.specialists, public.specialist_services, public.work_hours, public.time_off, public.bookings, public.booking_items to service_role;

alter table public.salons enable row level security;
alter table public.lines enable row level security;
alter table public.services enable row level security;
alter table public.specialists enable row level security;
alter table public.specialist_services enable row level security;
alter table public.work_hours enable row level security;
alter table public.time_off enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_items enable row level security;

create policy "Anyone can read active salons" on public.salons for select to anon, authenticated using (is_active);
create policy "Anyone can read lines" on public.lines for select to anon, authenticated using (is_active);
create policy "Anyone can read services" on public.services for select to anon, authenticated using (is_active);
create policy "Anyone can read specialists" on public.specialists for select to anon, authenticated using (is_active);
create policy "Anyone can read specialist services" on public.specialist_services for select to anon, authenticated using (is_active);
create policy "Anyone can read work hours" on public.work_hours for select to anon, authenticated using (true);

-- Busy intervals only (no customer data), for availability calculation.
create or replace function public.get_busy_intervals(p_salon uuid, p_from date, p_to date)
returns table (specialist_id uuid, day date, start_min integer, end_min integer)
language sql stable security definer set search_path = public
as $$
  select bi.specialist_id, bi.day, bi.start_min, bi.busy_end_min
  from public.booking_items bi
  where bi.salon_id = p_salon and bi.is_active and bi.day between p_from and p_to
  union all
  select t.specialist_id, t.day, t.start_min, t.end_min
  from public.time_off t
  where t.salon_id = p_salon and t.day between p_from and p_to
$$;
revoke execute on function public.get_busy_intervals(uuid, date, date) from public;
grant execute on function public.get_busy_intervals(uuid, date, date) to anon, authenticated, service_role;

-- Atomic booking insert; called only by the app server after it validates the plan.
create or replace function public.create_booking(p_salon uuid, p_day date, p_name text, p_phone text, p_items jsonb)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_code text;
  v_id uuid;
  v_total integer;
begin
  select coalesce(sum((i->>'price')::integer), 0) into v_total from jsonb_array_elements(p_items) i;
  loop
    v_code := upper(substr(translate(encode(gen_random_bytes(6), 'base64'), '+/=0O1Il', ''), 1, 6));
    exit when length(v_code) = 6 and not exists (select 1 from public.bookings where code = v_code);
  end loop;
  insert into public.bookings (salon_id, code, customer_name, customer_phone, day, total)
  values (p_salon, v_code, p_name, p_phone, p_day, v_total)
  returning id into v_id;
  insert into public.booking_items (salon_id, booking_id, service_id, specialist_id, day, start_min, end_min, busy_end_min, price)
  select p_salon, v_id, (i->>'service_id')::uuid, (i->>'specialist_id')::uuid, p_day,
         (i->>'start_min')::integer, (i->>'end_min')::integer, (i->>'busy_end_min')::integer, (i->>'price')::integer
  from jsonb_array_elements(p_items) i;
  return v_code;
end;
$$;
revoke execute on function public.create_booking(uuid, date, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_booking(uuid, date, text, text, jsonb) to service_role;

-- Demo salon
insert into public.salons (id, name, slug, tagline, phone, address, city) values
  ('a0000000-0000-0000-0000-000000000001', 'سالن زیبایی نگار', 'negar', 'مو، ناخن، میکاپ و پوست در یک مجموعه', '041-00000000', 'ولیعصر، خیابان نمونه', 'تبریز');

insert into public.lines (id, salon_id, name, sort) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'مو', 1),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'ناخن', 2),
  ('b0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'صورت و میکاپ', 3),
  ('b0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'پوست و بدن', 4);

insert into public.services (id, salon_id, line_id, name, zone, allows_parallel, sort) values
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'کوتاهی مو', 'hair', true, 1),
  ('c0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'رنگ مو', 'hair', true, 2),
  ('c0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'براشینگ', 'hair', true, 3),
  ('c0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'ترمیم ناخن', 'hands', true, 1),
  ('c0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'کاشت ناخن', 'hands', true, 2),
  ('c0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'پدیکور', 'feet', true, 3),
  ('c0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', 'اصلاح ابرو و صورت', 'face', true, 1),
  ('c0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', 'میکاپ', 'face', true, 2),
  ('c0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000004', 'پاکسازی پوست', 'face', false, 1),
  ('c0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000004', 'اپیلاسیون', 'body', false, 2);

insert into public.specialists (id, salon_id, name, title) values
  ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'مریم احمدی', 'متخصص مو'),
  ('d0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'سارا رضایی', 'مو و میکاپ'),
  ('d0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'نگین کریمی', 'متخصص ناخن'),
  ('d0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'الهام صادقی', 'ناخن و پوست'),
  ('d0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', 'پریسا نوری', 'میکاپ و پوست');

insert into public.specialist_services (salon_id, specialist_id, service_id, duration_min, cleanup_min, price) values
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 45, 10, 350000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 120, 15, 1800000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', 40, 5, 300000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 60, 10, 450000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000003', 45, 5, 350000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000008', 75, 10, 1500000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000004', 60, 10, 400000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000005', 120, 15, 900000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000006', 60, 10, 450000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000004', 75, 10, 350000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000006', 50, 10, 500000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000009', 60, 15, 700000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000007', 30, 5, 200000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000008', 60, 10, 1800000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000009', 75, 15, 850000),
  ('a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000010', 60, 15, 600000);

-- Saturday(6) to Thursday(4); Friday(5) closed.
insert into public.work_hours (salon_id, specialist_id, weekday, start_min, end_min)
select 'a0000000-0000-0000-0000-000000000001', h.specialist_id, d.weekday, h.start_min, h.end_min
from (values
  ('d0000000-0000-0000-0000-000000000001'::uuid, 540, 1020),
  ('d0000000-0000-0000-0000-000000000002'::uuid, 720, 1200),
  ('d0000000-0000-0000-0000-000000000003'::uuid, 540, 780),
  ('d0000000-0000-0000-0000-000000000003'::uuid, 900, 1140),
  ('d0000000-0000-0000-0000-000000000004'::uuid, 600, 1080),
  ('d0000000-0000-0000-0000-000000000005'::uuid, 540, 1080)
) as h(specialist_id, start_min, end_min)
cross join (values (6),(0),(1),(2),(3),(4)) as d(weekday);