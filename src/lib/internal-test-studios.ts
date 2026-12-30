/** Reporting classification only; never use for access or deletion. An invalid
 * or incomplete configuration excludes nobody (never infer by email/name). */
export function internalTestStudioIds(value: string | undefined): string[] {
 if (!value) return [];
 const ids = value.split(",").map(s=>s.trim());
 if (ids.length>100 || ids.some(id=>!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))) return [];
 return [...new Set(ids)];
}
