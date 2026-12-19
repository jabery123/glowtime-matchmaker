-- 0007: self-service registration, membership by user id, salon approval, central review.
-- Needs 0006 (specialist self-service) first; stops with an error otherwise.
-- NOT applied to any database by the author. Target environment must be chosen by the owner.
-- Supabase Auth setting this relies on: email sign-up with "Confirm email" ON, so auth.jwt()->>'email'
-- is a verified address (invitations and old email-only memberships are matched on it).
--
-- Three separate ideas, never one field:
--   authentication  = auth.users (Supabase Auth)
--   membership      = salon_members (salon, role, status, user_id)
--   approval        = salons.status (draft -> pending_review -> approved / needs_completion / rejected / suspended)
-- Customers are NOT salon members: they have a profiles row only.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'salon_members' AND column_name = 'specialist_id') THEN
    RAISE EXCEPTION '0007 needs migration 0006_specialist_self_service applied first';
  END IF;
END $$;

-- 1. People ---------------------------------------------------------------------------------------
-- One profile per account: customer, salon owner and specialist alike. The phone is the person's own
-- mobile; phone_verified_at is set only by the server (future SMS/identity provider), never by the user.
CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 80),
  phone text CHECK (phone IS NULL OR phone ~ '^09[0-9]{9}$'),
  phone_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- One verified owner per mobile number.
CREATE UNIQUE INDEX profiles_verified_phone ON public.profiles (phone) WHERE phone_verified_at IS NOT NULL;

CREATE FUNCTION public.profiles_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' AND NEW.phone IS DISTINCT FROM OLD.phone AND current_user <> 'service_role' THEN
    NEW.phone_verified_at := NULL; -- a changed number must be verified again
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER profiles_guard BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard();

GRANT SELECT ON public.profiles TO authenticated;
GRANT INSERT (user_id, full_name, phone) ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "People read their own profile" ON public.profiles FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "People create their own profile" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "People update their own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

-- Platform administrators. No grant lets an app user add a row: added only from the SQL editor
-- (service role), e.g.  insert into platform_admins (user_id) values ('<auth user id>');
CREATE TABLE public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.platform_admins TO authenticated;
GRANT ALL ON public.platform_admins TO service_role;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins see their own admin row" ON public.platform_admins FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE FUNCTION public.is_platform_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (select 1 from public.platform_admins a where a.user_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated, service_role;

CREATE POLICY "Admins read all profiles" ON public.profiles FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- Small platform switches read by the app server (e.g. whether booking needs a verified mobile).
CREATE TABLE public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.platform_settings TO anon, authenticated;
GRANT ALL ON public.platform_settings TO service_role;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read platform settings" ON public.platform_settings FOR SELECT TO anon, authenticated
  USING (true);
INSERT INTO public.platform_settings (key, value) VALUES
  ('booking_requires_verified_phone', 'false'),
  ('max_salons_per_owner', '5');

-- 2. Membership by user id --------------------------------------------------------------------------
-- Existing rows keep working: user_id is filled from auth.users now, and later on sign-in
-- (claim_my_memberships) for anyone not signed up yet. A row with user_id set is matched only on it.
ALTER TABLE public.salon_members ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.salon_members
  ADD COLUMN user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('invited', 'active', 'declined', 'removed')),
  ADD COLUMN invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN responded_at timestamptz;
-- Existing members stay active; every new row starts as an invitation the person must accept.
ALTER TABLE public.salon_members ALTER COLUMN status SET DEFAULT 'invited';
ALTER TABLE public.salon_members DROP CONSTRAINT salon_members_role_check;
ALTER TABLE public.salon_members
  ADD CONSTRAINT salon_members_role_check CHECK (role IN ('owner', 'manager', 'receptionist', 'specialist'));
ALTER TABLE public.salon_members
  ADD CONSTRAINT salon_members_has_identity CHECK (user_id IS NOT NULL OR email IS NOT NULL);
