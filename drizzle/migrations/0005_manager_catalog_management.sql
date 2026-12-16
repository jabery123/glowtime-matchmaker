GRANT INSERT ON public.lines, public.services, public.specialists, public.specialist_services TO authenticated;
GRANT UPDATE (name, sort, is_active) ON public.lines TO authenticated;
GRANT UPDATE (name, zone, line_id, sort, is_active) ON public.services TO authenticated;
GRANT UPDATE (name, title, is_active) ON public.specialists TO authenticated;
GRANT UPDATE (is_active) ON public.specialist_services TO authenticated;

CREATE POLICY "Managers can read all their lines" ON public.lines FOR SELECT TO authenticated USING (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can read all their services" ON public.services FOR SELECT TO authenticated USING (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can read all their specialists" ON public.specialists FOR SELECT TO authenticated USING (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can read all their specialist services" ON public.specialist_services FOR SELECT TO authenticated USING (public.is_salon_manager(salon_id));

CREATE POLICY "Managers can add lines" ON public.lines FOR INSERT TO authenticated WITH CHECK (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can add services" ON public.services FOR INSERT TO authenticated WITH CHECK (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can add specialists" ON public.specialists FOR INSERT TO authenticated WITH CHECK (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can add specialist services" ON public.specialist_services FOR INSERT TO authenticated WITH CHECK (public.is_salon_manager(salon_id));

CREATE POLICY "Managers can update their lines" ON public.lines FOR UPDATE TO authenticated
  USING (public.is_salon_manager(salon_id)) WITH CHECK (public.is_salon_manager(salon_id));

-- A row may only point at rows of its own salon.
CREATE FUNCTION public.check_same_salon() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'services' THEN
    IF NOT EXISTS (SELECT 1 FROM public.lines l WHERE l.id = NEW.line_id AND l.salon_id = NEW.salon_id) THEN
      RAISE EXCEPTION 'line belongs to another salon';
    END IF;
  ELSIF TG_TABLE_NAME = 'specialist_services' THEN
    IF NOT EXISTS (SELECT 1 FROM public.specialists s WHERE s.id = NEW.specialist_id AND s.salon_id = NEW.salon_id)
       OR NOT EXISTS (SELECT 1 FROM public.services s WHERE s.id = NEW.service_id AND s.salon_id = NEW.salon_id) THEN
      RAISE EXCEPTION 'specialist or service belongs to another salon';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_same_salon() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER services_same_salon BEFORE INSERT OR UPDATE OF line_id, salon_id ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.check_same_salon();
CREATE TRIGGER specialist_services_same_salon BEFORE INSERT OR UPDATE OF specialist_id, service_id, salon_id ON public.specialist_services
  FOR EACH ROW EXECUTE FUNCTION public.check_same_salon();

ALTER TABLE public.lines ADD CONSTRAINT lines_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60) NOT VALID;
ALTER TABLE public.services ADD CONSTRAINT services_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60) NOT VALID;
ALTER TABLE public.specialists ADD CONSTRAINT specialists_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60 AND char_length(title) <= 60) NOT VALID;