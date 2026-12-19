-- Supabase gives anon and authenticated EXECUTE on every new function in public through
-- default privileges, so "REVOKE ... FROM PUBLIC" alone does not take it away.
-- Found on the real Supabase staging project (2026-12-19): these functions were meant for
-- signed-in users or triggers only, but anon could still call them. No anon flow uses them
-- (checked: no anon policy and no anon-callable function calls them).
REVOKE EXECUTE ON FUNCTION public.can_manage_salon_folder(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.salon_open_between(uuid, date, integer, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.member_is_me(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.require_user() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.salon_local_now() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.member_permissions_json(public.salon_members) FROM PUBLIC, anon;
-- Trigger function: nobody calls it directly.
REVOKE EXECUTE ON FUNCTION public.profiles_guard() FROM PUBLIC, anon, authenticated;