CREATE UNIQUE INDEX salon_members_one_per_user ON public.salon_members (salon_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE INDEX salon_members_user_idx ON public.salon_members (user_id);

UPDATE public.salon_members m SET user_id = u.id
FROM auth.users u
WHERE m.user_id IS NULL AND lower(u.email) = m.email;

-- True when a membership row is the signed-in user's: by user id once linked, else by verified email.
CREATE FUNCTION public.member_is_me(_user uuid, _email text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  select case when _user is not null then _user = auth.uid()
              else _email = lower(auth.jwt() ->> 'email') end
$$;
GRANT EXECUTE ON FUNCTION public.member_is_me(uuid, text) TO authenticated, service_role;

-- Same signatures as 0002 / 0006 (grants and the policies that call them stay), new rules:
-- the row must be active and matched on user id (or email while unlinked); owners count as managers.
CREATE OR REPLACE FUNCTION public.is_salon_manager(_salon uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon and m.role in ('owner', 'manager') and m.status = 'active'
      and public.member_is_me(m.user_id, m.email)
  )
$$;

CREATE OR REPLACE FUNCTION public.specialist_can(_salon uuid, _specialist uuid, _what text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon and m.role = 'specialist' and m.status = 'active'
      and m.specialist_id = _specialist
      and public.member_is_me(m.user_id, m.email)
      and case _what
            when 'services' then m.can_edit_services
            when 'define' then m.can_define_services
            when 'schedule' then m.can_edit_schedule
            when 'time_off' then m.can_edit_time_off
            else false
          end
  )
$$;

CREATE OR REPLACE FUNCTION public.can_define_in_salon(_salon uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_salon_manager(_salon) or exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon and m.role = 'specialist' and m.status = 'active' and m.can_define_services
      and public.member_is_me(m.user_id, m.email)
  )
$$;

CREATE OR REPLACE FUNCTION public.is_salon_staff(_salon uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon and m.status = 'active' and public.member_is_me(m.user_id, m.email)
  )
$$;

-- Reading salon_members: own rows (incl. invitations to me), managers their salon, admins all.
DROP POLICY "Members can read their own memberships" ON public.salon_members;
DROP POLICY "Specialists can read their own login" ON public.salon_members;
CREATE POLICY "Members can read their own memberships" ON public.salon_members FOR SELECT TO authenticated
  USING (public.member_is_me(user_id, email));
CREATE POLICY "Admins read all memberships" ON public.salon_members FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- A manager may add a specialist login (0006) but never pick its user_id or status: the person
-- links it by accepting. Column list = everything else 0006's screens send.
REVOKE INSERT ON public.salon_members FROM authenticated;
GRANT INSERT (salon_id, email, role, specialist_id, can_edit_services, can_define_services,
              can_edit_schedule, can_edit_time_off) ON public.salon_members TO authenticated;

-- 3. Salon approval ------------------------------------------------------------------------------
-- Existing salons are live today, so they start approved; new salons start as drafts.
ALTER TABLE public.salons
  ADD COLUMN status text NOT NULL DEFAULT 'approved'
    CHECK (status IN ('draft', 'pending_review', 'needs_completion', 'approved', 'rejected', 'suspended')),
  ADD COLUMN email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 120),
  ADD COLUMN description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  ADD COLUMN review_note text NOT NULL DEFAULT '',
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.salons ALTER COLUMN status SET DEFAULT 'draft';
CREATE INDEX salons_status_idx ON public.salons (status);

-- Open to the public = active and approved. Used by every public read policy below.
CREATE FUNCTION public.salon_is_public(_salon uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (select 1 from public.salons s where s.id = _salon and s.is_active and s.status = 'approved')
$$;
GRANT EXECUTE ON FUNCTION public.salon_is_public(uuid) TO anon, authenticated, service_role;

DROP POLICY "Anyone can read active salons" ON public.salons;
CREATE POLICY "Anyone can read open salons" ON public.salons FOR SELECT TO anon, authenticated
  USING (is_active AND status = 'approved');
CREATE POLICY "Staff can read their own salon" ON public.salons FOR SELECT TO authenticated
  USING (public.is_salon_staff(id));
CREATE POLICY "Invited people can read the inviting salon" ON public.salons FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.salon_members m
                 WHERE m.salon_id = salons.id AND m.status = 'invited'
                   AND public.member_is_me(m.user_id, m.email)));
CREATE POLICY "Admins read all salons" ON public.salons FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- Public catalog of a salon that is not open is hidden too (staff keep their own read policies).
DROP POLICY "Anyone can read lines" ON public.lines;
CREATE POLICY "Anyone can read lines" ON public.lines FOR SELECT TO anon, authenticated
  USING (is_active AND public.salon_is_public(salon_id));
DROP POLICY "Anyone can read services" ON public.services;
CREATE POLICY "Anyone can read services" ON public.services FOR SELECT TO anon, authenticated
  USING (is_active AND public.salon_is_public(salon_id));
DROP POLICY "Anyone can read specialists" ON public.specialists;
CREATE POLICY "Anyone can read specialists" ON public.specialists FOR SELECT TO anon, authenticated
  USING (is_active AND public.salon_is_public(salon_id));
