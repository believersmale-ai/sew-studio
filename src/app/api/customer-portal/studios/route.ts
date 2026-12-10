import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getPool } from "@/lib/db/pool";

const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}});
export async function GET(req:NextRequest){
  if(process.env.SEW_CUSTOMER_PORTAL_ENABLED!=="1")return reply({error:"Not available"},404);
  const token=req.cookies.get("sew_customer_session")?.value;
  if(!token||!/^scp_[A-Za-z0-9_-]{43}$/.test(token))return reply({error:"Unauthorized"},401);
  try{
    // One verified identity can hold multiple independent customer records.
    // Never discover or merge records by matching email, name or phone.
    const {rows}=await getPool().query(
      `select a.id as account_id, links.customer_id, links.shop_id, links.customer_name
       from private.customer_portal_sessions s
       join private.customer_portal_accounts a on a.id=s.account_id
       left join lateral (
         select g.customer_id,g.shop_id,c.name as customer_name
         from private.customer_portal_grants g
         join public.customers c on c.id=g.customer_id and c.shop_id=g.shop_id
         join public.shops sh on sh.id=g.shop_id
         where g.account_id=a.id and g.revoked_at is null and sh.suspended_at is null
       ) links on true
       where s.token_digest=$1 and s.revoked_at is null and s.expires_at>now()
       and a.email_verified_at is not null and a.disabled_at is null
       order by links.shop_id,links.customer_id`,
      [createHash("sha256").update(token).digest("hex")]);
    if(!rows.length)return reply({error:"Unauthorized"},401);
    return reply({relationships:rows.filter(r=>r.customer_id!==null).map(r=>({customerId:r.customer_id,shopId:r.shop_id,customerName:r.customer_name}))});
  }catch{return reply({error:"Customer access unavailable"},503);}
}
