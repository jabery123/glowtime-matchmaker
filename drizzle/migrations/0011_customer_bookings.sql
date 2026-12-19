-- 0009: bookings made from a customer's own account, the customer's booking list, and cancellation by
-- the customer under the salon's rule. Runs after 0008; changes no earlier migration. NOT applied anywhere.
-- Guest bookings (create_booking, name and phone typed in the form) stay exactly as they are and are never
-- linked to an account.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'customer_user_id') THEN
    RAISE EXCEPTION '0009 needs migrations 0007 and 0008 applied first';
  END IF;
END $$;

-- The salon's rule: a customer may cancel until this many minutes before the visit starts (0 = until the
-- start). Managers change it like the other salon settings.
ALTER TABLE public.salons
  ADD COLUMN customer_cancel_min_before integer NOT NULL DEFAULT 120
    CHECK (customer_cancel_min_before BETWEEN 0 AND 10080);
GRANT UPDATE (customer_cancel_min_before) ON public.salons TO authenticated;

-- Salon local time (Iran, UTC+3:30, no daylight saving since 2022), as the app server uses it.
CREATE FUNCTION public.salon_local_now() RETURNS timestamp
LANGUAGE sql STABLE AS $$ select (now() at time zone 'UTC') + interval '210 minutes' $$;

-- Account booking: called only by the app server after it re-validated the plan with the engine, with the
-- user id taken from the verified session. Name and phone come from that user's profile here, never from
-- the browser. Same insert as create_booking, plus the link, in one transaction.
CREATE FUNCTION public.create_customer_booking(p_salon uuid, p_day date, p_user uuid, p_items jsonb)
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
  v_code := public.create_booking(p_salon, p_day, p.full_name, p.phone, p_items);
  UPDATE public.bookings SET customer_user_id = p_user WHERE code = v_code;
  RETURN v_code;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_customer_booking(uuid, date, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_booking(uuid, date, uuid, jsonb) TO service_role;

-- The signed-in customer's bookings with what they need to see: salon, services, specialists, times and
-- whether they may still cancel. Ends of visits are left out when the salon hides durations.
CREATE FUNCTION public.my_bookings()
RETURNS TABLE (
  id uuid, code text, day date, status text, total integer, created_at timestamptz,
  start_min integer, end_min integer, is_past boolean, can_cancel boolean, cancel_until_min integer,
  salon_name text, salon_slug text, salon_city text, salon_address text, salon_phone text, items jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  with mine as (
    select b.*, s.name as s_name, s.slug as s_slug, s.city as s_city, s.address as s_address,
           s.phone as s_phone, s.show_durations, s.customer_cancel_min_before,
           (select min(i.start_min) from public.booking_items i where i.booking_id = b.id) as first_min,
           (select max(i.end_min) from public.booking_items i where i.booking_id = b.id) as last_min
    from public.bookings b
    join public.salons s on s.id = b.salon_id
    where b.customer_user_id = auth.uid()
  )
  select m.id, m.code, m.day, m.status, m.total, m.created_at,
         m.first_min,
         case when m.show_durations then m.last_min end,
         (m.day + make_interval(mins => coalesce(m.first_min, 0))) <= public.salon_local_now(),
         m.status = 'confirmed'
           and (m.day + make_interval(mins => coalesce(m.first_min, 0)))
               - make_interval(mins => m.customer_cancel_min_before) > public.salon_local_now(),
         m.customer_cancel_min_before,
         m.s_name, m.s_slug, m.s_city, m.s_address, m.s_phone,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'service', sv.name, 'specialist', sp.name, 'start', i.start_min,
                    'end', case when m.show_durations then i.end_min end, 'price', i.price)
                  order by i.start_min)
           from public.booking_items i
           join public.services sv on sv.id = i.service_id
           join public.specialists sp on sp.id = i.specialist_id
           where i.booking_id = m.id), '[]'::jsonb)
  from mine m
  order by m.day desc, m.first_min desc
$$;
REVOKE EXECUTE ON FUNCTION public.my_bookings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_bookings() TO authenticated;

-- The customer cancels their own confirmed booking before the salon's cut-off. Frees the time like a
-- manager's cancellation does. Returns cancelled | too_late | not_cancellable | not_found.
CREATE FUNCTION public.cancel_my_booking(p_booking uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.bookings;
  first_min integer;
  cutoff integer;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 'not_found'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = p_booking FOR UPDATE;
  IF b.id IS NULL OR b.customer_user_id IS DISTINCT FROM auth.uid() THEN RETURN 'not_found'; END IF;
  IF b.status <> 'confirmed' THEN RETURN 'not_cancellable'; END IF;
  SELECT min(i.start_min) INTO first_min FROM public.booking_items i WHERE i.booking_id = b.id;
  SELECT s.customer_cancel_min_before INTO cutoff FROM public.salons s WHERE s.id = b.salon_id;
  IF (b.day + make_interval(mins => coalesce(first_min, 0))) - make_interval(mins => cutoff)
     <= public.salon_local_now() THEN
    RETURN 'too_late';
  END IF;
  UPDATE public.bookings SET status = 'cancelled' WHERE id = b.id;
  UPDATE public.booking_items SET is_active = false WHERE booking_id = b.id;
  RETURN 'cancelled';
END $$;
REVOKE EXECUTE ON FUNCTION public.cancel_my_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_booking(uuid) TO authenticated;
