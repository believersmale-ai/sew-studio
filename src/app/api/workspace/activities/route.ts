import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { normalizeStudioActivities } from "@/lib/studio-registration";

export const dynamic = "force-dynamic";
const reply = (body: object, status=200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET() {
  const ctx = await getTenant();
  if (!ctx || ctx.role !== "madam") return reply({error:"Studio owner access required."},403);
  try {
    const { rows } = await getPool().query(
      `select r.details->'businessActivities' as activities from public.shops s
       join public.profiles p on p.shop_id=s.id and p.id=$2 and p.role='madam' and p.is_active
       join public.studio_memberships m on m.shop_id=s.id and m.user_id=p.id and m.role='madam' and m.status='active'
       join auth.users u on u.id=p.id and (u.banned_until is null or u.banned_until<=now())
       left join private.studio_registration_details r on r.shop_id=s.id
       where s.id=$1 and s.suspended_at is null`,[ctx.shopId,ctx.userId]);
    if (!rows.length) return reply({error:"Studio owner access required."},403);
    return reply({activities:normalizeStudioActivities(rows[0].activities)??[]});
  } catch { return reply({error:"Could not load workspace activities."},500); }
}
