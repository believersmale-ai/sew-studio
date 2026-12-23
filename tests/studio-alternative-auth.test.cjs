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
    const signedIn=async jar=>{const t=jar.get("sew_session");return t?(await pool.query("select user_id from private.sessions where token_hash=$1",[sha(t)])).rows[0]?.user_id:undefined;};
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
    await pool.query("update public.shops set suspended_at=now() where id=$1",[owner.shop]);
    await assert.rejects(()=>storage.inTransaction(db=>storage.lockAccount(db,owner.id)));
    await cdp.send("WebAuthn.removeVirtualAuthenticator",{authenticatorId});
    // Request roles cannot read key material, state or link records.
    assert.equal((await pool.query("select has_table_privilege('authenticated','private.studio_passkeys','SELECT') as allowed")).rows[0].allowed,false);
    console.log("Alternative auth: signed OIDC claims, browser passkeys, replay/cross-account/CSRF/recovery guards passed.");
  } finally {if(browser)await browser.close();await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
