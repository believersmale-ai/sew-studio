import {createHash,randomBytes,randomUUID} from "node:crypto";
import {verify as argonVerify,hash as argonHash} from "@node-rs/argon2";
import type {PoolClient} from "pg";
import {getPool} from "./db/pool";
import {studioSessionNotIdle} from "./db/studio-session-idle";
import {configuredKey,createAuthenticatorSecret,sealAuthenticatorSecret,openAuthenticatorSecret,freshCounter,createRecoveryCode,recoveryDigest,phoneLookupDigest} from "./studio-security-primitives";
const SHA=(s:string)=>createHash("sha256").update(s).digest("hex");
const SECRET=()=>configuredKey("STUDIO_MFA_ENCRYPTION_KEY");
const RECOVERY=()=>configuredKey("STUDIO_MFA_RECOVERY_HMAC_KEY");
export const studioMfaCanEnroll=()=>process.env.SEW_STUDIO_MFA_ENROLLMENT_ENABLED==="1"&&!!SECRET()&&!!RECOVERY()&&!SECRET()!.equals(RECOVERY()!);
export const studioPhoneLoginEnabled=()=>process.env.SEW_VERIFIED_PHONE_LOGIN_ENABLED==="1"&&!!configuredKey("STUDIO_PHONE_LOOKUP_HMAC_KEY");
export const verifiedPhoneDigest=(phone:string)=>studioPhoneLoginEnabled()?phoneLookupDigest(phone,configuredKey("STUDIO_PHONE_LOOKUP_HMAC_KEY")!):null;
export type FactorResult={status:"ok",version:string|null}|{status:"required"|"invalid"|"throttled"|"unavailable"};
type FactorRow={version:string;encrypted_secret:string;last_counter:string|null;enabled_at:Date|null;pending_session_hash:string|null;pending_expires_at:Date|null};
export const factorError=(status:Exclude<FactorResult["status"],"ok">)=>({
 required:{code:"mfa_required",message:"Enter your authenticator or unused recovery code.",status:428},
 invalid:{code:"mfa_invalid",message:"Enter a fresh authenticator or unused recovery code.",status:401},
 throttled:{code:"mfa_throttled",message:"Too many verification attempts. Try again in ten minutes.",status:429},
 unavailable:{code:"mfa_unavailable",message:"Verification is temporarily unavailable. Use an unused recovery code or try again.",status:503}
}[status]);
export const studioNativeFactorGuard=(alias:"s")=>`not exists(select 1 from private.studio_mfa sf where sf.user_id=${alias}.user_id and sf.enabled_at is not null and ${alias}.studio_mfa_version is distinct from sf.version)`;
export async function activeStudioFactor(client:PoolClient,userId:string):Promise<FactorRow|null>{
 const {rows}=await client.query("select version,encrypted_secret,last_counter,enabled_at,pending_session_hash,pending_expires_at from private.studio_mfa where user_id=$1 and enabled_at is not null for update",[userId]);return rows[0]??null;
}
async function reserve(client:PoolClient,userId:string,purpose:"login"|"settings"|"recovery"){
 const r=await client.query(`insert into private.studio_security_attempts(user_id,purpose,attempts,reset_at)
 values($1,$2,1,now()+interval '10 minutes')
 on conflict(user_id,purpose) do update set
 attempts=case when private.studio_security_attempts.reset_at<=now() then 1 else private.studio_security_attempts.attempts+1 end,
 reset_at=case when private.studio_security_attempts.reset_at<=now() then excluded.reset_at else private.studio_security_attempts.reset_at end
 where private.studio_security_attempts.reset_at<=now() or private.studio_security_attempts.attempts<$3 returning attempts`,[userId,purpose,purpose==="settings"?12:5]);
 return r.rowCount===1;
}
async function audit(client:PoolClient,userId:string,kind:string){await client.query("insert into private.studio_security_events(user_id,kind) values($1,$2)",[userId,kind]);}
async function consumeLocked(client:PoolClient,userId:string,row:FactorRow,code:string):Promise<FactorResult>{
 if(/^\d{6}$/.test(code)){const key=SECRET();if(!key)return {status:"unavailable"};
  let counter:number|null;try{counter=freshCounter(openAuthenticatorSecret(row.encrypted_secret,userId,row.version,key),code,row.last_counter===null?null:Number(row.last_counter));}catch{return {status:"unavailable"};}
  if(counter===null)return {status:"invalid"};
  const changed=await client.query("update private.studio_mfa set last_counter=$3 where user_id=$1 and version=$2 and (last_counter is null or last_counter<$3) returning user_id",[userId,row.version,counter]);
  return changed.rowCount===1?{status:"ok",version:row.version}:{status:"invalid"};
 }
 const key=RECOVERY();if(!key)return {status:"unavailable"};
 const digest=recoveryDigest(code,userId,row.version,key);if(!digest)return {status:"invalid"};
 const changed=await client.query("update private.studio_mfa_recovery set used_at=now() where user_id=$1 and digest=$2 and used_at is null returning user_id",[userId,digest]);
 if(changed.rowCount!==1)return {status:"invalid"};
 await audit(client,userId,"recovery-code-used");return {status:"ok",version:row.version};
}
/** Caller holds auth.users row lock. Commit failure attempts; don't roll back the limiter. */
export async function checkStudioFactorLocked(client:PoolClient,userId:string,code:unknown,purpose:"login"|"recovery"="login"):Promise<FactorResult>{
 const row=await activeStudioFactor(client,userId);if(!row)return {status:"ok",version:null};
 if(typeof code!=="string"||!code.trim())return {status:"required"};
 if(!await reserve(client,userId,purpose))return {status:"throttled"};
 if(code.length>80)return {status:"invalid"};
 const result=await consumeLocked(client,userId,row,code.trim());
 if(result.status==="ok")await client.query("delete from private.studio_security_attempts where user_id=$1 and purpose=$2",[userId,purpose]);
 return result;
}
async function eligible(client:PoolClient,userId:string,allowForced=false){
 const r=await client.query(`select c.password_hash from auth.users u join private.credentials c on c.user_id=u.id
 join public.profiles p on p.id=u.id join public.shops sh on sh.id=p.shop_id
 join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id
 where u.id=$1 and not u.studio_activation_pending and (u.banned_until is null or u.banned_until<=now())
 and p.is_active is true and sh.suspended_at is null and m.status='active' and m.role=p.role
 and p.role in ('madam','staff','trainer','trainee') and ($2 or c.must_change_password is false)
 and not exists(select 1 from public.system_admins a where a.id=u.id)
 and not exists(select 1 from public.freelancer_profiles f where f.id=u.id) for share of c,p,m,sh`,[userId,allowForced]);
 return r.rows[0]??null;
}
export async function studioFactorStatus(userId:string){
 const r=await getPool().query("select enabled_at is not null as enabled from private.studio_mfa where user_id=$1",[userId]);
 const phone=await getPool().query("select last_four from private.studio_verified_phone where user_id=$1",[userId]);
 return {enabled:r.rows[0]?.enabled===true,canEnroll:studioMfaCanEnroll(),verifiedPhoneLastFour:phone.rows[0]?.last_four??null,phoneLoginEnabled:studioPhoneLoginEnabled()};
}
async function revokeOtherDevices(client:PoolClient,userId:string,keep?:string){
 await client.query("delete from private.sessions where user_id=$1 and ($2::text is null or token_hash<>$2)",[userId,keep??null]);
 await client.query("update private.native_device_sessions set revoked_at=coalesce(revoked_at,now()) where user_id=$1",[userId]);
 await client.query("delete from private.studio_auth_intents where user_id=$1",[userId]);
}
export async function manageStudioFactor(userId:string,sessionToken:string,input:{action:"begin"|"confirm"|"disable";password:string;code?:string}){
 const sessionHash=SHA(sessionToken),client=await getPool().connect();
 try{
  await client.query("begin");await client.query("select id from auth.users where id=$1 for update",[userId]);
  const account=await eligible(client,userId);
  const reject=async(status:number,error:string)=>{await client.query("commit");return {status,error};};
  if(!account)return await reject(403,"Security settings unavailable.");
  const session=await client.query(`select 1 from private.sessions s where s.user_id=$1 and s.token_hash=$2 and s.expires_at>now() and ${studioSessionNotIdle("s")} for update`,[userId,sessionHash]);
  if(session.rowCount!==1)return await reject(401,"Sign in again.");
  if(!await reserve(client,userId,"settings"))return await reject(429,"Too many attempts. Try again in ten minutes.");
  if(!await argonVerify(account.password_hash,input.password).catch(()=>false))return await reject(400,"Current password is incorrect.");
  const rows=await client.query("select * from private.studio_mfa where user_id=$1 for update",[userId]);const row:FactorRow|undefined=rows.rows[0];
  if(input.action==="disable"){
   if(!row?.enabled_at)return await reject(400,"Two-step verification is not enabled.");
   const result=await consumeLocked(client,userId,row,(input.code??"").trim());
   if(result.status!=="ok"){const e=factorError(result.status);return await reject(e.status,e.message);}
   await client.query("delete from private.studio_mfa where user_id=$1",[userId]);await revokeOtherDevices(client,userId);
   await audit(client,userId,"mfa-disabled");await client.query("commit");return {status:200,disabled:true};
  }
  if(!studioMfaCanEnroll())return await reject(503,"New two-step verification enrollment is not enabled.");
  if(row?.enabled_at)return await reject(409,"Two-step verification is already enabled.");
  if(input.action==="begin"){
   const secret=createAuthenticatorSecret(),version=randomUUID();
   await client.query(`insert into private.studio_mfa(user_id,version,encrypted_secret,pending_session_hash,pending_expires_at)
 values($1,$2,$3,$4,now()+interval '10 minutes')
 on conflict(user_id) do update set version=excluded.version,encrypted_secret=excluded.encrypted_secret,pending_session_hash=excluded.pending_session_hash,pending_expires_at=excluded.pending_expires_at
 where private.studio_mfa.enabled_at is null`,[userId,version,sealAuthenticatorSecret(secret,userId,version,SECRET()!),sessionHash]);
   await client.query("commit");return {status:200,secret};
  }
  if(!row||row.pending_session_hash!==sessionHash||!row.pending_expires_at||new Date(row.pending_expires_at)<=new Date())return await reject(409,"Start setup again.");
  const counter=freshCounter(openAuthenticatorSecret(row.encrypted_secret,userId,row.version,SECRET()!),input.code??"",null);
  if(counter===null)return await reject(400,"Enter a valid authenticator code.");
  const codes=Array.from({length:8},createRecoveryCode);
  await client.query("update private.studio_mfa set enabled_at=now(),last_counter=$2,pending_session_hash=null,pending_expires_at=null where user_id=$1",[userId,counter]);
  await client.query("delete from private.studio_mfa_recovery where user_id=$1",[userId]);
  for(const code of codes)await client.query("insert into private.studio_mfa_recovery(user_id,digest) values($1,$2)",[userId,recoveryDigest(code,userId,row.version,RECOVERY()!)]);
  await client.query("update private.sessions set studio_mfa_version=$2 where token_hash=$1",[sessionHash,row.version]);
  await revokeOtherDevices(client,userId,sessionHash);await audit(client,userId,"mfa-enabled");
  await client.query("delete from private.studio_security_attempts where user_id=$1",[userId]);
  await client.query("commit");return {status:200,recoveryCodes:codes};
 }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
}
export async function limitedStudioSession(token:string|undefined){
 if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 const r=await getPool().query("select studio_mfa_pending,studio_recovery_only from private.sessions where token_hash=$1 and expires_at>now() and (studio_mfa_pending or studio_recovery_only)",[SHA(token)]);
 return r.rows[0]??null;
}
/** No ordinary session is issued until an alternative provider + factor has succeeded. */
export async function completeStudioLimitedSession(token:string,code:unknown,purpose:"login"|"recovery",password?:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))return {status:"invalid" as const};
 const digest=SHA(token),client=await getPool().connect();
 try{
  await client.query("begin");
  const find=await client.query("select user_id from private.sessions where token_hash=$1",[digest]);
  if(!find.rowCount){await client.query("rollback");return {status:"invalid" as const};}
  const uid=find.rows[0].user_id;await client.query("select id from auth.users where id=$1 for update",[uid]);
  const account=await eligible(client,uid,purpose==="recovery");
  const r=await client.query("select studio_mfa_version,studio_mfa_pending,studio_recovery_only from private.sessions where token_hash=$1 and user_id=$2 and expires_at>now() for update",[digest,uid]);
  const row=r.rows[0],factor=await activeStudioFactor(client,uid);
  if(!account||!row||!factor||row.studio_mfa_version!==factor.version||(purpose==="login"?!row.studio_mfa_pending:!row.studio_recovery_only)){await client.query("rollback");return {status:"invalid" as const};}
  const verified=await checkStudioFactorLocked(client,uid,code,purpose);
  if(verified.status!=="ok"){await client.query("commit");return verified;}
  if(purpose==="recovery"){
   if(typeof password!=="string"||password.length<8||password.length>1024){await client.query("rollback");return {status:"invalid" as const};}
   await client.query("update private.credentials set password_hash=$2,must_change_password=false,updated_at=now() where user_id=$1",[uid,await argonHash(password)]);
   await client.query("update private.password_resets set used_at=now() where user_id=$1 and used_at is null",[uid]);
   await revokeOtherDevices(client,uid);await audit(client,uid,"mfa-password-recovered");await client.query("commit");return {status:"ok" as const,recovered:true};
  }
  const next=randomBytes(32).toString("base64url");
  await client.query("delete from private.sessions where token_hash=$1",[digest]);
  await client.query("insert into private.sessions(token_hash,user_id,expires_at,studio_mfa_version) values($1,$2,now()+interval '1 day',$3)",[SHA(next),uid,verified.version]);
  await client.query("commit");return {status:"ok" as const,token:next};
 }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
}
