import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { generatePortalToken } from "@/lib/security";
import { isPortalToken, portalLink } from "@/lib/customer-portal-token";
import { privateJson } from "@/lib/private-response";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Issuance, revocation and rotation all require the active owner. An atomic
// row update makes two concurrent issuance requests return the same link.
// This service-role write repeats tenant and owner authorization explicitly.
async function manage(req:Request,id:string,action:"issue"|"rotate"|"revoke"){
  if(req.headers.get("sec-fetch-site")==="cross-site") return privateJson({error:"Forbidden"},403);
  const ctx=await getTenant();
  if(!ctx) return privateJson({error:"Unauthorized"},401);
  if(ctx.role!=="madam") return privateJson({error:"Only the studio owner can manage tracking links."},403);
  if(!uuid.test(id)) return privateJson({error:"Customer not found."},404);
  try {
    const generated=action==="revoke"?null:generatePortalToken();
    const {rows}=await getPool().query(
      `update public.customers c set portal_token=case
       when $4='issue' and c.portal_token ~ '^[A-Za-z0-9_-]{40,128}$' then c.portal_token
       else $5 end
       where c.id=$1 and c.shop_id=$2 and exists(
        select 1 from public.shops sh join public.profiles p on p.shop_id=sh.id
        join public.studio_memberships m on m.shop_id=sh.id and m.user_id=p.id
        where sh.id=$2 and sh.suspended_at is null and p.id=$3 and p.is_active=true
        and p.role='madam' and m.role='madam' and m.status='active')
       returning c.portal_token`,[id,ctx.shopId,ctx.userId,action,generated]);
    if(!rows.length) return privateJson({error:"Customer not found."},404);
    if(action==="revoke") return privateJson({ok:true});
    const token=rows[0].portal_token;
    if(!isPortalToken(token)) return privateJson({error:"Could not prepare tracking link."},503);
    return privateJson({token,url:portalLink(token)});
  }catch{
    console.warn("[customer-portal] Link management unavailable.");
    return privateJson({error:"Could not prepare tracking link."},503);
  }
}
type Ctx={params:Promise<{id:string}>};
export async function POST(req:Request,{params}:Ctx){return manage(req,(await params).id,"issue");}
export async function PUT(req:Request,{params}:Ctx){return manage(req,(await params).id,"rotate");}
export async function DELETE(req:Request,{params}:Ctx){return manage(req,(await params).id,"revoke");}
