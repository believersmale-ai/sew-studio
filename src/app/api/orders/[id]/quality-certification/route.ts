import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
import {qualityPolicy,QUALITY_UUID} from "@/lib/quality-certification.server";
type Params={params:Promise<{id:string}>};
const out=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(_req:Request,{params}:Params){
 try{
  const ctx=await getTenant();if(!ctx)return out({error:"Unauthorized"},401);
  const policy=await qualityPolicy(ctx);if(!policy)return out({error:"Forbidden"},403);
  const {id}=await params;if(!QUALITY_UUID.test(id))return out({error:"Invalid order"},400);
  const pool=getPool();
  const {rows:[o]}=await pool.query("select id,quality_certification_required,quality_revision,assigned_staff_id,status,production_stage from public.orders where id=$1 and shop_id=$2 and ($3 or assigned_staff_id=$4 or assigned_staff_id is null)",[id,ctx.shopId,policy.allOrders,ctx.userId]);
  if(!o)return out({error:"Order unavailable"},404);
  const {rows:[q]}=await pool.query("select id,outcome,quality_revision,inspector_id,inspector_name,created_at from private.order_quality_inspections where order_id=$1 order by created_at desc,id desc limit 1",[id]);
  const {rows:[cert]}=await pool.query("select c.id,c.approver_name,c.certified_at,c.exception_reason,c.inspection_id,c.quality_revision,private.quality_eligible_approver(c.shop_id,c.approver_id,c.officer_grant_id) as authorized from private.order_quality_certifications c where order_id=$1 order by certified_at desc,id desc limit 1",[id]);
  const {rows:[g]}=await pool.query("select id from private.studio_quality_officer_grants where shop_id=$1 and officer_id=$2 and revoked_at is null",[ctx.shopId,ctx.userId]);
  const {rows:[count]}=await pool.query("select count(*)::int as active from public.studio_memberships where shop_id=$1 and status='active'",[ctx.shopId]);
  const current=q?.outcome==="passed"&&q.quality_revision===o.quality_revision;
  const valid=!!(current&&cert?.inspection_id===q?.id&&cert?.quality_revision===o.quality_revision&&cert.authorized);
  const independent=q&&q.inspector_id!==ctx.userId&&o.assigned_staff_id!==ctx.userId;
  const exception=policy.owner&&count.active===1&&!independent;
  const canCertify=!!(policy.canWrite&&current&&!valid&&(policy.owner||g?.id)&&(independent||exception)&&o.production_stage==="Quality Check");
  return out({required:o.quality_certification_required,revision:o.quality_revision,latest:q?{id:q.id,outcome:q.outcome,inspector:q.inspector_name,at:q.created_at,current}:null,certificate:cert?{approver:cert.approver_name,at:cert.certified_at,exceptionReason:cert.exception_reason,valid}:null,canCertify,exceptionRequired:canCertify&&exception});
 }catch{return out({error:"Quality certification unavailable"},503);}
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return out({error:"Invalid origin"},403);
 try{
  const ctx=await getTenant();if(!ctx)return out({error:"Unauthorized"},401);
  const policy=await qualityPolicy(ctx);if(!policy?.canWrite)return out({error:"Forbidden"},403);
  const {id}=await params,b=await req.json().catch(()=>null);
  if(!QUALITY_UUID.test(id)||!b||Object.keys(b).length!==5||!QUALITY_UUID.test(b.requestId||"")||!QUALITY_UUID.test(b.inspectionId||"")||!QUALITY_UUID.test(b.revision||"")||b.confirm!==true||typeof b.exceptionReason!=="string"||b.exceptionReason.length>1000)return out({error:"Confirm current inspection"},400);
  const client=await getPool().connect();
  try{
   await client.query("begin");
   const {rows:[o]}=await client.query("select id,quality_revision,assigned_staff_id,status,production_stage from public.orders where id=$1 and shop_id=$2 and ($3 or assigned_staff_id=$4 or assigned_staff_id is null) for update",[id,ctx.shopId,policy.allOrders,ctx.userId]);
   if(!o){await client.query("rollback");return out({error:"Order unavailable"},404);}
   const {rows:[q]}=await client.query("select id,outcome,quality_revision,inspector_id from private.order_quality_inspections where order_id=$1 order by created_at desc,id desc limit 1",[id]);
   if(!q||q.id!==b.inspectionId||q.outcome!=="passed"||q.quality_revision!==o.quality_revision||b.revision!==o.quality_revision||o.production_stage!=="Quality Check"){await client.query("rollback");return out({error:"Current passing inspection required. Refresh and review."},409);}
   const {rows:[g]}=await client.query("select id from private.studio_quality_officer_grants where shop_id=$1 and officer_id=$2 and revoked_at is null for share",[ctx.shopId,ctx.userId]);
   const grant=policy.owner?null:g?.id??null;
   const {rows:[eligible]}=await client.query("select private.quality_eligible_approver($1,$2,$3) as allowed",[ctx.shopId,ctx.userId,grant]);
   if(!eligible.allowed){await client.query("rollback");return out({error:"Owner-authorized quality officer required"},403);}
   const {rows:[actor]}=await client.query("select full_name from public.profiles where id=$1 and shop_id=$2",[ctx.userId,ctx.shopId]);
   const reason=b.exceptionReason.trim(),conflict=q.inspector_id===ctx.userId||o.assigned_staff_id===ctx.userId;
   if(conflict){
    await client.query("select id from public.shops where id=$1 for update",[ctx.shopId]);
    const {rowCount:active}=await client.query("select user_id from public.studio_memberships where shop_id=$1 and status='active' for share",[ctx.shopId]);
    const count={active};
    if(!policy.owner||count.active!==1||reason.length<12){await client.query("rollback");return out({error:"Independent approver required. Sole-owner exception requires a reason."},403);}
   }else if(reason){await client.query("rollback");return out({error:"Exception not applicable"},400);}
   const {rows:[existing]}=await client.query("select id,approver_id,exception_reason from private.order_quality_certifications where order_id=$1 and inspection_id=$2 and quality_revision=$3",[id,q.id,o.quality_revision]);
   if(existing){
    const same=existing.id===b.requestId&&existing.approver_id===ctx.userId&&(existing.exception_reason??"")===reason;
    await client.query("commit");return same?out({certified:true,release:false},200):out({error:"Inspection already certified. Record a new inspection if needed."},409);
   }
   await client.query("insert into private.order_quality_certifications(id,order_id,shop_id,inspection_id,quality_revision,approver_id,approver_name,officer_grant_id,exception_reason) values($1,$2,$3,$4,$5,$6,$7,$8,$9)",[b.requestId,id,ctx.shopId,q.id,o.quality_revision,ctx.userId,actor.full_name,grant,conflict?reason:null]);
   await client.query("commit");return out({certified:true,release:false},201);
  }catch(e){await client.query("rollback").catch(()=>{});if((e as {code?:string})?.code==="23505")return out({error:"Certification already recorded"},409);throw e;}finally{client.release();}
 }catch{return out({error:"Certification unavailable"},503);}
}
