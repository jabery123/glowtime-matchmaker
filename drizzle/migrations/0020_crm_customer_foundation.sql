-- 0020: CRM customer foundation (Phase 3). Runs after 0019 (SEC-002); changes no earlier migration and no existing
-- row. NOT applied anywhere by Hark; the owner picks the target database.
--
-- 1. salon_customers: one row per customer PER SALON, keyed by the customer's mobile as bookings store
--    it (normalised: Persian/Arabic digits, spaces, +98 / 0098 / 98 prefixes). It is filled from the
--    existing bookings once, then kept current by a trigger on bookings. It holds only the identity
--    (salon, mobile key, latest name, linked account if the customer booked from an account); no
--    customer account is created and no booking data is copied.
-- 2. Visit history is read from the real bookings / booking_items (salon_customer_visits), never stored
--    again. Amount = bookings.total (the sum of item prices at booking time; there is no payments table).
-- 3. salon_customer_notes: private professional notes about one customer in one salon. Only the salon's
--    front desk (active owner / manager / receptionist, 0018 is_salon_front_desk) reads or writes them;
--    the customer, specialists, other salons, anon and platform admins get nothing (central access needs
--    a separate owner decision, ADM-03). An author edits or deletes their own note; a manager any note.
-- Extension points (NOT built here): consultation forms, preferences, loyalty, waitlist and reviews can
-- reference salon_customers (id, salon_id) the same way the notes do.

-- Mobile key -------------------------------------------------------------------------------------
CREATE FUNCTION public.crm_phone_key(_phone text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public AS $$
  select case
    when d ~ '^0098[0-9]{10}$' then '0' || substr(d, 5)
    when d ~ '^98[0-9]{10}$' then '0' || substr(d, 3)
    when d ~ '^9[0-9]{9}$' then '0' || d
    else d end
  from (
    select regexp_replace(
             translate(coalesce(_phone, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'),
             '[^0-9]', '', 'g') as d
  ) x
$$;
GRANT EXECUTE ON FUNCTION public.crm_phone_key(text) TO authenticated, service_role;

-- History lookups by salon + mobile key (index only; no row changes).
CREATE INDEX bookings_salon_phone_key_idx ON public.bookings (salon_id, public.crm_phone_key(customer_phone));

-- 1. Customers per salon ---------------------------------------------------------------------------
CREATE TABLE public.salon_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  phone_key text NOT NULL CHECK (phone_key <> ''),
  display_name text NOT NULL DEFAULT '',
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, phone_key),
  UNIQUE (id, salon_id)
);
CREATE INDEX salon_customers_user_idx ON public.salon_customers (user_id) WHERE user_id IS NOT NULL;
ALTER TABLE public.salon_customers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salon_customers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.salon_customers TO authenticated;
GRANT ALL ON public.salon_customers TO service_role;
CREATE POLICY "Front desk reads its salon customers" ON public.salon_customers
  FOR SELECT TO authenticated USING (public.is_salon_front_desk(salon_id));

-- Existing bookings, once: one customer per salon and mobile key, latest name, latest linked account.
INSERT INTO public.salon_customers (salon_id, phone_key, display_name, user_id, created_at)
SELECT k.salon_id, k.phone_key,
       (SELECT b.customer_name FROM public.bookings b
         WHERE b.salon_id = k.salon_id AND public.crm_phone_key(b.customer_phone) = k.phone_key
         ORDER BY b.created_at DESC, b.day DESC, b.id LIMIT 1),
       (SELECT b.customer_user_id FROM public.bookings b
         WHERE b.salon_id = k.salon_id AND public.crm_phone_key(b.customer_phone) = k.phone_key
           AND b.customer_user_id IS NOT NULL
         ORDER BY b.created_at DESC, b.day DESC, b.id LIMIT 1),
       k.first_at
  FROM (SELECT salon_id, public.crm_phone_key(customer_phone) AS phone_key, min(created_at) AS first_at
          FROM public.bookings
         WHERE public.crm_phone_key(customer_phone) <> ''
         GROUP BY 1, 2) k
ON CONFLICT (salon_id, phone_key) DO NOTHING;

-- New bookings (any path: create_booking, create_customer_booking, walk-in) keep it current. Reads the
-- booking only; never writes to bookings.
CREATE FUNCTION public.crm_sync_customer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text := public.crm_phone_key(NEW.customer_phone);
BEGIN
  IF k = '' THEN RETURN NULL; END IF;
  INSERT INTO public.salon_customers AS c (salon_id, phone_key, display_name, user_id)
  VALUES (NEW.salon_id, k, NEW.customer_name, NEW.customer_user_id)
  ON CONFLICT (salon_id, phone_key) DO UPDATE SET
    display_name = CASE WHEN TG_OP = 'INSERT' AND EXCLUDED.display_name <> '' THEN EXCLUDED.display_name
                        ELSE c.display_name END,
    user_id = coalesce(EXCLUDED.user_id, c.user_id),
    updated_at = now();
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.crm_sync_customer() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER bookings_crm_customer AFTER INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.crm_sync_customer();
CREATE TRIGGER bookings_crm_customer_account AFTER UPDATE OF customer_user_id ON public.bookings
  FOR EACH ROW WHEN (NEW.customer_user_id IS NOT NULL) EXECUTE FUNCTION public.crm_sync_customer();

-- 2. Reading: definer functions that answer only the salon's front desk (explicit check below), so an
--    archived service or specialist still shows in the history; anyone else gets no rows. ------------
-- The salon's customers with counts taken from the real bookings; optional search by name or mobile.
CREATE FUNCTION public.salon_customer_list(_salon uuid, _search text DEFAULT NULL, _limit integer DEFAULT 50)
RETURNS TABLE (id uuid, display_name text, phone text, has_account boolean, visits integer,
               completed integer, last_day date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select c.id, c.display_name, c.phone_key, c.user_id is not null,
         count(b.id)::int,
         count(b.id) filter (where b.status = 'completed')::int,
         max(b.day)
    from public.salon_customers c
    left join public.bookings b
      on b.salon_id = c.salon_id and public.crm_phone_key(b.customer_phone) = c.phone_key
   where c.salon_id = _salon and public.is_salon_front_desk(_salon)
     and (coalesce(btrim(_search), '') = ''
          or c.display_name ilike '%' || btrim(_search) || '%'
          or c.phone_key like '%' || public.crm_phone_key(_search) || '%' and public.crm_phone_key(_search) <> '')
   group by c.id
   order by max(b.day) desc nulls last, c.display_name
   limit least(greatest(coalesce(_limit, 50), 1), 200)
$$;

-- One customer's visits in their salon, from bookings / booking_items: day, services, specialists,
-- status and booked total.
CREATE FUNCTION public.salon_customer_visits(_customer uuid)
RETURNS TABLE (booking_id uuid, code text, day date, status text, total integer, start_min integer,
               items jsonb, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select b.id, b.code, b.day, b.status, b.total,
         (select min(i.start_min) from public.booking_items i where i.booking_id = b.id),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'service', coalesce(s.name, ''), 'specialist', coalesce(p.name, ''), 'start_min', i.start_min,
                     'end_min', i.end_min, 'price', i.price) order by i.start_min)
                     from public.booking_items i
                     left join public.services s on s.id = i.service_id
                     left join public.specialists p on p.id = i.specialist_id
                    where i.booking_id = b.id), '[]'::jsonb),
         b.created_at
    from public.salon_customers c
    join public.bookings b
      on b.salon_id = c.salon_id and public.crm_phone_key(b.customer_phone) = c.phone_key
   where c.id = _customer and public.is_salon_front_desk(c.salon_id)
   order by b.day desc, b.created_at desc
