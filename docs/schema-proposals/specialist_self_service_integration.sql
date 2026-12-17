-- Integration of Hark proposal; applied only through Lovable migration tool. Existing 0006 remains unchanged.
-- 1. Specialist members -------------------------------------------------------------------------
ALTER TABLE public.salon_members DROP CONSTRAINT salon_members_role_check;
ALTER TABLE public.salon_members
  ADD CONSTRAINT salon_members_role_check CHECK (role IN ('manager', 'specialist'));
ALTER TABLE public.salon_members
  ADD COLUMN specialist_id uuid REFERENCES public.specialists(id) ON DELETE CASCADE,
  ADD COLUMN can_edit_services boolean NOT NULL DEFAULT false,   -- pick services, duration, cleanup, price, station
  ADD COLUMN can_define_services boolean NOT NULL DEFAULT false, -- add new lines, services and stations
  ADD COLUMN can_edit_schedule boolean NOT NULL DEFAULT false,   -- weekly and per-date working hours
  ADD COLUMN can_edit_time_off boolean NOT NULL DEFAULT false;   -- leave and absences
ALTER TABLE public.salon_members
  ADD CONSTRAINT salon_members_specialist_link CHECK ((role = 'specialist') = (specialist_id IS NOT NULL));
CREATE UNIQUE INDEX salon_members_one_login_per_specialist ON public.salon_members (specialist_id)
  WHERE specialist_id IS NOT NULL;

-- The linked specialist must belong to the same salon.
CREATE FUNCTION public.check_member_specialist() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.specialist_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.specialists s WHERE s.id = NEW.specialist_id AND s.salon_id = NEW.salon_id
  ) THEN
    RAISE EXCEPTION 'specialist belongs to another salon';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_member_specialist() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER salon_members_same_salon BEFORE INSERT OR UPDATE OF specialist_id, salon_id ON public.salon_members
  FOR EACH ROW EXECUTE FUNCTION public.check_member_specialist();

-- True when the signed-in user is the specialist's own login and holds that permission.
-- _what: 'services' | 'define' | 'schedule' | 'time_off'
CREATE FUNCTION public.specialist_can(_salon uuid, _specialist uuid, _what text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon
      and m.role = 'specialist'
      and m.specialist_id = _specialist
      and m.email = lower(auth.jwt() ->> 'email')
      and case _what
            when 'services' then m.can_edit_services
            when 'define' then m.can_define_services
            when 'schedule' then m.can_edit_schedule
            when 'time_off' then m.can_edit_time_off
            else false
          end
  )
$$;

