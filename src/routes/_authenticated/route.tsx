import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { WorkspaceBar } from "@/components/shell/WorkspaceBar";
import { supabase } from "@/integrations/supabase/client";

// Everything under _authenticated/ needs a signed-in user. The session lives in the
// browser, so this subtree renders on the client only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // getUser asks Supabase Auth (not the stored token or user_metadata). An older email / Google
    // account without a verified mobile must move to one first; the server functions refuse it too.
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    if (!data.user.phone || !data.user.phone_confirmed_at)
      throw redirect({ to: "/auth/verify-mobile" });
    return { user: { id: data.user.id } };
  },
  component: () => (
    <>
      <WorkspaceBar />
      <Outlet />
    </>
  ),
});
