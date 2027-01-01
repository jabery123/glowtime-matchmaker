-- 0021: booking engine hardening (BK-01, BK-02, BK-03). Additive; existing bookings are never re-checked.
-- BK-02: salon opening hours must cover the whole busy span (service + cleanup), as the engine requires.
-- BK-01: a station (chair/bed/room) holds at most `capacity` overlapping active booking items.
-- BK-03: one signed-in customer cannot hold two overlapping active bookings, whatever the path.
-- create_booking / create_customer_booking stay service_role only (BK-04).

-- BK-02 -------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_booking_item_in_salon_hours() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.salon_open_between(NEW.salon_id, NEW.day, NEW.start_min, NEW.busy_end_min) THEN
    RAISE EXCEPTION 'outside salon opening hours' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_booking_item_in_salon_hours() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

-- BK-01 -------------------------------------------------------------------------------------------
ALTER TABLE public.stations
  ADD COLUMN capacity integer NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 50);
ALTER TABLE public.booking_items
  ADD COLUMN station_id uuid REFERENCES public.stations(id) ON DELETE SET NULL;
CREATE INDEX booking_items_station_day_idx ON public.booking_items (station_id, day) WHERE is_active;
--> statement-breakpoint

-- The station comes from the offer itself (never from the request payload). Concurrent inserts for the
-- same station and day are serialised by a transaction lock, then active overlapping items are counted,
-- so capacity > 1 works and cancelled items (is_active = false) free their seat.
CREATE FUNCTION public.check_booking_item_station_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_capacity integer;
  v_used integer;
BEGIN
  SELECT ss.station_id INTO NEW.station_id
    FROM public.specialist_services ss
   WHERE ss.specialist_id = NEW.specialist_id AND ss.service_id = NEW.service_id
   LIMIT 1;
  IF NEW.station_id IS NULL OR NOT NEW.is_active THEN
    RETURN NEW;
  END IF;
  SELECT st.capacity INTO v_capacity FROM public.stations st
   WHERE st.id = NEW.station_id AND st.is_active;
  IF v_capacity IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('station:' || NEW.station_id || ':' || NEW.day, 0));
  SELECT count(*) INTO v_used FROM public.booking_items bi
   WHERE bi.station_id = NEW.station_id AND bi.day = NEW.day AND bi.is_active
     AND int4range(bi.start_min, bi.busy_end_min) && int4range(NEW.start_min, NEW.busy_end_min);
  IF v_used >= v_capacity THEN
    RAISE EXCEPTION 'station capacity reached' USING ERRCODE = 'exclusion_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_booking_item_station_capacity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER booking_items_station_capacity BEFORE INSERT ON public.booking_items
  FOR EACH ROW EXECUTE FUNCTION public.check_booking_item_station_capacity();
--> statement-breakpoint

-- BK-03 -------------------------------------------------------------------------------------------
-- Same body as 0011 plus a per-customer-per-day lock and an overlap check on the customer's own time
-- ([start_min, end_min): cleanup belongs to the specialist, not the customer). Guests (phone only) are
-- not identified and are not checked here.
CREATE OR REPLACE FUNCTION public.create_customer_booking(p_salon uuid, p_day date, p_user uuid, p_items jsonb)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  p public.profiles;
  must_verify boolean;
  v_code text;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE user_id = p_user;
  SELECT coalesce((value #>> '{}')::boolean, false) INTO must_verify
    FROM public.platform_settings WHERE key = 'booking_requires_verified_phone';
  IF p.user_id IS NULL OR char_length(btrim(p.full_name)) < 2 OR p.phone IS NULL
     OR (coalesce(must_verify, false) AND p.phone_verified_at IS NULL) THEN
    RAISE EXCEPTION 'profile incomplete' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('customer:' || p_user || ':' || p_day, 0));
  IF EXISTS (
    SELECT 1
      FROM public.booking_items bi
      JOIN public.bookings b ON b.id = bi.booking_id
      CROSS JOIN jsonb_array_elements(p_items) it
     WHERE b.customer_user_id = p_user AND bi.day = p_day AND bi.is_active
       AND int4range(bi.start_min, bi.end_min)
           && int4range((it->>'start_min')::int, (it->>'end_min')::int)
  ) THEN
    RAISE EXCEPTION 'customer booking overlap' USING ERRCODE = 'exclusion_violation';
  END IF;
  v_code := public.create_booking(p_salon, p_day, p.full_name, p.phone, p_items);
  UPDATE public.bookings SET customer_user_id = p_user WHERE code = v_code;
  RETURN v_code;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_customer_booking(uuid, date, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_booking(uuid, date, uuid, jsonb) TO service_role;
