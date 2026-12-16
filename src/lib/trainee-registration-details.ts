/** Keep registration records separate from the public team profile. */
export const registrationFields = {
  dateOfBirth: 10,
  residentialAddress: 300,
  town: 100,
  educationLevel: 120,
  previousTraining: 500,
  emergencyName: 120,
  emergencyPhone: 40,
  emergencyRelationship: 80,
  registrationNotes: 1000,
} as const;

export type RegistrationDetails = Record<keyof typeof registrationFields, string>;
export const emptyRegistration = Object.fromEntries(Object.keys(registrationFields).map(key => [key, ""])) as RegistrationDetails;

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value && value >= "1900-01-01";
}

export function validateRegistration(input: unknown, today = new Date().toISOString().slice(0,10)):
  { details: RegistrationDetails; error?: never } | { error: string; details?: never } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Invalid registration details." };
  const entries = input as Record<string, unknown>;
  const details = {...emptyRegistration};
  for (const key of Object.keys(registrationFields) as (keyof RegistrationDetails)[]) {
    const val = entries[key] ?? "";
    if (typeof val !== "string" || val.trim().length > registrationFields[key]) return { error: "One of the registration fields is invalid or too long." };
    details[key] = val.trim();
  }
  if (details.dateOfBirth && (!isCalendarDate(details.dateOfBirth) || details.dateOfBirth > today)) return { error: "Enter a valid date of birth." };
  if (details.emergencyName || details.emergencyPhone || details.emergencyRelationship) {
    if (!details.emergencyName || !details.emergencyPhone || !details.emergencyRelationship) return { error: "Complete the emergency contact's name, phone and relationship." };
    if (!/^\+?[\d ()-]{7,40}$/.test(details.emergencyPhone) || details.emergencyPhone.replace(/\D/g,"").length < 7 || details.emergencyPhone.replace(/\D/g,"").length > 15) return { error: "Enter a valid emergency contact phone number." };
  }
  return { details };
}

export function validateTrainingSchedule(start: unknown, duration: unknown):
  { startDate: string | null; durationWeeks: number | null; error?: never } | { error: string; startDate?: never; durationWeeks?: never } {
  if (start != null && start !== "" && (typeof start !== "string" || !isCalendarDate(start))) return { error: "Enter a valid training start date." };
  if (duration != null && duration !== "" && typeof duration !== "number" && (typeof duration !== "string" || !/^\d+$/.test(duration.trim()))) return { error: "Enter a whole number of training weeks." };
  const weeks = duration == null || duration === "" ? null : Number(duration);
  if (weeks !== null && (!Number.isInteger(weeks) || weeks < 1 || weeks > 520)) return { error: "Training duration must be between 1 and 520 weeks." };
  return { startDate: typeof start === "string" && start ? start : null, durationWeeks: weeks };
}

export function canManageRegistration(viewer: {id: string; role: string; shopId: string}, target: {role: string; shopId: string; mentorId: string | null; active: boolean}) {
  return target.active && target.role === "trainee" && target.shopId === viewer.shopId &&
    (viewer.role === "madam" || (viewer.role === "trainer" && target.mentorId === viewer.id));
}
