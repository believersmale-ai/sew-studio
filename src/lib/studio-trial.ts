/** Length of the free trial, counted from each studio's own sign-up date. */
export const TRIAL_MONTHS = 3;

/** The moment a trial that began at `start` runs out: three calendar months on. */
export function trialEndDate(start: Date = new Date()): Date {
  return utcMonthAnniversary(start, TRIAL_MONTHS);
}

/** Add months from the original UTC registration day, never iteratively from
 * a clamped shorter month. Preserve the time of day and milliseconds. */
export function utcMonthAnniversary(start: Date, months: number): Date {
  const end = new Date(start.getTime());
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  // Clamp 31 Jan -> end of Apr etc. rather than spilling into the next month.
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}

/** Exactly three non-overlapping registration-anniversary windows. An
 * extended trial never creates a fourth sketch allowance. */
export function trialSketchWindow(start: Date, now: Date): number | null {
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(now.getTime()) || now.getTime() < start.getTime()) return null;
  for (let window=1; window<=TRIAL_MONTHS; window++) {
    if(now.getTime()<utcMonthAnniversary(start,window).getTime()) return window;
  }
  return null;
}

export const TRIAL_DURATION = "three months";
export const TRIAL_ADJECTIVE = "three-month";
