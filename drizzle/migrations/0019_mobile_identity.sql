-- Mobile identity: a verified mobile number (Supabase Auth phone, confirmed by an OTP) is the only
-- identity of an account. Requires 0018. NOT applied anywhere by the author; the owner picks the target.
--
-- 1. auth.users -> profiles: when Supabase Auth confirms a number (OTP sign-up, OTP number change of an
--    older email / Google account) the profile gets that number and phone_verified_at. Nothing a user
--    sends (profile edits, user_metadata) can set or move a verified number.
-- 2. Invitations by mobile, also before the person has an account: salon_members.phone. Once a
--    server-approved mobile identity completes sign-up or legacy migration, the invitation is linked
--    to that account id; only that account can answer it.
--    invite_member (email) and invite_member_user (0018) are no longer callable by users.
-- 3. Email stops being an identity: member_is_me matches the user id only. Email-only memberships that
--    belong to an existing account are linked to it first (no membership is lost); email columns stay
--    for history but are not used for access any more.
-- 4. OTP guard: per-number send throttle and failed-code lockout, written only by the server (service role).
-- 5. Older accounts: the ones that exist now are recorded in legacy_accounts. Only they may move to a
--    mobile; once moved, retire_legacy_login keeps the email as history and removes email / OAuth
--    sign-in from the account (same user id). hook_before_user_created lets Supabase Auth create
--    phone accounts only (it must be enabled in the Auth settings; nothing here enables it).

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
  -- Only the definer functions below (owned by the migration role) may write the verified number:
  -- inside them current_user is that owner. A user's request runs as authenticated / anon, the
  -- server's as service_role; none of them can become the owner, and no session setting counts.
  IF current_user NOT IN ('authenticated', 'anon', 'service_role') THEN
    RETURN NEW;
  END IF;
  NEW.phone_verified_at := CASE WHEN TG_OP = 'UPDATE' THEN OLD.phone_verified_at END;
  IF TG_OP = 'UPDATE' AND OLD.phone_verified_at IS NOT NULL THEN
    NEW.phone := OLD.phone; -- the verified number follows Supabase Auth only
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.sync_account_mobile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  mobile text := CASE WHEN NEW.phone ~ '^\+?989[0-9]{9}$' AND NEW.phone_confirmed_at IS NOT NULL
                      THEN '0' || right(NEW.phone, 10) END;
BEGIN
  IF mobile IS NULL THEN
    UPDATE public.profiles SET phone_verified_at = NULL WHERE user_id = NEW.id AND phone_verified_at IS NOT NULL;
  ELSE
    -- A number verified by another profile earlier (e.g. it moved accounts in Supabase Auth) loses it there.
    UPDATE public.profiles SET phone_verified_at = NULL WHERE phone = mobile AND user_id <> NEW.id;
    INSERT INTO public.profiles (user_id, full_name, phone, phone_verified_at)
    VALUES (NEW.id, left(coalesce(NEW.raw_user_meta_data ->> 'full_name', ''), 80), mobile, NEW.phone_confirmed_at)
    ON CONFLICT (user_id) DO UPDATE SET phone = EXCLUDED.phone, phone_verified_at = EXCLUDED.phone_verified_at,
      full_name = CASE WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name ELSE public.profiles.full_name END;
  END IF;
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
-- Keep every membership: an email-only row is linked to the account whose email is CONFIRMED in
-- Supabase Auth (ownership proven). Rows whose email is unconfirmed or has no account stay as they
-- are (nothing deleted); retire_legacy_login links them later if that email gets proven.
UPDATE public.salon_members m SET user_id = u.id
  FROM auth.users u
 WHERE m.user_id IS NULL AND m.email IS NOT NULL AND lower(u.email) = m.email
   AND u.email_confirmed_at IS NOT NULL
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
-- One row per number for every purpose (sign-up, recovery, mobile move share one quota) and one per
-- number for admin password attempts. The key is an HMAC made by the server with a secret that never
-- reaches the database or the browser; no number, code or password is stored.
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

