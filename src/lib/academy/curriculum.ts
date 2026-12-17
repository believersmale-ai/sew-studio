export type CurriculumUnit = { title: string; outcomes: string; criteria: string };
export type CurriculumInput = {
  scope: "academy" | "studio";
  shopId: string | null;
  name: string;
  level: string;
  weeks: number | null;
  description: string;
  units: CurriculumUnit[];
};
export const curriculumUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function validateCurriculum(value: unknown): CurriculumInput | null {
  if (!value || typeof value !== "object") return null;
  const b = value as Record<string, unknown>;
  if (b.scope !== "academy" && b.scope !== "studio") return null;
  if (b.scope === "studio" ? !curriculumUuid(b.shopId) : b.shopId !== null) return null;
  if (typeof b.name !== "string" || !b.name.trim() || b.name.trim().length > 150 ||
      typeof b.level !== "string" || b.level.trim().length > 80 ||
      typeof b.description !== "string" || b.description.length > 3000) return null;
  if (b.weeks !== null && (typeof b.weeks !== "number" || !Number.isInteger(b.weeks) || b.weeks < 1 || b.weeks > 520)) return null;
  if (!Array.isArray(b.units) || b.units.length > 100) return null;
  const units: CurriculumUnit[] = [];
  for (const u of b.units) {
    if (!u || typeof u.title !== "string" || !u.title.trim() || u.title.trim().length > 150 ||
        typeof u.outcomes !== "string" || u.outcomes.length > 3000 ||
        typeof u.criteria !== "string" || u.criteria.length > 3000) return null;
    units.push({ title: u.title.trim(), outcomes: u.outcomes.trim(), criteria: u.criteria.trim() });
  }
  return { scope: b.scope, shopId: b.scope === "academy" ? null : b.shopId as string, name: b.name.trim(), level: b.level.trim(), weeks: b.weeks as number | null, description: b.description.trim(), units };
}

export function publicationProblem(p: CurriculumInput): string | null {
  if (!p.level) return "Enter the programme level before publishing.";
  if (p.weeks === null) return "Enter the programme duration before publishing.";
  if (!p.units.length) return "Add at least one competency unit before publishing.";
  return null;
}
