import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { emptyStudioDetails, normalizeStudioActivities, validateStudioDetails } from "@/lib/studio-registration";

export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const owner=`select s.id from public.shops s
  join public.profiles p on p.shop_id=s.id and p.id=$2 and p.is_active and p.role='madam'
  join public.studio_memberships m on m.shop_id=s.id and m.user_id=p.id and m.role='madam' and m.status='active'
  join auth.users u on u.id=p.id and (u.banned_until is null or u.banned_until<=now())
  where s.id=$1 and s.suspended_at is null`;

export async function GET(){
  const ctx=await getTenant();
  if(!ctx||ctx.role!=="madam")return reply({error:"Studio owner access required."},403);
  try{
    const {rows}=await getPool().query(`with allowed as (${owner})
      select r.details from allowed a left join private.studio_registration_details r on r.shop_id=a.id`,[ctx.shopId,ctx.userId]);
    if(!rows.length)return reply({error:"Studio owner access required."},403);
    return reply({details:{...emptyStudioDetails,...rows[0].details,businessActivities:normalizeStudioActivities(rows[0].details?.businessActivities)??[]}});
  }catch{return reply({error:"Could not load studio registration."},500);}
}
export async function PATCH(req:Request){
  if(!isInvitationOriginAllowed(req)||req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Invalid request origin."},403);
  const ctx=await getTenant();
  if(!ctx||ctx.role!=="madam")return reply({error:"Studio owner access required."},403);
  const body=await req.json().catch(()=>null);
  const data=validateStudioDetails(body?.details);
  if(data.error)return reply({error:data.error},400);
  try{
    const {rows}=await getPool().query(`with allowed as (${owner} for share of s,p,m,u)
      insert into private.studio_registration_details(shop_id,details)
      select id,$3::jsonb from allowed on conflict(shop_id) do update set details=excluded.details,updated_at=now()
      returning details`,[ctx.shopId,ctx.userId,JSON.stringify(data.details)]);
    if(!rows.length)return reply({error:"Studio owner access required."},403);
    return reply({details:rows[0].details});
  }catch{return reply({error:"Could not save studio registration."},500);}
}
