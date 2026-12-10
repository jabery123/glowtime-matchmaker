CREATE TABLE public.salon_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(email)),
  role text NOT NULL DEFAULT 'manager' CHECK (role IN ('manager')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, email)
);
CREATE INDEX salon_members_email_idx ON public.salon_members (email);

GRANT SELECT ON public.salon_members TO authenticated;
GRANT ALL ON public.salon_members TO service_role;
ALTER TABLE public.salon_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can read their own memberships" ON public.salon_members
  FOR SELECT TO authenticated
  USING (email = lower((select auth.jwt()) ->> 'email'));

-- Membership is matched on the signed-in user's verified email (only social sign-in is enabled).
CREATE OR REPLACE FUNCTION public.is_salon_manager(_salon uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  select exists (
    select 1 from public.salon_members m
    where m.salon_id = _salon
      and m.role = 'manager'
      and m.email = lower(auth.jwt() ->> 'email')
  )
$$;
REVOKE EXECUTE ON FUNCTION public.is_salon_manager(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_salon_manager(uuid) TO authenticated, service_role;

-- Managers may change only the settings columns, and only for their own salon.
GRANT UPDATE (parallel_enabled, show_durations) ON public.salons TO authenticated;
GRANT UPDATE (allows_parallel) ON public.services TO authenticated;
GRANT UPDATE (allows_parallel) ON public.specialists TO authenticated;

CREATE POLICY "Managers can update their salon settings" ON public.salons
  FOR UPDATE TO authenticated
  USING (public.is_salon_manager(id)) WITH CHECK (public.is_salon_manager(id));
CREATE POLICY "Managers can update their services" ON public.services
  FOR UPDATE TO authenticated
  USING (public.is_salon_manager(salon_id)) WITH CHECK (public.is_salon_manager(salon_id));
CREATE POLICY "Managers can update their specialists" ON public.specialists
  FOR UPDATE TO authenticated
  USING (public.is_salon_manager(salon_id)) WITH CHECK (public.is_salon_manager(salon_id));

INSERT INTO public.salon_members (salon_id, email)
VALUES ('a0000000-0000-0000-0000-000000000001', 'lvla71n@gmail.com');