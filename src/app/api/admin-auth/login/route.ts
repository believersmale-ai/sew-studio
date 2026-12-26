import { createRequestClient } from "@/lib/db/requestClient";
import { verifyAdminLoginFactor } from "@/lib/admin-mfa.server";
import { privateJson } from "@/lib/private-response";

export async function POST(req:Request){
 let db:Awaited<ReturnType<typeof createRequestClient>>|null=null;
 try{
  if(req.headers.get("sec-fetch-site")==="cross-site")return privateJson({error:"Not allowed."},403);
  const body=await req.json().catch(()=>null);
  if(!body || typeof body.email!=="string" || !body.email.trim() || body.email.length>254 ||
    typeof body.password!=="string" || !body.password || body.password.length>1024)
    return privateJson({error:"Email and password are required."},400);
  db=await createRequestClient();
  const {data,error}=await db.auth.signInWithPassword({email:body.email.toLowerCase().trim(),password:body.password});
  if(error || !data.user){
    const code=error?.code??"",message=error?.message??"";
    if(error?.status===429||code==="over_request_rate_limit"){
      console.warn("[admin-auth/login] throttled");
      return privateJson({error:"Too many attempts. Please wait a minute and try again."},429);
    }
    if(code==="user_banned"||/deactivated|banned/i.test(message)){
      console.warn("[admin-auth/login] disabled account");
      return privateJson({error:"This account has been disabled."},403);
    }
    if(code==="invalid_credentials"||/invalid login credentials/i.test(message)){
      console.warn("[admin-auth/login] invalid credentials");
      return privateJson({error:"Invalid email or password."},401);
    }
    console.warn("[admin-auth/login] authentication unavailable");
    return privateJson({error:"Sign-in is temporarily unavailable. Contact the administrator if this continues."},502);
  }
  // Migration 041 is required in the deployed schema. A query failure cannot
  // safely mean "legacy super administrator"; terminate the new session.
  const {data:admin,error:authorityError}=await db.from("system_admins")
    .select("id,email,full_name,disabled_at,is_super,areas").eq("id",data.user.id).maybeSingle();
  if(authorityError){
    console.warn("[admin-auth/login] authority verification unavailable");
    await db.auth.signOut().catch(()=>null);
    return privateJson({error:"Administrator access could not be verified. Try again later."},503);
  }
  if(!admin || admin.disabled_at){
    await db.auth.signOut().catch(()=>null);
    return privateJson({error:admin?"This admin account has been disabled.":"No system admin account found."},admin?403:401);
  }
  const factor=await verifyAdminLoginFactor(admin.id,body.factorCode);
  if(factor!=="ok"){
    // A password-only session cannot survive the challenge; the second
    // request must prove the password again along with the factor.
    await db.auth.signOut();
    if(factor==="required")return privateJson({mfaRequired:true});
    if(factor==="throttled")return privateJson({error:"Too many verification attempts. Try again in ten minutes."},429);
    if(factor==="unavailable")return privateJson({error:"Two-step verification is unavailable. Contact support."},503);
    return privateJson({error:"Invalid or recently used verification code."},401);
  }
  return privateJson({admin:{id:admin.id,email:admin.email,fullName:admin.full_name,isSuper:admin.is_super===true,areas:Array.isArray(admin.areas)?admin.areas:[]}});
 }catch{
  if(db)await db.auth.signOut().catch(()=>null);
  console.warn("[admin-auth/login] request unavailable");
  return privateJson({error:"Could not sign you in. Please try again."},500);
 }
}
