import {createHash,randomUUID} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import {MEASUREMENT_FIELDS} from "@/lib/measurements";
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const raw=await req.text();if(raw.length>16000)return Response.json({error:"Request too large"},{status:413});
 let b;try{b=JSON.parse(raw);}catch{return Response.json({error:"Invalid request"},{status:400});}
 if(!b||typeof b.token!=="string"||!/^[a-f0-9]{64}$/.test(b.token)||!["cm","in"].includes(b.unit)||!b.measurements||typeof b.measurements!=="object"||Array.isArray(b.measurements))return Response.json({error:"Invalid submission"},{status:400});
 const entries=Object.entries(b.measurements);
 if(!entries.length||entries.some(([k,v])=>!MEASUREMENT_FIELDS.some(f=>f.key===k&&!f.unitOverride)||typeof v!=="number"||!Number.isFinite(v)||v<=0||v*(b.unit==="in"?2.54:1)>500))return Response.json({error:"Invalid measurement values"},{status:400});
 const {rowCount}=await getPool().query(`with eligible as (
 select l.token_hash from private.remote_measurement_links l
 join public.customers c on c.id=l.customer_id join public.shops s on s.id=c.shop_id
 where l.token_hash=$1 and s.suspended_at is null and
 ((s.plan='trial' and s.trial_ends_at>clock_timestamp()) or
 (s.plan='starter' and s.subscription_ends_at>clock_timestamp()) or
 (s.plan in ('pro','enterprise') and (s.subscription_ends_at is null or s.subscription_ends_at>clock_timestamp())))
 for share of s
 ), consumed as (
 update private.remote_measurement_links l set used_at=now()
 from public.customers c,public.shops s,eligible e where l.token_hash=e.token_hash and l.token_hash=$1 and l.customer_id=c.id and c.shop_id=s.id and s.suspended_at is null and l.used_at is null and l.revoked_at is null and l.expires_at>now() returning l.customer_id,l.issued_by
 ) insert into private.remote_measurement_reviews(id,customer_id,recorded_by,measurements,unit,source) select $2,customer_id,issued_by,$3::jsonb,$4,'Customer submission via private link (identity not independently verified)' from consumed`,[createHash("sha256").update(b.token).digest("hex"),randomUUID(),JSON.stringify(b.measurements),b.unit]);
 return rowCount?Response.json({ok:true},{status:201,headers:{"Cache-Control":"no-store"}}):Response.json({error:"Link expired, revoked or already used. Contact your studio."},{status:410});
}
