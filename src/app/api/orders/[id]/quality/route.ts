import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
import {qualityPolicy} from "@/lib/quality-certification.server";
import {QUALITY_CHECKS} from "@/lib/quality-checks";
type Params={params:Promise<{id:string}>};
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();
 if(!ctx)return Response.json({error:"Unauthorized"},{status:401});
 if(!await qualityPolicy(ctx))return Response.json({error:"Forbidden"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query("select q.id,q.inspector_name,q.checks,q.outcome,q.notes,q.created_at from private.order_quality_inspections q join public.orders o on o.id=q.order_id where o.id::text=$1 and o.shop_id=$2 and ($3 or o.assigned_staff_id=$4 or o.assigned_staff_id is null) order by q.created_at desc,q.id desc limit 100",[id,ctx.shopId,ctx.role==="madam"||ctx.role==="trainer",ctx.userId]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();
 if(!ctx||!["madam","trainer"].includes(ctx.role)||!(await qualityPolicy(ctx))?.canWrite)return Response.json({error:"Inspector access required"},{status:403});
 const {id}=await params;
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id)||!Array.isArray(b.checks)||b.checks.length!==QUALITY_CHECKS.length||!b.checks.every((v:unknown)=>["pass","fail","not_applicable"].includes(String(v)))||!b.checks.some((v:unknown)=>v==="pass"||v==="fail")||typeof b.notes!=="string"||b.notes.length>2000)return Response.json({error:"Complete every inspection item"},{status:400});
 const outcome=b.checks.includes("fail")?"rework":"passed";
 if((outcome==="rework"||b.checks.includes("not_applicable"))&&!b.notes.trim())return Response.json({error:"Explain defects or non-applicable checks"},{status:400});
 const checks=QUALITY_CHECKS.map((label,i)=>({label,result:b.checks[i]}));
 try{const {rowCount}=await getPool().query("insert into private.order_quality_inspections(id,order_id,inspector_id,inspector_name,checks,outcome,notes) select $1,o.id,$2,p.full_name,$3::jsonb,$4,$5 from public.orders o join public.profiles p on p.id=$2 and p.shop_id=o.shop_id where o.id::text=$6 and o.shop_id=$7 and p.is_active=true on conflict(id) do nothing",[b.id,ctx.userId,JSON.stringify(checks),outcome,b.notes.trim(),id,ctx.shopId]);
 return rowCount?Response.json({outcome},{status:201}):Response.json({error:"Order unavailable or inspection already recorded"},{status:409});}catch(e){if((e as {code?:string})?.code==="23514")return Response.json({error:"Move to Quality Check before inspecting or reopening production."},{status:409});return Response.json({error:"Inspection unavailable"},{status:503});}
}
