import type { PoolClient } from "pg";
import { NextResponse } from "next/server";
import { getSystemAdminSession } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { resolveWebsiteContent, websiteContentSchema, websiteProductsSchema } from "@/lib/website-content";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSystemAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { rows } = await getPool().query(
      `select content, updated_at as "updatedAt" from public.system_website_content where singleton = true`
    );
    return NextResponse.json(
      { content: resolveWebsiteContent(rows[0]?.content), updatedAt: rows[0]?.updatedAt ?? null },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[admin/website-content] load failed", error);
    return NextResponse.json({ error: "Could not load website content." }, { status: 500 });
  }
}

export function PUT(request: Request) { return publish(request, false); }
export function PATCH(request: Request) { return publish(request, true); }

async function publish(request: Request, productsOnly: boolean) {
  const session = await getSystemAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const parsed = (productsOnly ? websiteProductsSchema : websiteContentSchema).safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join(" › ") || "content";
    return NextResponse.json({ error: `${where}: ${issue?.message ?? "Invalid value"}` }, { status: 400 });
  }
  let client: PoolClient | undefined;
  try {
    client = await getPool().connect();
    await client.query("begin");
    const document = productsOnly ? JSON.stringify({ home: parsed.data }) : JSON.stringify(parsed.data);
    const { rows } = await client.query(
      `insert into public.system_website_content (singleton, content, updated_at, updated_by)
       values (true, $1::jsonb, now(), $2)
       on conflict (singleton) do update
         set content = case when $3::boolean then
           jsonb_set(system_website_content.content, '{home}',
             case when jsonb_typeof(system_website_content.content->'home') = 'object'
               then (system_website_content.content->'home') || (excluded.content->'home')
               else excluded.content->'home' end)
         else excluded.content end, updated_at = now(), updated_by = excluded.updated_by
       returning content, updated_at as "updatedAt"`,
      [document, session.adminId, productsOnly]
    );
    await client.query(
      `insert into public.system_platform_audit_log (admin_id, action, entity, details)
       values ($1, 'website.updated', 'website_content', '{}'::jsonb)`,
      [session.adminId]
    );
    await client.query("commit");
    return NextResponse.json({ content: resolveWebsiteContent(rows[0].content), updatedAt: rows[0].updatedAt }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await client?.query("rollback").catch(() => {});
    console.error("[admin/website-content] save failed", error);
    return NextResponse.json({ error: "Could not save website content." }, { status: 500 });
  } finally {
    client?.release();
  }
}

// Restore the built-in defaults.
export async function DELETE() {
  const session = await getSystemAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await getPool().query(
      `update public.system_website_content set content = '{}'::jsonb, updated_at = now(), updated_by = $1 where singleton = true`,
      [session.adminId]
    );
    await getPool().query(
      `insert into public.system_platform_audit_log (admin_id, action, entity, details)
       values ($1, 'website.reset', 'website_content', '{}'::jsonb)`,
      [session.adminId]
    );
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin/website-content] reset failed", error);
    return NextResponse.json({ error: "Could not reset website content." }, { status: 500 });
  }
}
