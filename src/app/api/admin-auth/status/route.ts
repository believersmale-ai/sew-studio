import { getPool } from "@/lib/db/pool";
import { getSystemAdminSession } from "@/lib/db/session";
import { privateJson } from "@/lib/private-response";

// GET /api/admin-auth/status — quick check that the app can reach its
// Railway Postgres database and that the schema is in place. Reports only
// yes/no answers and plain-English hints; never a connection string or secret.
export const dynamic = "force-dynamic";

export async function GET() {
  const admin=await getSystemAdminSession();
  if(!admin) return privateJson({error:"Unauthorized"},401);
  if(!admin.isSuper) return privateJson({error:"Forbidden"},403);
  const hints: string[] = [];
  const out = { configured: !!process.env.DATABASE_URL, reachable: false, schemaReady: false, adminExists: false, hints };
  if (!out.configured) {
    hints.push("DATABASE_URL is not set. Link the Railway Postgres service to this app.");
    return privateJson(out);
  }
  try {
    const pool = getPool();
    await pool.query("select 1");
    out.reachable = true;
    const t = await pool.query(
      `select to_regclass('public.profiles') is not null as profiles,
              to_regclass('private.credentials') is not null as creds`
    );
    out.schemaReady = !!(t.rows[0]?.profiles && t.rows[0]?.creds);
    if (!out.schemaReady) hints.push("The database is empty. Run the schema setup (npm run db:migrate).");
    else {
      const a = await pool.query(`select count(*)::int as n from system_admins`);
      out.adminExists = a.rows[0].n > 0;
      if (!out.adminExists) hints.push("No platform admin yet. Run: npm run create-admin");
    }
  } catch (e) {
    hints.push("Database diagnostics could not complete. Review the protected deployment logs.");
  }
  return privateJson(out);
}
