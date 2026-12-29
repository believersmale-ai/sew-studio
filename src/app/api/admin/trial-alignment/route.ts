import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getSystemAdminSession } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";

const plan = `
  select id, name, created_at as registered, trial_ends_at as previous,
         ((created_at at time zone 'UTC') + interval '3 months') at time zone 'UTC' as proposed
    from public.shops
   where plan = 'trial' and suspended_at is null
     and trial_ends_at > now()
     and ((created_at at time zone 'UTC') + interval '3 months') at time zone 'UTC' > now()
     and trial_ends_at is distinct from
         ((created_at at time zone 'UTC') + interval '3 months') at time zone 'UTC'
   order by id`;

type Row = { id: string; name: string; registered: Date; previous: Date; proposed: Date };

// This matches the preview to the exact rows and dates acknowledged by the admin.
// It is not authorization; both routes independently require a super admin.
function revision(rows: Row[]) {
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

export async function GET() {
  const admin = await getSystemAdminSession();
  if (!admin?.isSuper) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { rows } = await getPool().query<Row>(plan);
  return NextResponse.json({ rows, revision: revision(rows) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const admin = await getSystemAdminSession();
  if (!admin?.isSuper) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") {
    return NextResponse.json({ error: "Open this action from Sewsiness Admin." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ error: "Expected a JSON confirmation." }, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (body?.confirm !== true || typeof body.revision !== "string" || !/^[a-f0-9]{64}$/.test(body.revision)) {
    return NextResponse.json({ error: "Preview and confirm the dates first." }, { status: 400 });
  }
  const db = await getPool().connect();
  try {
    await db.query("begin");
    const { rows } = await db.query<Row>(plan + " for update");
    if (revision(rows) !== body.revision) {
      await db.query("rollback");
      return NextResponse.json({ error: "Trial dates changed. Review a fresh preview before applying." }, { status: 409 });
    }
    for (const row of rows) {
      // Derive the timestamp again inside PostgreSQL to preserve full stored precision.
      const result = await db.query(`
        with prior as (select id, created_at, trial_ends_at from public.shops where id = $1),
        changed as (
          update public.shops s set trial_ends_at =
            ((prior.created_at at time zone 'UTC') + interval '3 months') at time zone 'UTC'
          from prior where s.id = prior.id
          returning s.id, prior.created_at, prior.trial_ends_at as previous, s.trial_ends_at as proposed
        )
        insert into private.trial_alignment_history(shop_id, admin_id, registration_at, previous_expiry, new_expiry)
        select id, $2, created_at, previous, proposed from changed`, [row.id, admin.adminId]);
      if (result.rowCount !== 1) throw new Error("Expected one studio correction");
    }
    await db.query("commit");
    return NextResponse.json({ count: rows.length });
  } catch (error) {
    await db.query("rollback").catch(() => {});
    console.error("[trial-alignment]", error);
    return NextResponse.json({ error: "No trial changes were applied." }, { status: 500 });
  } finally {
    db.release();
  }
}
