-- 0012: the central admin manages the registration fields (salon_registration_fields).
-- Runs after 0011; changes no earlier migration. NOT applied to any database by the author.
--   1. Writes only through four admin functions (SECURITY DEFINER, is_platform_admin() only); signed-in
--      users keep read-only access, no write grant is added. Every change needs a reason (3..500
--      characters, checked here, not only in the app) and is audited in admin_audit_log.
--   2. Rules every row must keep: key, kind and source never change; 'name' stays active and required
--      to submit; owner and file fields are private, salon columns are public; label 2..80 characters.
--   3. At most 60 active fields, also when a field is switched back on. The count runs under a
--      transaction-level advisory lock, so two admins creating / activating at the same time cannot
--      both pass the limit (READ COMMITTED: the second sees the first's committed row).
--   4. Extra values (source 'value') are checked by kind in apply_registration_values. Phone values are
--      normalised first (Persian and Arabic digits to Latin, whitespace and '-' removed, +98 -> 0) and
--      stored normalised; email values lose surrounding whitespace. The salon phone column
--      (apply_salon_fields) is normalised and checked with the same pattern ^\+?[0-9]{5,20}$.
--      The app repeats the same rules (src/lib/registration-fields.ts);
--      src/test/fixtures/phone-cases.json is checked against both.
--   5. Changing the field rules never changes a salon: no row of salons or salon_status_history is
--      written. The rules count again only at the next submit (owner) or approve (admin).
--   6. salon_public_details: the non-private, non-file extra values of a public salon (is_private now
--      decides something). A field that needs an admin's review is shown only once its value has an
--      'accepted' row in salon_field_reviews for that salon (not reviewed, cleared or rejected: hidden).
--      No screen uses it yet.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'salon_field_reviews') THEN
    RAISE EXCEPTION '0012 needs migrations 0007 and 0008 applied first';
  END IF;
END $$;

