import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { effectiveAccess } from "@/lib/role-access.server";
import { getPlanEntitlements } from "@/lib/plans";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { parseDesignRequest } from "@/lib/design-planner.server";
import { uuid,GARMENTS } from "@/lib/design-planner";
import { randomUUID } from "node:crypto";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private,no-store"}});
const TABLE="private.academy_practice_designs";
type Role="trainer"|"trainee";
type Context={shopId:string;userId:string;role:Role;writable:boolean};
// Require a currently eligible trainer or apprentice; an academy-wide
// curriculum outline is not entitlement to a Studio practice workspace.
async function context(write=false):Promise<Context|null>{
 try{
  const c=await getTenant();
  if(!c||!(c.role==="trainer"||c.role==="trainee"))return null;
  const access=await effectiveAccess(c.role,"curriculum");
  if(!access.view||write&&!access.edit)return null;
  const {rows}=await getPool().query(
   `select sh.plan,sh.trial_ends_at,sh.subscription_ends_at,sh.academy_paid_until,coalesce(sh.academy_enabled,exists(select 1 from public.profiles p where p.shop_id=sh.id and p.role in ('trainer','trainee') and p.is_active=true)) as enabled
    from public.shops sh join public.profiles p on p.shop_id=sh.id and p.id=$2 and p.role=$3 and p.is_active is true
    join public.studio_memberships m on m.shop_id=sh.id and m.user_id=p.id and m.status='active' and m.role=p.role
    where sh.id=$1 and sh.suspended_at is null and not exists(select 1 from public.system_menu_settings where menu_key='curriculum' and enabled=false)`,[c.shopId,c.userId,c.role]);
  if(!rows[0]?.enabled)return null;
  const sh=rows[0],writable=access.edit&&getPlanEntitlements(sh.plan,sh.trial_ends_at?.toISOString?.()??sh.trial_ends_at,new Date(),sh.academy_paid_until?.toISOString?.()??sh.academy_paid_until,sh.subscription_ends_at?.toISOString?.()??sh.subscription_ends_at).canWrite("curriculum");
  if(write&&!writable)return null;
  return {shopId:c.shopId,userId:c.userId,role:c.role,writable};
 }catch{return null;}
}
// The only trainer-visible trainee work is submitted work of an active,
// currently assigned apprentice in the same studio. Trainee sees only their
// own work and the published exercises of their current active trainer.
const activeAuthor=`exists(select 1 from public.profiles p join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id and m.status='active' and m.role=p.role
 where p.id=d.author_id and p.shop_id=d.shop_id and p.is_active is true and p.role=case when d.kind='exercise' then 'trainer' else 'trainee' end)`;
