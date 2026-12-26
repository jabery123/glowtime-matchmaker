-- 0008: corrections to 0007 after review of PR #3. Runs after 0007; changes no earlier migration.
-- NOT applied to any database by the author.
--   1. Test environment: only the salon name is needed; every other field is optional to register,
--      complete and submit. The per-field flags stay, so production can make fields required again.
--      Owner fields (source = 'owner') follow the same flags; a mobile being present and a mobile being
--      verified are separate checks (switch salon_owner_requires_verified_phone).
--   2. One review state per field, whatever its source (salon column, owner profile or extra value):
--      salon_field_reviews. A field that needs an admin's review counts only when accepted; a rejected
--      one blocks approval. Changing a reviewed value sends it back to "not reviewed".
--   3. admin_update_salon records reviews for any field (not only extra values) and audits them.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'salon_registration_fields') THEN
    RAISE EXCEPTION '0008 needs migration 0007_registration_and_salon_approval applied first';
  END IF;
END $$;

-- 1. Test-friendly flags (production: set required_to_submit / required_to_activate back to true).
UPDATE public.salon_registration_fields SET required_to_submit = false WHERE key <> 'name';
UPDATE public.salon_registration_fields SET required_to_submit = true WHERE key = 'name';

INSERT INTO public.platform_settings (key, value) VALUES ('salon_owner_requires_verified_phone', 'false')
ON CONFLICT (key) DO NOTHING;