$$;
REVOKE EXECUTE ON FUNCTION public.salon_customer_list(uuid, text, integer),
  public.salon_customer_visits(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salon_customer_list(uuid, text, integer),
  public.salon_customer_visits(uuid) TO authenticated, service_role;

-- 3. Private notes -------------------------------------------------------------------------------
CREATE TABLE public.salon_customer_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  author_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, salon_id) REFERENCES public.salon_customers(id, salon_id) ON DELETE CASCADE
);
CREATE INDEX salon_customer_notes_customer_idx ON public.salon_customer_notes (customer_id, created_at DESC);
ALTER TABLE public.salon_customer_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salon_customer_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.salon_customer_notes TO authenticated;
GRANT INSERT (salon_id, customer_id, body), UPDATE (body) ON public.salon_customer_notes TO authenticated;
GRANT ALL ON public.salon_customer_notes TO service_role;

-- The author is always the caller; salon, customer and author never change after insert.
CREATE FUNCTION public.crm_note_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.body := btrim(NEW.body);
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.author_user_id := auth.uid();
    NEW.created_at := now();
  ELSE
    NEW.salon_id := OLD.salon_id;
    NEW.customer_id := OLD.customer_id;
    NEW.author_user_id := OLD.author_user_id;
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER salon_customer_notes_guard BEFORE INSERT OR UPDATE ON public.salon_customer_notes
  FOR EACH ROW EXECUTE FUNCTION public.crm_note_guard();

CREATE POLICY "Front desk reads its salon notes" ON public.salon_customer_notes
  FOR SELECT TO authenticated USING (public.is_salon_front_desk(salon_id));
CREATE POLICY "Front desk writes notes for its salon customers" ON public.salon_customer_notes
  FOR INSERT TO authenticated WITH CHECK (public.is_salon_front_desk(salon_id) AND auth.uid() IS NOT NULL);
CREATE POLICY "Authors or managers edit notes" ON public.salon_customer_notes
  FOR UPDATE TO authenticated
  USING (public.is_salon_front_desk(salon_id)
         AND (author_user_id = auth.uid() OR public.is_salon_manager(salon_id)))
  WITH CHECK (public.is_salon_front_desk(salon_id));
CREATE POLICY "Authors or managers delete notes" ON public.salon_customer_notes
  FOR DELETE TO authenticated
  USING (public.is_salon_front_desk(salon_id)
         AND (author_user_id = auth.uid() OR public.is_salon_manager(salon_id)));