-- Before checking a code (or an admin password): one attempt is taken atomically BEFORE the check,
-- under a row lock, so parallel requests cannot all slip past the limit. locked_seconds > 0 means
-- refused; otherwise attempt is this attempt's number (the 5th sets a 15-minute lock for the next).
CREATE FUNCTION public.otp_guard_begin(_key text)
RETURNS TABLE (locked_seconds integer, attempt integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.auth_otp_guard;
BEGIN
  INSERT INTO public.auth_otp_guard (key) VALUES (_key) ON CONFLICT (key) DO NOTHING;
  SELECT * INTO r FROM public.auth_otp_guard g WHERE g.key = _key FOR UPDATE;
  IF r.locked_until > now() THEN
    RETURN QUERY SELECT ceil(extract(epoch FROM r.locked_until - now()))::int, r.failures;
    RETURN;
  END IF;
  IF r.locked_until IS NOT NULL THEN r.failures := 0; END IF; -- an expired lock starts afresh
  UPDATE public.auth_otp_guard g SET failures = r.failures + 1,
         locked_until = CASE WHEN r.failures + 1 >= 5 THEN now() + interval '15 minutes' END
   WHERE g.key = _key;
  RETURN QUERY SELECT 0, r.failures + 1;
END $$;

-- A correct code / password: the attempts start again from zero.
CREATE FUNCTION public.otp_guard_success(_key text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  update public.auth_otp_guard set failures = 0, locked_until = null where key = _key
$$;
REVOKE EXECUTE ON FUNCTION public.otp_guard_send(text), public.otp_guard_begin(text),
  public.otp_guard_success(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.otp_guard_send(text), public.otp_guard_begin(text),
  public.otp_guard_success(text) TO service_role;

-- 5. Older accounts -------------------------------------------------------------------------------
-- Every account that exists now without a verified mobile. Only these may move to a mobile; an
-- account created later by email or OAuth (if the hook below is not enabled) is never operational.
-- A confirmed phone alone is not sufficient product authorization: an OAuth account can
-- add a phone later. Provenance is recorded only for existing native phone identities, server-
-- initiated mobile sign-ups, or completed legacy migrations.
CREATE TABLE public.mobile_identity_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('existing_mobile', 'mobile_signup', 'legacy_migration')),
  verified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mobile_identity_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mobile_identity_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mobile_identity_accounts TO service_role;

CREATE TABLE public.mobile_signup_intents (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mobile_signup_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mobile_signup_intents FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mobile_signup_intents TO service_role;

INSERT INTO public.mobile_identity_accounts (user_id, source, verified_at)
SELECT u.id, 'existing_mobile', u.phone_confirmed_at
  FROM auth.users u
 WHERE u.phone_confirmed_at IS NOT NULL
   AND EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = u.id AND i.provider = 'phone')
   AND NOT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = u.id AND i.provider <> 'phone')
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE public.legacy_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  email_confirmed boolean NOT NULL DEFAULT false,
  providers text[] NOT NULL DEFAULT '{}',
  recorded_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);
ALTER TABLE public.legacy_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legacy_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.legacy_accounts TO service_role;
-- Every account that existed at migration time without a trusted native phone identity remains
-- eligible for the one-time migration path, including OAuth accounts that already have a phone.
INSERT INTO public.legacy_accounts (user_id, email, email_confirmed, providers)
SELECT u.id, lower(u.email), u.email_confirmed_at IS NOT NULL,
       coalesce((SELECT array_agg(DISTINCT i.provider) FROM auth.identities i WHERE i.user_id = u.id), '{}')
  FROM auth.users u
 WHERE NOT EXISTS (SELECT 1 FROM public.mobile_identity_accounts a WHERE a.user_id = u.id)
ON CONFLICT DO NOTHING;