const mentorExercise=`d.kind='exercise' and d.state='published' and ${activeAuthor} and exists(select 1 from public.profiles me where me.id=$2 and me.shop_id=$1 and me.mentor_id=d.author_id and me.role='trainee' and me.is_active is true)`;
const traineeSubmission=`d.kind='practice' and d.state in ('submitted','changes','reviewed') and ${activeAuthor} and exists(select 1 from public.profiles a where a.id=d.author_id and a.shop_id=$1 and a.mentor_id=$2 and a.role='trainee' and a.is_active is true)`;
const scoped=`d.shop_id=$1 and (d.author_id=$2 and d.kind=case when $3='trainer' then 'exercise' else 'practice' end or ($3='trainee' and ${mentorExercise}) or ($3='trainer' and ${traineeSubmission}))`;
const details=`d.id,d.revision,null::uuid as "linkedOrderId",d.updated_at as "updatedAt",d.document,d.kind,d.state,d.feedback,d.source_exercise_id as "sourceExerciseId",(select full_name from public.profiles where id=d.author_id and shop_id=d.shop_id) as "authorName",case when d.author_id=$2 then 'own' when d.kind='exercise' then 'exercise' else 'submission' end as access`;
const summary=details.replace("d.document,", "d.document - array['fabric','reference'] as document,(d.document->>'fabric' is not null) as \"hasFabric\",");
const ownFields=`id,revision,null::uuid as "linkedOrderId",updated_at as "updatedAt",document,kind,state,feedback,source_exercise_id as "sourceExerciseId",'own' as access`;
export async function GET(req:Request){
 const c=await context();if(!c)return json({error:"Academy trainer or apprentice access required."},403);
 const p=getPool(),args=[c.shopId,c.userId,c.role],q=new URL(req.url).searchParams,id=q.get("id");
 try{
  if(id){
   if(!uuid.safeParse(id).success)return json({error:"Practice design not found."},404);
   const r=await p.query(`select ${details} from ${TABLE} d where ${scoped} and d.id=$4`,[...args,id]);
   const row=r.rows[0];if(!row)return json({error:"Practice design not found."},404);
   const asset=q.get("asset");
   if(asset){
    if(!["fabric","reference"].includes(asset))return json({error:"Image not found."},404);
    const bytes=row.document[asset];
    if(typeof bytes!=="string"||!bytes.startsWith("data:image/jpeg;base64,"))return json({error:"Image not found."},404);
    return new Response(new Uint8Array(Buffer.from(bytes.slice(23),"base64")),{headers:{"Content-Type":"image/jpeg","Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff"}});
   }
   return json({studioId:c.shopId,design:row,writable:c.writable});
  }
  const filter=q.get("filter")||"all",garment=q.get("garment")||"all";
  if(!["all","own","exercise","submission"].includes(filter)||garment!=="all"&&!GARMENTS.some(g=>g===garment))return json({error:"Invalid filter."},400);
  const page=Math.max(0,Math.min(1000,Math.floor(Number(q.get("page"))||0)));
  const {rows}=await p.query(`select ${summary} from ${TABLE} d where ${scoped} and d.document->>'title' ilike $4 and ($5='all' or d.document->>'garment'=$5)
   and ($6='all' or ($6='own' and d.author_id=$2) or ($6='exercise' and d.kind='exercise' and d.author_id<>$2) or ($6='submission' and d.kind='practice' and d.author_id<>$2))
   order by d.updated_at desc,d.id desc limit 13 offset $7`,[...args,"%"+(q.get("q")||"").trim().slice(0,100)+"%",garment,filter,page*12]);
  return json({studioId:c.shopId,designs:rows.slice(0,12),hasMore:rows.length>12,counts:[],writable:c.writable});
 }catch{return json({error:"Practice planner unavailable."},503);}
}

export async function PUT(req:Request){
 const c=await context(true);if(!c)return json({error:"Practice editing unavailable."},403);
 if(!isInvitationOriginAllowed(req))return json({error:"Invalid origin."},403);
 const p=getPool(),kind=c.role==="trainer"?"exercise":"practice";
 const draft=await parseDesignRequest(req,async(id,rev)=>{
  const {rows}=await p.query(`select document->>'fabric' as fabric,document->>'reference' as reference from ${TABLE} where shop_id=$1 and author_id=$2 and id=$3 and revision=$4 and kind=$5 and state in ('draft','changes')`,[c.shopId,c.userId,id,rev,kind]);
  return rows[0]??null;
 });
 if(!draft||draft.studioId!==c.shopId||draft.linkedOrderId!==null)return json({error:"Invalid practice draft. Customer orders cannot be linked."},400);
 const doc={...draft.document,status:"draft"};
 try{
  const args=[c.shopId,c.userId,draft.id,kind,JSON.stringify(doc)];
  const {rows}=draft.revision===null
   ?await p.query(`insert into ${TABLE}(shop_id,author_id,id,kind,document,state) values($1,$2,$3,$4,$5::jsonb,'draft') on conflict(id) do nothing returning ${ownFields}`,args)
   :await p.query(`update ${TABLE} set document=$5::jsonb,revision=gen_random_uuid(),updated_at=now() where shop_id=$1 and author_id=$2 and id=$3 and kind=$4 and revision=$6 and state in ('draft','changes') returning ${ownFields}`,[...args,draft.revision]);
  return rows.length?json({studioId:c.shopId,design:rows[0],writable:c.writable}):json({error:"This draft has changed or has already been submitted."},409);
 }catch{return json({error:"Could not save practice design."},503);}
}

