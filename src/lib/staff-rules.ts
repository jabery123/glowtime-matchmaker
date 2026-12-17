/** Who may change what about a specialist. Pure; the database repeats every check in its row-level security. */

export const PERMISSIONS = ["services", "define", "schedule", "timeOff"] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type Permissions = Record<Permission, boolean>;

export const NO_PERMISSIONS: Permissions = {
  services: false,
  define: false,
  schedule: false,
  timeOff: false,
};

export type Access =
  { role: "manager" } | { role: "specialist"; specialistId: string; permissions: Permissions };

/** Whether the caller may do `what` for this specialist. A specialist acts only on their own rows. */
export function canActOn(access: Access, specialistId: string, what: Permission): boolean {
  if (access.role === "manager") return true;
  return access.specialistId === specialistId && access.permissions[what];
}

/** Whether the caller may open this specialist's workspace at all (read only when no permission is on). */
export function canView(access: Access, specialistId: string): boolean {
  return access.role === "manager" || access.specialistId === specialistId;
}

/** An email as it is stored in salon_members (lower case, trimmed), or null when it is not an email. */
export function cleanEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

/** Column names of the permission switches in salon_members. */
export const PERMISSION_COLUMNS = {
  services: "can_edit_services",
  define: "can_define_services",
  schedule: "can_edit_schedule",
  timeOff: "can_edit_time_off",
} as const satisfies Record<Permission, string>;
