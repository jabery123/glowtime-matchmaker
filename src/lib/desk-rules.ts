/** Who may take a walk-in or phone booking for a salon. Pure, so the rule is testable. */
export const DESK_ROLES = ["owner", "manager", "receptionist"] as const;

export function canDeskBook(role: string | null, platformAdmin: boolean): boolean {
  if (platformAdmin) return true;
  if (!role) return false;
  return (DESK_ROLES as readonly string[]).includes(role);
}
