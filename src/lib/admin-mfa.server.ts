import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {verify as verifyPassword} from "@node-rs/argon2";
import type {PoolClient} from "pg";
import {cookies} from "next/headers";
import {getPool} from "@/lib/db/pool";
import {SESSION_COOKIE} from "@/lib/db/auth";
import {studioSessionNotIdle} from "@/lib/db/studio-session-idle";

const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes:Buffer):string{
 let out="",buffer=0,bits=0;
 for(const byte of bytes){buffer=(buffer<<8)|byte;bits+=8;while(bits>=5){out+=alphabet[(buffer>>>(bits-5))&31];bits-=5;}}
 if(bits)out+=alphabet[(buffer<<(5-bits))&31];return out;
}
function unbase32(text:string):Buffer{
 let buffer=0,bits=0;const result:number[]=[];
 for(const ch of text){const val=alphabet.indexOf(ch);if(val<0)throw Error("Invalid factor");buffer=(buffer<<5)|val;bits+=5;if(bits>=8){result.push((buffer>>>(bits-8))&255);bits-=8;}}
 return Buffer.from(result);
}
export function codeAt(secret:string,counter:number):string{
 const moving=Buffer.alloc(8);moving.writeBigUInt64BE(BigInt(counter));
 const hmac=createHmac("sha1",unbase32(secret)).update(moving).digest();
 const offset=hmac[hmac.length-1]&15;
 return String((hmac.readUInt32BE(offset)&0x7fffffff)%1_000_000).padStart(6,"0");
}
export function acceptedCounter(secret:string,code:string,last:number|null,now=Date.now()):number|null{
 if(!/^\d{6}$/.test(code))return null;
 const center=Math.floor(now/30000);
 for(const counter of [center-1,center,center+1]){
  if(counter<0 || (last!==null&&counter<=last))continue;
  if(timingSafeEqual(Buffer.from(codeAt(secret,counter)),Buffer.from(code)))return counter;
 }
 return null;
}
function key():Buffer|null{
 const encoded=process.env.ADMIN_MFA_ENCRYPTION_KEY;
 if(!encoded||! /^[a-fA-F0-9]{64}$/.test(encoded))return null;
 const value=Buffer.from(encoded,"hex");
 return value.equals(Buffer.alloc(32))?null:value;
}
export const enrollmentAvailable=()=>process.env.ADMIN_MFA_ENROLLMENT_ENABLED==="true"&&key()!==null;
function encrypt(secret:string,adminId:string,version:string){
 const k=key();if(!k)throw Error("Factor service unavailable");
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",k,iv);
 cipher.setAAD(Buffer.from(adminId+":"+version));
 return [iv,cipher.update(secret,"utf8"),cipher.final(),cipher.getAuthTag()].map(v=>v.toString("base64url")).join(".");
}
function decrypt(value:string,adminId:string,version:string){
 const k=key();if(!k)throw Error("Factor service unavailable");
 const [iv,first,last,tag]=value.split(".").map(v=>Buffer.from(v,"base64url"));
 const cipher=createDecipheriv("aes-256-gcm",k,iv);cipher.setAAD(Buffer.from(adminId+":"+version));cipher.setAuthTag(tag);
 return Buffer.concat([cipher.update(Buffer.concat([first,last])),cipher.final()]).toString("utf8");
}
const recoveryCode=()=>randomBytes(16).toString("hex").match(/.{1,8}/g)!.join("-");
const normalizedRecovery=(s:string)=>s.trim().toLowerCase().replace(/-/g,"");
async function sessionHash():Promise<string|null>{
 const token=(await cookies()).get(SESSION_COOKIE)?.value;
 return token&&/^[A-Za-z0-9_-]{43}$/.test(token)?digest(token):null;
}
async function sessionRow(client:PoolClient,adminId:string,hash:string){
 // Serialize credential and factor updates with password-session creation.
 await client.query("select id from auth.users where id=$1 for update",[adminId]);
 return (await client.query(`select s.admin_mfa_version,c.password_hash,
   m.version,m.encrypted_secret,m.enabled_at,m.last_counter,
   m.pending_session_hash,m.pending_expires_at
 from private.sessions s join auth.users u on u.id=s.user_id
 join public.system_admins a on a.id=u.id join private.credentials c on c.user_id=u.id
 left join private.admin_mfa m on m.admin_id=u.id
 where s.user_id=$1 and s.token_hash=$2 and s.expires_at>now()
 and ${studioSessionNotIdle("s")} and a.disabled_at is null
 and (u.banned_until is null or u.banned_until<=now()) for update of s`,[adminId,hash])).rows[0];
}
async function reserve(adminId:string,purpose:"login"|"settings"){
 const r=await getPool().query(`insert into private.admin_mfa_attempts(admin_id,purpose,attempts,reset_at)
 values($1,$2,1,now()+interval '10 minutes')
 on conflict(admin_id,purpose) do update set
 attempts=case when private.admin_mfa_attempts.reset_at<=now() then 1 else private.admin_mfa_attempts.attempts+1 end,
 reset_at=case when private.admin_mfa_attempts.reset_at<=now() then excluded.reset_at else private.admin_mfa_attempts.reset_at end
 where private.admin_mfa_attempts.reset_at<=now() or private.admin_mfa_attempts.attempts<$3 returning attempts`,[adminId,purpose,purpose==="login"?5:10]);
 return r.rowCount===1;
}
async function audit(client:PoolClient,adminId:string,action:string){
 await client.query("insert into public.system_platform_audit_log(admin_id,action,entity,entity_id,details) values($1,$2,'admin_security',$1,'{}')",[adminId,action]);
}
export async function adminFactorSatisfied(adminId:string,client?:PoolClient):Promise<boolean>{
 const hash=await sessionHash();if(!hash)return false;
 const r=await (client??getPool()).query(`select 1 from private.sessions s
 join public.system_admins a on a.id=s.user_id and a.disabled_at is null
 left join private.admin_mfa m on m.admin_id=s.user_id and m.enabled_at is not null
 where s.user_id=$1 and s.token_hash=$2 and s.expires_at>now() and ${studioSessionNotIdle("s")}
 and (m.admin_id is null or s.admin_mfa_version=m.version)`,[adminId,hash]);
 return r.rowCount===1;
}
export async function adminFactorStatus(adminId:string){
 const r=await getPool().query("select enabled_at is not null as enabled from private.admin_mfa where admin_id=$1",[adminId]);
 return {enabled:r.rows[0]?.enabled===true,canEnroll:enrollmentAvailable()};
}
async function consumeFactor(client:PoolClient,adminId:string,row:any,code:string){
 if(/^\d{6}$/.test(code)){
  const counter=acceptedCounter(decrypt(row.encrypted_secret,adminId,row.version),code,row.last_counter===null?null:Number(row.last_counter));
  if(counter===null)return false;
  await client.query("update private.admin_mfa set last_counter=$2 where admin_id=$1",[adminId,counter]);return true;
 }
 const recovery=normalizedRecovery(code);
 if(!/^[a-f0-9]{32}$/.test(recovery))return false;
 const r=await client.query("update private.admin_mfa_recovery set used_at=now() where admin_id=$1 and digest=$2 and used_at is null returning digest",[adminId,digest(recovery)]);
 if(r.rowCount===1){await audit(client,adminId,"admin.mfa_recovery_used");return true;}return false;
}
/** Called only after a successful password login. A pending session grants no admin access. */
export async function verifyAdminLoginFactor(adminId:string,code:unknown):Promise<"ok"|"required"|"invalid"|"throttled"|"unavailable">{
 const status=await adminFactorStatus(adminId);
 if(!status.enabled)return "ok";
 if(typeof code!=="string"||!code.trim())return "required";
 if(code.length>80)return "invalid";
 if(!key() && /^\d{6}$/.test(code.trim()))return "unavailable";
 if(!await reserve(adminId,"login"))return "throttled";
 const hash=await sessionHash();if(!hash)return "invalid";
 const client=await getPool().connect();
 try{
  await client.query("begin");const row=await sessionRow(client,adminId,hash);
  if(!row?.enabled_at||!await consumeFactor(client,adminId,row,code.trim())){await client.query("rollback");return "invalid";}
  await client.query("update private.sessions set admin_mfa_version=$2 where token_hash=$1",[hash,row.version]);
  await client.query("commit");return "ok";
 }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
}
export async function manageAdminFactor(adminId:string,input:{action:"begin"|"confirm"|"disable";password:string;code?:string}){
 const hash=await sessionHash();if(!hash)return {status:401,error:"Sign in again."};
 if(!key()&&(input.action!=="disable"||/^\d{6}$/.test(input.code??"")))return {status:503,error:"Two-step verification is not configured."};
 if(input.action!=="disable"&&!enrollmentAvailable())return {status:503,error:"New two-step enrollment is not enabled."};
 if(!await reserve(adminId,"settings"))return {status:429,error:"Too many attempts. Try again in ten minutes."};
 const client=await getPool().connect();
 try{
  await client.query("begin");
  const row=await sessionRow(client,adminId,hash);
  const reject=async(status:number,error:string)=>{await client.query("rollback");return {status,error};};
  if(!row || (row.enabled_at && row.admin_mfa_version!==row.version))return await reject(401,"Sign in again.");
  if(!await verifyPassword(row.password_hash,input.password).catch(()=>false))return await reject(400,"Current password is incorrect.");
  if(input.action==="begin"){
   if(row.enabled_at)return await reject(409,"Two-step verification is already enabled.");
   const secret=base32(randomBytes(20)),version=randomUUID();
   await client.query(`insert into private.admin_mfa(admin_id,version,encrypted_secret,pending_session_hash,pending_expires_at)
    values($1,$2,$3,$4,now()+interval '10 minutes')
    on conflict(admin_id) do update set version=excluded.version,encrypted_secret=excluded.encrypted_secret,pending_session_hash=excluded.pending_session_hash,pending_expires_at=excluded.pending_expires_at
    where private.admin_mfa.enabled_at is null`,[adminId,version,encrypt(secret,adminId,version),hash]);
   await client.query("commit");return {status:200,secret};
  }
  if(input.action==="confirm"){
   if(!row.version||row.enabled_at||row.pending_session_hash!==hash||new Date(row.pending_expires_at)<new Date())return await reject(409,"Start setup again.");
   const counter=acceptedCounter(decrypt(row.encrypted_secret,adminId,row.version),input.code??"",null);
   if(counter===null)return await reject(400,"Enter a valid authenticator code.");
   const codes=Array.from({length:8},recoveryCode);
   await client.query("update private.admin_mfa set enabled_at=now(),last_counter=$2,pending_session_hash=null,pending_expires_at=null where admin_id=$1",[adminId,counter]);
   await client.query("delete from private.admin_mfa_recovery where admin_id=$1",[adminId]);
   for(const code of codes)await client.query("insert into private.admin_mfa_recovery(admin_id,digest) values($1,$2)",[adminId,digest(normalizedRecovery(code))]);
   await client.query("delete from private.sessions where user_id=$1 and token_hash<>$2",[adminId,hash]);
   await client.query("update private.sessions set admin_mfa_version=$2 where token_hash=$1",[hash,row.version]);
   await audit(client,adminId,"admin.mfa_enabled");await client.query("commit");
   return {status:200,recoveryCodes:codes};
  }
  if(!row.enabled_at||!await consumeFactor(client,adminId,row,input.code??""))return await reject(400,"Enter a fresh authenticator or unused recovery code.");
  await client.query("delete from private.admin_mfa where admin_id=$1",[adminId]);
  await client.query("delete from private.sessions where user_id=$1",[adminId]);
  await audit(client,adminId,"admin.mfa_disabled");await client.query("commit");
  return {status:200,disabled:true};
 }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
}
