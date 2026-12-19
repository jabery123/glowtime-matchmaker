-- Column-level UPDATE grants only limit columns when the role has no table-level UPDATE.
-- On Supabase, anon and authenticated get table-level ALL on every new public table through
-- default privileges, so "GRANT UPDATE (col, ...)" in 0002-0012 restricted nothing.
-- Found on the real Supabase staging project (2026-12-19): a salon manager could PATCH
-- salons.status = 'approved' directly and approve their own salon. The same gap exists in
-- production today for every table below (any column of a row the RLS policy allows).
-- Fix: remove table-level UPDATE and grant back exactly the columns the migrations intended.
REVOKE UPDATE ON public.salons, public.services, public.specialists, public.specialist_services,
  public.stations, public.lines, public.profiles FROM anon, authenticated;
REVOKE INSERT ON public.profiles FROM anon, authenticated;

GRANT UPDATE (parallel_enabled, show_durations, customer_cancel_min_before) ON public.salons TO authenticated;
GRANT UPDATE (name, zone, line_id, sort, is_active, allows_parallel) ON public.services TO authenticated;
GRANT UPDATE (name, title, is_active, allows_parallel) ON public.specialists TO authenticated;
GRANT UPDATE (duration_min, cleanup_min, price, station_id, is_active) ON public.specialist_services TO authenticated;
GRANT UPDATE (name, line_id, sort, is_active) ON public.stations TO authenticated;
GRANT UPDATE (name, sort, is_active) ON public.lines TO authenticated;
GRANT INSERT (user_id, full_name, phone) ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;
