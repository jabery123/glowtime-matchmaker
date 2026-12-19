-- 0011 Membership lifecycle: invitations, roles, permissions, removal and their history.
-- Requires 0007 (salon_members.user_id/status, roles owner/manager/receptionist/specialist,
-- invite_member, respond_to_invitation). Earlier files are untouched; nothing here is applied by us.
--
--   1. Status 'cancelled' for an invitation withdrawn before it was answered.
--   2. "One live row" uniqueness: the same email, user or specialist may be invited or active once per
--      salon, and may be invited again after a decline, cancellation or removal (history rows stay).
--   3. salon_member_events: who did what to which membership, written by a trigger on salon_members,
--      so every path (functions, service role, account deletion) is recorded. Read: the salon's owner
--      and managers, platform admins. Nobody else reads it and nobody can write or change it.
--   4. Guard trigger: a salon never loses its last active owner (or, in a salon from before owners
--      existed, its last active manager) by an update or delete. Cascades from deleting the account or
--      the salon itself are allowed and recorded.
--   5. Every change goes through SECURITY DEFINER functions that check the caller; direct INSERT /
--      UPDATE / DELETE on salon_members by signed-in users (0006 / 0007 grants) is withdrawn.
--      Rules: owner (or platform admin) manages every role; a manager manages specialists and
--      receptionists only; roles owner / manager / receptionist are changed by the owner only;
--      a member may leave a salon themselves (not the last owner).
--   6. Access ends with the row: every access check (is_salon_manager, is_salon_staff, specialist_can)
--      already reads salon_members per request and requires status 'active'.

-- 1. Status -------------------------------------------------------------------------------------
ALTER TABLE public.salon_members DROP CONSTRAINT salon_members_status_check;
ALTER TABLE public.salon_members
  ADD CONSTRAINT salon_members_status_check
  CHECK (status IN ('invited', 'active', 'declined', 'removed', 'cancelled'));

-- 2. One live row per email / user / specialist --------------------------------------------------
ALTER TABLE public.salon_members DROP CONSTRAINT salon_members_salon_id_email_key;
CREATE UNIQUE INDEX salon_members_live_email ON public.salon_members (salon_id, email)
  WHERE email IS NOT NULL AND status IN ('invited', 'active');
DROP INDEX public.salon_members_one_per_user;
CREATE UNIQUE INDEX salon_members_one_per_user ON public.salon_members (salon_id, user_id)
  WHERE user_id IS NOT NULL AND status IN ('invited', 'active');
DROP INDEX public.salon_members_one_login_per_specialist;
CREATE UNIQUE INDEX salon_members_one_login_per_specialist ON public.salon_members (specialist_id)
  WHERE specialist_id IS NOT NULL AND status IN ('invited', 'active');
CREATE INDEX salon_members_salon_idx ON public.salon_members (salon_id, status);

-- 3. History -------------------------------------------------------------------------------------
CREATE TABLE public.salon_member_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,          -- no foreign key: the history outlives the membership row
  actor_user_id uuid,               -- null = system / service role (e.g. account deletion)
  target_user_id uuid,
  target_email text,
  action text NOT NULL CHECK (action IN (
    'added', 'invited', 'reinvited', 'invitation_cancelled', 'accepted', 'declined',
    'role_changed', 'permissions_changed', 'removed', 'left', 'status_changed', 'deleted')),
  old_role text,
  new_role text,
  old_status text,
  new_status text,
  old_permissions jsonb,
  new_permissions jsonb,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX salon_member_events_salon_idx ON public.salon_member_events (salon_id, created_at DESC);
GRANT SELECT ON public.salon_member_events TO authenticated;
GRANT ALL ON public.salon_member_events TO service_role;
ALTER TABLE public.salon_member_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read their salon member history" ON public.salon_member_events
  FOR SELECT TO authenticated USING (public.is_salon_manager(salon_id));
CREATE POLICY "Admins read all member history" ON public.salon_member_events
  FOR SELECT TO authenticated USING (public.is_platform_admin());

