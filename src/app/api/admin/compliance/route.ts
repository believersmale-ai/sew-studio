import {getSystemAdminSession} from "@/lib/db/session";
import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import {mutationSchema} from "@/lib/compliance-policy";
import {complianceSnapshot,saveCompliance,ComplianceError} from "@/lib/compliance.server";
export const dynamic="force-dynamic";
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
async function body(req:Request){
 if(!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,raw="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return null;}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}catch{return null;}finally{reader.releaseLock();}
}
export async function GET(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site")return out({error:"Access denied."},403);
 const s=await getSystemAdminSession();if(!s)return out({error:"Sign in as a system administrator."},401);if(!s.isSuper)return out({error:"Super administrator access required."},403);
 try{return out(await complianceSnapshot(s.adminId));}catch(e){return out({error:e instanceof ComplianceError?e.message:"Compliance register is unavailable."},e instanceof ComplianceError?e.status:503);}
}
export async function PUT(req:Request){
 if(!isInvitationOriginAllowed(req)||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return out({error:"Invalid request origin."},403);
 const s=await getSystemAdminSession();if(!s)return out({error:"Sign in as a system administrator."},401);if(!s.isSuper)return out({error:"Super administrator access required."},403);
 const v=mutationSchema.safeParse(await body(req));if(!v.success)return out({error:v.error.issues[0]?.message??"Invalid record."},400);
 try{return out(await saveCompliance(s.adminId,v.data));}catch(e){return out({error:e instanceof ComplianceError?e.message:"Compliance record could not be saved."},e instanceof ComplianceError?e.status:503);}
}
