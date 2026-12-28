import type {PoolClient} from "pg";
import {cookies} from "next/headers";
import {getPool} from "../db/pool";
import {authConfig} from "./config";
import {cookieOptions,sha,token,inTransaction} from "./storage";
export const GOOGLE_SIGNUP_COOKIE="__Host-sew_google_signup";
const valid=(value:unknown):value is string=>typeof value==="string"&&/^[A-Za-z0-9_-]{43}$/.test(value);
export async function stageGoogleSignup(sub:string,email:string){
 if(!authConfig().googleRegistration||!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("unavailable");
 const proof=token();
 await inTransaction(async db=>{
  // No implicit linking or account creation from a provider callback.
  const collision=await db.query(`select 1 from auth.users where public.normalize_email(email)=public.normalize_email($1)
 union all select 1 from private.studio_google_links where google_sub=$2 limit 1`,[email,sub]);
  if(collision.rowCount)throw Error("unavailable");
  await db.query("delete from private.studio_google_signup_tickets where expires_at<=now()");
  await db.query(`insert into private.studio_google_signup_tickets(token_hash,google_sub,email,expires_at) values($1,$2,$3,now()+interval '15 minutes')
 on conflict(google_sub) do update set token_hash=excluded.token_hash,email=excluded.email,expires_at=excluded.expires_at`,[sha(proof),sub,email]);
 });
 (await cookies()).set(GOOGLE_SIGNUP_COOKIE,proof,{...cookieOptions,maxAge:900});
}
export async function pendingGoogleSignup(){
 if(!authConfig().googleRegistration)return null;
 const proof=(await cookies()).get(GOOGLE_SIGNUP_COOKIE)?.value;
 if(!valid(proof))return null;
 const r=await getPool().query("select email from private.studio_google_signup_tickets where token_hash=$1 and expires_at>now()",[sha(proof)]);
 return r.rows[0]?.email?String(r.rows[0].email):null;
}
export async function googleSignupProof(){
 if(!authConfig().googleRegistration)throw Error("unavailable");
 const proof=(await cookies()).get(GOOGLE_SIGNUP_COOKIE)?.value;
 if(!valid(proof))throw Error("unavailable");return proof;
}
/** In normal studio/account provisioning transaction, after identity creation. */
export async function consumeGoogleSignup(client:PoolClient,proof:string,email:string,userId:string){
 if(!authConfig().googleRegistration||!valid(proof))throw Error("unavailable");
 await client.query("select pg_advisory_xact_lock(hashtextextended(public.normalize_email($1),98234))",[email]);
 const {rows}=await client.query("delete from private.studio_google_signup_tickets where token_hash=$1 and email=$2 and expires_at>now() returning google_sub",[sha(proof),email]);
 if(rows.length!==1)throw Error("unavailable");
 const collision=await client.query("select 1 from auth.users where id<>$1 and public.normalize_email(email)=public.normalize_email($2) limit 1",[userId,email]);
 if(collision.rowCount)throw Error("unavailable");
 const inserted=await client.query(`insert into private.studio_google_links(user_id,google_sub,credential_version)
 select user_id,$2,encode(digest(password_hash,'sha256'),'hex') from private.credentials where user_id=$1 returning user_id`,[userId,rows[0].google_sub]);
 if(inserted.rowCount!==1)throw Error("unavailable");
}
export async function clearGoogleSignup(){(await cookies()).set(GOOGLE_SIGNUP_COOKIE,"",{...cookieOptions,maxAge:0});}
