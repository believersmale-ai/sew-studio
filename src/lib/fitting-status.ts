type Appointment = { status: string; date: string };

function isDatedOnly(timestamp: number): boolean {
  return timestamp % 86_400_000 === 0;
}

/** Legacy date-only requests are stored at UTC midnight. Treat them as all-day
 * appointments. For saved times, the scheduled instant is the cutoff. */
export function fittingScheduleStatus(fitting: Appointment, nowMs = Date.now()): string {
  if (fitting.status !== "Scheduled") return fitting.status;
  const timestamp = Date.parse(fitting.date);
  if (!Number.isFinite(timestamp)) return "Date unavailable";
  const cutoff = isDatedOnly(timestamp) ? timestamp + 86_400_000 : timestamp;
  return cutoff <= nowMs ? "Overdue" : "Scheduled";
}

export function isUpcomingFitting(fitting: Appointment, nowMs = Date.now()): boolean {
  return fittingScheduleStatus(fitting, nowMs) === "Scheduled";
}

/** Keep sorting on the underlying appointment instant, not formatted text. */
export function compareFittingsByDate(a: Pick<Appointment, "date">, b: Pick<Appointment, "date">): number {
  return Date.parse(a.date) - Date.parse(b.date);
}

/** Explicit appointments show full date and local time; legacy dates are UTC
 * calendar dates and must not shift to the preceding day on overseas devices. */
export function formatFittingDate(fitting: Pick<Appointment, "date">): string {
  const timestamp = Date.parse(fitting.date);
  if (!Number.isFinite(timestamp)) return "Date unavailable";
  const dateOnly = isDatedOnly(timestamp);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric",
    ...(dateOnly ? { timeZone: "UTC" } : { hour: "2-digit", minute: "2-digit" }),
  }).format(timestamp);
}
