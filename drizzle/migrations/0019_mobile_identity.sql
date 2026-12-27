-- Mobile identity: a verified mobile number (Supabase Auth phone, confirmed by an OTP) is the only
-- identity of an account. Requires 0018. NOT applied anywhere by the author; the owner picks the target.
--
-- 1. auth.users -> profiles: when Supabase Auth confirms a number (OTP sign-up, OTP number change of an
--    older email / Google account) the profile gets that number and phone_verified_at. Nothing a user
--    sends (profile edits, user_metadata) can set or move a verified number.
-- 2. Invitations by mobile, also before the person has an account: salon_members.phone. When an account
--    confirms that number the invitation is linked to it (user id); only that account can answer it.
--    invite_member (email) and invite_member_user (0018) are no longer callable by users.
-- 3. Email stops being an identity: member_is_me matches the user id only. Email-only memberships that
--    belong to an existing account are linked to it first (no membership is lost); email columns stay
--    for history but are not used for access any more.
-- 4. OTP guard: per-number send throttle and failed-code lockout, written only by the server (service role).

-- 1. Verified mobile follows Supabase Auth ---------------------------------------------------------
-- 09xxxxxxxxx for an account whose Supabase Auth number is confirmed, else null.
CREATE FUNCTION public.account_mobile(_user uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select case when u.phone ~ '^\+?989[0-9]{9}$' and u.phone_confirmed_at is not null
              then '0' || right(u.phone, 10) end
    from auth.users u where u.id = _user
$$;
REVOKE EXECUTE ON FUNCTION public.account_mobile(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_mobile(uuid) TO service_role;

-- The account that signs in with this (confirmed) mobile, for the server's lookups.
CREATE FUNCTION public.account_for_mobile(_mobile text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select u.id from auth.users u
   where u.phone_confirmed_at is not null and u.phone = '98' || right(public.normalize_phone(_mobile), 10)
     and public.normalize_phone(_mobile) ~ '^09[0-9]{9}$'
$$;
REVOKE EXECUTE ON FUNCTION public.account_for_mobile(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_for_mobile(text) TO service_role;

CREATE OR REPLACE FUNCTION public.profiles_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  IF coalesce(current_setting('salonos.identity_sync', true), '') = 'on' THEN
    RETURN NEW; -- sync_account_mobile below, from Supabase Auth
  END IF;
  -- Everyone else: the verified number and its date only ever come from Supabase Auth.
  NEW.phone_verified_at := CASE WHEN TG_OP = 'UPDATE' THEN OLD.phone_verified_at END;
  IF TG_OP = 'UPDATE' AND OLD.phone_verified_at IS NOT NULL THEN
    NEW.phone := OLD.phone;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.sync_account_mobile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  mobile text := CASE WHEN NEW.phone ~ '^\+?989[0-9]{9}$' AND NEW.phone_confirmed_at IS NOT NULL
                      THEN '0' || right(NEW.phone, 10) END;
BEGIN
  PERFORM set_config('salonos.identity_sync', 'on', true);
  IF mobile IS NULL THEN
    UPDATE public.profiles SET phone_verified_at = NULL WHERE user_id = NEW.id AND phone_verified_at IS NOT NULL;
  ELSE
    -- A number verified by another profile earlier (e.g. it moved accounts in Supabase Auth) loses it there.
    UPDATE public.profiles SET phone_verified_at = NULL WHERE phone = mobile AND user_id <> NEW.id;
    INSERT INTO public.profiles (user_id, full_name, phone, phone_verified_at)
    VALUES (NEW.id, left(coalesce(NEW.raw_user_meta_data ->> 'full_name', ''), 80), mobile, NEW.phone_confirmed_at)
    ON CONFLICT (user_id) DO UPDATE SET phone = EXCLUDED.phone, phone_verified_at = EXCLUDED.phone_verified_at,
      full_name = CASE WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name ELSE public.profiles.full_name END;
    -- Invitations sent to this number before (or after) the account existed now belong to it.
    UPDATE public.salon_members m SET user_id = NEW.id
     WHERE m.user_id IS NULL AND m.phone = mobile AND m.status IN ('invited', 'active')
       AND NOT EXISTS (SELECT 1 FROM public.salon_members o WHERE o.salon_id = m.salon_id AND o.user_id = NEW.id
                         AND o.status IN ('invited', 'active'));
  END IF;
  PERFORM set_config('salonos.identity_sync', '', true);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_account_mobile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sync_account_mobile AFTER INSERT OR UPDATE OF phone, phone_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sync_account_mobile();

-- Accounts that already have a confirmed number get their profile in line once.
DO $$
DECLARE u record;
BEGIN
  FOR u IN SELECT id, phone, phone_confirmed_at FROM auth.users WHERE phone_confirmed_at IS NOT NULL AND phone ~ '^\+?989[0-9]{9}$' LOOP
    UPDATE auth.users SET phone_confirmed_at = phone_confirmed_at WHERE id = u.id; -- fires the trigger
  END LOOP;
END $$;

-- 2. Invitations by mobile -------------------------------------------------------------------------
ALTER TABLE public.salon_members ADD COLUMN phone text CHECK (phone IS NULL OR phone ~ '^09[0-9]{9}$');
ALTER TABLE public.salon_members DROP CONSTRAINT salon_members_has_identity;
ALTER TABLE public.salon_members ADD CONSTRAINT salon_members_has_identity
  CHECK (user_id IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL);
CREATE UNIQUE INDEX salon_members_live_phone ON public.salon_members (salon_id, phone)
  WHERE phone IS NOT NULL AND status IN ('invited', 'active');

-- Invite a manager (owner), a receptionist or a specialist (owner or manager) by mobile. Linked to the
-- account at once when that number is already verified, otherwise when it gets verified.
CREATE FUNCTION public.invite_member_phone(_salon uuid, _phone text, _role text, _specialist uuid DEFAULT NULL,
                                           _permissions jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  mobile text := public.normalize_phone(_phone);
  p jsonb := coalesce(_permissions, '{}'::jsonb);
  account uuid;
  new_id uuid;
BEGIN
  PERFORM public.require_user();
  IF mobile IS NULL OR mobile !~ '^09[0-9]{9}$' THEN
    RAISE EXCEPTION 'bad mobile' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _role IS NULL OR _role NOT IN ('manager', 'receptionist', 'specialist') THEN
    RAISE EXCEPTION 'role % cannot be invited', _role USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.salons s WHERE s.id = _salon) OR NOT public.can_manage_member_role(_salon, _role) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _role = 'specialist' AND _specialist IS NULL THEN
    RAISE EXCEPTION 'pick the specialist' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  account := public.account_for_mobile(mobile);
  PERFORM 1 FROM public.salons s WHERE s.id = _salon FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.salon_members m
              WHERE m.salon_id = _salon AND m.status IN ('invited', 'active')
                AND (m.phone = mobile OR (account IS NOT NULL AND m.user_id = account))) THEN
    RAISE EXCEPTION 'already invited or a member' USING ERRCODE = 'unique_violation';
  END IF;
  IF _role = 'specialist' AND EXISTS (SELECT 1 FROM public.salon_members m WHERE m.specialist_id = _specialist
                                       AND m.status IN ('invited', 'active')) THEN
    RAISE EXCEPTION 'this specialist already has a login' USING ERRCODE = 'unique_violation';
  END IF;
  INSERT INTO public.salon_members (salon_id, user_id, phone, role, specialist_id, status, invited_by,
    can_edit_services, can_define_services, can_edit_schedule, can_edit_time_off)
  VALUES (_salon, account, mobile, _role, CASE WHEN _role = 'specialist' THEN _specialist END, 'invited', auth.uid(),
    _role = 'specialist' AND coalesce((p ->> 'services')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'define')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'schedule')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'time_off')::boolean, false))
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.invite_member_phone(uuid, text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_member_phone(uuid, text, text, uuid, jsonb) TO authenticated;

-- Email invitations and invitations by raw account id are no longer a product path.
REVOKE EXECUTE ON FUNCTION public.invite_member(uuid, text, text, uuid, jsonb) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.invite_member_user(uuid, uuid, text, uuid, jsonb) FROM authenticated;

-- 3. Email is no longer an identity ------------------------------------------------------------------
-- Keep every membership: email-only rows of an existing account are linked to that account by id.
UPDATE public.salon_members m SET user_id = u.id
  FROM auth.users u
 WHERE m.user_id IS NULL AND m.email IS NOT NULL AND lower(u.email) = m.email
   AND NOT EXISTS (SELECT 1 FROM public.salon_members o WHERE o.salon_id = m.salon_id AND o.user_id = u.id
                     AND o.status IN ('invited', 'active'));

CREATE OR REPLACE FUNCTION public.member_is_me(_user uuid, _email text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  select _user is not null and _user = auth.uid()
$$;

-- On sign-in: link invitations / memberships sent to my verified mobile (the trigger already does
-- this when the number is confirmed; this covers rows created in between).
CREATE OR REPLACE FUNCTION public.claim_my_memberships() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := public.require_user();
  mobile text := public.account_mobile(me);
  n integer := 0;
BEGIN
  IF mobile IS NOT NULL THEN
    UPDATE public.salon_members m SET user_id = me
     WHERE m.user_id IS NULL AND m.phone = mobile AND m.status IN ('invited', 'active')
       AND NOT EXISTS (SELECT 1 FROM public.salon_members o WHERE o.salon_id = m.salon_id AND o.user_id = me
                         AND o.status IN ('invited', 'active'));
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  RETURN n;
END $$;

-- Member list and history show names and mobiles, never email addresses.
CREATE OR REPLACE FUNCTION public.salon_member_list(_salon uuid)
RETURNS TABLE (id uuid, role text, status text, email text, full_name text, specialist_id uuid,
               specialist_name text, permissions jsonb, is_me boolean, invited_at timestamptz,
               responded_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_salon_manager(_salon) OR public.is_platform_admin()) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- "email" keeps the 0013 column name; it now carries the person's mobile.
  RETURN QUERY
  SELECT m.id, m.role, m.status,
         coalesce(public.account_mobile(m.user_id), m.phone)::text,
         coalesce(pr.full_name, '')::text,
         m.specialist_id, sp.name::text, public.member_permissions_json(m),
         coalesce(public.member_is_me(m.user_id, m.email), false), m.created_at, m.responded_at
    FROM public.salon_members m
    LEFT JOIN public.profiles pr ON pr.user_id = m.user_id
    LEFT JOIN public.specialists sp ON sp.id = m.specialist_id
   WHERE m.salon_id = _salon
   ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'invited' THEN 1 ELSE 2 END,
            CASE m.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 WHEN 'receptionist' THEN 2 ELSE 3 END,
            m.created_at;
END $$;

CREATE OR REPLACE FUNCTION public.salon_member_history(_salon uuid, _limit int DEFAULT 50)
RETURNS TABLE (id uuid, action text, created_at timestamptz, actor text, target text,
               old_role text, new_role text, old_permissions jsonb, new_permissions jsonb, note text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_salon_manager(_salon) OR public.is_platform_admin()) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT e.id, e.action, e.created_at,
         coalesce(nullif(pa.full_name, ''), public.account_mobile(e.actor_user_id), '')::text,
         coalesce(nullif(pt.full_name, ''), public.account_mobile(e.target_user_id), m.phone, '')::text,
         e.old_role, e.new_role, e.old_permissions, e.new_permissions, e.note
    FROM public.salon_member_events e
    LEFT JOIN public.salon_members m ON m.id = e.member_id
    LEFT JOIN public.profiles pa ON pa.user_id = e.actor_user_id
    LEFT JOIN public.profiles pt ON pt.user_id = e.target_user_id
   WHERE e.salon_id = _salon
   ORDER BY e.created_at DESC, e.id
   LIMIT greatest(1, least(coalesce(_limit, 50), 200));
END $$;

-- 4. OTP guard (server only) -------------------------------------------------------------------------
-- One row per (purpose, number hash). The server hashes the number; no code is ever stored.
CREATE TABLE public.auth_otp_guard (
  key text PRIMARY KEY CHECK (char_length(key) BETWEEN 16 AND 128),
  window_start timestamptz NOT NULL DEFAULT now(),
  sends integer NOT NULL DEFAULT 0,
  last_sent_at timestamptz,
  failures integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);
ALTER TABLE public.auth_otp_guard ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.auth_otp_guard FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.auth_otp_guard TO service_role;

-- Seconds to wait before a code may be sent (0 = send now, and it is counted):
-- 60 s between codes, 5 codes per hour, nothing while locked.
CREATE FUNCTION public.otp_guard_send(_key text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.auth_otp_guard;
BEGIN
  INSERT INTO public.auth_otp_guard (key) VALUES (_key) ON CONFLICT (key) DO NOTHING;
  SELECT * INTO r FROM public.auth_otp_guard WHERE key = _key FOR UPDATE;
  IF r.locked_until > now() THEN RETURN ceil(extract(epoch FROM r.locked_until - now()))::int; END IF;
  IF r.window_start < now() - interval '1 hour' THEN
    UPDATE public.auth_otp_guard SET window_start = now(), sends = 0 WHERE key = _key;
    r.sends := 0;
  END IF;
  IF r.last_sent_at > now() - interval '60 seconds' THEN
    RETURN ceil(extract(epoch FROM r.last_sent_at + interval '60 seconds' - now()))::int;
  END IF;
  IF r.sends >= 5 THEN
    RETURN ceil(extract(epoch FROM r.window_start + interval '1 hour' - now()))::int;
  END IF;
  UPDATE public.auth_otp_guard SET sends = sends + 1, last_sent_at = now() WHERE key = _key;
  RETURN 0;
END $$;

-- Before checking a code: seconds the number is still locked (0 = go ahead).
CREATE FUNCTION public.otp_guard_locked(_key text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select coalesce((select greatest(0, ceil(extract(epoch from locked_until - now())))::int
                     from public.auth_otp_guard where key = _key and locked_until > now()), 0)
$$;

-- After checking a code: a success clears the failures; the 5th failure locks the number for 15 minutes.
CREATE FUNCTION public.otp_guard_result(_key text, _ok boolean) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f integer;
BEGIN
  INSERT INTO public.auth_otp_guard (key) VALUES (_key) ON CONFLICT (key) DO NOTHING;
  IF _ok THEN
    UPDATE public.auth_otp_guard SET failures = 0, locked_until = NULL WHERE key = _key;
    RETURN 0;
  END IF;
  UPDATE public.auth_otp_guard SET failures = failures + 1,
         locked_until = CASE WHEN failures + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END
   WHERE key = _key RETURNING failures INTO f;
  RETURN f;
END $$;
REVOKE EXECUTE ON FUNCTION public.otp_guard_send(text), public.otp_guard_locked(text),
  public.otp_guard_result(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.otp_guard_send(text), public.otp_guard_locked(text),
  public.otp_guard_result(text, boolean) TO service_role;

-- Admin sign-ins and refusals are recorded by the server in admin_audit_log (service role).
