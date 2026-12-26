import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, LayoutGrid, LogOut } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RoleChip, RoleIcon } from "@/components/shell/RoleMark";
import { supabase } from "@/integrations/supabase/client";
import { getMyAccount } from "@/lib/registration.functions";
import { getMyStaffSalons } from "@/lib/staff.functions";
import {
  buildWorkspaces,
  WORKSPACE_LABEL,
  workspaceHome,
  workspaceOfPath,
  type Workspace,
} from "@/lib/workspaces";

const workspaceTitle = (w: Workspace) =>
  w.kind === "customer" ? "نوبت‌های من" : w.kind === "admin" ? "مدیریت پلتفرم" : w.salon.name;

/**
 * The slim bar on every signed-in page: brand, the workspace you are in, and a switcher to the
 * others (each salon role, the customer area, platform admin). Navigation only; access is checked
 * by every page's server function and by RLS.
 */
export function WorkspaceBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const salons = useQuery({ queryKey: ["panel", "salons"], queryFn: () => getMyStaffSalons() });
  const account = useQuery({ queryKey: ["account"], queryFn: () => getMyAccount() });
  const workspaces = buildWorkspaces(salons.data ?? [], account.data?.isAdmin === true);
  const current = workspaceOfPath(workspaces, pathname);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-orchid-glow text-white shadow-sm">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
        <Link to="/panel" className="flex items-center gap-2 font-extrabold tracking-wide">
          <span className="inline-flex size-8 items-center justify-center rounded-xl bg-white/15 text-sm">
            S
          </span>
          SalonOS
        </Link>
        <DropdownMenu dir="rtl">
          <DropdownMenuTrigger
            className="inline-flex min-w-0 max-w-[62vw] items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold backdrop-blur hover:bg-white/25"
            aria-label="تغییر محیط کار"
          >
            <span className="truncate">
              {current
                ? `${WORKSPACE_LABEL[current.kind]} · ${workspaceTitle(current)}`
                : "محیط کار"}
            </span>
            <ChevronDown className="size-4 shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 rounded-2xl p-2">
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              محیط‌های کاری شما
            </DropdownMenuLabel>
            {workspaces.map((w) => (
              <DropdownMenuItem
                key={w.key}
                className="gap-3 rounded-xl p-2"
                onSelect={() => void navigate(workspaceHome(w))}
              >
                <RoleIcon kind={w.kind} className="size-9 rounded-xl" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate font-bold">{workspaceTitle(w)}</span>
                  <RoleChip kind={w.kind} />
                </span>
                {current?.key === w.key && <Check className="size-4 text-primary" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="gap-2 rounded-xl p-2"
              onSelect={() => void navigate({ to: "/panel" })}
            >
              <LayoutGrid className="size-4" />
              همه محیط‌ها و حساب من
            </DropdownMenuItem>
            <DropdownMenuItem
              className="gap-2 rounded-xl p-2 text-destructive"
              onSelect={() => void signOut()}
            >
              <LogOut className="size-4" />
              خروج
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
