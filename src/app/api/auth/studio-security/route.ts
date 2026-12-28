import {requestPublicOrigin} from "@/lib/public-links";
import {cookies} from "next/headers";
import {getTenant} from "@/lib/db/session";
import {privateJson} from "@/lib/private-response";
import {manageStudioFactor,studioFactorStatus,studioPhoneLoginEnabled,limitedStudioSession} from "@/lib/studio-mfa.server";
export const dynamic="force-dynamic";
function sameOrigin(req:Request){return req.headers.get("sec-fetch-site")!=="cross-site"&&req.headers.get("content-type")?.startsWith("application/json")&&req.headers.get("origin")===requestPublicOrigin(req);}
export async function GET(req:Request){
 try{
  if(new URL(req.url).searchParams.get("manage")!=="1"){
   const token=(await cookies()).get("sew_session")?.value;
   const limited=await limitedStudioSession(token);
   return privateJson({phoneLogin:studioPhoneLoginEnabled(),mfaPending:limited?.studio_mfa_pending===true,recoveryOnly:limited?.studio_recovery_only===true});
  }
  const tenant=await getTenant();if(!tenant)return privateJson({error:"Sign in first."},401);
  return privateJson(await studioFactorStatus(tenant.userId));
 }catch{return privateJson({error:"Security settings unavailable."},503);}
}
export async function POST(req:Request){
 try{
  if(!sameOrigin(req))return privateJson({error:"Forbidden."},403);
  const tenant=await getTenant(),token=(await cookies()).get("sew_session")?.value;
  if(!tenant||!token)return privateJson({error:"Sign in first."},401);
  const b=await req.json().catch(()=>null);
  if(!b||!["begin","confirm","disable"].includes(b.action)||typeof b.password!=="string"||!b.password||b.password.length>1024||(b.action!=="begin"&&(typeof b.code!=="string"||!b.code||b.code.length>80)))return privateJson({error:"Enter your current password and verification code."},400);
  const {status,...result}=await manageStudioFactor(tenant.userId,token,{action:b.action,password:b.password,code:b.code});
  if("disabled" in result&&result.disabled)(await cookies()).delete("sew_session");
  return privateJson(result,status);
 }catch{return privateJson({error:"Security settings unavailable."},503);}
}
