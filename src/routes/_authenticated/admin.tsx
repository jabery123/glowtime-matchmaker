import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getAdminAccess } from "@/lib/account.functions";

// Every /admin page: the server says whether this account is a platform admin (platform_admins);
// nothing the browser holds decides it. Others go to the admin sign-in.
export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    const access = await getAdminAccess().catch(() => ({ admin: false }));
    if (!access.admin) throw redirect({ to: "/admin/login" });
  },
  component: Outlet,
});
