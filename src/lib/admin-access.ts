/**
 * Platform-admin areas. A "super" admin can do everything; any other admin can
 * only use the areas ticked for them in /admin/team. Safe to import anywhere.
 */
export const ADMIN_AREAS = [
  { key: "website", label: "Website content", hint: "Edit the public website, its pictures and links", href: "/admin/website" },
  { key: "integrations", label: "Integrations & keys", hint: "Email, notification webhook and AI keys", href: "/admin/integrations" },
  { key: "roles", label: "Role access", hint: "Choose what each studio role sees and changes", href: "/admin/roles" },
  { key: "experience", label: "Experience & releases", hint: "Switch pages on/off, publish updates", href: "/admin/experience" },
  { key: "academy", label: "Academy Administrator", hint: "Official curricula, courses, lessons and assessments", href: "/admin/academy" },
  { key: "academy_coordinator", label: "Academy Coordinator", hint: "Training schedules, admissions and attendance", href: "/admin/academy" },
  { key: "academy_assessor", label: "Academy Assessor", hint: "Review and moderate submitted grades", href: "/admin/academy/assessments/moderation" },
  { key: "trainings", label: "Public trainings", hint: "Free sessions and sign-ups", href: "/admin/trainings" },
  { key: "studios", label: "Studios", hint: "View studios, suspend or reinstate them", href: "/admin" },
  { key: "compliance", label: "Data rights oversight", hint: "Requires a separate designated privacy reviewer grant", href: "/admin/privacy-rights" },
  { key: "audit", label: "Activity log", hint: "See who changed what", href: "/admin" },
] as const;

export type AdminArea = (typeof ADMIN_AREAS)[number]["key"];
export const ADMIN_AREA_KEYS: readonly string[] = ADMIN_AREAS.map((a) => a.key);

export const adminHasArea = (admin: { isSuper: boolean; areas: readonly string[] } | null | undefined, area: AdminArea) => {
  // A malformed or incomplete identity is never an authority. Real sessions
  // supply a boolean and explicit array, including for super administrators.
  if (!admin || typeof admin.isSuper !== "boolean" || !Array.isArray(admin.areas)) return false;
  return admin.isSuper === true || admin.areas.includes(area) ||
    (area === "trainings" && admin.areas.includes("academy_coordinator")) ||
    (area === "academy_assessor" && admin.areas.includes("academy"));
};

/** Which area guards an admin API path. "super" = only super admins. null = not an admin API. */
export function adminAreaForPath(pathname: string): AdminArea | "super" | null {
  if (!pathname.startsWith("/api/admin/")) return null;
  const rest = pathname.slice("/api/admin/".length);
  const head = rest.split("/")[0];
  switch (head) {
    case "website-content": case "site-images": return "website";
    case "integrations": case "payment-readiness": return "integrations";
    case "role-access": return "roles";
    case "menus": case "platform-settings": case "releases": return "experience";
    case "academy": {
      const path = rest.replace(/\/+$/, "");
      if (path === "academy/assessments/moderation" || path === "academy/assessments/moderation/evidence") return "academy_assessor";
      return "academy";
    }
    case "trainings": return "trainings";
    case "shops": return "studios";
    case "privacy-rights": case "privacy-retention": return "compliance";
    case "audit-log": return "audit";
    default: return "super"; // includes /api/admin/admins and anything added later
  }
}

/** Fixed single-area presets for delegated Academy staff; trainers remain studio members. */
export const ACADEMY_STAFF_ROLES = [
  { key: "administrator", label: "Academy Administrator", area: "academy", description: "Create curricula, courses, materials and official assessments." },
  { key: "coordinator", label: "Academy Coordinator", area: "academy_coordinator", description: "Manage public training sessions, applications, allocations and attendance." },
  { key: "assessor", label: "Academy Assessor", area: "academy_assessor", description: "Review trainer grades and practical evidence; approve or return moderated results." },
] as const;
export type AcademyStaffRole = typeof ACADEMY_STAFF_ROLES[number]["key"];
export function academyStaffRole(areas: readonly string[]) {
  return areas.length === 1 ? ACADEMY_STAFF_ROLES.find(role => role.area === areas[0]) : undefined;
}