CREATE FUNCTION public.mobile_identity_is_active(_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (auth.uid() IS NULL OR auth.uid() = _user)
     AND EXISTS (
       SELECT 1
         FROM public.mobile_identity_accounts a
         JOIN auth.users u ON u.id = a.user_id
         JOIN public.profiles p ON p.user_id = a.user_id
        WHERE a.user_id = _user
          AND u.phone_confirmed_at IS NOT NULL
          AND p.phone_verified_at IS NOT NULL
     )
$$;
REVOKE EXECUTE ON FUNCTION public.mobile_identity_is_active(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobile_identity_is_active(uuid) TO authenticated, service_role;

CREATE FUNCTION public.begin_mobile_signup(_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.legacy_accounts WHERE user_id = _user) THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
     WHERE u.id = _user AND u.phone IS NOT NULL AND u.phone_confirmed_at IS NULL
       AND u.raw_app_meta_data ->> 'provider' = 'phone'
  ) THEN RETURN false; END IF;
  INSERT INTO public.mobile_signup_intents (user_id) VALUES (_user)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.begin_mobile_signup(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_mobile_signup(uuid) TO service_role;

CREATE FUNCTION public.claim_trusted_mobile_invites(_user uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mobile text := public.account_mobile(_user); n integer := 0;
BEGIN
  IF NOT public.mobile_identity_is_active(_user) OR mobile IS NULL THEN
    RAISE EXCEPTION 'trusted verified mobile required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.salon_members m SET user_id = _user
   WHERE m.user_id IS NULL AND m.phone = mobile AND m.status IN ('invited', 'active')
     AND NOT EXISTS (SELECT 1 FROM public.salon_members o WHERE o.salon_id = m.salon_id AND o.user_id = _user
                       AND o.status IN ('invited', 'active'));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_trusted_mobile_invites(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_trusted_mobile_invites(uuid) TO service_role;

CREATE FUNCTION public.register_mobile_identity(_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.mobile_identity_accounts WHERE user_id = _user) THEN
    RETURN public.mobile_identity_is_active(_user);
  END IF;
  IF EXISTS (SELECT 1 FROM public.legacy_accounts WHERE user_id = _user) THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mobile_signup_intents WHERE user_id = _user) THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
     WHERE u.id = _user AND u.phone_confirmed_at IS NOT NULL
       AND u.raw_app_meta_data ->> 'provider' = 'phone'
  ) THEN RETURN false; END IF;
  INSERT INTO public.mobile_identity_accounts (user_id, source)
  VALUES (_user, 'mobile_signup')
  ON CONFLICT (user_id) DO NOTHING;
  DELETE FROM public.mobile_signup_intents WHERE user_id = _user;
  PERFORM public.claim_trusted_mobile_invites(_user);
  RETURN public.mobile_identity_is_active(_user);
END $$;
REVOKE EXECUTE ON FUNCTION public.register_mobile_identity(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_mobile_identity(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.account_for_mobile(_mobile text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id
    FROM auth.users u
    JOIN public.mobile_identity_accounts a ON a.user_id = u.id
    JOIN public.profiles p ON p.user_id = u.id
   WHERE public.account_mobile(u.id) = _mobile
     AND u.phone_confirmed_at IS NOT NULL
     AND p.phone_verified_at IS NOT NULL
   LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.account_for_mobile(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_for_mobile(text) TO service_role;

DO $$
DECLARE a record;
BEGIN
  FOR a IN SELECT user_id FROM public.mobile_identity_accounts LOOP
    PERFORM public.claim_trusted_mobile_invites(a.user_id);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.require_user() RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public.mobile_identity_is_active(me) THEN
    RAISE EXCEPTION 'trusted verified mobile required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN me;
END $$;

CREATE OR REPLACE FUNCTION public.member_is_me(_user uuid, _email text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT _user IS NOT NULL AND _user = auth.uid()
     AND public.mobile_identity_is_active(auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.member_is_me(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_is_me(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_salon_manager(_salon uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.mobile_identity_is_active(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.salon_members m
     WHERE m.salon_id = _salon AND m.role IN ('owner', 'manager') AND m.status = 'active'
       AND public.member_is_me(m.user_id, m.email)
  )
$$;
CREATE OR REPLACE FUNCTION public.specialist_can(_salon uuid, _specialist uuid, _what text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.mobile_identity_is_active(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.salon_members m
     WHERE m.salon_id = _salon AND m.role = 'specialist' AND m.status = 'active'
       AND m.specialist_id = _specialist
       AND public.member_is_me(m.user_id, m.email)
       AND CASE _what
         WHEN 'services' THEN m.can_edit_services
         WHEN 'define' THEN m.can_define_services
         WHEN 'schedule' THEN m.can_edit_schedule
         WHEN 'time_off' THEN m.can_edit_time_off
         ELSE false
       END
  )
$$;
CREATE OR REPLACE FUNCTION public.is_platform_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.mobile_identity_is_active(auth.uid())
     AND EXISTS (SELECT 1 FROM public.platform_admins a WHERE a.user_id = auth.uid())
$$;



-- After an older account verified its mobile: keep its email as history here, link its email-only
-- memberships when the email was confirmed, then take email and OAuth sign-in off the account (its
-- email / OAuth identities, its email) and end every session except the one that just verified the
-- number. Same user id; memberships, bookings and history untouched.
CREATE FUNCTION public.retire_legacy_login(_user uuid, _keep_session uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l public.legacy_accounts;
BEGIN
  IF _keep_session IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.sessions s WHERE s.id = _keep_session AND s.user_id = _user
  ) THEN
    RAISE EXCEPTION 'valid current session required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO l FROM public.legacy_accounts WHERE user_id = _user FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF l.retired_at IS NOT NULL THEN
    RETURN EXISTS (SELECT 1 FROM public.mobile_identity_accounts WHERE user_id = _user);
  END IF;
  IF public.account_mobile(_user) IS NULL THEN
    RAISE EXCEPTION 'verify the mobile first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.legacy_accounts SET
    email = coalesce(l.email, (SELECT lower(u.email) FROM auth.users u WHERE u.id = _user)),
    email_confirmed = l.email_confirmed
      OR coalesce((SELECT u.email_confirmed_at IS NOT NULL FROM auth.users u WHERE u.id = _user), false),
    providers = coalesce((SELECT array_agg(DISTINCT i.provider) FROM auth.identities i WHERE i.user_id = _user), '{}'),
    retired_at = now()
   WHERE user_id = _user RETURNING * INTO l;
  IF l.email_confirmed AND l.email IS NOT NULL THEN
    UPDATE public.salon_members m SET user_id = _user
     WHERE m.user_id IS NULL AND m.email = l.email AND m.status IN ('invited', 'active')
       AND NOT EXISTS (SELECT 1 FROM public.salon_members o WHERE o.salon_id = m.salon_id AND o.user_id = _user
                         AND o.status IN ('invited', 'active'));
  END IF;
  DELETE FROM auth.identities WHERE user_id = _user AND provider <> 'phone';
  UPDATE auth.users SET email = NULL, email_confirmed_at = NULL, email_change = '',
         email_change_token_new = '', email_change_token_current = '', email_change_confirm_status = 0
   WHERE id = _user;
  INSERT INTO public.mobile_identity_accounts (user_id, source)
  VALUES (_user, 'legacy_migration')
  ON CONFLICT (user_id) DO NOTHING;
  DELETE FROM public.mobile_signup_intents WHERE user_id = _user;
  PERFORM public.claim_trusted_mobile_invites(_user);
  DELETE FROM auth.sessions WHERE user_id = _user AND id IS DISTINCT FROM _keep_session;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.retire_legacy_login(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retire_legacy_login(uuid, uuid) TO service_role;

-- Supabase Auth "Before User Created" hook (Postgres function). Enable it in the Auth settings of an
-- environment ONLY with the owner's decision: then Auth creates phone accounts only; an email sign-up
-- or a first-time Google / Lovable sign-in is refused before any account exists.
CREATE FUNCTION public.hook_before_user_created(event jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE provider text := coalesce(event #>> '{user,app_metadata,provider}', '');
BEGIN
  IF provider = 'phone' AND coalesce(event #>> '{user,phone}', '') <> '' THEN
    RETURN '{}'::jsonb;
  END IF;
  RETURN jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'SalonOS accounts are created with a verified mobile only'));
END $$;
REVOKE EXECUTE ON FUNCTION public.hook_before_user_created(jsonb) FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    GRANT EXECUTE ON FUNCTION public.hook_before_user_created(jsonb) TO supabase_auth_admin;
  END IF;
END $$;

-- Admin sign-ins and refusals are recorded by the server in admin_audit_log (service role).