-- Manager of the salon, or the specialist's own login with that permission.
CREATE FUNCTION public.can_manage_specialist(_salon uuid, _specialist uuid, _what text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_salon_manager(_salon) or public.specialist_can(_salon, _specialist, _what)
$$;

-- Manager, or any specialist login of the salon that may define services.
CREATE FUNCTION public.can_define_in_salon(_salon uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_salon_manager(_salon) or exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon and m.role = 'specialist' and m.can_define_services
      and m.email = lower(auth.jwt() ->> 'email')
  )
$$;

-- Manager or specialist login of the salon (read access to the salon's set-up, inactive rows included).
CREATE FUNCTION public.is_salon_staff(_salon uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon and m.email = lower(auth.jwt() ->> 'email')
  )
$$;

CREATE FUNCTION public.is_own_specialist(_salon uuid, _specialist uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM public.salon_members m WHERE m.salon_id = _salon
 AND m.specialist_id = _specialist AND m.role = 'specialist'
 AND m.email = lower(auth.jwt() ->> 'email'))
$$;
REVOKE EXECUTE ON FUNCTION public.is_own_specialist(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_specialist(uuid, uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.specialist_can(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_manage_specialist(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_define_in_salon(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_salon_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.specialist_can(uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_specialist(uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_define_in_salon(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_salon_staff(uuid) TO authenticated, service_role;

-- Managers manage specialist logins of their own salon; manager rows stay untouchable from the app.
GRANT INSERT, DELETE ON public.salon_members TO authenticated;
GRANT UPDATE (can_edit_services, can_define_services, can_edit_schedule, can_edit_time_off)
  ON public.salon_members TO authenticated;
CREATE POLICY "Managers can read their salon members" ON public.salon_members FOR SELECT TO authenticated
  USING (public.is_salon_manager(salon_id));
-- A specialist reads only their own login row (salon, linked specialist, permissions): the home panel
-- (listMySalons) and the workspace (salonAccess) need it. 0002's "Members can read their own memberships"
-- already allows this; it is restated here so 0006 does not depend on that older policy. No other
-- specialist's row, no other salon's members, nothing for anon.
CREATE POLICY "Specialists can read their own login" ON public.salon_members FOR SELECT TO authenticated
  USING (role = 'specialist' AND email = lower((select auth.jwt()) ->> 'email'));
CREATE POLICY "Managers can add specialist logins" ON public.salon_members FOR INSERT TO authenticated
  WITH CHECK (public.is_salon_manager(salon_id) AND role = 'specialist');
CREATE POLICY "Managers can change specialist permissions" ON public.salon_members FOR UPDATE TO authenticated
  USING (public.is_salon_manager(salon_id) AND role = 'specialist')
  WITH CHECK (public.is_salon_manager(salon_id) AND role = 'specialist');
CREATE POLICY "Managers can remove specialist logins" ON public.salon_members FOR DELETE TO authenticated
  USING (public.is_salon_manager(salon_id) AND role = 'specialist');

-- 2. Stations (chairs, beds, rooms) ----------------------------------------------------------------
CREATE TABLE public.stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  line_id uuid REFERENCES public.lines(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  sort integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stations_salon_idx ON public.stations (salon_id);
ALTER TABLE public.specialist_services
  ADD COLUMN station_id uuid REFERENCES public.stations(id) ON DELETE SET NULL;

GRANT SELECT ON public.stations TO anon, authenticated;
GRANT INSERT ON public.stations TO authenticated;
GRANT UPDATE (name, line_id, sort, is_active) ON public.stations TO authenticated;
GRANT ALL ON public.stations TO service_role;
ALTER TABLE public.stations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read active stations" ON public.stations FOR SELECT TO anon, authenticated USING (is_active AND salon_id IN (SELECT id FROM public.salons WHERE is_active));
CREATE POLICY "Staff can read all their stations" ON public.stations FOR SELECT TO authenticated
  USING (public.is_salon_staff(salon_id));
CREATE POLICY "Definers can add stations" ON public.stations FOR INSERT TO authenticated
  WITH CHECK (public.can_define_in_salon(salon_id));
CREATE POLICY "Definers can update stations" ON public.stations FOR UPDATE TO authenticated
  USING (public.can_define_in_salon(salon_id)) WITH CHECK (public.can_define_in_salon(salon_id));

-- A station belongs to its row's salon; a station tied to a line serves only services of that line.
-- SECURITY DEFINER so the check sees every row whatever the caller may read.
CREATE FUNCTION public.check_station_salon() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'stations' THEN
    IF NEW.line_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.lines l WHERE l.id = NEW.line_id AND l.salon_id = NEW.salon_id) THEN
      RAISE EXCEPTION 'line belongs to another salon' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.line_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.specialist_services o JOIN public.services sv ON sv.id = o.service_id
      WHERE o.station_id = NEW.id AND sv.line_id <> NEW.line_id) THEN
      RAISE EXCEPTION 'station is used by a service of another line' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.station_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.stations st JOIN public.services sv ON sv.id = NEW.service_id
      WHERE st.id = NEW.station_id AND st.salon_id = NEW.salon_id
        AND (st.line_id IS NULL OR st.line_id = sv.line_id)) THEN
      RAISE EXCEPTION 'station belongs to another salon or line' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_station_salon() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER stations_same_salon BEFORE INSERT OR UPDATE OF line_id, salon_id ON public.stations
  FOR EACH ROW EXECUTE FUNCTION public.check_station_salon();
CREATE TRIGGER specialist_services_station_same_salon BEFORE INSERT OR UPDATE OF station_id, service_id, salon_id
  ON public.specialist_services FOR EACH ROW EXECUTE FUNCTION public.check_station_salon();

-- 3. Working hours for one date ---------------------------------------------------------------------
CREATE TABLE public.work_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  specialist_id uuid NOT NULL REFERENCES public.specialists(id) ON DELETE CASCADE,
  day date NOT NULL,
  start_min integer NOT NULL CHECK (start_min BETWEEN 0 AND 1440),
  end_min integer NOT NULL CHECK (end_min BETWEEN 0 AND 1440),
  CHECK (end_min > start_min),
  EXCLUDE USING gist (specialist_id WITH =, day WITH =, int4range(start_min, end_min) WITH &&)
);
CREATE INDEX work_days_lookup_idx ON public.work_days (salon_id, day);

GRANT SELECT ON public.work_days TO anon, authenticated;
GRANT INSERT, DELETE ON public.work_days TO authenticated;
GRANT ALL ON public.work_days TO service_role;
ALTER TABLE public.work_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read active specialist work days" ON public.work_days FOR SELECT TO anon, authenticated
  USING (salon_id IN (SELECT id FROM public.salons WHERE is_active)
    AND specialist_id IN (SELECT id FROM public.specialists WHERE is_active AND salon_id = work_days.salon_id));
CREATE POLICY "Staff can read own work days" ON public.work_days FOR SELECT TO authenticated
  USING (public.is_salon_manager(salon_id) OR public.is_own_specialist(salon_id, specialist_id));
CREATE POLICY "Schedulers can add work days" ON public.work_days FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_specialist(salon_id, specialist_id, 'schedule'));
CREATE POLICY "Schedulers can remove work days" ON public.work_days FOR DELETE TO authenticated
  USING (public.can_manage_specialist(salon_id, specialist_id, 'schedule'));

-- Every specialist row of a schedule table belongs to that row's salon (a manager of salon A cannot
-- write hours for a specialist of salon B by sending salon_id = A).
CREATE FUNCTION public.check_specialist_salon() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.specialists s WHERE s.id = NEW.specialist_id AND s.salon_id = NEW.salon_id) THEN
    RAISE EXCEPTION 'specialist belongs to another salon' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_specialist_salon() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER work_hours_same_salon BEFORE INSERT OR UPDATE OF specialist_id, salon_id ON public.work_hours
  FOR EACH ROW EXECUTE FUNCTION public.check_specialist_salon();
CREATE TRIGGER work_days_same_salon BEFORE INSERT OR UPDATE OF specialist_id, salon_id ON public.work_days
  FOR EACH ROW EXECUTE FUNCTION public.check_specialist_salon();
CREATE TRIGGER time_off_same_salon BEFORE INSERT OR UPDATE OF specialist_id, salon_id ON public.time_off
  FOR EACH ROW EXECUTE FUNCTION public.check_specialist_salon();

-- 4. Write access on existing tables -----------------------------------------------------------------
-- Weekly hours: rows are replaced (delete + insert); nothing refers to them.
GRANT INSERT, DELETE ON public.work_hours TO authenticated;
CREATE POLICY "Schedulers can add work hours" ON public.work_hours FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_specialist(salon_id, specialist_id, 'schedule'));
CREATE POLICY "Schedulers can remove work hours" ON public.work_hours FOR DELETE TO authenticated
  USING (public.can_manage_specialist(salon_id, specialist_id, 'schedule'));

-- Time off: readable by staff (customers still see only busy intervals via get_busy_intervals).
GRANT SELECT, INSERT, DELETE ON public.time_off TO authenticated;
ALTER TABLE public.time_off ADD CONSTRAINT time_off_sane CHECK (
  start_min BETWEEN 0 AND 1440 AND end_min BETWEEN 0 AND 1440 AND char_length(reason) <= 120) NOT VALID;
CREATE POLICY "Staff can read own time off" ON public.time_off FOR SELECT TO authenticated
  USING (public.is_salon_manager(salon_id) OR public.is_own_specialist(salon_id, specialist_id));
CREATE POLICY "Permitted staff can add time off" ON public.time_off FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_specialist(salon_id, specialist_id, 'time_off'));
CREATE POLICY "Permitted staff can remove time off" ON public.time_off FOR DELETE TO authenticated
  USING (public.can_manage_specialist(salon_id, specialist_id, 'time_off'));

-- Offers: a permitted specialist edits only their own rows; managers keep their 0004/0005 policies.
-- Only these columns can change; salon_id, specialist_id and service_id cannot be moved by an update.
GRANT UPDATE (duration_min, cleanup_min, price, station_id, is_active) ON public.specialist_services TO authenticated;
CREATE POLICY "Specialists can read own inactive services" ON public.specialist_services FOR SELECT TO authenticated
  USING (public.is_own_specialist(salon_id, specialist_id));
CREATE POLICY "Specialists can add own services" ON public.specialist_services FOR INSERT TO authenticated
  WITH CHECK (public.specialist_can(salon_id, specialist_id, 'services'));
CREATE POLICY "Specialists can update own services" ON public.specialist_services FOR UPDATE TO authenticated
  USING (public.specialist_can(salon_id, specialist_id, 'services'))
  WITH CHECK (public.specialist_can(salon_id, specialist_id, 'services'));

-- Lines and services: staff read everything of their salon; permitted specialists may add new ones.
CREATE POLICY "Staff can read all their lines" ON public.lines FOR SELECT TO authenticated
  USING (public.is_salon_staff(salon_id));
CREATE POLICY "Staff can read all their services" ON public.services FOR SELECT TO authenticated
  USING (public.is_salon_staff(salon_id));
CREATE POLICY "Staff can read all their specialists" ON public.specialists FOR SELECT TO authenticated
  USING (public.is_salon_staff(salon_id));
CREATE POLICY "Definers can add lines" ON public.lines FOR INSERT TO authenticated
  WITH CHECK (public.can_define_in_salon(salon_id));
CREATE POLICY "Definers can add services" ON public.services FOR INSERT TO authenticated
  WITH CHECK (public.can_define_in_salon(salon_id));

-- 6. Transactional changes -------------------------------------------------------------------------------
-- Each function is one transaction: on any error nothing it did is kept. They run as the caller
-- (SECURITY INVOKER), so the policies above still apply, and they check the permission first.

-- Checked, sorted windows from [{"start": 540, "end": 780}, ...]; raises on bad or overlapping windows.
CREATE FUNCTION public.parse_windows(_windows jsonb) RETURNS TABLE (start_min integer, end_min integer)
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  w record;
  prev_end integer := -1;
BEGIN
  IF _windows IS NULL OR jsonb_typeof(_windows) <> 'array' THEN
    RAISE EXCEPTION 'windows must be an array' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(_windows) > 6 THEN
    RAISE EXCEPTION 'windows must be an array of at most 6' USING ERRCODE = '22023';
  END IF;
  FOR w IN
    SELECT (e->>'start')::integer AS s, (e->>'end')::integer AS e
    FROM jsonb_array_elements(_windows) e ORDER BY (e->>'start')::integer
  LOOP
    IF w.s IS NULL OR w.e IS NULL OR w.s < 0 OR w.e > 1440 OR w.e <= w.s OR w.s % 5 <> 0 OR w.e % 5 <> 0
       OR w.s < prev_end THEN
      RAISE EXCEPTION 'invalid or overlapping window' USING ERRCODE = '22023';
    END IF;
    prev_end := w.e;
    start_min := w.s;
    end_min := w.e;
    RETURN NEXT;
  END LOOP;
END $$;

-- Replaces all weekly windows of one weekday.
CREATE FUNCTION public.replace_weekday_hours(_salon uuid, _specialist uuid, _weekday smallint, _windows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_specialist(_salon, _specialist, 'schedule') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF _weekday IS NULL OR _weekday NOT BETWEEN 0 AND 6 THEN
    RAISE EXCEPTION 'invalid weekday' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.work_hours
  WHERE salon_id = _salon AND specialist_id = _specialist AND weekday = _weekday;
  INSERT INTO public.work_hours (salon_id, specialist_id, weekday, start_min, end_min)
  SELECT _salon, _specialist, _weekday, w.start_min, w.end_min FROM public.parse_windows(_windows) w;
END $$;

-- Sets the windows of several dates; an empty array removes them (the dates go back to the weekly hours).
CREATE FUNCTION public.set_day_hours(_salon uuid, _specialist uuid, _days date[], _windows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_specialist(_salon, _specialist, 'schedule') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF coalesce(array_length(_days, 1), 0) NOT BETWEEN 1 AND 31 OR array_position(_days, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'between 1 and 31 dates' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.work_days
  WHERE salon_id = _salon AND specialist_id = _specialist AND day = ANY (_days);
  INSERT INTO public.work_days (salon_id, specialist_id, day, start_min, end_min)
  SELECT _salon, _specialist, d, w.start_min, w.end_min
  FROM (SELECT DISTINCT unnest(_days) AS d) days CROSS JOIN public.parse_windows(_windows) w;
END $$;

-- Creates (optionally) a line, then a service, then links it to the specialist with its values.
-- Exactly one of _line / _new_line is given. Returns the new service id.
CREATE FUNCTION public.define_specialist_service(
  _salon uuid, _specialist uuid, _line uuid, _new_line text, _name text, _zone text,
  _duration integer, _cleanup integer, _price integer, _station uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  line_id uuid := _line;
  service_id uuid;
BEGIN
  IF NOT (public.can_define_in_salon(_salon)
          AND public.can_manage_specialist(_salon, _specialist, 'services')
          AND (public.is_salon_manager(_salon) OR public.specialist_can(_salon, _specialist, 'define'))) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF (_line IS NULL) = (_new_line IS NULL) THEN
    RAISE EXCEPTION 'give a line or a new line name' USING ERRCODE = '22023';
  END IF;
  IF _new_line IS NOT NULL THEN
    INSERT INTO public.lines (salon_id, name, sort)
    VALUES (_salon, btrim(_new_line),
            (SELECT coalesce(max(sort), 0) + 1 FROM public.lines WHERE salon_id = _salon))
    RETURNING id INTO line_id;
  END IF;
  INSERT INTO public.services (salon_id, line_id, name, zone, sort)
  VALUES (_salon, line_id, btrim(_name), _zone,
          (SELECT coalesce(max(sort), 0) + 1 FROM public.services WHERE salon_id = _salon))
  RETURNING id INTO service_id;
  INSERT INTO public.specialist_services (salon_id, specialist_id, service_id, duration_min, cleanup_min, price, station_id)
  VALUES (_salon, _specialist, service_id, _duration, _cleanup, _price, _station);
  RETURN service_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.parse_windows(jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.replace_weekday_hours(uuid, uuid, smallint, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_day_hours(uuid, uuid, date[], jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.define_specialist_service(uuid, uuid, uuid, text, text, text, integer, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parse_windows(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.replace_weekday_hours(uuid, uuid, smallint, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_day_hours(uuid, uuid, date[], jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.define_specialist_service(uuid, uuid, uuid, text, text, text, integer, integer, integer, uuid) TO authenticated, service_role;

-- Retain migration 0006 public visibility; add private read-own access for inactive schedules.
CREATE POLICY "Staff can read own work hours" ON public.work_hours FOR SELECT TO authenticated
 USING (public.is_salon_manager(salon_id) OR public.is_own_specialist(salon_id, specialist_id));
CREATE POLICY "Staff can read own inactive salon" ON public.salons FOR SELECT TO authenticated
 USING (public.is_salon_staff(id));
CREATE INDEX stations_line_idx ON public.stations(line_id);
CREATE INDEX specialist_services_station_idx ON public.specialist_services(station_id);
CREATE INDEX work_days_specialist_idx ON public.work_days(specialist_id);
