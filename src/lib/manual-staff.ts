/** Validate only the owner-supplied roster fields; role and tenant are server controlled. */
export function parseManualStaff(value: unknown): { fullName: string; email: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.fullName !== "string" || typeof body.email !== "string") return null;
  const fullName = body.fullName.trim();
  const email = body.email.trim().toLowerCase();
  if (!fullName || fullName.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { fullName, email };
}

export function isRosterId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export interface ManualStaff {
  id: string;
  fullName: string;
  email: string;
  role: "staff";
  manual: true;
}

/** Preserve a newly returned record even if the visible query has not refreshed. */
export function upsertRosterMember<T extends { id: string }>(previous: T[] | undefined, member: T): T[] {
  return [...(previous ?? []).filter((entry) => entry.id !== member.id), member];
}
