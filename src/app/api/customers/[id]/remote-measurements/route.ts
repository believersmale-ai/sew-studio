import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
import {MEASUREMENT_FIELDS} from "@/lib/measurements";
type Params={params:Promise<{id:string}>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query("select m.* from private.remote_measurement_reviews m join public.customers c on c.id=m.customer_id where c.id::text=$1 and c.shop_id=$2 order by m.created_at desc,m.id desc limit 100",[id,ctx.shopId]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!uuid.test(b.id))return Response.json({error:"Invalid record"}, {status:400});
 if(b.action==="review"){
 if(!["reviewed","correction_requested"].includes(b.status)||typeof b.note!=="string"||!b.note.trim()||b.note.length>1000)return Response.json({error:"Review note required"},{status:400});
 const {rowCount}=await getPool().query("update private.remote_measurement_reviews m set status=$3,review_note=$4,reviewed_by=$5,reviewed_at=now() from public.customers c where c.id=m.customer_id and c.id::text=$1 and c.shop_id=$2 and m.id=$6 and m.status='pending'",[id,ctx.shopId,b.status,b.note.trim(),ctx.userId,b.id]);
 return rowCount?Response.json({ok:true}):Response.json({error:"Review unavailable or already completed"},{status:409});
 }
 if(!["cm","in"].includes(b.unit)||typeof b.source!=="string"||!b.source.trim()||b.source.length>1000||!b.measurements||typeof b.measurements!=="object"||Array.isArray(b.measurements))return Response.json({error:"Invalid measurements or source"},{status:400});
 const entries=Object.entries(b.measurements);
 if(!entries.length||entries.some(([k,v])=>!MEASUREMENT_FIELDS.some(f=>f.key===k&&!f.unitOverride)||typeof v!=="number"||!Number.isFinite(v)||v<=0||v*(b.unit==="in"?2.54:1)>500))return Response.json({error:"Enter valid positive measurements"},{status:400});
 const {rowCount}=await getPool().query("insert into private.remote_measurement_reviews(id,customer_id,recorded_by,measurements,unit,source) select $1,c.id,$2,$3::jsonb,$4,$5 from public.customers c where c.id::text=$6 and c.shop_id=$7 on conflict(id) do nothing",[b.id,ctx.userId,JSON.stringify(b.measurements),b.unit,b.source.trim(),id,ctx.shopId]);
 return rowCount?Response.json({ok:true},{status:201}):Response.json({error:"Record unavailable or already saved"},{status:409});
}