CREATE FUNCTION public.member_permissions_json(m public.salon_members) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  select case when m.role = 'specialist' then jsonb_build_object(
    'services', m.can_edit_services, 'define', m.can_define_services,
    'schedule', m.can_edit_schedule, 'time_off', m.can_edit_time_off) end
$$;

CREATE FUNCTION public.log_member_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  act text;
  note text := '';
  r public.salon_members := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.salons s WHERE s.id = r.salon_id) THEN
    RETURN NULL; -- the salon itself is being deleted; its history goes with it
  END IF;
  IF TG_OP = 'INSERT' THEN
    act := CASE WHEN NEW.status = 'invited' THEN 'invited' ELSE 'added' END;
  ELSIF TG_OP = 'DELETE' THEN
    act := 'deleted';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    act := CASE
      WHEN OLD.status = 'invited' AND NEW.status = 'active' THEN 'accepted'
      WHEN OLD.status = 'invited' AND NEW.status = 'declined' THEN 'declined'
      WHEN OLD.status = 'invited' AND NEW.status = 'cancelled' THEN 'invitation_cancelled'
      WHEN NEW.status = 'removed' AND OLD.user_id IS NOT NULL AND OLD.user_id = auth.uid() THEN 'left'
      WHEN NEW.status = 'removed' THEN 'removed'
      WHEN NEW.status = 'invited' THEN 'reinvited'
      ELSE 'status_changed' END;
  ELSIF OLD.role IS DISTINCT FROM NEW.role THEN
    act := 'role_changed';
  ELSIF public.member_permissions_json(OLD) IS DISTINCT FROM public.member_permissions_json(NEW) THEN
    act := 'permissions_changed';
  ELSE
    RETURN NULL; -- linking a user id or other bookkeeping: not a membership change
  END IF;
  -- Only remove_member sets a note, and only for the removal it performs.
  IF act IN ('removed', 'left') THEN
    note := left(coalesce(current_setting('salonos.member_note', true), ''), 300);
  END IF;
  INSERT INTO public.salon_member_events (salon_id, member_id, actor_user_id, target_user_id, target_email,
    action, old_role, new_role, old_status, new_status, old_permissions, new_permissions, note)
  VALUES (r.salon_id, r.id, auth.uid(), r.user_id, r.email, act,
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.role END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.role END,
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.status END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.status END,
    CASE WHEN TG_OP <> 'INSERT' THEN public.member_permissions_json(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN public.member_permissions_json(NEW) END,
    note);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.log_member_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER salon_members_history AFTER INSERT OR UPDATE OR DELETE ON public.salon_members
  FOR EACH ROW EXECUTE FUNCTION public.log_member_change();

-- 4. The last owner (or last manager of an owner-less salon) stays ----------------------------------
CREATE FUNCTION public.guard_salon_management() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  still_manages boolean;
  others_owner int;
  others_manager int;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.salon_id <> OLD.salon_id THEN
    RAISE EXCEPTION 'a membership cannot move to another salon' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'active' OR OLD.role NOT IN ('owner', 'manager') THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  -- Deleting the account or the salon itself removes its rows; the salon may end up without an
  -- owner, which a platform admin then fixes. This is recorded in salon_member_events.
  IF TG_OP = 'DELETE' AND (
       NOT EXISTS (SELECT 1 FROM public.salons s WHERE s.id = OLD.salon_id)
       OR (OLD.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id))) THEN
    RETURN OLD;
  END IF;
  -- One change at a time per salon, so two owners cannot remove each other concurrently.
  PERFORM 1 FROM public.salons s WHERE s.id = OLD.salon_id FOR UPDATE;
  SELECT count(*) FILTER (WHERE m.role = 'owner'), count(*) FILTER (WHERE m.role = 'manager')
    INTO others_owner, others_manager
    FROM public.salon_members m
   WHERE m.salon_id = OLD.salon_id AND m.status = 'active' AND m.id <> OLD.id;
  IF OLD.role = 'owner' THEN
    still_manages := TG_OP = 'UPDATE' AND NEW.status = 'active' AND NEW.role = 'owner';
    IF NOT still_manages AND others_owner = 0 THEN
      RAISE EXCEPTION 'the last owner cannot be removed or demoted' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    still_manages := TG_OP = 'UPDATE' AND NEW.status = 'active' AND NEW.role IN ('owner', 'manager');
    IF NOT still_manages AND others_owner = 0 AND others_manager = 0 THEN
      RAISE EXCEPTION 'the last manager cannot be removed or demoted' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_salon_management() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER salon_members_keep_management BEFORE UPDATE OR DELETE ON public.salon_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_salon_management();

