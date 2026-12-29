// Integration with actual local Postgres, actual auth handlers and virtual
// WebAuthn authenticator, plus locally signed OIDC ID tokens. Never contacts
// Google or any production account, even when production flags are set.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const {AsyncLocalStorage}=require("node:async_hooks");
const {randomUUID,randomBytes,createHash,generateKeyPairSync,sign}=require("node:crypto");
const {Pool}=require("pg");
const {hash}=require("@node-rs/argon2");
const {chromium}=require("playwright");
const google=require("google-auth-library");
const ROOT=path.resolve(__dirname,"..");
const ORIGIN="https://www.sewsiness.com";
const PW="Fixture-only-password-123!";
const cookieScope=new AsyncLocalStorage(), files=new Map();
const keyPair=generateKeyPairSync("rsa",{modulusLength:2048});
const publicKey=keyPair.publicKey.export({type:"spki",format:"pem"});
const sha=v=>createHash("sha256").update(v).digest("hex");
const base=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
let googleToken,expectedVerifier;
class FixtureGoogle extends google.OAuth2Client {
  async getToken(opts){
    assert.equal(opts.redirect_uri,ORIGIN+"/api/auth/google/callback");
    assert.equal(createHash("sha256").update(opts.codeVerifier).digest("base64url"),expectedVerifier);
    return {tokens:{id_token:googleToken}};
  }
  async getFederatedSignonCertsAsync(){return {certs:{fixture:publicKey},format:"PEM"};}
}
function signedToken(nonce,email,sub,overrides={}){
  const now=Math.floor(Date.now()/1000);
  const payload={iss:"https://accounts.google.com",aud:"fixture-client",iat:now,exp:now+600,nonce,email,email_verified:true,sub,...overrides};
  const head=base({alg:"RS256",kid:"fixture",typ:"JWT"}),body=base(payload);
  return head+"."+body+"."+sign("RSA-SHA256",Buffer.from(head+"."+body),keyPair.privateKey).toString("base64url");
}
function load(file,pool){
  if(files.has(file))return files.get(file);
  const exports={};files.set(file,exports);
  const output=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function("require","exports",output)(name=>{
    if(name==="server-only")return {};
    if(name==="next/headers")return {cookies:async()=>({
      get:n=>cookieScope.getStore().get(n)?{value:cookieScope.getStore().get(n)}:undefined,
      set:(n,v,o)=>{assert.equal(o.httpOnly,true); if(n==="__Host-sew_alt_intent"){assert.equal(o.secure,true);assert.equal(o.path,"/");}
        if(o.maxAge===0)cookieScope.getStore().delete(n);else cookieScope.getStore().set(n,v);},
      delete:n=>cookieScope.getStore().delete(n),
    }),headers:async()=>new Headers({"x-forwarded-for":"127.0.0.1"})};
    if(name==="google-auth-library")return {...google,OAuth2Client:FixtureGoogle};
    if(name.endsWith("/db/pool")||name==="./pool")return {getPool:()=>pool};
    if(name.endsWith("/mailer")||name==="../mailer")return {};
    if(name.startsWith("@/"))return load(path.join(ROOT,"src",name.slice(2)+".ts"),pool);
    if(name.startsWith("."))return load(path.resolve(path.dirname(file),name+".ts"),pool);
    return require(name);
  },exports);
  return exports;
}
async function main(){
  const url=new URL(process.env.STUDIO_ALT_AUTH_TEST_DB||"");
  assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/studio_alt_auth_test");
  const pool=new Pool({connectionString:url.href});
  let browser;
  try{
    const {migrate}=await import("../scripts/migrate.mjs");
    await migrate(url.href,()=>{});
    const storage=load(path.join(ROOT,"src/lib/alternative-auth/storage.ts"),pool);
    const route=load(path.join(ROOT,"src/app/api/auth/alternative/route.ts"),pool);
    const callback=load(path.join(ROOT,"src/app/api/auth/google/callback/route.ts"),pool);
    function request(method,body,origin=ORIGIN){
      return new Request(ORIGIN+"/api/auth/alternative",{method,headers:{"content-type":"application/json",origin,"x-forwarded-for":"127.0.0.1"},...(body?{body:JSON.stringify(body)}:{})});
    }
    const post=(jar,b,origin)=>cookieScope.run(jar,()=>route.POST(request("POST",b,origin)));
    const ok=async(jar,b)=>{const r=await post(jar,b);assert.equal(r.status,200,await r.clone().text());return r.json();};
    const call=async(jar,state,code="fixture-code")=>cookieScope.run(jar,()=>callback.GET(new Request(ORIGIN+"/api/auth/google/callback?state="+state+"&code="+code)));
    const {AuthApi}=load(path.join(ROOT,"src/lib/db/auth.ts"),pool);
    function authFor(jar){return new AuthApi({get:n=>jar.get(n),set:(n,v)=>jar.set(n,v),delete:n=>jar.delete(n)});}
    const signedIn=async jar=>(await authFor(jar).lookup())?.id;
    async function fixture(){
      const id=randomUUID(),email=id+"@example.invalid",shop=(await pool.query("insert into public.shops(name,slug) values($1,$2) returning id",["Auth fixture",id])).rows[0].id;
      await pool.query("insert into auth.users(id,email) values($1,$2)",[id,email]);
      await pool.query("insert into private.credentials(user_id,password_hash) values($1,$2)",[id,await hash(PW)]);
      await pool.query("insert into public.profiles(id,email,full_name,role,shop_id) values($1,$2,'Fixture owner','madam',$3)",[id,email,shop]);
      const cookie=randomBytes(32).toString("base64url");
      await pool.query("insert into private.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 day')",[sha(cookie),id]);
      return {id,email,shop,jar:new Map([["sew_session",cookie]])};
    }
    const owner=await fixture(),other=await fixture(),anonymous=new Map();
    // Verify exact flags and fail closed by default, even with configured secrets.
    process.env.GOOGLE_OAUTH_CLIENT_ID="fixture-client";process.env.GOOGLE_OAUTH_CLIENT_SECRET="fixture-secret";
    delete process.env.SEW_GOOGLE_LOGIN_ENABLED;delete process.env.SEW_PASSKEYS_ENABLED;
    assert.deepEqual(await (await route.GET(request("GET"))).json(),{google:false,passkeys:false});
    assert.equal((await post(anonymous,{action:"google-login"})).status,404);
    process.env.SEW_GOOGLE_LOGIN_ENABLED="1";process.env.SEW_PASSKEYS_ENABLED="1";
    assert.equal((await post(anonymous,{action:"google-login"},"https://evil.example")).status,403);
    assert.equal((await post(anonymous,{action:"google-link",password:PW})).status,400);
    assert.equal((await post(owner.jar,{action:"google-link",password:"wrong"})).status,400);
    async function begin(jar,action,password){
      const {url}=await ok(jar,{action,...(password?{password}:{})});
      const params=new URL(url).searchParams;
      assert.equal(new URL(url).origin,"https://accounts.google.com");
      assert.equal(params.get("scope"),"openid email");
      assert.equal(params.get("redirect_uri"),ORIGIN+"/api/auth/google/callback");
      assert.equal(params.get("code_challenge_method"),"S256");
      expectedVerifier=params.get("code_challenge");
      return {state:params.get("state"),nonce:params.get("nonce")};
    }
    let g=await begin(anonymous,"google-login");
    googleToken=signedToken(g.nonce,owner.email,"fixture-sub");
    // Same verified email alone must never auto-link.
    assert.match((await call(anonymous,g.state)).headers.get("location"),/signin=failed/);
    assert.equal(await signedIn(anonymous),undefined);
    g=await begin(owner.jar,"google-link",PW);
    googleToken=signedToken(g.nonce,owner.email,"fixture-sub");
    assert.match((await call(other.jar,g.state)).headers.get("location"),/signin=failed/);
    assert.match((await call(owner.jar,g.state)).headers.get("location"),/signin=linked/);
    assert.match((await call(owner.jar,g.state)).headers.get("location"),/signin=failed/);
    for(const overrides of [{nonce:"wrong"},{aud:"wrong"},{email_verified:false},{exp:Math.floor(Date.now()/1000)-1},{email:other.email}]){
      g=await begin(anonymous,"google-login");
      googleToken=signedToken(g.nonce,owner.email,"fixture-sub",overrides);
      assert.match((await call(anonymous,g.state)).headers.get("location"),/signin=failed/);
      assert.equal(await signedIn(anonymous),undefined);
    }
    g=await begin(anonymous,"google-login");
    googleToken=signedToken(g.nonce,owner.email,"fixture-sub");
    assert.match((await call(anonymous,g.state)).headers.get("location"),/signin=signed-in/);
    assert.equal(await signedIn(anonymous),owner.id);
    anonymous.clear();
    // New Google registration is separately gated, no session issued for a provider ticket.
    assert.equal((await post(anonymous,{action:"google-register"})).status,400);
    process.env.SEW_GOOGLE_REGISTRATION_ENABLED="1";
    const signup=load(path.join(ROOT,"src/lib/alternative-auth/google-signup.ts"),pool),signupJar=new Map();
    let gReg=await begin(signupJar,"google-register");
    googleToken=signedToken(gReg.nonce,owner.email,"collision-sub",{hd:"example.invalid"});
    assert.match((await call(signupJar,gReg.state)).headers.get("location"),/signin=failed/);
    const signupEmail=randomUUID()+"@example.invalid";
    gReg=await begin(signupJar,"google-register");
    googleToken=signedToken(gReg.nonce,signupEmail,"new-fixture-sub",{hd:"example.invalid"});
    assert.match((await call(signupJar,gReg.state)).headers.get("location"),/studio\/register\?signin=registration-verified/);
    assert.equal(await signedIn(signupJar),undefined);
    const pending=await cookieScope.run(signupJar,()=>route.GET(new Request(ORIGIN+"/api/auth/alternative?signup=1")));
    assert.equal((await pending.json()).email,signupEmail);
    const proof=await cookieScope.run(signupJar,()=>signup.googleSignupProof());
    const made=await new AuthApi(null).admin.createUser({email:signupEmail,password:PW,provision:async(client,user)=>{
      const shop=(await client.query("insert into public.shops(name,slug) values('Google fixture',$1) returning id",[randomUUID()])).rows[0].id;
      await signup.consumeGoogleSignup(client,proof,signupEmail,user.id);
      await client.query("insert into public.profiles(id,email,full_name,role,shop_id) values($1,$2,'Google fixture','madam',$3)",[user.id,signupEmail,shop]);
      return user.id;
    }});
    assert.ifError(made.error);
    assert.equal((await pool.query("select user_id from private.studio_google_links where google_sub='new-fixture-sub'")).rows[0].user_id,made.data.user.id);
    await assert.rejects(()=>storage.inTransaction(db=>signup.consumeGoogleSignup(db,proof,signupEmail,made.data.user.id)));
    gReg=await begin(signupJar,"google-login");
    googleToken=signedToken(gReg.nonce,signupEmail,"new-fixture-sub",{hd:"example.invalid"});
    assert.match((await call(signupJar,gReg.state)).headers.get("location"),/signin=signed-in/);
    assert.equal(await signedIn(signupJar),made.data.user.id);
    // Virtual Chromium authenticator on the canonical origin. All requests
    // intercepted locally: not a single network request to the real site.
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
    const page=await browser.newPage();
    await page.route("**/*",route=>route.request().url()===ORIGIN+"/fixture"?route.fulfill({status:200,contentType:"text/html",body:"<!doctype html><title>Authenticator fixture</title>"}):route.abort());
    await page.goto(ORIGIN+"/fixture");
    const cdp=await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const {authenticatorId}=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    async function credential(options,registration){
      return page.evaluate(async({options,registration})=>{
        const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
        const text=b=>b?btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""):null;
        options.challenge=bytes(options.challenge);
        if(registration){options.user.id=bytes(options.user.id);options.excludeCredentials=(options.excludeCredentials||[]).map(c=>({...c,id:bytes(c.id)}));}
        else if(options.allowCredentials)options.allowCredentials=options.allowCredentials.map(c=>({...c,id:bytes(c.id)}));
        const cred=registration?await navigator.credentials.create({publicKey:options}):await navigator.credentials.get({publicKey:options});
        if(typeof cred.toJSON==="function")return cred.toJSON();
        const r=cred.response;
        return {id:cred.id,rawId:text(cred.rawId),type:cred.type,clientExtensionResults:cred.getClientExtensionResults(),response:registration?
          {clientDataJSON:text(r.clientDataJSON),attestationObject:text(r.attestationObject),transports:r.getTransports?.()||[]}:
          {clientDataJSON:text(r.clientDataJSON),authenticatorData:text(r.authenticatorData),signature:text(r.signature),userHandle:text(r.userHandle)}};
      },{options,registration});
    }
    // Controlled pilot uses only exact fixture UUIDs; nothing in the public
    // capabilities exposes the list. Global configuration is otherwise unchanged.
    const pilotConfig=load(path.join(ROOT,"src/lib/alternative-auth/config.ts"),pool);
    assert.equal(pilotConfig.passkeyPilotEligible(owner.id,{}),true);
    for(const env of [
      {SEW_PASSKEY_PILOT_MODE:"1"},
      {SEW_PASSKEY_PILOT_USER_IDS:owner.id},
      {SEW_PASSKEY_PILOT_MODE:"0",SEW_PASSKEY_PILOT_USER_IDS:owner.id},
      {SEW_PASSKEY_PILOT_MODE:"1",SEW_PASSKEY_PILOT_USER_IDS:owner.id+",bad"},
      {SEW_PASSKEY_PILOT_MODE:"1",SEW_PASSKEY_PILOT_USER_IDS:Array(41).fill(owner.id).join(",")},
    ])assert.equal(pilotConfig.passkeyPilotEligible(owner.id,env),false);
    process.env.SEW_PASSKEY_PILOT_MODE="1";process.env.SEW_PASSKEY_PILOT_USER_IDS=owner.id;
    await pool.query("delete from private.login_attempts"); // new synthetic rate window for independent cases
    delete process.env.SEW_PASSKEYS_ENABLED;
    assert.deepEqual(await (await route.GET(request("GET"))).json(),{google:true,passkeys:false});
    assert.equal((await post(anonymous,{action:"passkey-login"})).status,400);
    process.env.SEW_PASSKEYS_ENABLED="1";
    const publicFlags=await (await route.GET(request("GET"))).json();
    assert.deepEqual(publicFlags,{google:true,passkeys:true});
    const manage=async jar=>(await cookieScope.run(jar,()=>route.GET(new Request(ORIGIN+"/api/auth/alternative?manage=1")))).json();
    assert.equal((await manage(owner.jar)).passkeys,true);
    assert.equal((await manage(other.jar)).passkeys,false);
    assert.equal((await post(other.jar,{action:"passkey-enroll",password:PW})).status,400);
    let start=await ok(owner.jar,{action:"passkey-enroll",password:PW});
    const registered=await credential(start.options,true);
    assert.equal((await post(other.jar,{action:"passkey-enroll-finish",state:start.state,response:registered})).status,400);
    await ok(owner.jar,{action:"passkey-enroll-finish",state:start.state,response:registered});
    assert.equal((await post(owner.jar,{action:"passkey-enroll-finish",state:start.state,response:registered})).status,400);
    start=await ok(anonymous,{action:"passkey-login"});
    let assertion=await credential(start.options,false);
    await ok(anonymous,{action:"passkey-login-finish",state:start.state,response:assertion});
    assert.equal(await signedIn(anonymous),owner.id);
    assert.equal((await post(anonymous,{action:"passkey-login-finish",state:start.state,response:assertion})).status,400);
    anonymous.clear();
    // Origin mismatch cannot be accepted even for a valid credential.
    start=await ok(anonymous,{action:"passkey-login"});
    assertion=await credential(start.options,false);
    const bad={...assertion,response:{...assertion.response,userHandle:randomBytes(32).toString("base64url")}};
    assert.equal((await post(anonymous,{action:"passkey-login-finish",state:start.state,response:bad})).status,400);
    // Removing an enrolled user from the allowlist during an existing
    // assertion prevents sign-in; ordinary password and Google still work.
    start=await ok(anonymous,{action:"passkey-login"});
    assertion=await credential(start.options,false);
    process.env.SEW_PASSKEY_PILOT_USER_IDS=other.id;
    assert.equal((await post(anonymous,{action:"passkey-login-finish",state:start.state,response:assertion})).status,400);
    assert.equal(await signedIn(anonymous),undefined);
    const excludedInfo=await manage(owner.jar);
    assert.equal(excludedInfo.passkeys,false);assert.equal(excludedInfo.keys[0].id,registered.id);
    const fallbackJar=new Map();assert.ifError((await authFor(fallbackJar).signInWithPassword({email:owner.email,password:PW})).error);
    assert.equal(await signedIn(fallbackJar),owner.id);
    const googleWhileExcluded=new Map();let existingGoogle=await begin(googleWhileExcluded,"google-login");
    googleToken=signedToken(existingGoogle.nonce,owner.email,"fixture-sub");
    assert.match((await call(googleWhileExcluded,existingGoogle.state)).headers.get("location"),/signin=signed-in/);
    assert.equal(await signedIn(googleWhileExcluded),owner.id);
    // Permit a different fixture to START enrollment, then revoke admission
    // before the authenticator response. The response must never be persisted.
    const pilotPending=await ok(other.jar,{action:"passkey-enroll",password:PW});
    const pendingResponse=await credential(pilotPending.options,true);
    process.env.SEW_PASSKEY_PILOT_USER_IDS=owner.id;
    assert.equal((await post(other.jar,{action:"passkey-enroll-finish",state:pilotPending.state,response:pendingResponse})).status,400);
    assert.equal((await pool.query("select 1 from private.studio_passkeys where credential_id=$1",[pendingResponse.id])).rowCount,0);
    const virtual=await cdp.send("WebAuthn.getCredentials",{authenticatorId});
    const temporary=virtual.credentials.find(c=>Buffer.from(c.credentialId,"base64").toString("base64url")===pendingResponse.id);
    assert.ok(temporary);await cdp.send("WebAuthn.removeCredential",{authenticatorId,credentialId:temporary.credentialId});
    // Pilot remains restricted to owner for the existing MFA/recovery suite.
    await pool.query("delete from private.login_attempts"); // new synthetic rate window for independent cases
    console.log("Passkey pilot: default deny, private capabilities, enrolled assertion exclusion and mid-enrollment revocation, password and Google fallbacks passed.");
    // Opt-in studio MFA across real provider proof, ordinary password sign-in,
    // native login/refresh, verified-phone login, and password recovery.
    const mfa=load(path.join(ROOT,"src/lib/studio-mfa.server.ts"),pool),primitives=load(path.join(ROOT,"src/lib/studio-security-primitives.ts"),pool);
    const nativeLogin=load(path.join(ROOT,"src/app/api/native/login/route.ts"),pool),nativeAccess=load(path.join(ROOT,"src/lib/native/authorization.ts"),pool),nativeRefresh=load(path.join(ROOT,"src/lib/native/session-repository.ts"),pool);
    const nativeToken=load(path.join(ROOT,"src/lib/native/session-token.ts"),pool);
    const complete=load(path.join(ROOT,"src/app/api/auth/studio-security/complete/route.ts"),pool);
    const security=load(path.join(ROOT,"src/app/api/auth/studio-security/route.ts"),pool),webLogin=load(path.join(ROOT,"src/app/api/auth/login/route.ts"),pool),resetHandler=load(path.join(ROOT,"src/app/api/auth/reset-password/route.ts"),pool);
    const secureReq=(url,body,origin=ORIGIN)=>new Request(ORIGIN+url,{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)});
    const postSecurity=(jar,b,origin)=>cookieScope.run(jar,()=>security.POST(secureReq("/api/auth/studio-security",b,origin)));
    assert.equal(mfa.studioMfaCanEnroll(),false);
    process.env.STUDIO_MFA_ENCRYPTION_KEY=randomBytes(32).toString("hex");
    process.env.STUDIO_MFA_RECOVERY_HMAC_KEY=randomBytes(32).toString("hex");
    process.env.STUDIO_PHONE_LOOKUP_HMAC_KEY=randomBytes(32).toString("hex");
    process.env.SEW_STUDIO_MFA_ENROLLMENT_ENABLED="1";
    const before=new Map(),old=await authFor(before).signInWithPassword({email:owner.email,password:PW});assert.ifError(old.error);
    const oldAccess=nativeToken.issueNativeToken("access"),oldRefresh=nativeToken.issueNativeToken("refresh");
    await pool.query("insert into private.native_device_sessions(user_id,shop_id,access_digest,refresh_digest,access_expires_at,refresh_expires_at) values($1,$2,$3,$4,$5,$6)",[owner.id,owner.shop,oldAccess.digest,oldRefresh.digest,oldAccess.expiresAt,oldRefresh.expiresAt]);
    const current=owner.jar.get("sew_session");
    assert.equal((await postSecurity(owner.jar,{action:"begin",password:PW},"https://evil.example")).status,403);
    assert.equal((await postSecurity(new Map(),{action:"begin",password:PW})).status,401);
    const beginMfaResponse=await postSecurity(owner.jar,{action:"begin",password:PW});assert.equal(beginMfaResponse.status,200);const beginMfa=await beginMfaResponse.json();
    const secret=beginMfa.secret,nowCounter=Math.floor(Date.now()/30000),firstCode=primitives.authenticatorCode(secret,nowCounter);
    assert.equal((await mfa.manageStudioFactor(owner.id,before.get("sew_session"),{action:"confirm",password:PW,code:firstCode})).status,409);
    const confirmedResponse=await postSecurity(owner.jar,{action:"confirm",password:PW,code:firstCode});assert.equal(confirmedResponse.status,200);const confirmed=await confirmedResponse.json();
    const codes=confirmed.recoveryCodes;assert.equal(codes.length,8);assert.equal(new Set(codes).size,8);
    assert.equal(await signedIn(owner.jar),owner.id);assert.equal(await signedIn(before),undefined);
    assert.equal(await nativeAccess.verifyNativeAccess("Bearer "+oldAccess.token),null);
    assert.equal(await nativeRefresh.rotateNativeRefresh(oldRefresh.token),null);
    assert.notEqual((await pool.query("select encrypted_secret from private.studio_mfa where user_id=$1",[owner.id])).rows[0].encrypted_secret,secret);
    assert.equal((await pool.query("select has_table_privilege('authenticated','private.studio_mfa','SELECT') allowed")).rows[0].allowed,false);
    // Enrolment switch off is not a bypass for an existing enrolled factor.
    delete process.env.SEW_STUDIO_MFA_ENROLLMENT_ENABLED;
    const pwdJar=new Map();
    assert.equal((await authFor(pwdJar).signInWithPassword({email:owner.email,password:PW})).error.code,"mfa_required");
    assert.equal(pwdJar.has("sew_session"),false);
    const loginHTTP=await cookieScope.run(pwdJar,()=>webLogin.POST(secureReq("/api/auth/login",{email:owner.email,password:PW})));assert.equal(loginHTTP.status,428);assert.equal((await loginHTTP.json()).code,"mfa_required");
    const encryptionKey=process.env.STUDIO_MFA_ENCRYPTION_KEY;delete process.env.STUDIO_MFA_ENCRYPTION_KEY;assert.equal((await authFor(pwdJar).signInWithPassword({email:owner.email,password:PW,mfaCode:firstCode})).error.code,"mfa_unavailable");process.env.STUDIO_MFA_ENCRYPTION_KEY=encryptionKey;
    assert.equal((await authFor(pwdJar).signInWithPassword({email:owner.email,password:PW,mfaCode:firstCode})).error.code,"mfa_invalid");
    // Concurrent recovery code use: exactly one password session succeeds.
    const pwOne=new Map(),pwTwo=new Map();
    const results=await Promise.all([pwOne,pwTwo].map(j=>authFor(j).signInWithPassword({email:owner.email,password:PW,mfaCode:codes[0]})));
    assert.equal(results.filter(x=>!x.error).length,1);
    assert.equal((await Promise.all([signedIn(pwOne),signedIn(pwTwo)])).filter(x=>x===owner.id).length,1);
    await pool.query("delete from private.studio_security_attempts where user_id=$1",[owner.id]);
    for(let i=0;i<5;i++)assert.equal((await authFor(new Map()).signInWithPassword({email:owner.email,password:PW,mfaCode:"not-a-valid-code"})).error.code,"mfa_invalid");
    assert.equal((await authFor(new Map()).signInWithPassword({email:owner.email,password:PW,mfaCode:"not-a-valid-code"})).error.code,"mfa_throttled");
    await pool.query("update private.studio_security_attempts set reset_at=now()-interval '1 second' where user_id=$1",[owner.id]);
    // Verified Google assertion and verified passkey assertion each grant only a restricted pending session.
    g=await begin(anonymous,"google-login");googleToken=signedToken(g.nonce,owner.email,"fixture-sub");
    assert.match((await call(anonymous,g.state)).headers.get("location"),/signin=mfa-required/);
    assert.equal(await signedIn(anonymous),undefined);const pendingGoogle=anonymous.get("sew_session");
    assert.equal(await authFor(anonymous).markStudioActivity(true),false);
    const makeReq=(body)=>new Request(ORIGIN+"/api/auth/studio-security/complete",{method:"POST",headers:{origin:ORIGIN,"content-type":"application/json"},body:JSON.stringify(body)});
    assert.equal((await cookieScope.run(anonymous,()=>complete.POST(makeReq({code:codes[1]})))).status,200);
    assert.equal(await signedIn(anonymous),owner.id);assert.notEqual(anonymous.get("sew_session"),pendingGoogle);
    assert.equal((await mfa.completeStudioLimitedSession(pendingGoogle,codes[1],"login")).status,"invalid");
    anonymous.clear();
    start=await ok(anonymous,{action:"passkey-login"});assertion=await credential(start.options,false);
    assert.equal((await ok(anonymous,{action:"passkey-login-finish",state:start.state,response:assertion})).mfaRequired,true);
    assert.equal(await signedIn(anonymous),undefined);
    assert.equal((await cookieScope.run(anonymous,()=>complete.POST(makeReq({code:codes[2]})))).status,200);
    assert.equal(await signedIn(anonymous),owner.id);
    anonymous.clear();
    // Native password must never issue bearer credentials without the factor.
    process.env.SEW_NATIVE_AUTH_ENABLED="1";
    const nativeReq=body=>new Request(ORIGIN+"/api/native/login",{method:"POST",headers:{origin:"https://localhost","content-type":"application/json"},body:JSON.stringify(body)});
    let native=await nativeLogin.POST(nativeReq({email:owner.email,password:PW}));assert.equal(native.status,428);assert.equal((await native.json()).code,"mfa_required");
    native=await nativeLogin.POST(nativeReq({email:owner.email,password:PW,mfaCode:codes[3]}));assert.equal(native.status,200);
    const nativeBody=await native.json();assert.equal((await nativeAccess.verifyNativeAccess("Bearer "+nativeBody.accessToken)).userId,owner.id);
    const refreshed=await nativeRefresh.rotateNativeRefresh(nativeBody.refreshToken);assert.ok(refreshed);
    // Contact data is not a verified identifier. Gate is explicit, with keyed lookup.
    const phone="+233200000000",phoneJar=new Map();await pool.query("update public.profiles set phone=$2 where id=$1",[owner.id,phone]);
    assert.ok((await authFor(phoneJar).signInWithPassword({email:"",phone,password:PW})).error);
    process.env.SEW_VERIFIED_PHONE_LOGIN_ENABLED="1";
    assert.ok((await authFor(phoneJar).signInWithPassword({email:"",phone,password:PW})).error);
    await pool.query("insert into private.studio_verified_phone(user_id,phone_digest,last_four,verified_at) values($1,$2,'0000',now())",[owner.id,mfa.verifiedPhoneDigest(phone)]);
    assert.equal((await authFor(phoneJar).signInWithPassword({email:"",phone,password:PW})).error.code,"mfa_required");
    assert.ifError((await authFor(phoneJar).signInWithPassword({email:"",phone,password:PW,mfaCode:codes[4]})).error);
    assert.equal(await signedIn(phoneJar),owner.id);
    // An MFA-bound reset link never issues a normal session or clears the factor.
    const reset=randomBytes(32).toString("base64url"),recoveryJar=new Map();await pool.query("insert into private.password_resets(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 hour')",[sha(reset),owner.id]);
    assert.ifError((await authFor(recoveryJar).exchangeCodeForSession(reset)).error);
    assert.equal(await signedIn(recoveryJar),undefined);
    assert.ok((await authFor(recoveryJar).updateUser({password:PW+"bad"})).error);
    assert.equal((await mfa.completeStudioLimitedSession(recoveryJar.get("sew_session"),undefined,"recovery",PW+"changed")).status,"required");
    const recoverResponse=await cookieScope.run(recoveryJar,()=>resetHandler.POST(secureReq("/api/auth/reset-password",{password:PW+"changed",mfaCode:codes[5]})));assert.equal(recoverResponse.status,200);assert.equal((await recoverResponse.json()).signInRequired,true);
    assert.equal(await signedIn(owner.jar),undefined);assert.equal(await signedIn(phoneJar),undefined);
    assert.equal(await nativeRefresh.rotateNativeRefresh(refreshed.refreshToken),null);
    assert.equal((await mfa.studioFactorStatus(owner.id)).enabled,true);
    assert.equal((await authFor(new Map()).signInWithPassword({email:owner.email,password:PW+"changed"})).error.code,"mfa_required");
    const newJar=new Map();assert.ifError((await authFor(newJar).signInWithPassword({email:owner.email,password:PW+"changed",mfaCode:codes[6]})).error);
    const disabled=await mfa.manageStudioFactor(owner.id,newJar.get("sew_session"),{action:"disable",password:PW+"changed",code:codes[7]});
    assert.equal(disabled.status,200);assert.equal(await signedIn(newJar),undefined);
    assert.equal((await mfa.studioFactorStatus(owner.id)).enabled,false);
    assert.ifError((await authFor(new Map()).signInWithPassword({email:owner.email,password:PW+"changed"})).error);
    console.log("Studio MFA: enrolled, replay/race rejected, signed Google/passkey pending, native access/refresh fenced, phone HMAC login, restricted recovery, revocation and disable passed.");
    // A password reset changes the credential hash, permanently invalidating prior methods.
    await pool.query("update private.credentials set password_hash=$2 where user_id=$1",[owner.id,await hash(PW+"changed")]);
    start=await ok(anonymous,{action:"passkey-login"});
    assertion=await credential(start.options,false);
    assert.equal((await post(anonymous,{action:"passkey-login-finish",state:start.state,response:assertion})).status,400);
    g=await begin(anonymous,"google-login");googleToken=signedToken(g.nonce,owner.email,"fixture-sub");
    assert.match((await call(anonymous,g.state)).headers.get("location"),/signin=failed/);
    assert.equal(await signedIn(anonymous),undefined);
    // Other studio cannot delete a passkey even with their own real password.
    await ok(other.jar,{action:"passkey-remove",password:PW,id:registered.id});
    assert.equal((await pool.query("select 1 from private.studio_passkeys where credential_id=$1",[registered.id])).rowCount,1);
    // If excluded after the pilot or password changes, an account can still
    // revoke its OWN old passkey following its normal fresh password sign-in.
    process.env.SEW_PASSKEY_PILOT_USER_IDS=other.id;
    await pool.query("delete from private.login_attempts"); // independent fixture rate window
    const revokeJar=new Map();assert.ifError((await authFor(revokeJar).signInWithPassword({email:owner.email,password:PW+"changed"})).error);
    assert.equal((await manage(revokeJar)).passkeys,false);
    await ok(revokeJar,{action:"passkey-remove",password:PW+"changed",id:registered.id});
    assert.equal((await pool.query("select 1 from private.studio_passkeys where credential_id=$1",[registered.id])).rowCount,0);
    delete process.env.SEW_PASSKEY_PILOT_MODE;delete process.env.SEW_PASSKEY_PILOT_USER_IDS;
    await pool.query("update public.shops set suspended_at=now() where id=$1",[owner.shop]);
    await assert.rejects(()=>storage.inTransaction(db=>storage.lockAccount(db,owner.id)));
    await cdp.send("WebAuthn.removeVirtualAuthenticator",{authenticatorId});
    // Request roles cannot read key material, state or link records.
    assert.equal((await pool.query("select has_table_privilege('authenticated','private.studio_passkeys','SELECT') as allowed")).rows[0].allowed,false);
    console.log("Alternative auth: signed OIDC claims, browser passkeys, replay/cross-account/CSRF/recovery guards passed.");
  } finally {if(browser)await browser.close();await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
