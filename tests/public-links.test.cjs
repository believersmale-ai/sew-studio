const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),ts=require("typescript");
function load(path,deps={}){
 const js=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};new Function("require","module","exports",js)(n=>Object.hasOwn(deps,n)?deps[n]:require(n),mod,mod.exports);return mod.exports;
}
const links=load("src/lib/public-links.ts");
const origin="https://www.sewsiness.com";
const response={NextResponse:{redirect:url=>new Response(null,{status:307,headers:{location:String(url)}}),json:v=>Response.json(v)}};
const req=(path,headers={})=>new Request("http://localhost:8080"+path,{headers});

test("outbound public origin ignores localhost config, environment and forged proxy headers",async()=>{
 const original=process.env.NEXT_PUBLIC_APP_URL;process.env.NEXT_PUBLIC_APP_URL="http://localhost:8080";
 const site=load("src/lib/website-content.server.ts",{
  "react":{cache:f=>f},"@/lib/db/pool":{getPool:()=>{assert.fail("Public origin must not query DB");}},
  "@/lib/website-content":{DEFAULT_WEBSITE_CONTENT:{site:{appUrl:"http://localhost:8080"}},resolveWebsiteContent:x=>x},
  "@/lib/public-links":links
 });
 try{assert.equal(await site.getAppBaseUrl(req("/",{"x-forwarded-host":"attacker.invalid"})),origin);assert.equal(await site.getAppBaseUrl(),origin);}
 finally{if(original===undefined)delete process.env.NEXT_PUBLIC_APP_URL;else process.env.NEXT_PUBLIC_APP_URL=original;}
});

test("public links reject loopback, internal, cleartext, credentials and external hosts",()=>{
 for(const url of ["http://localhost:8080/app","https://localhost/app","https://127.0.0.1/","https://[::1]/","https://www.sewsiness.com.evil.invalid/app","https://www.sewsiness.com@evil.invalid/app","http://www.sewsiness.com/app","https://www.sewsiness.com:8080/app","https://private.railway.internal/app","/app"]){
  assert.equal(links.isSewsinessPublicUrl(url),false,url);
  assert.equal(links.mailLinksArePublic("password_reset","Open "+url),!/^https?:\/\//.test(url),url);
 }
 for(const path of ["/app","/studio","/admin/reset-password?token=fixture","/auth/callback?next=/reset-password&code=fixture","/reset-password?assisted=1#code=fixture","/api/academy/auth/link?t=fixture&next=%2Facademy%2Fme","/freelancer/verify?token=fixture","/academy/live/fixture","/academy/verify/SEW-ABCD-EFGH"]){
  assert.equal(links.isSewsinessPublicUrl(origin+path),true);
  assert.equal(links.mailLinksArePublic("academy-sign-in","Open: "+origin+path),true);
 }
 assert.equal(links.publicTrainingLink("https://meet.google.com/abc-defg-hij"),"https://meet.google.com/abc-defg-hij");
 assert.equal(links.publicTrainingLink("https://example.zoom.us/j/123"),"https://example.zoom.us/j/123");
 for(const val of ["http://localhost:8080/live","https://localhost/live","https://evil.invalid/live","https://youtube.com.evil.invalid/live"])assert.equal(links.publicTrainingLink(val),null);
 assert.equal(links.mailLinksArePublic("academy-sign-in","Open https://meet.google.com/abc"),false);
 assert.equal(links.mailLinksArePublic("training-registration","Join here: https://meet.google.com/abc"),true);
 assert.equal(links.mailLinksArePublic("customer-verification","Use code only"),true);
});

test("administrator recovery uses canonical origin even behind internal reverse proxy",async()=>{
 const sent=[];
 const pool={query:async sql=>sql.startsWith("select u.id")?{rows:[{id:"fixture"}]}:
  sql.startsWith("select 1")?{rowCount:0}:{rowCount:1}};
 const api=load("src/app/api/admin-auth/forgot-password/route.ts",{"next/server":response,"@/lib/db/pool":{getPool:()=>pool},"@/lib/mailer":{sendEmail:async m=>{sent.push(m);return true;}},"@/lib/public-links":links});
 const r=await api.POST(new Request("http://localhost:8080/api/admin-auth/forgot-password",{method:"POST",headers:{"x-forwarded-host":"attacker.invalid","content-type":"application/json"},body:JSON.stringify({email:"fixture@example.invalid"})}));
 assert.equal(r.status,200);assert.equal(sent.length,1);assert.equal(sent[0].type,"admin_password_reset");
 assert.match(sent[0].body,/https:\/\/www\.sewsiness\.com\/admin\/reset-password\?token=[a-f0-9]{64}/);
 assert.ok(!sent[0].body.includes("localhost"));
});

test("Academy and certificate callbacks redirect only to a verified public host",async()=>{
 const prior=process.env.NODE_ENV;process.env.NODE_ENV="production";let sessions=0;
 try{
  const api=load("src/app/api/academy/auth/link/route.ts",{"next/server":response,"@/lib/public-links":links,"@/lib/academy/auth":{
   verifyLinkToken:async t=>t==="valid-fixture"?"learner":null,safeNext:v=>v??"/academy/me",startSession:async()=>{sessions++;}
  }});
  const headers={"x-forwarded-host":"attacker.invalid"};
  let r=await api.GET(req("/api/academy/auth/link?t=valid-fixture&next=%2Facademy%2Fme",headers));
  assert.equal(r.headers.get("location"),origin+"/academy/me");assert.equal(r.headers.get("referrer-policy"),"no-referrer");
  assert.equal(r.headers.get("cache-control"),"no-store");
  r=await api.GET(req("/api/academy/auth/link?t=expired",headers));assert.equal(r.headers.get("location"),origin+"/academy/sign-in?expired=1");
  r=await api.GET(req("/api/academy/auth/link?t=valid-fixture&next=%2F%2Fevil.invalid",headers));
  assert.equal(r.headers.get("location"),origin+"/academy/me");assert.equal(sessions,2);
  const cert=load("src/app/academy/verify/go/route.ts",{"next/server":response,"@/lib/public-links":links});
  assert.equal(cert.GET(req("/academy/verify/go?code=SEW-ABCD-EFGH",headers)).headers.get("location"),origin+"/academy/verify/SEW-ABCD-EFGH");
 }finally{if(prior===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=prior;}
});

test("email rendering keeps inline links clickable and blocks invalid URLs before provider access",async()=>{
 const mail=load("src/lib/mailer.ts",{"nodemailer":{},"@/lib/public-links":links,"@/lib/integration-settings":{getSettings:()=>{assert.fail("Invalid outbound link must not contact provider");}}});
 const url=origin+"/api/academy/auth/link?t=fixture&next=%2Facademy%2Fme";
 const output=mail.renderHtml("Academy sign-in","Or open this link on the same device: "+url,"http://localhost:8080");
 assert.ok(output.includes('href="'+url.replace("&","&amp;")+'"'));
 assert.ok(output.includes('src="'+origin+'/brand/sewsiness-wordmark.png"'));
 assert.ok(!output.includes("localhost"));
 assert.equal((await mail.sendEmailDetailed({to:"fixture@example.invalid",subject:"Fixture",body:"http://localhost:8080/app",type:"password_reset"})).ok,false);
});