-- 5. Who may do what ------------------------------------------------------------------------------
-- The caller's role in a salon ('owner' > 'manager' > 'receptionist' > 'specialist'), null when none.
CREATE FUNCTION public.my_salon_role(_salon uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select m.role from public.salon_members m
   where m.salon_id = _salon and m.status = 'active' and public.member_is_me(m.user_id, m.email)
   order by case m.role when 'owner' then 0 when 'manager' then 1 when 'receptionist' then 2 else 3 end
   limit 1
$$;
REVOKE EXECUTE ON FUNCTION public.my_salon_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_salon_role(uuid) TO authenticated, service_role;

-- True when the caller may invite, cancel, remove or set permissions for a member with this role.
-- Never null (a null would slip through `IF NOT ...` checks).
CREATE FUNCTION public.can_manage_member_role(_salon uuid, _role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select coalesce(public.is_platform_admin()
      or public.my_salon_role(_salon) = 'owner'
      or (public.my_salon_role(_salon) = 'manager' and _role in ('specialist', 'receptionist')), false)
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_member_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_member_role(uuid, text) TO authenticated, service_role;

-- Direct writes end here; the functions below are the only way in for signed-in users.
DROP POLICY "Managers can add specialist logins" ON public.salon_members;
DROP POLICY "Managers can change specialist permissions" ON public.salon_members;
DROP POLICY "Managers can remove specialist logins" ON public.salon_members;
REVOKE INSERT, UPDATE, DELETE ON public.salon_members FROM authenticated;

-- 6. Functions --------------------------------------------------------------------------------------
-- Invite a manager (owner), a receptionist or a specialist (owner or manager). Refuses a person or
-- specialist who already has a live invitation or membership here. _permissions (specialist only):
-- {"services","define","schedule","time_off"} booleans, missing = false.
DROP FUNCTION public.invite_member(uuid, text, text, uuid);
CREATE FUNCTION public.invite_member(_salon uuid, _email text, _role text, _specialist uuid DEFAULT NULL,
                                     _permissions jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  addr text := lower(btrim(coalesce(_email, '')));
  p jsonb := coalesce(_permissions, '{}'::jsonb);
  new_id uuid;
BEGIN
  PERFORM public.require_user();
  IF addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'bad email' USING ERRCODE = 'invalid_parameter_value';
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
  PERFORM 1 FROM public.salons s WHERE s.id = _salon FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.salon_members m LEFT JOIN auth.users u ON u.id = m.user_id
              WHERE m.salon_id = _salon AND m.status IN ('invited', 'active')
                AND (m.email = addr OR lower(u.email) = addr)) THEN
    RAISE EXCEPTION 'already invited or a member' USING ERRCODE = 'unique_violation';
  END IF;
  IF _role = 'specialist' AND EXISTS (SELECT 1 FROM public.salon_members m WHERE m.specialist_id = _specialist
                                       AND m.status IN ('invited', 'active')) THEN
    RAISE EXCEPTION 'this specialist already has a login' USING ERRCODE = 'unique_violation';
  END IF;
  -- check_member_specialist (0006) refuses a specialist of another salon.
  INSERT INTO public.salon_members (salon_id, email, role, specialist_id, status, invited_by,
    can_edit_services, can_define_services, can_edit_schedule, can_edit_time_off)
  VALUES (_salon, addr, _role, CASE WHEN _role = 'specialist' THEN _specialist END, 'invited', auth.uid(),
    _role = 'specialist' AND coalesce((p ->> 'services')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'define')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'schedule')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'time_off')::boolean, false))
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.invite_member(uuid, text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_member(uuid, text, text, uuid, jsonb) TO authenticated;

-- Same as 0007, except an earlier declined / removed membership no longer blocks accepting.
CREATE OR REPLACE FUNCTION public.respond_to_invitation(_member uuid, _accept boolean) RETURNS text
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
                         WHERE m.salon_id = r.salon_id AND m.user_id = me AND m.id <> r.id
                           AND m.status IN ('invited', 'active')) THEN
    RAISE EXCEPTION 'already a member of this salon' USING ERRCODE = 'unique_violation';
  END IF;
  UPDATE public.salon_members
     SET status = CASE WHEN _accept THEN 'active' ELSE 'declined' END,
         user_id = CASE WHEN _accept THEN me ELSE user_id END,
         responded_at = now()
   WHERE id = _member;
  RETURN CASE WHEN _accept THEN 'active' ELSE 'declined' END;