DROP POLICY "Anyone can read specialist services" ON public.specialist_services;
CREATE POLICY "Anyone can read specialist services" ON public.specialist_services FOR SELECT TO anon, authenticated
  USING (is_active AND public.salon_is_public(salon_id));
-- Ported onto main: main 0006/0007 already replaced the public work hours/days policies
-- (active salon + active specialist) and added "Staff can read own work hours/days"
-- (managers, or the specialist's own login). Keep main's narrower staff policies and the
-- active-specialist check; add only the public-salon (approved) condition.
DROP POLICY "Anyone can read active specialist work hours" ON public.work_hours;
CREATE POLICY "Anyone can read active specialist work hours" ON public.work_hours FOR SELECT TO anon, authenticated
  USING (public.salon_is_public(salon_id) AND specialist_id IN (
    SELECT s.id FROM public.specialists s WHERE s.is_active AND s.salon_id = work_hours.salon_id));
DROP POLICY "Anyone can read active specialist work days" ON public.work_days;
CREATE POLICY "Anyone can read active specialist work days" ON public.work_days FOR SELECT TO anon, authenticated
  USING (public.salon_is_public(salon_id) AND specialist_id IN (
    SELECT s.id FROM public.specialists s WHERE s.is_active AND s.salon_id = work_days.salon_id));
DROP POLICY "Anyone can read active stations" ON public.stations;
CREATE POLICY "Anyone can read active stations" ON public.stations FOR SELECT TO anon, authenticated
  USING (is_active AND public.salon_is_public(salon_id));

-- Busy intervals only for open salons (same body as 0000 otherwise).
CREATE OR REPLACE FUNCTION public.get_busy_intervals(p_salon uuid, p_from date, p_to date)
returns table (specialist_id uuid, day date, start_min integer, end_min integer)
language sql stable security definer set search_path = public
as $$
  select bi.specialist_id, bi.day, bi.start_min, bi.busy_end_min
  from public.booking_items bi
  where bi.salon_id = p_salon and bi.is_active and bi.day between p_from and p_to
    and (public.salon_is_public(p_salon) or public.is_salon_staff(p_salon))
  union all
  select t.specialist_id, t.day, t.start_min, t.end_min
  from public.time_off t
  where t.salon_id = p_salon and t.day between p_from and p_to
    and (public.salon_is_public(p_salon) or public.is_salon_staff(p_salon))
$$;

-- The database itself refuses a booking for a salon that is not open, whoever calls.
CREATE FUNCTION public.check_salon_open_for_booking() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.salon_is_public(NEW.salon_id) THEN
    RAISE EXCEPTION 'salon is not open for booking' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_salon_open_for_booking() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER bookings_salon_open BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.check_salon_open_for_booking();

-- Customers see their own bookings (bookings made while signed in carry their user id).
ALTER TABLE public.bookings ADD COLUMN customer_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX bookings_customer_idx ON public.bookings (customer_user_id);
CREATE POLICY "Customers read their own bookings" ON public.bookings FOR SELECT TO authenticated
  USING (customer_user_id = (select auth.uid()));
CREATE POLICY "Customers read their own booking items" ON public.booking_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.bookings b
                 WHERE b.id = booking_items.booking_id AND b.customer_user_id = (select auth.uid())));

-- 4. Registration fields: rules live in data, not in the form code ---------------------------------
-- source: 'salon' = a column on salons, 'owner' = the owner's profile, 'value' = salon_registration_values.
CREATE TABLE public.salon_registration_fields (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  label text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('text', 'long_text', 'phone', 'email', 'file', 'image', 'images', 'hours')),
  source text NOT NULL CHECK (source IN ('salon', 'owner', 'value')),
  stage text NOT NULL CHECK (stage IN ('signup', 'profile', 'documents')),
  required_to_submit boolean NOT NULL DEFAULT false,   -- needed to send the request for review
  required_to_activate boolean NOT NULL DEFAULT false, -- needed before an admin can approve
  needs_admin_review boolean NOT NULL DEFAULT false,   -- an admin checks this item itself
  is_private boolean NOT NULL DEFAULT true,            -- never shown publicly
  sort integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);
GRANT SELECT ON public.salon_registration_fields TO authenticated;
GRANT ALL ON public.salon_registration_fields TO service_role;
ALTER TABLE public.salon_registration_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read the field rules" ON public.salon_registration_fields FOR SELECT TO authenticated
  USING (true);

