import {requestPublicOrigin} from "@/lib/public-links";
import {cookies} from "next/headers";
import {privateJson} from "@/lib/private-response";
import {completeStudioLimitedSession,factorError} from "@/lib/studio-mfa.server";
export const dynamic="force-dynamic";
export async function POST(req:Request){
 try{
  if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("origin")!==requestPublicOrigin(req)||!req.headers.get("content-type")?.startsWith("application/json"))return privateJson({error:"Forbidden."},403);
  const store=await cookies(),token=store.get("sew_session")?.value;
  const b=await req.json().catch(()=>null);
  if(!token||!b||typeof b.code!=="string"||!b.code||b.code.length>80)return privateJson({error:"Enter your verification code."},400);
  const result=await completeStudioLimitedSession(token,b.code,"login");
  if(result.status!=="ok"){const e=factorError(result.status);return privateJson({error:e.message,code:e.code},e.status);}
  if(!result.token)return privateJson({error:"Sign-in unavailable."},400);
  store.set("sew_session",result.token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/"});
  return privateJson({ok:true});
 }catch{return privateJson({error:"Sign-in unavailable."},503);}
}
