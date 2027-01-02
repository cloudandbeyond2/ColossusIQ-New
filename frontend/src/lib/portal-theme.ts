import type { Role } from "@/lib/auth/roles";

/**
 * Portals on the refreshed interface: calm page headers, one-row list toolbars, quick-preview drawers
 * and the scoped theme in src/app/portal-theme.css (switched on by data-ui="pro" on the app shell).
 * Add a role here to move its portal over; every other portal keeps its original look.
 */
const PRO_UI_ROLES: ReadonlySet<Role> = new Set<Role>(["institution", "admin", "recruiter", "incubation", "placement", "hod", "faculty"]);

export function usesProUi(role: Role): boolean {
  return PRO_UI_ROLES.has(role);
}