-- Test-friendly defaults: only name, city and the owner's name and mobile are needed to submit;
-- nothing is needed to create the account or the salon, and nothing extra to approve. Change the
-- flags (SQL editor) to tighten this for production.
INSERT INTO public.salon_registration_fields
  (key, label, kind, source, stage, required_to_submit, required_to_activate, needs_admin_review, is_private, sort) VALUES
  ('name',             'نام سالن',                 'text',      'salon', 'signup',    true,  false, false, false, 10),
  ('city',             'شهر',                      'text',      'salon', 'signup',    true,  false, false, false, 20),
  ('owner_name',       'نام مالک',                 'text',      'owner', 'signup',    true,  false, false, true,  30),
  ('owner_mobile',     'موبایل مالک',              'phone',     'owner', 'signup',    true,  false, true,  true,  40),
  ('email',            'ایمیل سالن',               'email',     'salon', 'profile',   false, false, false, false, 50),
  ('phone',            'تلفن سالن',                'phone',     'salon', 'profile',   false, false, false, false, 60),
  ('address',          'آدرس کامل',                'long_text', 'salon', 'profile',   false, false, false, false, 70),
  ('description',      'توضیحات',                  'long_text', 'salon', 'profile',   false, false, false, false, 80),
  ('opening_hours',    'ساعات فعالیت اولیه',       'hours',     'value', 'profile',   false, false, false, false, 90),
  ('logo',             'لوگو',                     'image',     'value', 'profile',   false, false, false, true,  100),
  ('photos',           'تصاویر محیط',              'images',    'value', 'profile',   false, false, false, true,  110),
  ('business_license', 'مجوز فعالیت',              'file',      'value', 'documents', false, false, true,  true,  120),
  ('property_document','سند مالکیت یا اجاره‌نامه', 'file',      'value', 'documents', false, false, true,  true,  130);

CREATE TABLE public.salon_registration_values (
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  field_key text NOT NULL REFERENCES public.salon_registration_fields(key),
  value text NOT NULL DEFAULT '' CHECK (char_length(value) <= 2000),
  file_paths text[] NOT NULL DEFAULT '{}' CHECK (cardinality(file_paths) <= 10),
  review_state text NOT NULL DEFAULT 'pending' CHECK (review_state IN ('pending', 'accepted', 'rejected')),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (salon_id, field_key)
);
-- Read only; every write goes through save_salon_registration / admin functions below.
GRANT SELECT ON public.salon_registration_values TO authenticated;
GRANT ALL ON public.salon_registration_values TO service_role;
ALTER TABLE public.salon_registration_values ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read their registration values" ON public.salon_registration_values FOR SELECT TO authenticated
  USING (public.is_salon_manager(salon_id));
