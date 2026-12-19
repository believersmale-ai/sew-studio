// Shared by the web Studio and both installed Studio wrappers.
export const STUDIO_IDLE_MS = 20 * 60_000;
export const STUDIO_IDLE_WARNING_MS = 60_000;
export const STUDIO_ACTIVITY_SYNC_MS = 30_000;
export const STUDIO_IDLE_CHECK_MS = 5_000;

// Give the last gesture time to be batched, including before backgrounding.
// The client still hides the Studio after exactly 20 minutes of inactivity.
export const STUDIO_SERVER_IDLE_SECONDS =
  (STUDIO_IDLE_MS + STUDIO_ACTIVITY_SYNC_MS + STUDIO_IDLE_CHECK_MS) / 1000;

export function studioIdleState(last: number, now: number) {
  const elapsed = now - last;
  if (elapsed >= STUDIO_IDLE_MS) return "expired";
  if (elapsed >= STUDIO_IDLE_MS - STUDIO_IDLE_WARNING_MS) return "warning";
  return "active";
}
