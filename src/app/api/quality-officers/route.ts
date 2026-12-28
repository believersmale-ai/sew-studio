import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
import {qualityPolicy,QUALITY_UUID} from "@/lib/quality-certification.server";
const out=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return out({error:"Owner access required"},403);
 if(!await qualityPolicy(ctx))return out({error:"Forbidden"},403);
 const {rows}=await getPool().query("select p.id,p.full_name,p.role,g.id as grant_id from public.profiles p join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id and m.role=p.role and m.status='active' left join private.studio_quality_officer_grants g on g.shop_id=p.shop_id and g.officer_id=p.id and g.revoked_at is null where p.shop_id=$1 and p.is_active and p.role in ('trainer','staff') order by p.full_name,p.id limit 200",[ctx.shopId]);return out({officers:rows});
}
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return out({error:"Invalid origin"},403);
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return out({error:"Owner access required"},403);
 if(!(await qualityPolicy(ctx))?.canWrite)return out({error:"Forbidden"},403);
 const b=await req.json().catch(()=>null);if(!b||Object.keys(b).length!==3||!QUALITY_UUID.test(b.officerId||"")||!["grant","revoke"].includes(b.action)||b.confirm!==true)return out({error:"Confirm officer permission"},400);
 const pool=getPool();
 if(b.action==="revoke"){
  const {rowCount}=await pool.query("update private.studio_quality_officer_grants set revoked_at=clock_timestamp(),revoked_by=$3 where shop_id=$1 and officer_id=$2 and revoked_at is null",[ctx.shopId,b.officerId,ctx.userId]);return rowCount?out({ok:true}):out({error:"Officer permission unavailable"},409);
 }
 const {rowCount}=await pool.query("insert into private.studio_quality_officer_grants(shop_id,officer_id,granted_by) select p.shop_id,p.id,$3 from public.profiles p join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id and m.role=p.role and m.status='active' where p.shop_id=$1 and p.id=$2 and p.is_active and p.role in ('trainer','staff') on conflict(shop_id,officer_id) where revoked_at is null do nothing",[ctx.shopId,b.officerId,ctx.userId]);return rowCount?out({ok:true},201):out({error:"Eligible officer unavailable or already granted"},409);
}
