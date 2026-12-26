/** Postgres "undefined_table" / "undefined_column": migrations haven't been applied yet. */
export function isMissingSchema(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "42P01" || code === "42703";
}

export const MIGRATE_HINT =
  "This service is temporarily unavailable. Please try again later.";

/** Never serialize provider errors; PostgreSQL detail can embed row values and SQL. */
function errorCategory(err:unknown) {
  const code=(err as {code?:unknown}|null)?.code;
  if(code==="42P01"||code==="42703")return "schema-unavailable";
  if(code==="23505"||code==="23503"||code==="23514")return "constraint";
  if(code==="42501")return "permission";
  if(code==="40001"||code==="40P01")return "concurrency";
  return "unclassified";
}
export function dbErrorResponse(err: unknown, tag: string) {
  const service=/^[A-Za-z0-9 /\[\]_-]{1,80}$/.test(tag)?tag:"database";
  console.error(`[${service}] database request failed: ${errorCategory(err)}`);
  if (isMissingSchema(err)) return Response.json({ error: MIGRATE_HINT }, { status: 503 });
  return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}
