import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export async function GET(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const q=(new URL(req.url).searchParams.get("q")??"").trim().slice(0,150);
 const {rows}=await getPool().query("select id,recipient_name,programme_title,issued_at,revoked_at,revocation_reason,replaces_certificate_id,replacement_reason,(select n.id from private.academy_certificates n where n.replaces_certificate_id=private.academy_certificates.id) as replacement_id from private.academy_certificates where ($1='' or position(lower($1) in lower(recipient_name||' '||programme_title||' '||id::text))>0) order by issued_at desc,id limit 100",[q]);
 return Response.json(rows,{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);
 if(!b||b.confirm!==true||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id)||typeof b.reason!=="string"||!b.reason.trim()||b.reason.length>1000)return Response.json({error:"Certificate, confirmation and reason required"},{status:400});
 const {rows}=await getPool().query("update private.academy_certificates set revoked_at=now(),revoked_by=$2,revocation_reason=$3 where id=$1 and revoked_at is null returning id,revoked_at",[b.id,a.adminId,b.reason.trim()]);
 return rows.length?Response.json(rows[0]):Response.json({error:"Certificate unavailable or already revoked"},{status:409});
}