CREATE POLICY "Admins read all registration values" ON public.salon_registration_values FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- 5. History and audit ---------------------------------------------------------------------------
CREATE TABLE public.salon_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  note text NOT NULL DEFAULT '',
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_kind text NOT NULL CHECK (actor_kind IN ('owner', 'admin', 'system')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX salon_status_history_salon_idx ON public.salon_status_history (salon_id, created_at);
GRANT SELECT ON public.salon_status_history TO authenticated;
GRANT ALL ON public.salon_status_history TO service_role;
ALTER TABLE public.salon_status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read their salon history" ON public.salon_status_history FOR SELECT TO authenticated
  USING (public.is_salon_manager(salon_id));
CREATE POLICY "Admins read all salon history" ON public.salon_status_history FOR SELECT TO authenticated
  USING (public.is_platform_admin());

CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  salon_id uuid REFERENCES public.salons(id) ON DELETE SET NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_log_salon_idx ON public.admin_audit_log (salon_id, created_at);
GRANT SELECT ON public.admin_audit_log TO authenticated;
GRANT ALL ON public.admin_audit_log TO service_role;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read the audit log" ON public.admin_audit_log FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- 6. Functions (SECURITY DEFINER: each one checks the caller itself) --------------------------------
CREATE FUNCTION public.require_user() RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN auth.uid();
END $$;

-- Writes the editable salon columns from a JSON object; unknown keys are refused.
CREATE FUNCTION public.apply_salon_fields(_salon uuid, _fields jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text;
  v text;
  before jsonb;
BEGIN
  IF _fields IS NULL OR _fields = '{}'::jsonb THEN RETURN '{}'::jsonb; END IF;
  IF jsonb_typeof(_fields) <> 'object' THEN
    RAISE EXCEPTION 'fields must be an object' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT jsonb_build_object('name', name, 'city', city, 'address', address, 'phone', phone,
                            'email', email, 'description', description, 'tagline', tagline)
    INTO before FROM public.salons WHERE id = _salon;
  FOR k, v IN SELECT key, btrim(value) FROM jsonb_each_text(_fields) LOOP
    CASE k
      WHEN 'name' THEN
        IF char_length(v) NOT BETWEEN 2 AND 80 THEN
          RAISE EXCEPTION 'name must be 2 to 80 characters' USING ERRCODE = 'invalid_parameter_value';
        END IF;
        UPDATE public.salons SET name = v WHERE id = _salon;
      WHEN 'city' THEN UPDATE public.salons SET city = left(v, 60) WHERE id = _salon;
      WHEN 'address' THEN UPDATE public.salons SET address = left(v, 300) WHERE id = _salon;
      WHEN 'tagline' THEN UPDATE public.salons SET tagline = left(v, 120) WHERE id = _salon;
      WHEN 'description' THEN UPDATE public.salons SET description = left(v, 1000) WHERE id = _salon;
      WHEN 'phone' THEN
        IF v <> '' AND v !~ '^[0-9+ -]{5,20}$' THEN
          RAISE EXCEPTION 'bad phone' USING ERRCODE = 'invalid_parameter_value';
        END IF;
        UPDATE public.salons SET phone = v WHERE id = _salon;
      WHEN 'email' THEN
        IF v <> '' AND v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
          RAISE EXCEPTION 'bad email' USING ERRCODE = 'invalid_parameter_value';
        END IF;
        UPDATE public.salons SET email = lower(left(v, 120)) WHERE id = _salon;
      ELSE
        RAISE EXCEPTION 'field % cannot be changed here', k USING ERRCODE = 'invalid_parameter_value';
    END CASE;
  END LOOP;
  UPDATE public.salons SET updated_at = now() WHERE id = _salon;
  RETURN before;
END $$;
REVOKE EXECUTE ON FUNCTION public.apply_salon_fields(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- Upserts extra registration values: {"logo": {"value": "", "files": ["<salon id>/logo.png"]}, ...}
CREATE FUNCTION public.apply_registration_values(_salon uuid, _values jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text;
  item jsonb;
  files text[];
BEGIN
  IF _values IS NULL OR _values = '{}'::jsonb THEN RETURN; END IF;
  IF jsonb_typeof(_values) <> 'object' THEN
    RAISE EXCEPTION 'values must be an object' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  FOR k, item IN SELECT key, value FROM jsonb_each(_values) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.salon_registration_fields f
                   WHERE f.key = k AND f.source = 'value' AND f.is_active) THEN
      RAISE EXCEPTION 'unknown field %', k USING ERRCODE = 'invalid_parameter_value';
    END IF;
    files := coalesce(ARRAY(SELECT jsonb_array_elements_text(coalesce(item -> 'files', '[]'::jsonb))), '{}');
    IF EXISTS (SELECT 1 FROM unnest(files) p WHERE p NOT LIKE _salon::text || '/%' OR p LIKE '%..%') THEN
      RAISE EXCEPTION 'files must be inside the salon folder' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    INSERT INTO public.salon_registration_values (salon_id, field_key, value, file_paths, review_state, updated_by, updated_at)
    VALUES (_salon, k, left(coalesce(item ->> 'value', ''), 2000), files, 'pending', auth.uid(), now())
    ON CONFLICT (salon_id, field_key) DO UPDATE
      SET value = excluded.value, file_paths = excluded.file_paths, review_state = 'pending',
          updated_by = excluded.updated_by, updated_at = now();
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.apply_registration_values(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- Keys still missing for 'submit' or 'activate'. Null when the caller may not see the salon.
CREATE FUNCTION public.salon_missing_fields(_salon uuid, _purpose text) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.salons;
  p public.profiles;
  missing text[] := '{}';
  f record;
  filled boolean;
BEGIN
  IF NOT (public.is_salon_manager(_salon) OR public.is_platform_admin()) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO s FROM public.salons WHERE id = _salon;
  SELECT pr.* INTO p FROM public.profiles pr
    JOIN public.salon_members m ON m.user_id = pr.user_id
   WHERE m.salon_id = _salon AND m.role = 'owner' AND m.status = 'active'
   ORDER BY m.created_at LIMIT 1;
  FOR f IN SELECT * FROM public.salon_registration_fields
           WHERE is_active AND CASE _purpose WHEN 'submit' THEN required_to_submit
                                             WHEN 'activate' THEN required_to_activate OR required_to_submit
                                             ELSE false END
           ORDER BY sort LOOP
    filled := CASE f.source
      WHEN 'salon' THEN coalesce(btrim(to_jsonb(s) ->> f.key), '') <> ''
      WHEN 'owner' THEN CASE f.key WHEN 'owner_name' THEN coalesce(btrim(p.full_name), '') <> ''
                                   WHEN 'owner_mobile' THEN p.phone IS NOT NULL
                                   ELSE false END
      ELSE EXISTS (SELECT 1 FROM public.salon_registration_values v
                   WHERE v.salon_id = _salon AND v.field_key = f.key
                     AND (btrim(v.value) <> '' OR cardinality(v.file_paths) > 0)
                     AND (_purpose <> 'activate' OR NOT f.needs_admin_review OR v.review_state = 'accepted'))
    END;
    IF NOT filled THEN missing := missing || f.key; END IF;
  END LOOP;
  RETURN missing;
END $$;
REVOKE EXECUTE ON FUNCTION public.salon_missing_fields(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salon_missing_fields(uuid, text) TO authenticated, service_role;

CREATE FUNCTION public.log_salon_status(_salon uuid, _from text, _to text, _note text, _kind text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  insert into public.salon_status_history (salon_id, from_status, to_status, note, actor_user_id, actor_kind)
  values (_salon, _from, _to, coalesce(_note, ''), auth.uid(), _kind)
$$;
REVOKE EXECUTE ON FUNCTION public.log_salon_status(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- A signed-in person registers a salon: the salon (draft) and their owner membership, in one go.
-- Nothing but a name is needed; the rest is completed in the panel.
CREATE FUNCTION public.register_salon(_name text, _city text DEFAULT '', _owner_name text DEFAULT '',
                                      _owner_mobile text DEFAULT '')
RETURNS TABLE (salon_id uuid, slug text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
#variable_conflict use_column
DECLARE
  me uuid := public.require_user();
  my_email text := lower(nullif(auth.jwt() ->> 'email', ''));
  new_id uuid;
  new_slug text;
  owned integer;
  max_owned integer;
BEGIN
  SELECT coalesce((value #>> '{}')::integer, 5) INTO max_owned
    FROM public.platform_settings WHERE key = 'max_salons_per_owner';
  SELECT count(*) INTO owned FROM public.salon_members m
   WHERE m.user_id = me AND m.role = 'owner' AND m.status = 'active';
  IF owned >= coalesce(max_owned, 5) THEN
    RAISE EXCEPTION 'too many salons for one owner' USING ERRCODE = 'check_violation';
  END IF;
  IF _owner_mobile IS NOT NULL AND _owner_mobile <> '' AND _owner_mobile !~ '^09[0-9]{9}$' THEN
    RAISE EXCEPTION 'bad mobile' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  LOOP
    new_slug := 's-' || substr(md5(gen_random_uuid()::text), 1, 8);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.salons s WHERE s.slug = new_slug);
  END LOOP;
  INSERT INTO public.salons (name, slug, city, status, created_by)
  VALUES ('…', new_slug, '', 'draft', me) RETURNING id INTO new_id;
  PERFORM public.apply_salon_fields(new_id, jsonb_build_object('name', coalesce(_name, ''), 'city', coalesce(_city, '')));
  INSERT INTO public.salon_members (salon_id, email, role, status, user_id, responded_at)
  VALUES (new_id, my_email, 'owner', 'active', me, now());
  INSERT INTO public.profiles (user_id, full_name, phone)
  VALUES (me, left(btrim(coalesce(_owner_name, '')), 80), nullif(_owner_mobile, ''))
  ON CONFLICT (user_id) DO UPDATE
    SET full_name = CASE WHEN btrim(profiles.full_name) = '' THEN excluded.full_name ELSE profiles.full_name END,
        phone = coalesce(profiles.phone, excluded.phone);
  PERFORM public.log_salon_status(new_id, NULL, 'draft', '', 'owner');
  RETURN QUERY SELECT new_id, new_slug;
END $$;
REVOKE EXECUTE ON FUNCTION public.register_salon(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_salon(text, text, text, text) TO authenticated;

-- Owner or manager completes the request while it is a draft, needs completion, or was rejected.
CREATE FUNCTION public.save_salon_registration(_salon uuid, _fields jsonb, _values jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  st text;
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_salon_manager(_salon) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT status INTO st FROM public.salons WHERE id = _salon FOR UPDATE;
  IF st NOT IN ('draft', 'needs_completion', 'rejected') THEN
    RAISE EXCEPTION 'the request cannot be edited in status %', st USING ERRCODE = 'check_violation';
  END IF;
  PERFORM public.apply_salon_fields(_salon, _fields);
  PERFORM public.apply_registration_values(_salon, _values);
END $$;
REVOKE EXECUTE ON FUNCTION public.save_salon_registration(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_salon_registration(uuid, jsonb, jsonb) TO authenticated;

-- Send the request for review. Returns the missing keys; the status changes only when none are missing.
CREATE FUNCTION public.submit_salon_for_review(_salon uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  st text;
  missing text[];
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_salon_manager(_salon) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT status INTO st FROM public.salons WHERE id = _salon FOR UPDATE;
  IF st NOT IN ('draft', 'needs_completion', 'rejected') THEN
    RAISE EXCEPTION 'cannot submit in status %', st USING ERRCODE = 'check_violation';
  END IF;
  missing := public.salon_missing_fields(_salon, 'submit');
  IF cardinality(missing) > 0 THEN RETURN missing; END IF;
  UPDATE public.salons SET status = 'pending_review', submitted_at = now(), updated_at = now() WHERE id = _salon;
  PERFORM public.log_salon_status(_salon, st, 'pending_review', '', 'owner');
  RETURN '{}';
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_salon_for_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_salon_for_review(uuid) TO authenticated;

-- Platform admin decisions. The only way a salon becomes approved.
CREATE FUNCTION public.review_salon(_salon uuid, _action text, _note text DEFAULT '') RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  st text;
  next_status text;
  missing text[];
  note text := btrim(coalesce(_note, ''));
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT status INTO st FROM public.salons WHERE id = _salon FOR UPDATE;
  IF st IS NULL THEN RAISE EXCEPTION 'no such salon' USING ERRCODE = 'no_data_found'; END IF;
  next_status := CASE
    WHEN _action = 'approve' AND st = 'pending_review' THEN 'approved'
    WHEN _action = 'reject' AND st IN ('pending_review', 'needs_completion') THEN 'rejected'
    WHEN _action = 'request_completion' AND st = 'pending_review' THEN 'needs_completion'
    WHEN _action = 'suspend' AND st = 'approved' THEN 'suspended'
    WHEN _action = 'reinstate' AND st = 'suspended' THEN 'approved'
  END;
  IF next_status IS NULL THEN
    RAISE EXCEPTION 'action % is not possible in status %', _action, st USING ERRCODE = 'check_violation';
  END IF;
  IF _action IN ('reject', 'request_completion', 'suspend') AND char_length(note) < 3 THEN
    RAISE EXCEPTION 'a reason is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _action = 'approve' THEN
    missing := public.salon_missing_fields(_salon, 'activate');
    IF cardinality(missing) > 0 THEN
      RAISE EXCEPTION 'missing before approval: %', array_to_string(missing, ', ') USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  UPDATE public.salons
     SET status = next_status, review_note = left(note, 1000), reviewed_at = now(), reviewed_by = auth.uid(),
         updated_at = now()
   WHERE id = _salon;
  PERFORM public.log_salon_status(_salon, st, next_status, note, 'admin');
  INSERT INTO public.admin_audit_log (actor_user_id, action, salon_id, detail)
  VALUES (auth.uid(), 'salon.' || _action, _salon, jsonb_build_object('from', st, 'to', next_status, 'note', note));
  RETURN next_status;
END $$;
REVOKE EXECUTE ON FUNCTION public.review_salon(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_salon(uuid, text, text) TO authenticated;

-- Admin corrects salon data or marks a document accepted / rejected; every change is audited.
CREATE FUNCTION public.admin_update_salon(_salon uuid, _fields jsonb, _reviews jsonb, _reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  before jsonb;
  k text;
  v text;
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF char_length(btrim(coalesce(_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'a reason is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM 1 FROM public.salons WHERE id = _salon FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such salon' USING ERRCODE = 'no_data_found'; END IF;
  before := public.apply_salon_fields(_salon, _fields);
  FOR k, v IN SELECT key, value FROM jsonb_each_text(coalesce(_reviews, '{}'::jsonb)) LOOP
    IF v NOT IN ('pending', 'accepted', 'rejected') THEN
      RAISE EXCEPTION 'bad review state' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    UPDATE public.salon_registration_values SET review_state = v WHERE salon_id = _salon AND field_key = k;
  END LOOP;
  INSERT INTO public.admin_audit_log (actor_user_id, action, salon_id, detail)
  VALUES (auth.uid(), 'salon.edit', _salon,
          jsonb_build_object('reason', btrim(_reason), 'before', before, 'fields', coalesce(_fields, '{}'::jsonb),
                             'reviews', coalesce(_reviews, '{}'::jsonb)));
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_update_salon(uuid, jsonb, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_salon(uuid, jsonb, jsonb, text) TO authenticated;

-- Owner invites a manager; owner or manager invites a specialist (linked to a specialists row).
CREATE FUNCTION public.invite_member(_salon uuid, _email text, _role text, _specialist uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  addr text := lower(btrim(coalesce(_email, '')));
  new_id uuid;
BEGIN
  PERFORM public.require_user();
  IF addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'bad email' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _role = 'manager' THEN
    IF NOT EXISTS (SELECT 1 FROM public.salon_members m WHERE m.salon_id = _salon AND m.role = 'owner'
                   AND m.status = 'active' AND public.member_is_me(m.user_id, m.email)) THEN
      RAISE EXCEPTION 'only the owner invites managers' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF _role = 'specialist' THEN
    IF NOT public.is_salon_manager(_salon) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF _specialist IS NULL THEN
      RAISE EXCEPTION 'pick the specialist' USING ERRCODE = 'invalid_parameter_value';
    END IF;
  ELSE
    RAISE EXCEPTION 'role % cannot be invited', _role USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- check_member_specialist (0006) refuses a specialist of another salon.
  INSERT INTO public.salon_members (salon_id, email, role, specialist_id, status, invited_by)
  VALUES (_salon, addr, _role, CASE WHEN _role = 'specialist' THEN _specialist END, 'invited', auth.uid())
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.invite_member(uuid, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_member(uuid, text, text, uuid) TO authenticated;

-- The invited person accepts (links the row to their user id) or declines.
CREATE FUNCTION public.respond_to_invitation(_member uuid, _accept boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := public.require_user();
  r public.salon_members;
BEGIN
  SELECT * INTO r FROM public.salon_members WHERE id = _member FOR UPDATE;
  IF r.id IS NULL OR r.status <> 'invited' OR NOT public.member_is_me(r.user_id, r.email) THEN
    RAISE EXCEPTION 'no such invitation' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _accept AND EXISTS (SELECT 1 FROM public.salon_members m
                         WHERE m.salon_id = r.salon_id AND m.user_id = me AND m.id <> r.id) THEN
    RAISE EXCEPTION 'already a member of this salon' USING ERRCODE = 'unique_violation';
  END IF;
  UPDATE public.salon_members
     SET status = CASE WHEN _accept THEN 'active' ELSE 'declined' END,
         user_id = CASE WHEN _accept THEN me ELSE user_id END,
         responded_at = now()
   WHERE id = _member;
  RETURN CASE WHEN _accept THEN 'active' ELSE 'declined' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.respond_to_invitation(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_invitation(uuid, boolean) TO authenticated;

-- On sign-in: link active email-only memberships (from before 0007) to the signed-in user id.
CREATE FUNCTION public.claim_my_memberships() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := public.require_user();
  n integer;
BEGIN
  UPDATE public.salon_members m SET user_id = me
   WHERE m.user_id IS NULL AND m.status = 'active' AND m.email = lower(auth.jwt() ->> 'email')
     AND NOT EXISTS (SELECT 1 FROM public.salon_members o WHERE o.salon_id = m.salon_id AND o.user_id = me);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_my_memberships() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_my_memberships() TO authenticated;

-- Counts for the central dashboard (admins only).
CREATE FUNCTION public.admin_salon_counts() RETURNS TABLE (status text, n bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY SELECT s.status, count(*) FROM public.salons s GROUP BY s.status;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_salon_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_salon_counts() TO authenticated;

-- 7. Private files (Supabase Storage) --------------------------------------------------------------
-- Bucket salon-private, path "<salon id>/<file>". Managers of that salon read and write; admins read.
-- Skipped where the storage schema does not exist (plain PostgreSQL).
CREATE FUNCTION public.can_manage_salon_folder(_folder text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select _folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and public.is_salon_manager(_folder::uuid)
$$;
GRANT EXECUTE ON FUNCTION public.can_manage_salon_folder(text) TO authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public) VALUES ('salon-private', 'salon-private', false)
      ON CONFLICT (id) DO NOTHING;
    EXECUTE $p$CREATE POLICY "Salon managers upload private files" ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'salon-private' AND public.can_manage_salon_folder((storage.foldername(name))[1]))$p$;
    EXECUTE $p$CREATE POLICY "Salon managers read private files" ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'salon-private' AND (public.can_manage_salon_folder((storage.foldername(name))[1])
                                             OR public.is_platform_admin()))$p$;
    EXECUTE $p$CREATE POLICY "Salon managers replace private files" ON storage.objects FOR UPDATE TO authenticated
      USING (bucket_id = 'salon-private' AND public.can_manage_salon_folder((storage.foldername(name))[1]))
      WITH CHECK (bucket_id = 'salon-private' AND public.can_manage_salon_folder((storage.foldername(name))[1]))$p$;
    EXECUTE $p$CREATE POLICY "Salon managers delete private files" ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'salon-private' AND public.can_manage_salon_folder((storage.foldername(name))[1]))$p$;
  END IF;
END $$;
