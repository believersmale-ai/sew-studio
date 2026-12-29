import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const fields=["title","duration","accreditationReference","directorName","directorTitle","signatoryName","signatoryTitle"] as const;
export async function GET(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const id=new URL(req.url).searchParams.get("programId");if(!uuid(id))return Response.json({error:"Invalid programme"},{status:400});
 const {rows}=await getPool().query("select award_details from private.academy_certificate_branding where program_id=$1",[id]);return Response.json(rows[0]?.award_details??{},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);if(!b||!uuid(b.programId)||b.authorized!==true||!b.details||typeof b.details!=="object")return Response.json({error:"Invalid award details or missing authorization"},{status:400});
 const details:Record<string,string>={};
 for(const k of fields){const v=b.details[k]??"";if(typeof v!=="string"||v.length>160||/[\r\n\x00-\x1f]/.test(v))return Response.json({error:"Invalid "+k},{status:400});details[k]=v.trim();}
 const {rowCount}=await getPool().query("insert into private.academy_certificate_branding(program_id,award_details,updated_by) select id,$2::jsonb,$3 from public.training_programs where id=$1 on conflict(program_id) do update set award_details=excluded.award_details,updated_by=excluded.updated_by,updated_at=now()",[b.programId,JSON.stringify(details),a.adminId]);
 return rowCount?Response.json({ok:true}):Response.json({error:"Programme not found"},{status:404});
}
