/** The Team roster is independent of the optional academy progress module. */
type QueryStatus = { isLoading: boolean; isError: boolean; hasData: boolean };
export function traineeTeamState(role: string | undefined, roster: QueryStatus, progress: QueryStatus & { forbidden: boolean }) {
  return {
    canAdd: role === "madam" || role === "trainer",
    roster: roster.hasData ? "ready" : roster.isLoading ? "loading" : roster.isError ? "unavailable" : "loading",
    progress: progress.forbidden ? "restricted" : progress.isError ? "unavailable" : progress.hasData ? "ready" : "loading",
  } as const;
}

/** Validate registration identity before any account creation request. */
export function validateMemberIdentity(fullName: unknown, email: unknown): string | null {
  if (typeof fullName !== "string" || !fullName.trim()) return "Enter the member's full name.";
  if (fullName.trim().length > 120) return "Name must be 120 characters or fewer.";
  if (typeof email !== "string" || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Enter a valid email address.";
  return null;
}
