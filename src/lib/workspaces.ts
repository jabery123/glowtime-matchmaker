/**
 * The places a signed-in person works in: their customer area, each salon membership and the
 * platform admin area. One account can hold several at once (a specialist who also books as a
 * customer, an owner of two salons). This only decides navigation; every page still checks access
 * on the server and in RLS.
 */
export type WorkspaceKind =
  "customer" | "owner" | "manager" | "receptionist" | "specialist" | "admin";

export type StaffSalon = {
  name: string;
  slug: string;
  city: string;
  salonStatus: string;
  role: "manager" | "receptionist" | "specialist";
  memberRole: "owner" | "manager" | "receptionist" | "specialist";
  specialistId: string | null;
};

export type Workspace =
  | { key: "customer"; kind: "customer" }
  | { key: "admin"; kind: "admin" }
  | {
      key: string;
      kind: "owner" | "manager" | "receptionist" | "specialist";
      salon: { name: string; slug: string; city: string; status: string };
      specialistId: string | null;
    };

export const WORKSPACE_LABEL: Record<WorkspaceKind, string> = {
  customer: "مشتری",
  owner: "مالک سالن",
  manager: "مدیر سالن",
  receptionist: "منشی",
  specialist: "متخصص",
  admin: "مدیر پلتفرم",
};

/** Every workspace of the account, in a stable order: salons first, then customer, then admin. */
export function buildWorkspaces(salons: StaffSalon[], isAdmin: boolean): Workspace[] {
  const seen = new Set<string>();
  const staff: Workspace[] = [];
  for (const s of salons) {
    const key = `${s.memberRole}:${s.slug}:${s.specialistId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    staff.push({
      key,
      kind: s.memberRole,
      salon: { name: s.name, slug: s.slug, city: s.city, status: s.salonStatus },
      specialistId: s.specialistId,
    });
  }
  return [
    ...staff,
    { key: "customer", kind: "customer" },
    ...(isAdmin ? [{ key: "admin", kind: "admin" } as const] : []),
  ];
}

/**
 * Where to send someone right after sign-in: straight into their only work place, else the
 * workspace hub (which also is the customer home). Pending invitations always show the hub first.
 */
export function landingWorkspace(
  workspaces: Workspace[],
  pendingInvitations: number,
): Workspace | null {
  if (pendingInvitations > 0) return null;
  const work = workspaces.filter((w) => w.kind !== "customer");
  return work.length === 1 ? (work[0] ?? null) : null;
}

/** The page a workspace opens on. */
export function workspaceHome(w: Workspace):
  | { to: "/panel" }
  | { to: "/admin" }
  | { to: "/panel/$slug/bookings" | "/panel/$slug/onboarding"; params: { slug: string } }
  | {
      to: "/panel/$slug/specialist/$specialistId";
      params: { slug: string; specialistId: string };
    } {
  if (w.kind === "customer") return { to: "/panel" };
  if (w.kind === "admin") return { to: "/admin" };
  if (w.kind === "specialist" && w.specialistId)
    return {
      to: "/panel/$slug/specialist/$specialistId",
      params: { slug: w.salon.slug, specialistId: w.specialistId },
    };
  if (w.kind === "receptionist" || w.salon.status === "approved")
    return { to: "/panel/$slug/bookings", params: { slug: w.salon.slug } };
  return { to: "/panel/$slug/onboarding", params: { slug: w.salon.slug } };
}

/** The workspace a path belongs to (for the switcher's label), or null when none matches. */
export function workspaceOfPath(workspaces: Workspace[], pathname: string): Workspace | null {
  if (pathname.startsWith("/admin")) return workspaces.find((w) => w.kind === "admin") ?? null;
  const m = /^\/panel\/([^/]+)/.exec(pathname);
  if (m && m[1] !== "register") {
    const slug = decodeURIComponent(m[1] ?? "");
    const here = workspaces.filter(
      (w) => w.kind !== "customer" && w.kind !== "admin" && w.salon.slug === slug,
    );
    const specialist = /\/specialist\/([^/]+)/.exec(pathname)?.[1];
    return (
      here.find(
        (w) =>
          w.kind !== "customer" &&
          w.kind !== "admin" &&
          specialist &&
          w.specialistId === specialist,
      ) ??
      here.find((w) => w.kind !== "specialist") ??
      here[0] ??
      null
    );
  }
  return workspaces.find((w) => w.kind === "customer") ?? null;
}
