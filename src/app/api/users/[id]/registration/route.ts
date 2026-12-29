import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { emptyRegistration, validateRegistration } from "@/lib/trainee-registration-details";

export const dynamic = "force-dynamic";
const reply = (body: object, status = 200) => Response.json(body, { status, headers: {"Cache-Control":"private, no-store"} });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Both target and viewer must be active in the same tenant. A trainer may only
// read or edit registrations for their own mentees, not the whole roster.
const AUTHORIZED = `
  select target.id, target.shop_id from public.profiles target
  join public.studio_memberships tm on tm.user_id=target.id and tm.shop_id=target.shop_id and tm.status='active' and tm.role='trainee'
  join public.profiles actor on actor.id=$3 and actor.shop_id=target.shop_id and actor.is_active
  join public.studio_memberships am on am.user_id=actor.id and am.shop_id=actor.shop_id and am.status='active' and am.role=actor.role
  join public.shops s on s.id=target.shop_id and s.suspended_at is null
  where target.id=$1 and target.shop_id=$2 and target.is_active and target.role='trainee'
    and (actor.role='madam' or (actor.role='trainer' and target.mentor_id=actor.id))
`;

export async function GET(_req: Request, {params}: {params: Promise<{id: string}>}) {
  const ctx = await getTenant();
  if (!ctx) return reply({error:"Unauthorized"},401);
  if (!["madam","trainer"].includes(ctx.role)) return reply({error:"Access denied."},403);
  const {id}=await params;
  if (!uuid.test(id)) return reply({error:"Registration not found."},404);
  try {
    const {rows}=await getPool().query(`with allowed as (${AUTHORIZED})
      select r.details from allowed a left join private.trainee_registration_details r on r.trainee_id=a.id and r.shop_id=a.shop_id`, [id,ctx.shopId,ctx.userId]);
    if (!rows.length) return reply({error:"Registration not found or access denied."},404);
    return reply({details: {...emptyRegistration,...rows[0].details}});
  } catch { return reply({error:"Could not load registration."},500); }
}

export async function PATCH(req: Request, {params}: {params: Promise<{id: string}>}) {
  if (!isInvitationOriginAllowed(req) || req.headers.get("sec-fetch-site")==="cross-site" || !req.headers.get("content-type")?.startsWith("application/json")) return reply({error:"Invalid request origin."},403);
  const ctx=await getTenant();
  if (!ctx) return reply({error:"Unauthorized"},401);
  if (!["madam","trainer"].includes(ctx.role)) return reply({error:"Access denied."},403);
  const {id}=await params;
  if (!uuid.test(id)) return reply({error:"Registration not found."},404);
  const body=await req.json().catch(()=>null);
  const result=validateRegistration(body?.details);
  if (result.error) return reply({error:result.error},400);
  try {
    const {rows}=await getPool().query(`with allowed as (${AUTHORIZED} for share of target,tm,actor,am,s)
      insert into private.trainee_registration_details as r(trainee_id,shop_id,details)
      select id,shop_id,$4::jsonb from allowed
      on conflict(trainee_id) do update set details=excluded.details,updated_at=now()
        where r.shop_id=excluded.shop_id
      returning details`, [id,ctx.shopId,ctx.userId,JSON.stringify(result.details)]);
    if (!rows.length) return reply({error:"Registration not found or access denied."},404);
    return reply({details:rows[0].details});
  } catch { return reply({error:"Could not save registration."},500); }
}