async function body(req:Request){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")??"")||Number(req.headers.get("content-length")||0)>12000)return null;
 const reader=req.body?.getReader();if(!reader)return null;
 let len=0;const chunks:Uint8Array[]=[];try{
  for(;;){const {value,done}=await reader.read();if(done)break;len+=value.length;if(len>12000){await reader.cancel();return null;}chunks.push(value);}
  const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));return b&&typeof b==="object"&&!Array.isArray(b)?b:null;
 }catch{return null;}
}
export async function POST(req:Request){
 const c=await context(true);if(!c||c.role!=="trainee")return json({error:"Apprentice access required."},403);
 if(!isInvitationOriginAllowed(req))return json({error:"Invalid origin."},403);
 const b=await body(req);if(!b||!uuid.safeParse(b.exerciseId).success)return json({error:"Invalid exercise."},400);
 try{
  // Explicit copy of the mentor's published exercise. Original is unchanged.
  const {rows}=await getPool().query(`insert into ${TABLE}(id,shop_id,author_id,kind,state,source_exercise_id,document)
    select $5,$1,$2,'practice','draft',d.id,jsonb_set(d.document,'{status}','"draft"'::jsonb)
    from ${TABLE} d where d.shop_id=$1 and d.id=$4 and $3='trainee' and ${mentorExercise} returning ${ownFields}`,[c.shopId,c.userId,c.role,b.exerciseId,randomUUID()]);
  return rows.length?json({studioId:c.shopId,design:rows[0],writable:c.writable}):json({error:"Exercise unavailable."},404);
 }catch{return json({error:"Could not copy exercise."},503);}
}

export async function PATCH(req:Request){
 const c=await context(true);if(!c)return json({error:"Practice editing unavailable."},403);
 if(!isInvitationOriginAllowed(req))return json({error:"Invalid origin."},403);
 const b=await body(req);if(!b||!uuid.safeParse(b.id).success||!uuid.safeParse(b.revision).success)return json({error:"Invalid practice action."},400);
 const p=getPool(),args=[c.shopId,c.userId,c.role,b.id,b.revision];let sql:string;
 try{
  if(c.role==="trainer"&&["publish","retract"].includes(b.action)){
   const next=b.action==="publish"?"published":"draft",from=b.action==="publish"?"draft":"published";
   sql=`update ${TABLE} d set state=$6,revision=gen_random_uuid(),updated_at=now() where d.shop_id=$1 and d.author_id=$2 and $3='trainer' and d.id=$4 and d.revision=$5 and d.kind='exercise' and d.state=$7 returning id`;
   args.push(next,from);
  }else if(c.role==="trainee"&&b.action==="submit"){
   sql=`update ${TABLE} d set state='submitted',revision=gen_random_uuid(),updated_at=now() where d.shop_id=$1 and d.author_id=$2 and $3='trainee' and d.id=$4 and d.revision=$5 and d.kind='practice' and d.state in ('draft','changes') and exists(
    select 1 from public.profiles a join public.profiles m on m.id=a.mentor_id and m.shop_id=a.shop_id and m.role='trainer' and m.is_active is true join public.studio_memberships t on t.user_id=m.id and t.shop_id=m.shop_id and t.role='trainer' and t.status='active' where a.id=$2 and a.shop_id=$1 and a.is_active is true) returning id`;
  }else if(c.role==="trainer"&&["reviewed","changes"].includes(b.action)&&typeof b.feedback==="string"&&b.feedback.trim().length>0&&b.feedback.length<=3000){
   sql=`update ${TABLE} d set state=$6,feedback=$7,reviewer_id=$2,revision=gen_random_uuid(),updated_at=now() where d.shop_id=$1 and $3='trainer' and d.id=$4 and d.revision=$5 and d.state='submitted' and ${traineeSubmission} returning id`;
   args.push(b.action,b.feedback.trim());
  }else return json({error:"Invalid practice action."},400);
  const r=await p.query(sql,args);
  return r.rowCount?json({ok:true}):json({error:"Practice design changed, is not assigned to you, or has no active trainer."},409);
 }catch{return json({error:"Could not complete practice action."},503);}
}
