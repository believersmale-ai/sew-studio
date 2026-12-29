import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
type Params={params:Promise<{id:string}>};
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query("select d.id,d.design_snapshot,d.image_snapshot,d.decision,d.evidence,d.source,d.created_at,(d.design_snapshot=o.garment_design and d.image_snapshot is not distinct from o.design_image) as matches_current from private.order_design_decisions d join public.orders o on o.id=d.order_id where o.id::text=$1 and o.shop_id=$2 order by d.created_at desc,d.id desc limit 100",[id,ctx.shopId]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id)||!["approved","changes_requested"].includes(b.decision)||typeof b.evidence!=="string"||!b.evidence.trim()||b.evidence.length>2000||typeof b.design!=="string"||!(b.image===null||typeof b.image==="string"))return Response.json({error:"Decision, design and evidence required"},{status:400});
 const {rowCount}=await getPool().query("insert into private.order_design_decisions(id,order_id,recorded_by,design_snapshot,image_snapshot,decision,evidence) select $1,o.id,$2,o.garment_design,o.design_image,$3,$4 from public.orders o where o.id::text=$5 and o.shop_id=$6 and o.garment_design=$7 and o.design_image is not distinct from $8 on conflict(id) do nothing",[b.id,ctx.userId,b.decision,b.evidence.trim(),id,ctx.shopId,b.design,b.image]);
 return rowCount?Response.json({ok:true},{status:201}):Response.json({error:"Design changed or decision already recorded. Refresh and review."},{status:409});
}
