import { generateRegistrationOptions, generateAuthenticationOptions, verifyRegistrationResponse, verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON, AuthenticationResponseJSON } from "@simplewebauthn/server";
import { getPool } from "@/lib/db/pool";
import { authConfig, passkeyPilotEligible } from "./config";
import { consumeIntent, handle, inTransaction, intentProof, lockAccount, newSession, requireProof, startIntent, writeSession } from "./storage";

type Proof=Awaited<ReturnType<typeof import("./storage").passwordProof>>;
export async function passkeyStart(proof?: Proof) {
  const c=authConfig();
  if(!c.passkeys) throw new Error("unavailable");
  if(proof){
    if(!passkeyPilotEligible(proof.user_id))throw new Error("unavailable");
    const {email}=await inTransaction(db=>requireProof(db,proof));
    const {rows}=await getPool().query("select credential_id from private.studio_passkeys where user_id=$1",[proof.user_id]);
    if(rows.length>=10) throw new Error("unavailable");
    const options=await generateRegistrationOptions({
      rpName:"Sewsiness",rpID:c.rpID,userName:email,userID:handle(proof.user_id),
      attestationType:"none",timeout:120000,excludeCredentials:rows.map(r=>({id:r.credential_id})),
      authenticatorSelection:{residentKey:"required",userVerification:"required"},
      supportedAlgorithmIDs:[-7,-257],
    });
    const state=await startIntent("passkey-enroll",options.challenge,null,proof);
    return {state,options};
  }
  const options=await generateAuthenticationOptions({rpID:c.rpID,userVerification:"required",timeout:120000});
  const state=await startIntent("passkey-login",options.challenge,null);
  return {state,options};
}
function isObject(value: unknown): value is Record<string,unknown> {
  return typeof value==="object" && value!==null && !Array.isArray(value);
}
export async function passkeyFinish(state: unknown, response: unknown, enrollment: boolean) {
  const c=authConfig();
  if(!c.passkeys) throw new Error("unavailable");
  const intent=await consumeIntent(state,[enrollment?"passkey-enroll":"passkey-login"]);
  if(!isObject(response)||typeof response.id!=="string"||!response.id.match(/^[A-Za-z0-9_-]{1,1024}$/)) throw new Error("unavailable");
  if(enrollment){
    const proof=intentProof(intent);
    if(!passkeyPilotEligible(proof.user_id))throw new Error("unavailable");
    const verified=await verifyRegistrationResponse({response:response as unknown as RegistrationResponseJSON,
      expectedChallenge:intent.challenge,expectedOrigin:c.origin,expectedRPID:c.rpID,requireUserVerification:true});
    if(!verified.verified || !verified.registrationInfo.userVerified) throw new Error("unavailable");
    const info=verified.registrationInfo, credential=info.credential;
    await inTransaction(async db=>{
      if(!passkeyPilotEligible(proof.user_id))throw new Error("unavailable");
      const acct=await requireProof(db,proof);
      const count=await db.query("select count(*)::int as n from private.studio_passkeys where user_id=$1",[proof.user_id]);
      if(count.rows[0].n>=10) throw new Error("unavailable");
      await db.query(
       `insert into private.studio_passkeys(credential_id,user_id,public_key,counter,credential_version,device_type,backed_up)
        values($1,$2,$3,$4,$5,$6,$7)`,
        [credential.id,proof.user_id,Buffer.from(credential.publicKey),credential.counter,acct.version,info.credentialDeviceType,info.credentialBackedUp]);
    });
    return;
  }
  const assertion=response as unknown as AuthenticationResponseJSON;
  const value=await inTransaction(async db=>{
    const found=await db.query("select user_id from private.studio_passkeys where credential_id=$1",[assertion.id]);
    if(found.rowCount!==1) throw new Error("unavailable");
    const uid=String(found.rows[0].user_id);
    if(!passkeyPilotEligible(uid))throw new Error("unavailable");
    const acct=await lockAccount(db,uid);
    const {rows}=await db.query("select * from private.studio_passkeys where user_id=$1 and credential_id=$2 for update",[uid,assertion.id]);
    if(rows.length!==1 || rows[0].credential_version!==acct.version || assertion.response?.userHandle!==handle(uid).toString("base64url")) throw new Error("unavailable");
    const r=rows[0];
    const result=await verifyAuthenticationResponse({response:assertion,expectedChallenge:intent.challenge,
      expectedOrigin:c.origin,expectedRPID:c.rpID,requireUserVerification:true,
      credential:{id:r.credential_id,publicKey:new Uint8Array(r.public_key),counter:Number(r.counter)}});
    if(!result.verified || !result.authenticationInfo.userVerified ||
       result.authenticationInfo.credentialDeviceType!==r.device_type) throw new Error("unavailable");
    await db.query("update private.studio_passkeys set counter=$2,backed_up=$3,last_used_at=now() where credential_id=$1",
      [assertion.id,result.authenticationInfo.newCounter,result.authenticationInfo.credentialBackedUp]);
    return newSession(db,uid);
  });
  await writeSession(value.token);
  return {mfaRequired:value.pending};
}
