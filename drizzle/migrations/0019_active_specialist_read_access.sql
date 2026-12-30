-- SEC-002: revoked or inactive specialist memberships must not retain read access.
-- Keep the existing function signature and ACL; align identity and active-status checks
-- with the membership lifecycle helpers used by manager/staff access checks.

CREATE OR REPLACE FUNCTION public.is_own_specialist(_salon uuid, _specialist uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.salon_members m
    WHERE m.salon_id = _salon
      AND m.specialist_id = _specialist
      AND m.role = 'specialist'
      AND m.status = 'active'
      AND public.member_is_me(m.user_id, m.email)
  )
$function$;
