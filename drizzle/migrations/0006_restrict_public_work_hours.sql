DROP POLICY "Anyone can read work hours" ON public.work_hours;

CREATE POLICY "Anyone can read active specialist work hours"
  ON public.work_hours FOR SELECT TO anon, authenticated
  USING (
    salon_id IN (SELECT id FROM public.salons WHERE is_active)
    AND specialist_id IN (
      SELECT id FROM public.specialists
      WHERE is_active AND salon_id = work_hours.salon_id
    )
  );