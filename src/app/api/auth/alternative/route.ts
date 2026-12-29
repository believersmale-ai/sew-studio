import { NextResponse } from "next/server";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { authConfig, passkeyPilotEligible } from "@/lib/alternative-auth/config";
import { googleStart } from "@/lib/alternative-auth/google";
import {pendingGoogleSignup,clearGoogleSignup} from "@/lib/alternative-auth/google-signup";
import { passkeyStart, passkeyFinish } from "@/lib/alternative-auth/passkeys";
import { inTransaction, passwordProof, requireProof, reserveAttempt } from "@/lib/alternative-auth/storage";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
const fail=()=>reply({error:"Could not complete sign-in. Use your password or try again."},400);
async function readBody(request: Request): Promise<Record<string,unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new Error("unavailable");
  const limit=64*1024, size=Number(request.headers.get("content-length")||0);
  if(size>limit) throw new Error("unavailable");
  const reader=request.body?.getReader();
  if(!reader) throw new Error("unavailable");
  const parts:Uint8Array[]=[];let count=0;
  for(;;){
    const {value,done}=await reader.read();if(done)break;
    count+=value.length;if(count>limit){await reader.cancel();throw new Error("unavailable");}
    parts.push(value);
  }
  const parsed=JSON.parse(Buffer.concat(parts).toString("utf8"));
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("unavailable");
  return parsed;
}
export async function GET(request: Request) {
  const cfg=authConfig();
  if(new URL(request.url).searchParams.get("signup")==="1"){try{return reply({googleRegistration:cfg.googleRegistration,email:await pendingGoogleSignup()});}catch{return reply({googleRegistration:false,email:null});}}
  if(new URL(request.url).searchParams.get("manage")!=="1")
    return reply({google:cfg.google,passkeys:cfg.passkeys});
  if(!cfg.google&&!cfg.passkeys) return reply({google:false,passkeys:false});
  try{
    const tenant=await getTenant();
    if(!tenant)return reply({error:"Sign in first."},401);
    const {rows}=await getPool().query(
      `select l.google_sub is not null as linked, coalesce(l.credential_version=encode(digest(c.password_hash,'sha256'),'hex'),false) as current
       from private.credentials c left join private.studio_google_links l on l.user_id=c.user_id where c.user_id=$1`,[tenant.userId]);
    const passkeys=await getPool().query(
      `select p.credential_id as id,p.created_at as "createdAt",p.last_used_at as "lastUsedAt",
       p.credential_version=encode(digest(c.password_hash,'sha256'),'hex') as current
       from private.studio_passkeys p join private.credentials c on c.user_id=p.user_id where p.user_id=$1 order by p.created_at desc`,[tenant.userId]);
    return reply({google:cfg.google,passkeys:cfg.passkeys&&passkeyPilotEligible(tenant.userId),linked:!!rows[0]?.linked,googleCurrent:!!rows[0]?.current,keys:cfg.passkeys?passkeys.rows:[]});
  } catch {return reply({error:"Sign-in settings unavailable."},503);}
}
export async function POST(request: Request) {
  const cfg=authConfig();
  if (!cfg.google&&!cfg.passkeys)return reply({error:"Unavailable."},404);
  // CSRF protection and canonical host. The browser supplies Origin, not data
  // in the JSON body. Native embedded flows are not enabled by this route.
  if(request.headers.get("origin")!==cfg.origin || request.headers.get("sec-fetch-site")==="cross-site")return reply({error:"Forbidden."},403);
  try {
    if(!await reserveAttempt(request))return reply({error:"Too many attempts. Please try again later."},429);
    const b=await readBody(request);
    switch(b.action){
      case "google-login": if(!cfg.google)break; return reply({url:await googleStart()});
      case "google-register": if(!cfg.googleRegistration)break; return reply({url:await googleStart(undefined,true)});
      case "google-register-cancel": if(!cfg.googleRegistration)break;await clearGoogleSignup();return reply({ok:true});
      case "google-link": if(!cfg.google)break; return reply({url:await googleStart(await passwordProof(request,b.password))});
      case "passkey-login": if(!cfg.passkeys)break; return reply(await passkeyStart());
      case "passkey-enroll": if(!cfg.passkeys)break; return reply(await passkeyStart(await passwordProof(request,b.password)));
      case "passkey-login-finish": if(!cfg.passkeys)break; {const completed=await passkeyFinish(b.state,b.response,false);return reply({ok:true,mfaRequired:completed?.mfaRequired===true});}
      case "passkey-enroll-finish": if(!cfg.passkeys)break; await passkeyFinish(b.state,b.response,true);return reply({ok:true});
      case "google-unlink":
      case "passkey-remove": {
        if(b.action==="google-unlink"&&!cfg.google || b.action==="passkey-remove"&&!cfg.passkeys)break;
        const proof=await passwordProof(request,b.password);
        await inTransaction(async db=>{
          await requireProof(db,proof);
          if(b.action==="google-unlink")await db.query("delete from private.studio_google_links where user_id=$1",[proof.user_id]);
          else {
            if(typeof b.id!=="string"||!b.id.match(/^[A-Za-z0-9_-]{1,1024}$/))throw new Error("unavailable");
            await db.query("delete from private.studio_passkeys where user_id=$1 and credential_id=$2",[proof.user_id,b.id]);
          }
          // Revocation also retires other existing web sessions, including
          // sessions issued by the credential just removed.
          await db.query("delete from private.sessions where user_id=$1 and token_hash<>$2",[proof.user_id,proof.session_hash]);
          await db.query("delete from private.studio_auth_intents where user_id=$1",[proof.user_id]);
        });
        return reply({ok:true});
      }
    }
    return fail();
  } catch { return fail(); }
}
