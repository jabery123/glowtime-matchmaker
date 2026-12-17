-- Null defaults allow typed clients to omit optional line and station arguments. Required business values still validated.
CREATE OR REPLACE FUNCTION public.define_specialist_service(
  _salon uuid, _specialist uuid, _line uuid DEFAULT NULL, _new_line text DEFAULT NULL, _name text DEFAULT NULL, _zone text DEFAULT NULL,
  _duration integer DEFAULT NULL, _cleanup integer DEFAULT NULL, _price integer DEFAULT NULL, _station uuid DEFAULT NULL)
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

