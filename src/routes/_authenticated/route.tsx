import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { WorkspaceBar } from "@/components/shell/WorkspaceBar";
import { supabase } from "@/integrations/supabase/client";

// Everything under _authenticated/ needs a signed-in user. The session lives in the
// browser, so this subtree renders on the client only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: { id: data.user.id, email: data.user.email ?? "" } };
  },
  component: () => (
    <>
      <WorkspaceBar />
      <Outlet />
    </>
  ),
});
