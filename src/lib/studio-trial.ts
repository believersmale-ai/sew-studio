/** Length of the free trial, counted from each studio's own sign-up date. */
export const TRIAL_MONTHS = 3;

/** The moment a trial that began at `start` runs out: three calendar months on. */
export function trialEndDate(start: Date = new Date()): Date {
  const end = new Date(start.getTime());
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + TRIAL_MONTHS);
  // Clamp 31 Jan -> end of Apr etc. rather than spilling into the next month.
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}

export const TRIAL_DURATION = "three months";
export const TRIAL_ADJECTIVE = "three-month";
