-- 0010: the salon's own operating hours and holidays. Runs after 0009; changes no earlier migration.
-- NOT applied to any database by the author.
--
-- Reused as they are: work_hours (specialist weekly hours), work_days (specialist hours on a date),
-- time_off (specialist leave: full day, part of a day, a range of dates, via the 0006 screens).
-- New:
--   salons.operating_hours_enabled  off for every existing salon, so nothing changes until a manager
--                                   turns the salon's hours on (existing bookings stay valid either way)
--   salon_hours                     weekly opening windows, several per weekday; a weekday without rows
--                                   is closed (when the hours are on)
--   salon_closures                  salon-wide holidays and closures over a date range, whole day or part
-- Enforced: the engine (server) intersects every specialist's hours with the salon's open time; the
-- database refuses new booking items outside it, and refuses specialist hours outside the salon's hours.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.routines
                 WHERE routine_schema = 'public' AND routine_name = 'my_bookings') THEN
    RAISE EXCEPTION '0010 needs migrations up to 0009 applied first';
  END IF;
END $$;

ALTER TABLE public.salons ADD COLUMN operating_hours_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE public.salon_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min integer NOT NULL CHECK (start_min BETWEEN 0 AND 1440),
  end_min integer NOT NULL CHECK (end_min BETWEEN 0 AND 1440),
  CHECK (end_min > start_min),
  EXCLUDE USING gist (salon_id WITH =, weekday WITH =, int4range(start_min, end_min) WITH &&)
);
CREATE INDEX salon_hours_salon_idx ON public.salon_hours (salon_id, weekday);

CREATE TABLE public.salon_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  start_day date NOT NULL,
  end_day date NOT NULL,
  start_min integer NOT NULL DEFAULT 0 CHECK (start_min BETWEEN 0 AND 1440),
  end_min integer NOT NULL DEFAULT 1440 CHECK (end_min BETWEEN 0 AND 1440),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 120),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_day >= start_day AND end_day - start_day <= 366),
  CHECK (end_min > start_min)
);
CREATE INDEX salon_closures_lookup_idx ON public.salon_closures (salon_id, start_day, end_day);

