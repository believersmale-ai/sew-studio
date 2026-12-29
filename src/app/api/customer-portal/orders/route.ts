import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getPool } from "@/lib/db/pool";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}});
export async function GET(req:NextRequest){
  if(process.env.SEW_CUSTOMER_PORTAL_ENABLED!=="1")return reply({error:"Not available"},404);
  const token=req.cookies.get("sew_customer_session")?.value;
  if(!token||!/^scp_[A-Za-z0-9_-]{43}$/.test(token))return reply({error:"Unauthorized"},401);
  const shop=req.nextUrl.searchParams.get("shopId")??"",customer=req.nextUrl.searchParams.get("customerId")??"";
  const page=Number(req.nextUrl.searchParams.get("page")??"0");
  if(!UUID.test(shop)||!UUID.test(customer)||!Number.isInteger(page)||page<0||page>1000)return reply({error:"Invalid request"},400);
  try{
    const {rows}=await getPool().query(
      `select g.customer_id, items.id, items.garment_design,items.status,items.order_date,items.delivery_date
      from private.customer_portal_sessions s
      join private.customer_portal_accounts a on a.id=s.account_id
      join private.customer_portal_grants g on g.account_id=a.id
      join public.customers c on c.id=g.customer_id and c.shop_id=g.shop_id
      join public.shops sh on sh.id=g.shop_id
      left join lateral (
        select o.id,o.garment_design,o.status,o.order_date,o.delivery_date
        from public.orders o where o.shop_id=g.shop_id and o.customer_id=g.customer_id
        order by o.order_date desc nulls last,o.id desc limit 26 offset $4
      ) items on true
      where s.token_digest=$1 and g.shop_id=$2 and g.customer_id=$3
      and s.revoked_at is null and s.expires_at>now() and a.email_verified_at is not null
      and a.disabled_at is null and g.revoked_at is null and sh.suspended_at is null
      order by items.order_date desc nulls last,items.id desc`,
      [createHash("sha256").update(token).digest("hex"),shop,customer,page*25]);
    if(!rows.length)return reply({error:"Access denied"},403);
    const orders=rows.filter(r=>r.id!==null);
    return reply({orders:orders.slice(0,25).map(r=>({id:r.id,garment:r.garment_design,status:r.status,orderDate:r.order_date,deliveryDate:r.delivery_date})),hasMore:orders.length>25});
  }catch{return reply({error:"Orders unavailable"},503);}
}
