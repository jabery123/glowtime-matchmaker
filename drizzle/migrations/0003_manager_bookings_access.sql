GRANT SELECT ON public.bookings, public.booking_items TO authenticated;

CREATE POLICY "Managers can read their salon bookings" ON public.bookings
  FOR SELECT TO authenticated USING (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can read their salon booking items" ON public.booking_items
  FOR SELECT TO authenticated USING (public.is_salon_manager(salon_id));

-- The only way a manager changes a booking's status. Finished, cancelled and no-show visits are final.
-- Cancelled and no-show visits release the specialist's time.
CREATE OR REPLACE FUNCTION public.set_booking_status(p_booking uuid, p_status text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_salon uuid;
  v_status text;
BEGIN
  SELECT salon_id, status INTO v_salon, v_status FROM public.bookings WHERE id = p_booking FOR UPDATE;
  IF v_salon IS NULL OR NOT public.is_salon_manager(v_salon) THEN
    RETURN false;
  END IF;
  IF v_status IN ('completed', 'cancelled', 'no_show')
     OR p_status NOT IN ('checked_in', 'in_progress', 'completed', 'cancelled', 'no_show') THEN
    RETURN false;
  END IF;
  UPDATE public.bookings SET status = p_status WHERE id = p_booking;
  IF p_status IN ('cancelled', 'no_show') THEN
    UPDATE public.booking_items SET is_active = false WHERE booking_id = p_booking;
  END IF;
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_booking_status(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_booking_status(uuid, text) TO authenticated, service_role;