-- 2. Reviews of any field. No row = not reviewed yet.
CREATE TABLE public.salon_field_reviews (
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  field_key text NOT NULL REFERENCES public.salon_registration_fields(key),
  state text NOT NULL CHECK (state IN ('accepted', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (salon_id, field_key)
);
GRANT SELECT ON public.salon_field_reviews TO authenticated;
GRANT ALL ON public.salon_field_reviews TO service_role;
ALTER TABLE public.salon_field_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read their field reviews" ON public.salon_field_reviews FOR SELECT TO authenticated
  USING (public.is_salon_manager(salon_id));
CREATE POLICY "Admins read all field reviews" ON public.salon_field_reviews FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- Carry over reviews made under 0007, then stop using salon_registration_values.review_state.
INSERT INTO public.salon_field_reviews (salon_id, field_key, state)
SELECT salon_id, field_key, review_state FROM public.salon_registration_values
WHERE review_state IN ('accepted', 'rejected')
ON CONFLICT DO NOTHING;
COMMENT ON COLUMN public.salon_registration_values.review_state IS
  'Not used since 0008; see salon_field_reviews.';

CREATE FUNCTION public.reset_field_reviews(_salon uuid, _keys text[]) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  delete from public.salon_field_reviews where salon_id = _salon and field_key = any(_keys)
$$;
REVOKE EXECUTE ON FUNCTION public.reset_field_reviews(uuid, text[]) FROM PUBLIC, anon, authenticated;

-- Same as 0007, plus: a changed column loses its review.
CREATE OR REPLACE FUNCTION public.apply_salon_fields(_salon uuid, _fields jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text;
  v text;
  before jsonb;
  after jsonb;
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
  SELECT jsonb_build_object('name', name, 'city', city, 'address', address, 'phone', phone,
                            'email', email, 'description', description, 'tagline', tagline)
    INTO after FROM public.salons WHERE id = _salon;
  PERFORM public.reset_field_reviews(_salon, ARRAY(
    SELECT b.key FROM jsonb_each(before) b WHERE b.value IS DISTINCT FROM after -> b.key));
  UPDATE public.salons SET updated_at = now() WHERE id = _salon;
  RETURN before;
END $$;

-- Same as 0007, plus: a changed value or file list loses its review.
CREATE OR REPLACE FUNCTION public.apply_registration_values(_salon uuid, _values jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text;
  item jsonb;
  files text[];
  new_value text;
  old public.salon_registration_values;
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
    new_value := left(coalesce(item ->> 'value', ''), 2000);
    SELECT * INTO old FROM public.salon_registration_values WHERE salon_id = _salon AND field_key = k;
    IF old.salon_id IS NULL OR old.value IS DISTINCT FROM new_value OR old.file_paths IS DISTINCT FROM files THEN
      PERFORM public.reset_field_reviews(_salon, ARRAY[k]);
    END IF;
    INSERT INTO public.salon_registration_values (salon_id, field_key, value, file_paths, updated_by, updated_at)
    VALUES (_salon, k, new_value, files, auth.uid(), now())
    ON CONFLICT (salon_id, field_key) DO UPDATE
      SET value = excluded.value, file_paths = excluded.file_paths,
          updated_by = excluded.updated_by, updated_at = now();
  END LOOP;
END $$;

-- The owner changing their name or mobile sends those owner fields back to "not reviewed".
CREATE FUNCTION public.profiles_reset_owner_reviews() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.salon_field_reviews r
   USING public.salon_registration_fields f, public.salon_members m
   WHERE r.field_key = f.key AND f.source = 'owner'
     AND m.salon_id = r.salon_id AND m.user_id = NEW.user_id AND m.role = 'owner' AND m.status = 'active'
     AND ((f.key = 'owner_name' AND NEW.full_name IS DISTINCT FROM OLD.full_name)
       OR (f.key = 'owner_mobile' AND NEW.phone IS DISTINCT FROM OLD.phone));
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.profiles_reset_owner_reviews() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER profiles_reset_owner_reviews AFTER UPDATE OF full_name, phone ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_reset_owner_reviews();

-- What still stands in the way, as tokens:
--   "<key>"              required for this purpose and empty
--   "<key>:unverified"   an owner mobile is there but not verified, and verification is switched on
--   "<key>:not_reviewed" (activate only) needs an admin's review and has not been accepted
--   "<key>:rejected"     (activate only) the admin rejected it
-- The same rules for every source: salon column, owner profile, extra value.
CREATE OR REPLACE FUNCTION public.salon_missing_fields(_salon uuid, _purpose text) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.salons;
  p public.profiles;
  missing text[] := '{}';
  f record;
  filled boolean;
  needed boolean;
  review text;
  verify_phone boolean;
BEGIN
  IF NOT (public.is_salon_manager(_salon) OR public.is_platform_admin()) THEN
    RETURN NULL;
  END IF;
  IF _purpose NOT IN ('submit', 'activate') THEN
    RAISE EXCEPTION 'purpose must be submit or activate' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO s FROM public.salons WHERE id = _salon;
  SELECT pr.* INTO p FROM public.profiles pr
    JOIN public.salon_members m ON m.user_id = pr.user_id
   WHERE m.salon_id = _salon AND m.role = 'owner' AND m.status = 'active'
   ORDER BY m.created_at LIMIT 1;
  SELECT coalesce((value #>> '{}')::boolean, false) INTO verify_phone
    FROM public.platform_settings WHERE key = 'salon_owner_requires_verified_phone';
  verify_phone := coalesce(verify_phone, false);

  FOR f IN SELECT * FROM public.salon_registration_fields WHERE is_active ORDER BY sort LOOP
    filled := CASE f.source
      WHEN 'salon' THEN coalesce(btrim(to_jsonb(s) ->> f.key), '') <> ''
      WHEN 'owner' THEN CASE f.key WHEN 'owner_name' THEN coalesce(btrim(p.full_name), '') <> ''
                                   WHEN 'owner_mobile' THEN p.phone IS NOT NULL
                                   ELSE false END
      ELSE EXISTS (SELECT 1 FROM public.salon_registration_values v
                   WHERE v.salon_id = _salon AND v.field_key = f.key
                     AND (btrim(v.value) <> '' OR cardinality(v.file_paths) > 0))
    END;
    needed := f.required_to_submit OR (_purpose = 'activate' AND f.required_to_activate);
    IF needed AND NOT filled THEN
      missing := missing || f.key;
      CONTINUE;
    END IF;
    IF NOT filled THEN CONTINUE; END IF;
    IF f.source = 'owner' AND f.kind = 'phone' AND verify_phone AND p.phone_verified_at IS NULL THEN
      missing := missing || (f.key || ':unverified');
    END IF;
    IF _purpose = 'activate' AND f.needs_admin_review THEN
      SELECT r.state INTO review FROM public.salon_field_reviews r WHERE r.salon_id = _salon AND r.field_key = f.key;
      IF review = 'rejected' THEN missing := missing || (f.key || ':rejected');
      ELSIF review IS DISTINCT FROM 'accepted' THEN missing := missing || (f.key || ':not_reviewed');
      END IF;
    END IF;
  END LOOP;
  RETURN missing;
END $$;

-- Same signature as 0007. Reviews may name any active field that has a value or needs review;
-- 'pending' clears an earlier decision. Fields and reviews are audited with the reason.
CREATE OR REPLACE FUNCTION public.admin_update_salon(_salon uuid, _fields jsonb, _reviews jsonb, _reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  before jsonb;
  after jsonb;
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
  IF (_fields IS NULL OR _fields = '{}'::jsonb) AND (_reviews IS NULL OR _reviews = '{}'::jsonb) THEN
    RAISE EXCEPTION 'nothing to change' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM 1 FROM public.salons WHERE id = _salon FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such salon' USING ERRCODE = 'no_data_found'; END IF;
  before := public.apply_salon_fields(_salon, _fields);
  SELECT jsonb_build_object('name', name, 'city', city, 'address', address, 'phone', phone,
                            'email', email, 'description', description, 'tagline', tagline)
    INTO after FROM public.salons WHERE id = _salon;
  FOR k, v IN SELECT key, value FROM jsonb_each_text(coalesce(_reviews, '{}'::jsonb)) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.salon_registration_fields f WHERE f.key = k AND f.is_active) THEN
      RAISE EXCEPTION 'unknown field %', k USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v = 'pending' THEN
      PERFORM public.reset_field_reviews(_salon, ARRAY[k]);
    ELSIF v IN ('accepted', 'rejected') THEN
      INSERT INTO public.salon_field_reviews (salon_id, field_key, state, reviewed_by, reviewed_at)
      VALUES (_salon, k, v, auth.uid(), now())
      ON CONFLICT (salon_id, field_key) DO UPDATE
        SET state = excluded.state, reviewed_by = excluded.reviewed_by, reviewed_at = now();
    ELSE
      RAISE EXCEPTION 'bad review state' USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END LOOP;
  INSERT INTO public.admin_audit_log (actor_user_id, action, salon_id, detail)
  VALUES (auth.uid(), 'salon.edit', _salon,
          jsonb_build_object('reason', btrim(_reason),
                             'before', (SELECT coalesce(jsonb_object_agg(b.key, b.value), '{}'::jsonb)
                                          FROM jsonb_each(before) b WHERE b.value IS DISTINCT FROM after -> b.key),
                             'after', (SELECT coalesce(jsonb_object_agg(b.key, after -> b.key), '{}'::jsonb)
                                         FROM jsonb_each(before) b WHERE b.value IS DISTINCT FROM after -> b.key),
                             'reviews', coalesce(_reviews, '{}'::jsonb)));
END $$;