END $$;

-- Withdraw an invitation that has not been answered.
CREATE FUNCTION public.cancel_invitation(_member uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.salon_members;
BEGIN
  PERFORM public.require_user();
  SELECT * INTO r FROM public.salon_members WHERE id = _member FOR UPDATE;
  IF r.id IS NULL OR NOT public.can_manage_member_role(r.salon_id, r.role) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF r.status <> 'invited' THEN
    RAISE EXCEPTION 'not a pending invitation' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE public.salon_members SET status = 'cancelled', responded_at = now() WHERE id = _member;
  RETURN 'cancelled';
END $$;
REVOKE EXECUTE ON FUNCTION public.cancel_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_invitation(uuid) TO authenticated;

-- Owner (or platform admin) changes an active member between owner, manager and receptionist.
-- A specialist login is tied to its specialist profile and keeps its role. Ownership moves by making
-- another member owner first; the last owner can then not be demoted (guard trigger).
CREATE FUNCTION public.set_member_role(_member uuid, _role text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.salon_members;
BEGIN
  PERFORM public.require_user();
  IF _role IS NULL OR _role NOT IN ('owner', 'manager', 'receptionist') THEN
    RAISE EXCEPTION 'role % cannot be set here', _role USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO r FROM public.salon_members WHERE id = _member FOR UPDATE;
  IF r.id IS NULL OR NOT coalesce(public.is_platform_admin() OR public.my_salon_role(r.salon_id) = 'owner', false) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF r.status <> 'active' THEN
    RAISE EXCEPTION 'only an active member changes role' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF r.role = 'specialist' THEN
    RAISE EXCEPTION 'a specialist login keeps its role' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF r.role = _role THEN
    RETURN _role;
  END IF;
  UPDATE public.salon_members SET role = _role WHERE id = _member;
  RETURN _role;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_member_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid, text) TO authenticated;

-- Owner or manager sets a specialist login's four permission switches.
CREATE FUNCTION public.set_member_permissions(_member uuid, _permissions jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.salon_members;
  p jsonb := coalesce(_permissions, '{}'::jsonb);
BEGIN
  PERFORM public.require_user();
  SELECT * INTO r FROM public.salon_members WHERE id = _member FOR UPDATE;
  IF r.id IS NULL OR NOT public.can_manage_member_role(r.salon_id, r.role) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF r.role <> 'specialist' OR r.status NOT IN ('invited', 'active') THEN
    RAISE EXCEPTION 'permissions are for specialist logins' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE public.salon_members
     SET can_edit_services = coalesce((p ->> 'services')::boolean, can_edit_services),
         can_define_services = coalesce((p ->> 'define')::boolean, can_define_services),
         can_edit_schedule = coalesce((p ->> 'schedule')::boolean, can_edit_schedule),
         can_edit_time_off = coalesce((p ->> 'time_off')::boolean, can_edit_time_off)
   WHERE id = _member;
  RETURN 'saved';
END $$;
REVOKE EXECUTE ON FUNCTION public.set_member_permissions(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_permissions(uuid, jsonb) TO authenticated;

-- End an active membership: by someone who may manage that role, or by the member (leaving).
-- Access ends at once: every access check requires status 'active'.
CREATE FUNCTION public.remove_member(_member uuid, _note text DEFAULT '') RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.salon_members;
BEGIN
  PERFORM public.require_user();
  SELECT * INTO r FROM public.salon_members WHERE id = _member FOR UPDATE;
  IF r.id IS NULL OR NOT (public.can_manage_member_role(r.salon_id, r.role)
                          OR (r.status = 'active' AND coalesce(public.member_is_me(r.user_id, r.email), false))) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF r.status <> 'active' THEN
    RAISE EXCEPTION 'not an active member' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM set_config('salonos.member_note', left(coalesce(_note, ''), 300), true);
  UPDATE public.salon_members SET status = 'removed', responded_at = now() WHERE id = _member;
  PERFORM set_config('salonos.member_note', '', true);
  RETURN 'removed';
END $$;
REVOKE EXECUTE ON FUNCTION public.remove_member(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_member(uuid, text) TO authenticated;

-- The salon's members for its owner / managers (and platform admins), with names and specialist.
CREATE FUNCTION public.salon_member_list(_salon uuid)
RETURNS TABLE (id uuid, role text, status text, email text, full_name text, specialist_id uuid,
               specialist_name text, permissions jsonb, is_me boolean, invited_at timestamptz,
               responded_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_salon_manager(_salon) OR public.is_platform_admin()) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT m.id, m.role, m.status, coalesce(m.email, lower(u.email))::text, coalesce(pr.full_name, '')::text,
         m.specialist_id, sp.name::text, public.member_permissions_json(m),
         coalesce(public.member_is_me(m.user_id, m.email), false), m.created_at, m.responded_at
    FROM public.salon_members m
    LEFT JOIN auth.users u ON u.id = m.user_id
    LEFT JOIN public.profiles pr ON pr.user_id = m.user_id
    LEFT JOIN public.specialists sp ON sp.id = m.specialist_id
   WHERE m.salon_id = _salon
   ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'invited' THEN 1 ELSE 2 END,
            CASE m.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 WHEN 'receptionist' THEN 2 ELSE 3 END,
            m.created_at;
END $$;
REVOKE EXECUTE ON FUNCTION public.salon_member_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salon_member_list(uuid) TO authenticated;

-- The salon's membership history, newest first, with who did it (name or email).
CREATE FUNCTION public.salon_member_history(_salon uuid, _limit int DEFAULT 50)
RETURNS TABLE (id uuid, action text, created_at timestamptz, actor text, target text,
               old_role text, new_role text, old_permissions jsonb, new_permissions jsonb, note text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_salon_manager(_salon) OR public.is_platform_admin()) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT e.id, e.action, e.created_at,
         coalesce(nullif(pa.full_name, ''), lower(ua.email), '')::text,
         coalesce(nullif(pt.full_name, ''), e.target_email, lower(ut.email), '')::text,
         e.old_role, e.new_role, e.old_permissions, e.new_permissions, e.note
    FROM public.salon_member_events e
    LEFT JOIN auth.users ua ON ua.id = e.actor_user_id
    LEFT JOIN public.profiles pa ON pa.user_id = e.actor_user_id
    LEFT JOIN auth.users ut ON ut.id = e.target_user_id
    LEFT JOIN public.profiles pt ON pt.user_id = e.target_user_id
   WHERE e.salon_id = _salon
   ORDER BY e.created_at DESC, e.id
   LIMIT greatest(1, least(coalesce(_limit, 50), 200));
END $$;
REVOKE EXECUTE ON FUNCTION public.salon_member_history(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salon_member_history(uuid, int) TO authenticated;
