import {getSystemAdminSession} from "@/lib/db/session";
import {adminFactorStatus,manageAdminFactor} from "@/lib/admin-mfa.server";
import {privateJson} from "@/lib/private-response";
export const dynamic="force-dynamic";
export async function GET(){
 try{
  const ctx=await getSystemAdminSession();
  if(!ctx)return privateJson({error:"Sign in to manage account security."},401);
  return privateJson(await adminFactorStatus(ctx.adminId));
 }catch{return privateJson({error:"Security settings are unavailable."},503);}
}
export async function POST(req:Request){
 try{
  if(req.headers.get("sec-fetch-site")==="cross-site")return privateJson({error:"Not allowed."},403);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return privateJson({error:"Invalid request."},400);
  const ctx=await getSystemAdminSession();
  if(!ctx)return privateJson({error:"Sign in to manage account security."},401);
  const b=await req.json().catch(()=>null);
  if(!b||!["begin","confirm","disable"].includes(b.action)||typeof b.password!=="string"||!b.password||b.password.length>1024||
   (b.action!=="begin"&&(typeof b.code!=="string"||!b.code||b.code.length>80)))return privateJson({error:"Enter your current password and verification code."},400);
  const {status,...result}=await manageAdminFactor(ctx.adminId,{action:b.action,password:b.password,code:b.code});
  return privateJson(result,status);
 }catch{
  console.warn("[admin-auth/mfa] request unavailable");
  return privateJson({error:"Security settings are unavailable."},503);
 }
}