-- 1. Shared helpers -------------------------------------------------------------------------------
-- The whitespace JavaScript's \s matches, so the app and the database trim and strip the same way.
CREATE FUNCTION public.trim_ws(_v text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  select regexp_replace(coalesce(_v, ''),
    '^[\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$',
    '', 'g')
$$;

-- Same as normalizePhone in src/lib/format.ts.
CREATE FUNCTION public.normalize_phone(_v text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  select regexp_replace(
           regexp_replace(
             translate(coalesce(_v, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'),
             '[\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff-]', '', 'g'),
           '^\+98', '0')
$$;

-- Why a (normalised) value does not fit its field kind, or NULL when it does. Empty is always fine
-- (whether a field is required is salon_missing_fields' business).
CREATE FUNCTION public.registration_value_problem(_kind text, _value text, _files text[]) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v text := coalesce(_value, '');
  n integer := coalesce(cardinality(_files), 0);
  max_files integer := CASE _kind WHEN 'images' THEN 10 ELSE 1 END;
BEGIN
  IF _kind IN ('file', 'image', 'images') THEN
    IF v <> '' THEN RETURN 'value_not_allowed'; END IF;
    IF n > max_files THEN RETURN 'too_many_files'; END IF;
    RETURN NULL;
  END IF;
  IF n > 0 THEN RETURN 'files_not_allowed'; END IF;
  IF v = '' THEN RETURN NULL; END IF;
  RETURN CASE _kind
    WHEN 'text' THEN CASE WHEN char_length(v) > 200 THEN 'too_long' END
    WHEN 'long_text' THEN CASE WHEN char_length(v) > 2000 THEN 'too_long' END
    WHEN 'hours' THEN CASE WHEN char_length(v) > 300 THEN 'too_long' END
    WHEN 'phone' THEN CASE WHEN v !~ '^\+?[0-9]{5,20}$' THEN 'bad_phone' END
    WHEN 'email' THEN CASE WHEN char_length(v) > 120
                             OR v !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$'
                           THEN 'bad_email' END
    ELSE 'unknown_kind'
  END;
END $$;

-- The value as it is checked and stored.
CREATE FUNCTION public.clean_registration_value(_kind text, _value text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  select case _kind when 'phone' then public.normalize_phone(_value)
                    when 'email' then public.trim_ws(_value)
                    else coalesce(_value, '') end
$$;

-- A reason for an admin change: 3..500 characters after trimming.
CREATE FUNCTION public.require_admin_reason(_reason text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  r text := public.trim_ws(_reason);
BEGIN
  IF char_length(r) < 3 OR char_length(r) > 500 THEN
    RAISE EXCEPTION 'a reason of 3 to 500 characters is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN r;
END $$;

-- 2. Table rules ----------------------------------------------------------------------------------
ALTER TABLE public.salon_registration_fields
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT registration_fields_label_length CHECK (char_length(label) BETWEEN 2 AND 80),
  ADD CONSTRAINT registration_fields_files_private
    CHECK (kind NOT IN ('file', 'image', 'images') OR is_private),
  ADD CONSTRAINT registration_fields_owner_keys
    CHECK (source <> 'owner' OR (key IN ('owner_name', 'owner_mobile') AND is_private)),
  ADD CONSTRAINT registration_fields_salon_keys
    CHECK (source <> 'salon'
           OR (NOT is_private AND key IN ('name', 'city', 'address', 'phone', 'email', 'description', 'tagline'))),
  ADD CONSTRAINT registration_fields_name_required
    CHECK (key <> 'name' OR (is_active AND required_to_submit));

-- Settings that can never be changed for a field (mirrored by lockedSettings in the app).
CREATE FUNCTION public.registration_field_locks(_key text, _kind text, _source text) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  select (case when _key = 'name' then array['is_active', 'required_to_submit'] else '{}'::text[] end)
      || (case when _source in ('owner', 'salon') or _kind in ('file', 'image', 'images')
               then array['is_private'] else '{}'::text[] end)
$$;

CREATE FUNCTION public.registration_fields_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.key IS DISTINCT FROM OLD.key OR NEW.kind IS DISTINCT FROM OLD.kind
                           OR NEW.source IS DISTINCT FROM OLD.source) THEN
    RAISE EXCEPTION 'key, kind and source of a registration field cannot change'
      USING ERRCODE = 'check_violation', HINT = 'locked';
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END $$;
CREATE TRIGGER registration_fields_guard BEFORE INSERT OR UPDATE ON public.salon_registration_fields
  FOR EACH ROW EXECUTE FUNCTION public.registration_fields_guard();

-- At most 60 active fields. The advisory lock serialises every create / activation (any role,
-- including service_role writes); the count after it sees all committed rows.
CREATE FUNCTION public.registration_fields_active_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  active integer;
BEGIN
  IF NOT NEW.is_active OR (TG_OP = 'UPDATE' AND OLD.is_active) THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.salon_registration_fields:active_limit'));
  SELECT count(*) INTO active FROM public.salon_registration_fields WHERE is_active AND key <> NEW.key;
  IF active >= 60 THEN
    RAISE EXCEPTION 'at most 60 active registration fields' USING ERRCODE = 'check_violation', HINT = 'limit';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER registration_fields_active_limit BEFORE INSERT OR UPDATE OF is_active
  ON public.salon_registration_fields
  FOR EACH ROW EXECUTE FUNCTION public.registration_fields_active_limit();

-- 3. Admin functions --------------------------------------------------------------------------------
-- Every field (active or not) with how many salons filled it, how many lack it per salon status (same
-- "filled" rule as salon_missing_fields) and which settings are locked.
CREATE FUNCTION public.admin_registration_fields()
RETURNS TABLE (key text, label text, kind text, source text, stage text, required_to_submit boolean,
               required_to_activate boolean, needs_admin_review boolean, is_private boolean, sort integer,
               is_active boolean, updated_at timestamptz, value_count integer, missing_by_status jsonb,
               locked text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  WITH owners AS (
    SELECT DISTINCT ON (m.salon_id) m.salon_id, p.full_name, p.phone
      FROM public.salon_members m JOIN public.profiles p ON p.user_id = m.user_id
     WHERE m.role = 'owner' AND m.status = 'active'
     ORDER BY m.salon_id, m.created_at
  ), filled AS (
    SELECT f.key AS field_key, s.status,
           CASE f.source
             WHEN 'salon' THEN coalesce(btrim(to_jsonb(s) ->> f.key), '') <> ''
             WHEN 'owner' THEN CASE f.key WHEN 'owner_name' THEN coalesce(btrim(o.full_name), '') <> ''
                                          WHEN 'owner_mobile' THEN o.phone IS NOT NULL
                                          ELSE false END
             ELSE EXISTS (SELECT 1 FROM public.salon_registration_values v
                           WHERE v.salon_id = s.id AND v.field_key = f.key
                             AND (btrim(v.value) <> '' OR cardinality(v.file_paths) > 0))
           END AS ok
      FROM public.salon_registration_fields f
      CROSS JOIN public.salons s
      LEFT JOIN owners o ON o.salon_id = s.id
  ), missing AS (
    SELECT x.field_key, jsonb_object_agg(x.status, x.n) AS by_status
      FROM (SELECT field_key, status, count(*)::int AS n FROM filled WHERE NOT ok GROUP BY 1, 2) x
     GROUP BY x.field_key
  )
  SELECT f.key, f.label, f.kind, f.source, f.stage, f.required_to_submit, f.required_to_activate,
         f.needs_admin_review, f.is_private, f.sort, f.is_active, f.updated_at,
         (SELECT count(*)::int FROM public.salon_registration_values v
           WHERE v.field_key = f.key AND (btrim(v.value) <> '' OR cardinality(v.file_paths) > 0)),
         coalesce(mi.by_status, '{}'::jsonb),
         public.registration_field_locks(f.key, f.kind, f.source)
    FROM public.salon_registration_fields f
    LEFT JOIN missing mi ON mi.field_key = f.key
   ORDER BY f.sort, f.key;
END $$;

-- New fields are always extra values (source 'value'): salon and owner fields are tied to fixed
-- columns in apply_salon_fields and salon_missing_fields.
CREATE FUNCTION public.admin_create_registration_field(
  _key text, _label text, _kind text, _stage text, _required_to_submit boolean,
  _required_to_activate boolean, _needs_admin_review boolean, _is_private boolean, _reason text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  why text;
  lbl text := public.trim_ws(_label);
  row_after jsonb;
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  why := public.require_admin_reason(_reason);
  IF _key IS NULL OR _key !~ '^[a-z][a-z0-9_]{1,40}$' THEN
    RAISE EXCEPTION 'bad key' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(lbl) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'label must be 2 to 80 characters' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _kind IS NULL OR _kind NOT IN ('text', 'long_text', 'phone', 'email', 'file', 'image', 'images', 'hours') THEN
    RAISE EXCEPTION 'bad kind' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _stage IS NULL OR _stage NOT IN ('signup', 'profile', 'documents') THEN
    RAISE EXCEPTION 'bad stage' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _required_to_submit IS NULL OR _required_to_activate IS NULL OR _needs_admin_review IS NULL
     OR _is_private IS NULL THEN
    RAISE EXCEPTION 'flags are required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF _kind IN ('file', 'image', 'images') AND NOT _is_private THEN
    RAISE EXCEPTION 'files are always private' USING ERRCODE = 'check_violation', HINT = 'locked';
  END IF;
  INSERT INTO public.salon_registration_fields
    (key, label, kind, source, stage, required_to_submit, required_to_activate, needs_admin_review,
     is_private, sort, is_active)
  VALUES (_key, lbl, _kind, 'value', _stage, _required_to_submit, _required_to_activate,
          _needs_admin_review, _is_private,
          (SELECT coalesce(max(sort), 0) + 10 FROM public.salon_registration_fields), true)
  RETURNING to_jsonb(salon_registration_fields.*) - 'updated_at' - 'updated_by' INTO row_after;
  INSERT INTO public.admin_audit_log (actor_user_id, action, salon_id, detail)
  VALUES (auth.uid(), 'field.create', NULL,
          jsonb_build_object('key', _key, 'reason', why, 'after', row_after));
  RETURN _key;
END $$;

-- _changes: any of label, stage, required_to_submit, required_to_activate, needs_admin_review,
-- is_private, is_active. Only real changes are applied and audited (before / after per column).
CREATE FUNCTION public.admin_update_registration_field(_key text, _changes jsonb, _reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  why text;
  f public.salon_registration_fields;
  n public.salon_registration_fields;
  c text;
  t text;
  locks text[];
  before jsonb := '{}';
  after jsonb := '{}';
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  why := public.require_admin_reason(_reason);
  IF _changes IS NULL OR jsonb_typeof(_changes) <> 'object' OR _changes = '{}'::jsonb THEN
    RAISE EXCEPTION 'nothing to change' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  FOR c, t IN SELECT k, jsonb_typeof(v) FROM jsonb_each(_changes) AS e(k, v) LOOP
    IF c IN ('label', 'stage') THEN
      IF t <> 'string' THEN RAISE EXCEPTION '% must be text', c USING ERRCODE = 'invalid_parameter_value'; END IF;
    ELSIF c IN ('required_to_submit', 'required_to_activate', 'needs_admin_review', 'is_private', 'is_active') THEN
      IF t <> 'boolean' THEN RAISE EXCEPTION '% must be true or false', c USING ERRCODE = 'invalid_parameter_value'; END IF;
    ELSE
      RAISE EXCEPTION 'unknown setting %', c USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END LOOP;
  SELECT * INTO f FROM public.salon_registration_fields WHERE key = _key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such field' USING ERRCODE = 'no_data_found'; END IF;
  n := f;
  IF _changes ? 'label' THEN n.label := public.trim_ws(_changes ->> 'label'); END IF;
  IF _changes ? 'stage' THEN n.stage := _changes ->> 'stage'; END IF;
  IF _changes ? 'required_to_submit' THEN n.required_to_submit := (_changes ->> 'required_to_submit')::boolean; END IF;
  IF _changes ? 'required_to_activate' THEN n.required_to_activate := (_changes ->> 'required_to_activate')::boolean; END IF;
  IF _changes ? 'needs_admin_review' THEN n.needs_admin_review := (_changes ->> 'needs_admin_review')::boolean; END IF;
  IF _changes ? 'is_private' THEN n.is_private := (_changes ->> 'is_private')::boolean; END IF;
  IF _changes ? 'is_active' THEN n.is_active := (_changes ->> 'is_active')::boolean; END IF;
  IF char_length(n.label) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'label must be 2 to 80 characters' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF n.stage NOT IN ('signup', 'profile', 'documents') THEN
    RAISE EXCEPTION 'bad stage' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT coalesce(jsonb_object_agg(b.key, b.value), '{}'::jsonb),
         coalesce(jsonb_object_agg(b.key, to_jsonb(n) -> b.key), '{}'::jsonb)
    INTO before, after
    FROM jsonb_each(to_jsonb(f)) b
   WHERE b.key IN ('label', 'stage', 'required_to_submit', 'required_to_activate', 'needs_admin_review',
                   'is_private', 'is_active')
     AND b.value IS DISTINCT FROM to_jsonb(n) -> b.key;
  IF before = '{}'::jsonb THEN
    RAISE EXCEPTION 'nothing to change' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  locks := public.registration_field_locks(f.key, f.kind, f.source);
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(before) k WHERE k = ANY (locks)) THEN
    RAISE EXCEPTION 'this setting cannot change for field %', f.key USING ERRCODE = 'check_violation', HINT = 'locked';
  END IF;
  UPDATE public.salon_registration_fields
     SET label = n.label, stage = n.stage, required_to_submit = n.required_to_submit,
         required_to_activate = n.required_to_activate, needs_admin_review = n.needs_admin_review,
         is_private = n.is_private, is_active = n.is_active
   WHERE key = f.key;
  INSERT INTO public.admin_audit_log (actor_user_id, action, salon_id, detail)
  VALUES (auth.uid(), 'field.update', NULL,
          jsonb_build_object('key', f.key, 'reason', why, 'before', before, 'after', after));
END $$;

-- _keys: every field key (active or not) exactly once, in the new order.
CREATE FUNCTION public.admin_reorder_registration_fields(_keys text[], _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  why text;
  old_order text[];
BEGIN
  PERFORM public.require_user();
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  why := public.require_admin_reason(_reason);
  -- Lock every row in key order (the same order for every caller: no deadlock).
  PERFORM 1 FROM public.salon_registration_fields ORDER BY key FOR UPDATE;
  SELECT array_agg(f.key ORDER BY f.sort, f.key) INTO old_order FROM public.salon_registration_fields f;
  IF _keys IS NULL OR cardinality(_keys) <> cardinality(old_order)
     OR (SELECT count(DISTINCT k) FROM unnest(_keys) k) <> cardinality(old_order)
     OR EXISTS (SELECT 1 FROM unnest(_keys) k WHERE k IS NULL OR NOT k = ANY (old_order)) THEN
    RAISE EXCEPTION 'the new order must list every field exactly once' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF old_order = _keys THEN
    RAISE EXCEPTION 'nothing to change' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE public.salon_registration_fields f SET sort = o.idx * 10
    FROM unnest(_keys) WITH ORDINALITY AS o(k, idx)
   WHERE f.key = o.k AND f.sort IS DISTINCT FROM o.idx * 10;
  INSERT INTO public.admin_audit_log (actor_user_id, action, salon_id, detail)
  VALUES (auth.uid(), 'field.reorder', NULL,
          jsonb_build_object('reason', why, 'before', to_jsonb(old_order), 'after', to_jsonb(_keys)));
END $$;

-- 4. Extra values: same as 0008, plus the kind check and the normalised value ---------------------
CREATE OR REPLACE FUNCTION public.apply_registration_values(_salon uuid, _values jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text;
  item jsonb;
  files text[];
  new_value text;
  field_kind text;
  problem text;
  old public.salon_registration_values;
BEGIN
  IF _values IS NULL OR _values = '{}'::jsonb THEN RETURN; END IF;
  IF jsonb_typeof(_values) <> 'object' THEN
    RAISE EXCEPTION 'values must be an object' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  FOR k, item IN SELECT key, value FROM jsonb_each(_values) LOOP
    SELECT f.kind INTO field_kind FROM public.salon_registration_fields f
     WHERE f.key = k AND f.source = 'value' AND f.is_active;
    IF field_kind IS NULL THEN
      RAISE EXCEPTION 'unknown field %', k USING ERRCODE = 'invalid_parameter_value';
    END IF;
    files := coalesce(ARRAY(SELECT jsonb_array_elements_text(coalesce(item -> 'files', '[]'::jsonb))), '{}');
    IF EXISTS (SELECT 1 FROM unnest(files) p WHERE p NOT LIKE _salon::text || '/%' OR p LIKE '%..%') THEN
      RAISE EXCEPTION 'files must be inside the salon folder' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    new_value := public.clean_registration_value(field_kind, item ->> 'value');
    problem := public.registration_value_problem(field_kind, new_value, files);
    IF problem IS NOT NULL THEN
      RAISE EXCEPTION 'field %: %', k, problem USING ERRCODE = 'invalid_parameter_value', HINT = problem;
    END IF;
    new_value := left(new_value, 2000);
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

-- 4b. Salon phone column: same as 0008, but normalised and checked with the same pattern as phone
-- values (^\+?[0-9]{5,20}$) instead of 0007's looser [0-9+ -]. Stored phones are not rewritten.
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
        v := public.normalize_phone(v);
        IF v <> '' AND v !~ '^\+?[0-9]{5,20}$' THEN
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

-- 5. Public details of an approved salon: non-private, non-file extra values only; values that need
-- an admin's review only when accepted (a changed value loses its review, see reset_field_reviews) ----
CREATE FUNCTION public.salon_public_details(_salon uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select coalesce(jsonb_agg(jsonb_build_object('key', f.key, 'label', f.label, 'kind', f.kind, 'value', v.value)
                            order by f.sort, f.key), '[]'::jsonb)
    from public.salon_registration_fields f
    join public.salon_registration_values v on v.field_key = f.key and v.salon_id = _salon
   where public.salon_is_public(_salon)
     and f.is_active and not f.is_private and f.source = 'value'
     and f.kind not in ('file', 'image', 'images')
     and btrim(v.value) <> ''
     and (not f.needs_admin_review
          or exists (select 1 from public.salon_field_reviews r
                      where r.salon_id = _salon and r.field_key = f.key and r.state = 'accepted'))
$$;

-- 6. Privileges -----------------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.trim_ws(text), public.normalize_phone(text),
  public.registration_value_problem(text, text, text[]), public.clean_registration_value(text, text),
  public.require_admin_reason(text), public.registration_field_locks(text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trim_ws(text), public.normalize_phone(text),
  public.registration_value_problem(text, text, text[]), public.clean_registration_value(text, text),
  public.require_admin_reason(text), public.registration_field_locks(text, text, text)
  TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.registration_fields_guard(), public.registration_fields_active_limit()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_registration_fields(),
  public.admin_create_registration_field(text, text, text, text, boolean, boolean, boolean, boolean, text),
  public.admin_update_registration_field(text, jsonb, text),
  public.admin_reorder_registration_fields(text[], text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_registration_fields(),
  public.admin_create_registration_field(text, text, text, text, boolean, boolean, boolean, boolean, text),
  public.admin_update_registration_field(text, jsonb, text),
  public.admin_reorder_registration_fields(text[], text)
  TO authenticated;
REVOKE EXECUTE ON FUNCTION public.salon_public_details(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.salon_public_details(uuid) TO anon, authenticated, service_role;
