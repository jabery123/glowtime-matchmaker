GRANT UPDATE (duration_min, cleanup_min, price) ON public.specialist_services TO authenticated;

CREATE POLICY "Managers can update their specialist services"
  ON public.specialist_services FOR UPDATE TO authenticated
  USING (public.is_salon_manager(salon_id))
  WITH CHECK (public.is_salon_manager(salon_id));

ALTER TABLE public.specialist_services
  ADD CONSTRAINT specialist_services_sane_values
  CHECK (duration_min BETWEEN 5 AND 600 AND cleanup_min BETWEEN 0 AND 120 AND price BETWEEN 0 AND 1000000000) NOT VALID;