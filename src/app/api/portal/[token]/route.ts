import { getPool } from "@/lib/db/pool";
import { serializeShopPolicies } from "@/lib/db/serializers";
import { PORTAL_FILE, routePortalToken } from "@/lib/customer-portal-token";
import { privateJson } from "@/lib/private-response";

export const dynamic="force-dynamic";
const invalid=()=>privateJson({error:"Invalid or expired link"},404);

// GET /api/portal/access with Authorization: Bearer <token> is preferred.
// Legacy direct API links remain compatible. A single tenant-bound query
// returns only the customer-facing fields the tracking screen consumes.
export async function GET(req:Request,{params}:{params:Promise<{token:string}>}){
 const token=routePortalToken(req,(await params).token);
 if(!token) return invalid();
 try {
  const {rows}=await getPool().query(
   `select c.id,c.name,sh.id as shop_id,sh.name as shop_name,sh.currency,
    s.shop_id as policy_shop_id,s.contact_phone,s.contact_email,s.deposit_percent,s.rush_fee_percent,s.quote_valid_days,
    s.full_balance_before_pickup,s.fittings_included,s.alterations_window_days,
    s.deposit_policy_text,s.alterations_policy_text,s.cancellation_policy_text,
    (select coalesce(jsonb_agg(jsonb_build_object(
      'id',o.id,'garmentDesign',o.garment_design,'designImage',o.design_image,
      'orderDate',o.order_date,'deliveryDate',o.delivery_date,'status',o.status,'priority',o.priority,'sellingPrice',o.selling_price,
      'payments',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount,'method',p.method,'date',p.date) order by p.date),'[]'::jsonb) from public.payments p where p.order_id=o.id),
      'fittings',(select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'date',f.date,'status',f.status) order by f.date),'[]'::jsonb) from public.fittings f where f.order_id=o.id)
    ) order by o.order_date desc),'[]'::jsonb) from public.orders o where o.customer_id=c.id and o.shop_id=sh.id) as orders
    from public.customers c join public.shops sh on sh.id=c.shop_id
    left join public.settings s on s.shop_id=sh.id where c.portal_token=$1 and sh.suspended_at is null`,[token]);
  const data=rows[0];if(!data)return invalid();
  return privateJson({customer:{id:data.id,name:data.name},
   shop:{id:data.shop_id,name:data.shop_name,currency:data.currency,
    contactPhone:data.contact_phone||null,contactEmail:data.contact_email||null,
    policies:data.policy_shop_id?serializeShopPolicies(data):null},
   orders:(data.orders??[]).map((o:Record<string,unknown>)=>{
    const candidate=typeof o.designImage==="string"?o.designImage.split("?")[0]:"";
    // Never embed bearer credentials in a file URL or allow arbitrary schemes.
    const image=PORTAL_FILE.test(candidate)?candidate:
      typeof o.designImage==="string" && (/^https:\/\//i.test(o.designImage)||/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(o.designImage))?o.designImage:null;
    return {...o,designImage:image};
   })});
 }catch{
  console.warn("[customer-portal] Tracking data unavailable.");
  return privateJson({error:"Tracking is temporarily unavailable."},503);
 }
}
