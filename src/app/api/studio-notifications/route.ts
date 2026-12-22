import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const context = await getTenant();
  if (!context) return Response.json({error:"Unauthorized"}, {status:401, headers});
  if (context.role !== "madam") return Response.json({items:[]}, {headers});
  const {rows} = await getPool().query(
    "select title, body, created_at from private.studio_owner_welcomes where shop_id = $1 and owner_id = $2",
    [context.shopId, context.userId],
  );
  return Response.json({items:rows}, {headers});
}
