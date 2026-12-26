-- Front desk for receptionists, and salon invitations addressed to an account (not an email).
-- Requires 0013 (membership lifecycle). Not applied anywhere by Hark; the owner picks the target.
--
-- 1. Receptionists were members without any rights (0013): they could not read the salon's bookings.
--    The front desk (owner, manager, receptionist) now reads the salon's bookings and items and moves
--    a booking through check-in / done / no-show / cancel. Settings, catalog, prices, hours, members
--    and staff stay manager-only (is_salon_manager is unchanged).
-- 2. Accounts that sign in with a mobile number have no email, so invite_member (email only) could
--    not reach them. invite_member_user invites an existing account by its user id, with the same
--    rules as invite_member (who may invite which role, one live row per person / specialist).
--    The server resolves the mobile to the account through Supabase Auth; the caller never sees ids.
-- 3. salon_member_list shows the sign-in mobile of members that have no email.

-- 1. Front desk ----------------------------------------------------------------------------------
CREATE FUNCTION public.is_salon_front_desk(_salon uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon and m.role in ('owner', 'manager', 'receptionist') and m.status = 'active'
      and public.member_is_me(m.user_id, m.email)
  )
$$;
REVOKE EXECUTE ON FUNCTION public.is_salon_front_desk(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_salon_front_desk(uuid) TO authenticated, service_role;

CREATE POLICY "Front desk can read their salon bookings" ON public.bookings
  FOR SELECT TO authenticated USING (public.is_salon_front_desk(salon_id));
CREATE POLICY "Front desk can read their salon booking items" ON public.booking_items
  FOR SELECT TO authenticated USING (public.is_salon_front_desk(salon_id));

-- Same as 0003 except who may call it: the front desk instead of managers only.
CREATE OR REPLACE FUNCTION public.set_booking_status(p_booking uuid, p_status text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_salon uuid;
  v_status text;
BEGIN
  SELECT salon_id, status INTO v_salon, v_status FROM public.bookings WHERE id = p_booking FOR UPDATE;
  IF v_salon IS NULL OR NOT public.is_salon_front_desk(v_salon) THEN
    RETURN false;
  END IF;
  IF v_status IN ('completed', 'cancelled', 'no_show')
     OR p_status NOT IN ('checked_in', 'in_progress', 'completed', 'cancelled', 'no_show') THEN
    RETURN false;
  END IF;
  UPDATE public.bookings SET status = p_status WHERE id = p_booking;
  IF p_status IN ('cancelled', 'no_show') THEN
    UPDATE public.booking_items SET is_active = false WHERE booking_id = p_booking;
  END IF;
  RETURN true;
END;
$$;

-- 2. Invite an account by user id ------------------------------------------------------------------
CREATE FUNCTION public.invite_member_user(_salon uuid, _user uuid, _role text, _specialist uuid DEFAULT NULL,
                                          _permissions jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p jsonb := coalesce(_permissions, '{}'::jsonb);
  addr text;
  new_id uuid;
BEGIN
  PERFORM public.require_user();
  IF _role IS NULL OR _role NOT IN ('manager', 'receptionist', 'specialist') THEN
    RAISE EXCEPTION 'role % cannot be invited', _role USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.salons s WHERE s.id = _salon) OR NOT public.can_manage_member_role(_salon, _role) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT lower(u.email) INTO addr FROM auth.users u WHERE u.id = _user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _role = 'specialist' AND _specialist IS NULL THEN
    RAISE EXCEPTION 'pick the specialist' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM 1 FROM public.salons s WHERE s.id = _salon FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.salon_members m
              WHERE m.salon_id = _salon AND m.status IN ('invited', 'active')
                AND (m.user_id = _user OR (addr IS NOT NULL AND m.email = addr))) THEN
    RAISE EXCEPTION 'already invited or a member' USING ERRCODE = 'unique_violation';
  END IF;
  IF _role = 'specialist' AND EXISTS (SELECT 1 FROM public.salon_members m WHERE m.specialist_id = _specialist
                                       AND m.status IN ('invited', 'active')) THEN
    RAISE EXCEPTION 'this specialist already has a login' USING ERRCODE = 'unique_violation';
  END IF;
  INSERT INTO public.salon_members (salon_id, user_id, role, specialist_id, status, invited_by,
    can_edit_services, can_define_services, can_edit_schedule, can_edit_time_off)
  VALUES (_salon, _user, _role, CASE WHEN _role = 'specialist' THEN _specialist END, 'invited', auth.uid(),
    _role = 'specialist' AND coalesce((p ->> 'services')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'define')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'schedule')::boolean, false),
    _role = 'specialist' AND coalesce((p ->> 'time_off')::boolean, false))
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.invite_member_user(uuid, uuid, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_member_user(uuid, uuid, text, uuid, jsonb) TO authenticated;

-- 3. Member list: the sign-in mobile (Supabase keeps 989xxxxxxxxx) when there is no email ------------
CREATE OR REPLACE FUNCTION public.salon_member_list(_salon uuid)
RETURNS TABLE (id uuid, role text, status text, email text, full_name text, specialist_id uuid,
               specialist_name text, permissions jsonb, is_me boolean, invited_at timestamptz,
               responded_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_salon_manager(_salon) OR public.is_platform_admin()) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT m.id, m.role, m.status,
         coalesce(m.email, lower(u.email),
                  CASE WHEN u.phone ~ '^\+?989[0-9]{9}$' THEN '0' || right(u.phone, 10) END)::text,
         coalesce(pr.full_name, '')::text,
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