-- Opening hours are public for open salons (like a shop's sign); staff read their own salon's always.
-- Closures (with their internal reason) are staff only; the public engine reads them through
-- get_salon_closed_intervals, which returns times without reasons.
GRANT SELECT ON public.salon_hours TO anon, authenticated;
GRANT SELECT ON public.salon_closures TO authenticated;
GRANT ALL ON public.salon_hours, public.salon_closures TO service_role;
ALTER TABLE public.salon_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salon_closures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read open salons' hours" ON public.salon_hours FOR SELECT TO anon, authenticated
  USING (public.salon_is_public(salon_id));
CREATE POLICY "Staff read their salon hours" ON public.salon_hours FOR SELECT TO authenticated
  USING (public.is_salon_staff(salon_id));
CREATE POLICY "Staff read their salon closures" ON public.salon_closures FOR SELECT TO authenticated
  USING (public.is_salon_staff(salon_id));
-- No INSERT / UPDATE / DELETE grants: every change goes through the manager-only functions below.

-- Closed intervals of a salon per date between two dates (whole-day closures are 0-1440).
CREATE FUNCTION public.get_salon_closed_intervals(p_salon uuid, p_from date, p_to date)
RETURNS TABLE (day date, start_min integer, end_min integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select d::date, c.start_min, c.end_min
  from public.salon_closures c
  cross join lateral generate_series(greatest(c.start_day, p_from), least(c.end_day, p_to), interval '1 day') d
  where c.salon_id = p_salon and c.start_day <= p_to and c.end_day >= p_from
    and p_to - p_from <= 62
    and (public.salon_is_public(p_salon) or public.is_salon_staff(p_salon))
$$;
REVOKE EXECUTE ON FUNCTION public.get_salon_closed_intervals(uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_salon_closed_intervals(uuid, date, date) TO anon, authenticated, service_role;

-- Whether [start, end) on a date lies in the salon's open time: outside every closure (always), and
-- inside one opening window of that weekday (only while the salon's hours are on).
CREATE FUNCTION public.salon_open_between(_salon uuid, _day date, _start integer, _end integer)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select not exists (select 1 from public.salon_closures c
                     where c.salon_id = _salon and _day between c.start_day and c.end_day
                       and c.start_min < _end and _start < c.end_min)
     and (not coalesce((select s.operating_hours_enabled from public.salons s where s.id = _salon), false)
          or exists (select 1 from public.salon_hours h
                     where h.salon_id = _salon and h.weekday = extract(dow from _day)::smallint
                       and h.start_min <= _start and _end <= h.end_min))
$$;
GRANT EXECUTE ON FUNCTION public.salon_open_between(uuid, date, integer, integer) TO authenticated, service_role;

-- Defence in depth behind the server's engine check: a new booking item must fall in open time.
-- Existing bookings are never re-checked (INSERT only).
CREATE FUNCTION public.check_booking_item_in_salon_hours() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.salon_open_between(NEW.salon_id, NEW.day, NEW.start_min, NEW.end_min) THEN
    RAISE EXCEPTION 'outside salon opening hours' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_booking_item_in_salon_hours() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER booking_items_in_salon_hours BEFORE INSERT ON public.booking_items
  FOR EACH ROW EXECUTE FUNCTION public.check_booking_item_in_salon_hours();

-- Manager: turn the salon's hours on or off.
CREATE FUNCTION public.set_salon_hours_enabled(_salon uuid, _enabled boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_salon_manager(_salon) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.salons SET operating_hours_enabled = _enabled, updated_at = now() WHERE id = _salon;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_salon_hours_enabled(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_salon_hours_enabled(uuid, boolean) TO authenticated;

-- Manager: replace one weekday's opening windows ([] = closed that weekday).
CREATE FUNCTION public.replace_salon_weekday_hours(_salon uuid, _weekday smallint, _windows jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_salon_manager(_salon) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF _weekday NOT BETWEEN 0 AND 6 THEN
    RAISE EXCEPTION 'invalid weekday' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.salon_hours WHERE salon_id = _salon AND weekday = _weekday;
  INSERT INTO public.salon_hours (salon_id, weekday, start_min, end_min)
  SELECT _salon, _weekday, w.start_min, w.end_min FROM public.parse_windows(_windows) w;
END $$;
REVOKE EXECUTE ON FUNCTION public.replace_salon_weekday_hours(uuid, smallint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_salon_weekday_hours(uuid, smallint, jsonb) TO authenticated;

-- Manager: add a holiday / closure over a date range (whole day by default).
CREATE FUNCTION public.add_salon_closure(_salon uuid, _from date, _to date, _start integer, _end integer, _reason text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  new_id uuid;
BEGIN
  IF NOT public.is_salon_manager(_salon) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > 366
     OR _start IS NULL OR _end IS NULL OR _start < 0 OR _end > 1440 OR _end <= _start
     OR _start % 5 <> 0 OR _end % 5 <> 0 THEN
    RAISE EXCEPTION 'invalid closure' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.salon_closures (salon_id, start_day, end_day, start_min, end_min, reason, created_by)
  VALUES (_salon, _from, _to, _start, _end, left(btrim(coalesce(_reason, '')), 120), auth.uid())
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.add_salon_closure(uuid, date, date, integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_salon_closure(uuid, date, date, integer, integer, text) TO authenticated;

CREATE FUNCTION public.remove_salon_closure(_salon uuid, _closure uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_salon_manager(_salon) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.salon_closures WHERE id = _closure AND salon_id = _salon;
  RETURN FOUND;
END $$;
REVOKE EXECUTE ON FUNCTION public.remove_salon_closure(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_salon_closure(uuid, uuid) TO authenticated;

-- Specialist hours must stay inside the salon's hours (only while the salon's hours are on).
-- Same bodies as 0006, plus that check. Dated hours may not fall on a closure either.
CREATE OR REPLACE FUNCTION public.replace_weekday_hours(_salon uuid, _specialist uuid, _weekday smallint, _windows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_specialist(_salon, _specialist, 'schedule') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF _weekday NOT BETWEEN 0 AND 6 THEN
    RAISE EXCEPTION 'invalid weekday' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.salons s WHERE s.id = _salon AND s.operating_hours_enabled)
     AND EXISTS (SELECT 1 FROM public.parse_windows(_windows) w
                 WHERE NOT EXISTS (SELECT 1 FROM public.salon_hours h
                                   WHERE h.salon_id = _salon AND h.weekday = _weekday
                                     AND h.start_min <= w.start_min AND w.end_min <= h.end_min)) THEN
    RAISE EXCEPTION 'outside salon opening hours' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.work_hours
  WHERE salon_id = _salon AND specialist_id = _specialist AND weekday = _weekday;
  INSERT INTO public.work_hours (salon_id, specialist_id, weekday, start_min, end_min)
  SELECT _salon, _specialist, _weekday, w.start_min, w.end_min FROM public.parse_windows(_windows) w;
END $$;

CREATE OR REPLACE FUNCTION public.set_day_hours(_salon uuid, _specialist uuid, _days date[], _windows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_specialist(_salon, _specialist, 'schedule') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF coalesce(array_length(_days, 1), 0) NOT BETWEEN 1 AND 31 THEN
    RAISE EXCEPTION 'between 1 and 31 dates' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(_days) d CROSS JOIN public.parse_windows(_windows) w
             WHERE NOT public.salon_open_between(_salon, d, w.start_min, w.end_min)) THEN
    RAISE EXCEPTION 'outside salon opening hours' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.work_days
  WHERE salon_id = _salon AND specialist_id = _specialist AND day = ANY (_days);
  INSERT INTO public.work_days (salon_id, specialist_id, day, start_min, end_min)
  SELECT _salon, _specialist, d, w.start_min, w.end_min
  FROM (SELECT DISTINCT unnest(_days) AS d) days CROSS JOIN public.parse_windows(_windows) w;
END $$;
