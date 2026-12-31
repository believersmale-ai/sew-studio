import {publicCommercialStatus} from "@/lib/commercial-payments/release";
import {readiness as paymentReadiness} from "@/lib/payment-readiness/policy";
import {internalTestStudioIds} from "@/lib/internal-test-studios";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {hash as argonHash,verify as argonVerify} from "@node-rs/argon2";
import type {PoolClient} from "pg";
import {getPool} from "@/lib/db/pool";
import {configuredKey,createAuthenticatorSecret,createRecoveryCode,freshCounter,openAuthenticatorSecret,recoveryDigest,sealAuthenticatorSecret} from "@/lib/studio-security-primitives";
import {activeStudioFactor,checkStudioFactorLocked} from "@/lib/studio-mfa.server";
export const enabled=()=>process.env.SEW_BUSINESS_PORTAL_ENABLED==="1";
const cookieName=()=>process.env.NODE_ENV==="production"?"__Host-sew_business_session":"sew_business_session";
export const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const token=()=>randomBytes(32).toString("base64url");
const valid=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v);
export function cookie(v:string,clear=false){return cookieName()+"="+v+"; HttpOnly; SameSite=Strict; Path=/; Max-Age="+(clear?0:28800)+(process.env.NODE_ENV==="production"?"; Secure":"");}
export function readCookie(req:Request){const n=cookieName()+"=",parts=(req.headers.get("cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(n));return parts.length===1&&valid(parts[0].slice(n.length))?parts[0].slice(n.length):null;}
type Result={status:number;body:Record<string,unknown>;token?:string};
const deny=():Result=>({status:401,body:{error:"Sign-in or activation unsuccessful."}});
const fail=():Result=>({status:503,body:{error:"Business access unavailable."}});
async function tx<T>(f:(c:PoolClient)=>Promise<T>):Promise<T>{const c=await getPool().connect();try{await c.query("begin");const r=await f(c);await c.query("commit");return r;}catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{c.release();}}
async function reserve(c:PoolClient,key:string,max:number){return (await c.query(`insert into private.business_attempts(key,attempts,reset_at) values($1,1,now()+interval '10 minutes') on conflict(key) do update set attempts=case when private.business_attempts.reset_at<=now() then 1 else private.business_attempts.attempts+1 end,reset_at=case when private.business_attempts.reset_at<=now() then excluded.reset_at else private.business_attempts.reset_at end where private.business_attempts.reset_at<=now() or private.business_attempts.attempts<$2 returning key`,[key,max])).rowCount===1;}
async function allowAttempt(key:string){return tx(async c=>{await c.query("delete from private.business_attempts where key in(select key from private.business_attempts where reset_at<now()-interval '1 day' limit 100)");return await reserve(c,"global",300)&&await reserve(c,key,8);});}
type Account={user_id:string;linked_user_id:string|null;email:string;display_name:string;membership_version:string;status:string;independent_password_hash:string|null;independent_factor_version:string|null;independent_factor_secret:string|null;independent_last_counter:string|null};
const independentKeys=()=>{if(process.env.SEW_BUSINESS_INDEPENDENT_PRINCIPAL_ENABLED!=="1")return null;const a=configuredKey("BUSINESS_MFA_ENCRYPTION_KEY"),b=configuredKey("BUSINESS_MFA_RECOVERY_HMAC_KEY");const shared=[configuredKey("STUDIO_MFA_ENCRYPTION_KEY"),configuredKey("STUDIO_MFA_RECOVERY_HMAC_KEY"),configuredKey("ADMIN_MFA_ENCRYPTION_KEY")];return a&&b&&!a.equals(b)&&!shared.some(k=>k&&(a.equals(k)||b.equals(k)))?{encryption:a,recovery:b}:null;};
async function currentIdentity(c:PoolClient,a:Account){
 if(!a.linked_user_id)return independentKeys()&&a.independent_password_hash&&a.independent_factor_version?{passwordHash:a.independent_password_hash,factorVersion:a.independent_factor_version,kind:"independent" as const}:null;
 const users=(await c.query("select id,studio_activation_pending,banned_until from auth.users where lower(email)=$1 for update",[a.email])).rows;
 if(users.length!==1||users[0].id!==a.linked_user_id||users[0].studio_activation_pending||users[0].banned_until&&new Date(users[0].banned_until)>new Date())return null;
 // Existing System Admin identities, including disabled administrators, are never
 // silently converted or given business access. Require explicit role separation.
 if((await c.query("select id from public.system_admins where id=$1",[a.linked_user_id])).rowCount)return null;
 const cred=(await c.query("select password_hash,must_change_password from private.credentials where user_id=$1 for update",[a.linked_user_id])).rows[0];if(!cred||cred.must_change_password)return null;
 const factor=await activeStudioFactor(c,a.linked_user_id);if(!factor)return null; // mandatory enrolled factor for this restricted foundation
 return {passwordHash:String(cred.password_hash),factorVersion:factor.version,kind:"linked" as const};
}
let dummy:Promise<string>|null=null;
async function verify(h:string|null,p:string){const ok=await argonVerify(h??await(dummy??=argonHash("not-a-real-credential")),p).catch(()=>false);return !!h&&ok;}
async function audit(c:PoolClient,id:string,action:string,p?:string,v?:number){await c.query("insert into private.business_audit(account_id,action,proposal_id,proposal_version) values($1,$2,$3,$4)",[id,action,p??null,v??null]);}
async function issue(c:PoolClient,a:Account,passwordHash:string,version:string,kind:"linked"|"independent",activated:boolean):Promise<Result>{
 const raw=token();await c.query("insert into private.business_sessions(token_hash,account_id,membership_version,credential_sha,studio_mfa_version,factor_kind,expires_at) values($1,$2,$3,$4,$5,$6,now()+interval '8 hours')",[hash(raw),a.user_id,a.membership_version,hash(passwordHash),version,kind]);await audit(c,a.user_id,activated?"activated":"signed-in");return {status:200,body:{ok:true},token:raw};
}
async function independentActivate(b:Record<string,unknown>):Promise<Result>{
 const keys=independentKeys();if(!keys||!valid(b.invitation)||typeof b.email!=="string"||b.email.trim().length>254||!/^\S+@\S+\.\S+$/.test(b.email.trim()))return deny();
 const email=b.email.trim().toLowerCase(),invite=b.invitation,complete=b.action==="activate-independent-complete";
 if(complete?(!valid(b.setupToken)||typeof b.code!=="string"||!/^\d{6}$/.test(b.code)):typeof b.password!=="string"||b.password.length<14||b.password.length>1024)return deny();
 if(!await allowAttempt("independent-invite:"+hash(email)))return {status:429,body:{error:"Try again later."}};
 return tx(async c=>{
  const a=(await c.query("select * from private.business_accounts where email=$1 and status='pending' and linked_user_id is null for update",[email])).rows[0] as Account|undefined;if(!a)return deny();
  const i=(await c.query("select * from private.business_invites where account_id=$1 and token_hash=$2 and consumed_at is null and revoked_at is null and expires_at>now() and verified_recipient is not null and recipient_verified_at is not null for update",[a.user_id,hash(invite)])).rows[0];if(!i)return deny();
  if(!complete){
   const nonce=token(),version=randomUUID(),secret=createAuthenticatorSecret(),credential=await argonHash(b.password as string);
   await c.query("update private.business_invites set pending_hash=$2,pending_expires_at=least(expires_at,now()+interval '10 minutes'),pending_password_hash=$3,pending_factor_version=$4,pending_factor_secret=$5 where account_id=$1",[a.user_id,hash(nonce),credential,version,sealAuthenticatorSecret(secret,a.user_id,version,keys.encryption)]);
   return {status:200,body:{enrollmentRequired:true,setupToken:nonce,authenticatorSecret:secret}};
  }
  if(i.pending_hash!==hash(b.setupToken as string)||!i.pending_expires_at||new Date(i.pending_expires_at)<=new Date()||!i.pending_factor_version||!i.pending_factor_secret||!i.pending_password_hash)return deny();
  const counter=freshCounter(openAuthenticatorSecret(i.pending_factor_secret,a.user_id,i.pending_factor_version,keys.encryption),b.code as string,null);if(counter===null)return deny();
  const used=await c.query("update private.business_invites set consumed_at=now(),pending_hash=null,pending_expires_at=null,pending_password_hash=null,pending_factor_version=null,pending_factor_secret=null where account_id=$1 and consumed_at is null and revoked_at is null and expires_at>now() returning account_id",[a.user_id]);if(used.rowCount!==1)throw Error("Invitation unavailable");
  await c.query("update private.business_accounts set status='active',activated_at=now(),independent_password_hash=$2,independent_factor_version=$3,independent_factor_secret=$4,independent_last_counter=$5 where user_id=$1",[a.user_id,i.pending_password_hash,i.pending_factor_version,i.pending_factor_secret,counter]);
  const codes=Array.from({length:8},createRecoveryCode);for(const code of codes)await c.query("insert into private.business_recovery_codes(account_id,digest) values($1,$2)",[a.user_id,recoveryDigest(code,a.user_id,i.pending_factor_version,keys.recovery)]);
  const result=await issue(c,a,i.pending_password_hash,i.pending_factor_version,"independent",true);result.body.recoveryCodes=codes;return result;
 });
}
async function independentFactor(c:PoolClient,a:Account,code:string){
 const k=independentKeys();if(!k||!a.independent_factor_version||!a.independent_factor_secret||!await reserve(c,"independent-factor:"+a.user_id,5))return false;
 if(/^\d{6}$/.test(code.trim())){const counter=freshCounter(openAuthenticatorSecret(a.independent_factor_secret,a.user_id,a.independent_factor_version,k.encryption),code.trim(),a.independent_last_counter===null?null:Number(a.independent_last_counter));if(counter===null)return false;await c.query("update private.business_accounts set independent_last_counter=$2 where user_id=$1",[a.user_id,counter]);return true;}
 const recovered=recoveryDigest(code,a.user_id,a.independent_factor_version,k.recovery);if(!recovered)return false;
 const r=await c.query("update private.business_recovery_codes set used_at=now() where account_id=$1 and digest=$2 and used_at is null returning digest",[a.user_id,recovered]);if(r.rowCount!==1)return false;await audit(c,a.user_id,"independent-recovery-code-used");return true;
}
export async function signIn(b:Record<string,unknown>):Promise<Result>{
 if(!enabled())return {status:404,body:{error:"Unavailable"}};
 if(b.action==="activate-independent-start"||b.action==="activate-independent-complete")return independentActivate(b);
 const activate=b.action==="activate";if(!activate&&b.action!=="login")return deny();
 if(typeof b.email!=="string"||b.email.trim().length>254||!/^\S+@\S+\.\S+$/.test(b.email.trim())||typeof b.password!=="string"||!b.password||b.password.length>1024||b.code!==undefined&&(typeof b.code!=="string"||b.code.length>80)||activate&&!valid(b.invitation))return deny();
 const email=b.email.trim().toLowerCase(),password=b.password,code=b.code,inv=b.invitation;
 if(!await allowAttempt("account:"+hash(email)))return {status:429,body:{error:"Try again later."}};
 return tx(async c=>{
  const a=(await c.query("select * from private.business_accounts where email=$1 and status=$2 for update",[email,activate?"pending":"active"])).rows[0] as Account|undefined;
  if(!a){await verify(null,password);return deny();}
  const i=await currentIdentity(c,a);if(!await verify(i?.passwordHash??null,password)||!i)return deny();
  if(activate&&i.kind!=="linked")return deny();
  if(activate){const q=await c.query("select account_id from private.business_invites where account_id=$1 and token_hash=$2 and consumed_at is null and revoked_at is null and expires_at>now() for update",[a.user_id,hash(inv as string)]);if(q.rowCount!==1)return deny();}
  if(typeof code!=="string"||!code.trim())return {status:428,body:{code:"factor_required",error:"Enter an authenticator or unused recovery code."}};
  if(i.kind==="independent"){if(!await independentFactor(c,a,code))return deny();return issue(c,a,i.passwordHash,i.factorVersion,"independent",false);}
  if(!a.linked_user_id)return deny();const f=await checkStudioFactorLocked(c,a.linked_user_id,code);if(f.status!=="ok"||f.version!==i.factorVersion)return deny();
  if(activate){const used=await c.query("update private.business_invites set consumed_at=now() where account_id=$1 and token_hash=$2 and consumed_at is null and revoked_at is null and expires_at>now() returning account_id",[a.user_id,hash(inv as string)]);if(used.rowCount!==1)throw Error("Invitation unavailable");await c.query("update private.business_accounts set status='active',activated_at=now() where user_id=$1",[a.user_id]);}
  return issue(c,a,i.passwordHash,i.factorVersion,"linked",activate);
 });
}
async function session(c:PoolClient,raw:string|null){
 if(!enabled()||!valid(raw))return null;
 const h=hash(raw),row=(await c.query("select account_id from private.business_sessions where token_hash=$1",[h])).rows[0];if(!row)return null;
 const a=(await c.query("select * from private.business_accounts where user_id=$1 and status='active' for update",[row.account_id])).rows[0] as Account|undefined;if(!a)return null;
 const s=(await c.query("select * from private.business_sessions where token_hash=$1 and account_id=$2 and revoked_at is null and expires_at>now() and last_activity_at>now()-interval '20 minutes' for update",[h,a.user_id])).rows[0];if(!s||s.membership_version!==a.membership_version)return null;
 const i=await currentIdentity(c,a);if(!i||s.credential_sha!==hash(i.passwordHash)||s.studio_mfa_version!==i.factorVersion||s.factor_kind!==i.kind)return null;
 return {id:a.user_id,displayName:a.display_name,hash:h};
}
export async function activity(raw:string|null,logout:boolean){return tx(async c=>{if(logout){if(!valid(raw))return true;const s=await session(c,raw);await c.query("update private.business_sessions set revoked_at=coalesce(revoked_at,now()) where token_hash=$1",[hash(raw)]);if(s)await audit(c,s.id,"signed-out");return true;}const s=await session(c,raw);if(!s)return false;await c.query("update private.business_sessions set last_activity_at=now() where token_hash=$1",[s.hash]);return true;});}
const suppress=(n:number)=>n===0||n>=5?n:null;
export async function overview(raw:string|null){const result=await tx(async c=>{const sessionInfo=await session(c,raw);if(!sessionInfo)return null;
 const internalIds=internalTestStudioIds(process.env.SEW_INTERNAL_TEST_STUDIO_IDS);
 const {rows:[studios]}=await c.query(`select count(*)::int total,count(*) filter(where suspended_at is null)::int active,count(*) filter(where suspended_at is null and plan='trial' and trial_ends_at>now())::int current_trials,count(*) filter(where suspended_at is null and plan in ('starter','pro','enterprise'))::int assigned_paid from public.shops where not (id=any($1::uuid[]))`,[internalIds]);
 const revenue=(await c.query(`select currency,case when count(distinct shop_id) filter(where paid_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')>=5 then sum(amount_minor) filter(where paid_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')::text end as current_minor,case when count(distinct shop_id) filter(where paid_at<date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')>=5 then sum(amount_minor) filter(where paid_at<date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')::text end previous_minor from private.subscription_payments where paid_at<=now() and paid_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'-interval '1 month' and (plan='academy' or shop_id is null or not (shop_id=any($1::text[]))) group by currency order by currency`,[internalIds])).rows;
 const {rows:[a]}=await c.query(`select (select count(*)::int from public.academy_courses where published) courses,(select count(distinct e.learner_id)::int from public.academy_enrollments e join public.academy_courses c on c.id=e.course_id where c.published) learners,(select count(distinct e.learner_id)::int from public.academy_enrollments e join public.academy_courses c on c.id=e.course_id where c.published and e.completed_at is not null) completed,(select count(*)::int from public.academy_lessons l join public.academy_courses c on c.id=l.course_id where c.published) lessons,(select count(*)::int from public.academy_certificates e join public.academy_courses c on c.id=e.course_id where c.published) certificates`);
 const proposals=(await c.query("select id,category,title,summary,status,version from private.business_proposals order by created_at desc limit 100")).rows;
 return {paymentReadiness:paymentReadiness(),displayName:sessionInfo.displayName,reportingPeriod:new Date().toISOString().slice(0,7),studios,recordedRevenue:revenue,trialConversion:null,revenueGrowth:null,academy:{courses:a.courses,learners:suppress(a.learners),completed:suppress(a.completed),lessons:a.lessons,certificates:suppress(a.certificates),trainerPerformance:null},proposals,supportThemes:null,compliance:{registration:"Unverified",legalReview:"Unverified",operations:"Review required"}};
});return result?{...result,commercialStatus:await publicCommercialStatus()}:null;}
export async function decision(raw:string|null,b:Record<string,unknown>):Promise<Result>{
 if(typeof b.id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(b.id)||!Number.isSafeInteger(b.version)||!["supported","revision_requested"].includes(String(b.decision))||typeof b.reason!=="string"||!b.reason.trim()||b.reason.length>500)return {status:400,body:{error:"Invalid decision."}};
 return tx(async c=>{const s=await session(c,raw);if(!s)return deny();const r=await c.query("update private.business_proposals set status=$2,version=version+1,decided_at=now(),decided_by=$3,decision_reason=$4 where id=$1 and version=$5 and status='pending' returning version",[b.id,b.decision,s.id,(b.reason as string).trim(),b.version]);if(r.rowCount!==1)return {status:409,body:{error:"Already reviewed or unavailable."}};await audit(c,s.id,"proposal-decision",b.id as string,r.rows[0].version);return {status:200,body:{ok:true}};});
}
