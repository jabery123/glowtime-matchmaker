import {
  CalendarHeart,
  ConciergeBell,
  Crown,
  ShieldCheck,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { WORKSPACE_LABEL, type WorkspaceKind } from "@/lib/workspaces";
import { cn } from "@/lib/utils";

const ROLE_ICON: Record<WorkspaceKind, LucideIcon> = {
  customer: CalendarHeart,
  owner: Crown,
  manager: Sparkles,
  receptionist: ConciergeBell,
  specialist: UserRound,
  admin: ShieldCheck,
};

/** Text and soft background in the role's own hue (styles.css --role-*). */
const ROLE_TONE: Record<WorkspaceKind, string> = {
  customer: "text-role-customer bg-role-customer/12",
  owner: "text-role-owner bg-role-owner/12",
  manager: "text-role-manager bg-role-manager/12",
  receptionist: "text-role-receptionist bg-role-receptionist/15",
  specialist: "text-role-specialist bg-role-specialist/12",
  admin: "text-role-admin bg-role-admin/12",
};

export function RoleIcon({ kind, className }: { kind: WorkspaceKind; className?: string }) {
  const Icon = ROLE_ICON[kind];
  return (
    <span
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-2xl",
        ROLE_TONE[kind],
        className,
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </span>
  );
}

export function RoleChip({ kind }: { kind: WorkspaceKind }) {
  return (
    <span className={cn("w-fit rounded-full px-2.5 py-0.5 text-xs font-bold", ROLE_TONE[kind])}>
      {WORKSPACE_LABEL[kind]}
    </span>
  );
}
