import { createHash } from "node:crypto";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { authConfig, GOOGLE_CALLBACK } from "./config";
import {stageGoogleSignup} from "./google-signup";
import { consumeIntent, inTransaction, intentProof, lockAccount, newSession, requireProof, startIntent, token, writeSession } from "./storage";

function client() {
  const c = authConfig();
  if (!c.google || !c.googleId || !c.googleSecret) throw new Error("unavailable");
  return new OAuth2Client(c.googleId,c.googleSecret,GOOGLE_CALLBACK);
}
export async function googleStart(proof?: Awaited<ReturnType<typeof import("./storage").passwordProof>>, registration=false) {
  if(registration&&(!authConfig().googleRegistration||proof))throw Error("unavailable");
  const oauth=client(), nonce=token(), verifier=token();
  const state=await startIntent(registration?"google-register":proof?"google-link":"google-login",nonce,verifier,proof);
  return oauth.generateAuthUrl({
    scope:["openid","email"], access_type:"online", prompt:"select_account",
    redirect_uri:GOOGLE_CALLBACK, state, nonce,
    code_challenge:createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method:CodeChallengeMethod.S256,
  });
}
export async function googleFinish(state: string | null, code: string | null) {
  const oauth=client();
  const intent=await consumeIntent(state,["google-login","google-link","google-register"]);
  if (!code || code.length>4096 || !intent.verifier) throw new Error("unavailable");
  const { tokens }=await oauth.getToken({code,codeVerifier:intent.verifier,redirect_uri:GOOGLE_CALLBACK});
  if (!tokens.id_token) throw new Error("unavailable");
  const ticket=await oauth.verifyIdToken({idToken:tokens.id_token,audience:authConfig().googleId!});
  const p=ticket.getPayload();
  if (!p || p.nonce!==intent.challenge || p.email_verified!==true || !p.email || !p.sub || p.sub.length>255 ||
      p.exp<=Math.floor(Date.now()/1000) || (p.azp && p.azp!==authConfig().googleId) ||
      !["accounts.google.com","https://accounts.google.com"].includes(p.iss)) throw new Error("unavailable");
  const sub=p.sub, email=p.email.toLowerCase().trim();
  if(intent.kind==="google-register"){
    // Without a verified Gmail or Workspace identity, Google email_verified
    // is not by itself current mailbox ownership. No such accounts are registered here.
    if(!/@gmail\.com$|@googlemail\.com$/.test(email)&&!p.hd)throw Error("unavailable");
    await stageGoogleSignup(sub,email);return "registration-verified";
  }
  if(intent.kind==="google-link") {
    await inTransaction(async db=>{
      const proof=intentProof(intent), acct=await requireProof(db,proof);
      if (acct.email.toLowerCase().trim()!==email) throw new Error("unavailable");
      const result=await db.query(
        `insert into private.studio_google_links(user_id,google_sub,credential_version)
         values ($1,$2,$3) on conflict(user_id) do update set credential_version=excluded.credential_version,linked_at=now()
         where private.studio_google_links.google_sub=excluded.google_sub returning user_id`,
         [proof.user_id,sub,acct.version]);
      if (result.rowCount!==1) throw new Error("unavailable");
    });
    return "linked";
  }
  const session=await inTransaction(async db=>{
    const found=await db.query("select user_id from private.studio_google_links where google_sub=$1",[sub]);
    if (found.rowCount!==1) throw new Error("unavailable");
    const uid=String(found.rows[0].user_id), acct=await lockAccount(db,uid);
    const link=await db.query("select credential_version from private.studio_google_links where google_sub=$1 and user_id=$2 for update",[sub,uid]);
    if (link.rowCount!==1 || link.rows[0].credential_version!==acct.version || acct.email.toLowerCase().trim()!==email)
      throw new Error("unavailable");
    return newSession(db,uid);
  });
  await writeSession(session.token);
  return session.pending?"mfa-required":"signed-in";
}
