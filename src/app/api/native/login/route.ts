import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { AuthApi } from "@/lib/db/auth";
import { getPool } from "@/lib/db/pool";
import { issueNativeToken } from "@/lib/native/session-token";
import {checkStudioFactorLocked,factorError,studioPhoneLoginEnabled} from "@/lib/studio-mfa.server";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  if (!nativeOriginAllowed(request)) return Response.json({error:"Forbidden"},{status:403,headers});
  const reply = (error: string, status: number) => Response.json({error}, {status, headers});
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return reply("Unavailable",404);
  try {
    const parsed = await readNativeJson(request);
    if (!parsed.ok) return Response.json({error:"Invalid request"},{status:parsed.status,headers});
    const body = parsed.body;
    const phone=typeof body?.phone==="string"?body.phone:"",email=typeof body?.email==="string"?body.email:"";
    const usePhone=phone.trim().length>0;
    if (!body || (!usePhone&&(typeof body.email !== "string" || !body.email.trim() || body.email.length > 254)) || (usePhone&&phone.length>40) || (body.mfaCode!==undefined&&(typeof body.mfaCode!=="string"||body.mfaCode.length>80)) ||
        typeof body.password !== "string" || !body.password || body.password.length > 1024) return reply("Invalid request",400);
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || undefined;
    let verifiedHash: string | undefined;
    const auth = new AuthApi(null, {verifyOnly:true, ip, onVerifiedCredential: hash => { verifiedHash = hash; }});
    const {data,error} = await auth.signInWithPassword({email:usePhone?"":email,password:body.password,...(usePhone?{phone}:{})});
    if (error || !data.user || !verifiedHash) return reply("Sign-in unsuccessful",error?.status === 429 ? 429 : 401);
    const access = issueNativeToken("access");
    const refresh = issueNativeToken("refresh");
    const client = await getPool().connect();
    try {
    await client.query('BEGIN');
    const identity=await client.query('select id from auth.users where id=$1 and not studio_activation_pending and (banned_until is null or banned_until<=now()) for update',[data.user.id]);
    if(identity.rowCount!==1){await client.query('ROLLBACK');return reply('Sign-in unsuccessful',401);}
    const credential = await client.query('select user_id from private.credentials where user_id=$1 and password_hash=$2 and must_change_password is false for update',[data.user.id,verifiedHash]);
    if (credential.rowCount !== 1) { await client.query('ROLLBACK'); return reply('Sign-in unsuccessful',401); }
    const factor=await checkStudioFactorLocked(client,data.user.id,body.mfaCode);
    if(factor.status!=="ok"){await client.query('COMMIT');const e=factorError(factor.status);return Response.json({error:e.message,code:e.code},{status:e.status,headers});}
    const {rows} = await client.query(
      `insert into private.native_device_sessions(user_id,shop_id,access_digest,refresh_digest,access_expires_at,refresh_expires_at,studio_mfa_version)
       select p.id,p.shop_id,$2,$3,$4,$5,$6 from public.profiles p
       join public.shops sh on sh.id=p.shop_id
       join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id
       join auth.users u on u.id=p.id
       join private.credentials c on c.user_id=p.id
       where p.id=$1 and p.is_active is true and sh.suspended_at is null
       and m.status='active' and m.role=p.role and p.role in ('madam','staff','trainer','trainee')
       and c.must_change_password is false and not u.studio_activation_pending and (u.banned_until is null or u.banned_until<=now())
       returning id`,
      [data.user.id,access.digest,refresh.digest,access.expiresAt,refresh.expiresAt,factor.version]
    );
    if(rows.length !== 1) { await client.query("ROLLBACK"); return reply("Studio access unavailable",403); }
    await client.query("COMMIT");
    return Response.json({accessToken:access.token,refreshToken:refresh.token,accessExpiresAt:access.expiresAt,refreshExpiresAt:refresh.expiresAt},{headers});
    } catch (error) { await client.query("ROLLBACK").catch(()=>{}); throw error; }
    finally { client.release(); }
  } catch { return reply("Unavailable",503); }
}

export async function GET(request:Request){
 const headers=nativeHeaders(request);
 if(!nativeOriginAllowed(request))return Response.json({error:"Forbidden"},{status:403,headers});
 if(process.env.SEW_NATIVE_AUTH_ENABLED!=="1")return Response.json({error:"Unavailable"},{status:404,headers});
 return Response.json({phoneLogin:studioPhoneLoginEnabled()},{headers});
}
export const OPTIONS = nativePreflight;
