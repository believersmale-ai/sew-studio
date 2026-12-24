const test=require("node:test");
const assert=require("node:assert/strict");
const {Pool}=require("pg");
const {randomUUID,createHmac}=require("node:crypto");
const {normalizeWhatsAppPhone,validWebhookSignature,whatsappTemplateParams,requestWhatsAppConsent,disableWhatsApp,whatsappPreference,processWhatsAppWebhook,runWhatsAppDigest}=require("../src/lib/studio-whatsapp.ts");
const config={phone:"15550109999",senderId:"123456789",version:"v27.0",token:"fake-test-token-not-real",appSecret:"a".repeat(32),verifyToken:"v".repeat(32)};
const now=new Date("2027-01-11T07:00:00Z");
const minute=n=>new Date(now.getTime()+n*60_000);
test("international format, signed webhook, bounded private utility parameters",()=>{
  assert.equal(normalizeWhatsAppPhone("+233 20 123 4567"),"233201234567");
  for (const p of ["0201234567","+000000000","+123","+1234567890123456","233201234567",{}, "+233 23 ext 123"]) assert.equal(normalizeWhatsAppPhone(p),null);
  const body=Buffer.from('{"synthetic":true}'), signature="sha256="+createHmac("sha256",config.appSecret).update(body).digest("hex");
  assert.equal(validWebhookSignature(body,signature,config.appSecret),true);
  assert.equal(validWebhookSignature(Buffer.from("{}"),signature,config.appSecret),false);
  assert.equal(validWebhookSignature(body,signature,"wrong"),false);
  assert.equal(validWebhookSignature(body,"sha256=malformed",config.appSecret),false);
  const data={kind:"today_fittings",id:"a".repeat(8)+"-1234-1234-1234-"+ "a".repeat(12),date:"2027-01-11",clock:"10:00",days:0,total:1};
  const params=whatsappTemplateParams({ownerName:"Fixture Owner",studioName:"Fixture Studio",country:"Ghana"},[data],now);
  assert.deepEqual(params,["Good morning, Fixture Owner","Fixture Studio","0","0","1 (#aaaaaaaa at 10:00 GMT)","0"]);
  assert.equal(whatsappTemplateParams({},[],now),null);
  assert.equal(whatsappTemplateParams({ownerName:"https://bad.invalid",studioName:"Bad\nStudio",country:"Unknown"},[data],now)[1],"Your studio");
  assert.equal(whatsappTemplateParams({ownerName:"Fixture",studioName:"Studio",country:"Kenya"},[data],new Date("2027-01-11T16:00:00Z"))[0],"Good evening, Fixture");
});
const db=process.env.DAILY_DIGEST_TEST_DB;
test("WhatsApp consent, signed event processing, independent claims, opt-out and owner isolation",{skip:!db},async()=>{
  // This fixture is intentionally isolated and never contacts Meta.
  assert.equal(new URL(db).pathname,"/sew_daily_digest_fixture");
  assert.ok(["127.0.0.1","localhost"].includes(new URL(db).hostname));
  const pool=new Pool({connectionString:db});
  const shops=[],owners=[];
  async function studio(label,role="madam") {
    const shop=randomUUID(), owner=randomUUID(), email=label+"-"+owner+"@example.invalid";
    shops.push(shop);owners.push(owner);
    await pool.query("insert into auth.users(id,email) values($1,$2)",[owner,email]);
    await pool.query("insert into public.shops(id,name,slug) values($1,'Fixture Studio',$2)",[shop,shop]);
    await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,$3,'Fixture Owner',$4)",[owner,shop,role,email]);
    if (role==="madam") await pool.query("insert into public.studio_daily_digest_opt_outs(shop_id,reason) values($1,'owner_off')",[shop]);
    return {shop,owner,email};
  }
  async function order(s){
    const c=(await pool.query("insert into public.customers(shop_id,name) values($1,'Private fixture customer') returning id",[s.shop])).rows[0];
    return (await pool.query("insert into public.orders(shop_id,customer_id,garment_design,order_date,delivery_date,status) values($1,$2,'Private fixture garment',$3,$4,'In Production') returning id",[s.shop,c.id,"2027-01-01","2027-01-10"])).rows[0].id;
  }
  const event=(from,body,senderId=config.senderId)=>({object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{messaging_product:"whatsapp",metadata:{phone_number_id:senderId},messages:[{from,type:"text",timestamp:String(Math.floor(Date.now()/1000)),text:{body}}]}}]}]});
  const verify=async(s,phone)=>{
    const link=await requestWhatsAppConsent(pool,s.shop,s.owner,phone,config);
    assert.ok(link&&link.startsWith("https://wa.me/"+config.phone));
    const body=new URL(link).searchParams.get("text");
    assert.match(body,/^SEWSINESS START [a-f0-9]{48}$/);
    await processWhatsAppWebhook(pool,event(phone,body),config,true);
    assert.equal((await whatsappPreference(pool,s.shop,s.owner)).enabled,true);
    return body;
  };
  let seen=[],result="accepted";
  const fake=async(url,options)=>{
    assert.equal(url,"https://graph.facebook.com/v27.0/123456789/messages");
    assert.equal(options.redirect,"error");
    seen.push(JSON.parse(options.body));
    if(result==="timeout") throw new Error("synthetic interrupted attempt");
    return Response.json({messages:[{id:"wamid.synthetic"+seen.length}]});
  };
  try{
    const a=await studio("a"),b=await studio("b"),quiet=await studio("quiet"),staff=await studio("staff","staff"),expired=await studio("expired"),revoked=await studio("revoked");
    const aOrder=await order(a); await order(b); await order(expired); await order(revoked);
    assert.equal(await requestWhatsAppConsent(pool,a.shop,staff.owner,"15550101111",config),null);
    const start=await requestWhatsAppConsent(pool,a.shop,a.owner,"15550101111",config);
    assert.ok(start);
    assert.equal(await requestWhatsAppConsent(pool,a.shop,a.owner,"15550109999",config),null);
    const body=new URL(start).searchParams.get("text");
    assert.equal((await whatsappPreference(pool,a.shop,a.owner)).pending,true);
    await processWhatsAppWebhook(pool,event("15550101112",body),config,true);
    await processWhatsAppWebhook(pool,event("15550101111",body,"wrong-sender"),config,true);
    await processWhatsAppWebhook(pool,event("15550101111",body),config,false);
    assert.equal((await whatsappPreference(pool,a.shop,a.owner)).enabled,false);
    await processWhatsAppWebhook(pool,event("15550101111",body),config,true);
    assert.equal((await whatsappPreference(pool,a.shop,a.owner)).enabled,true);
    assert.equal((await whatsappPreference(pool,a.shop,b.owner)).enabled,false);
    await verify(b,"15550101112");await verify(quiet,"15550101113");await verify(revoked,"15550101114");
    const e=new URL(await requestWhatsAppConsent(pool,expired.shop,expired.owner,"15550101115",config)).searchParams.get("text");
    await pool.query("update private.studio_whatsapp_reminders set expires_at=now()-interval '1 minute' where shop_id=$1",[expired.shop]);
    await processWhatsAppWebhook(pool,event("15550101115",e),config,true);
    assert.equal((await whatsappPreference(pool,expired.shop,expired.owner)).enabled,false);
    await pool.query("update public.studio_memberships set status='removed',removed_at=now() where shop_id=$1 and user_id=$2",[revoked.shop,revoked.owner]);
    assert.equal((await whatsappPreference(pool,revoked.shop,revoked.owner)).enabled,false);
    const con=await pool.connect();
    try {await con.query("set role authenticated");await assert.rejects(con.query("select * from private.studio_whatsapp_reminders"),{code:"42501"});}
    finally{await con.query("reset role");con.release();}
    assert.equal(await runWhatsAppDigest(pool,new Date("2027-01-11T08:00:00Z"),config,40,fake),"outside_window");
    const first=await Promise.all([runWhatsAppDigest(pool,now,config,40,fake),runWhatsAppDigest(pool,now,config,40,fake)]);
    // Both distinct active studios may be claimed, or one may encounter the lock.
    assert.ok(first.includes("accepted"));
    assert.ok(seen.length>=1 && seen.length<=2);
    if(seen.length===1)assert.equal(await runWhatsAppDigest(pool,minute(5),config,40,fake),"accepted");
    assert.deepEqual(seen.map(x=>x.to).sort(),["15550101111","15550101112"]);
    const aPayload=seen.find(x=>x.to==="15550101111");
    assert.equal(aPayload.template.name,"sewsiness_daily_studio_alert");
    assert.match(aPayload.template.components[0].parameters[2].text,new RegExp(aOrder.slice(0,8)));
    assert.doesNotMatch(JSON.stringify(seen),/Private fixture/);
    assert.equal(await runWhatsAppDigest(pool,minute(10),config,40,fake),"no_work");
    const ledger=(await pool.query("select provider_id from private.studio_whatsapp_deliveries where shop_id=$1",[a.shop])).rows[0];
    await processWhatsAppWebhook(pool,{object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{messaging_product:"whatsapp",metadata:{phone_number_id:config.senderId},statuses:[{id:ledger.provider_id,status:"delivered"},{id:ledger.provider_id,status:"read"},{id:ledger.provider_id,status:"failed"}]}}]}]},config,true);
    assert.equal((await pool.query("select state from private.studio_whatsapp_deliveries where shop_id=$1",[a.shop])).rows[0].state,"read");
    await processWhatsAppWebhook(pool,event("15550101111","STOP"),config,false);
    assert.equal((await whatsappPreference(pool,a.shop,a.owner)).enabled,false);
    await processWhatsAppWebhook(pool,event("15550101111",body),config,true);
    assert.equal((await whatsappPreference(pool,a.shop,a.owner)).enabled,false);
    await disableWhatsApp(pool,b.shop,b.owner);
    assert.equal((await whatsappPreference(pool,b.shop,b.owner)).enabled,false);
    const interrupted=await studio("interrupted"); await order(interrupted); await verify(interrupted,"15550101116");
    result="timeout";
    assert.equal(await runWhatsAppDigest(pool,minute(15),config,40,fake),"unconfirmed");
    assert.equal(await runWhatsAppDigest(pool,minute(20),config,40,fake),"no_work");
    assert.equal(await runWhatsAppDigest(pool,minute(25),config,1,fake),"rate_limited");
  } finally {
    for(const shop of shops) await pool.query("delete from public.shops where id=$1",[shop]);
    for(const owner of owners) await pool.query("delete from auth.users where id=$1",[owner]);
    await pool.end();
  }
});

test("HTTP routes fail closed, reject staff and verify signed inbound events",async()=>{
  const ts=require("typescript"),fs=require("node:fs"),vm=require("node:vm");
  function load(file,modules,env={}) {
    const js=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const exports={};
    vm.runInNewContext(js,{exports,require:name=>{assert.ok(Object.hasOwn(modules,name),name);return modules[name];},
      Response,Request,URL,Buffer,Date:class extends Date{constructor(){super("2027-01-11T07:01:00Z")}},process:{env},console});
    return exports;
  }
  const real=require("../src/lib/studio-whatsapp.ts"),digest=require("../src/lib/studio-daily-digest.ts");
  const secret="s".repeat(32);
  let calls=0,role="staff",inbound=0;
  const modules={"@/lib/db/pool":{getPool:()=>"fixture"},"@/lib/db/session":{getTenant:async()=>({role,shopId:"shop",userId:"owner"})},
    "@/lib/studio-daily-digest":digest,"node:crypto":require("node:crypto"),
    "@/lib/studio-whatsapp":{...real,whatsappConfig:()=>config,runWhatsAppDigest:async()=>{calls++;return "no_work";},
      requestWhatsAppConsent:async()=>{calls++;return "https://wa.me/15550109999?text=fixture";},
      whatsappPreference:async()=>({enabled:false,pending:true,maskedPhone:"+••••1111"}),disableWhatsApp:async()=>{calls++;},
      processWhatsAppWebhook:async()=>{inbound++;}}};
  const env={SEWSINESS_WHATSAPP_SETUP_ENABLED:"true",SEWSINESS_WHATSAPP_DAILY_ENABLED:"true",SEWSINESS_WHATSAPP_TEMPLATE_VERIFIED:"true",
    SEWSINESS_WHATSAPP_SCHEDULER_SECRET:secret,SEWSINESS_WHATSAPP_DAILY_CAP:"10"};
  const scheduled="src/app/api/internal/whatsapp-daily-digest/route.ts";
  const req=token=>new Request("https://www.sewsiness.com/api/internal/whatsapp-daily-digest",{method:"POST",headers:{Authorization:"Bearer "+token}});
  assert.equal((await load(scheduled,modules).POST(req(secret))).status,404);
  assert.equal((await load(scheduled,modules,{...env,SEWSINESS_WHATSAPP_TEMPLATE_VERIFIED:"false"}).POST(req(secret))).status,404);
  assert.equal((await load(scheduled,modules,{...env,SEWSINESS_DAILY_DIGEST_SCHEDULER_SECRET:secret}).POST(req(secret))).status,401);
  assert.equal((await load(scheduled,modules,env).POST(req("x".repeat(32)))).status,401);
  assert.equal(calls,0);
  assert.equal((await load(scheduled,modules,env).POST(req(secret))).status,200);
  assert.equal(calls,1);
  const prefs=load("src/app/api/auth/studio-whatsapp-reminders/route.ts",modules,env);
  const pref=(consent,origin="https://www.sewsiness.com")=>new Request("https://www.sewsiness.com/api/auth/studio-whatsapp-reminders",{method:"PUT",headers:{"content-type":"application/json",origin},body:JSON.stringify({action:"verify",phone:"+15550101111",consent})});
  assert.equal((await prefs.PUT(pref(true))).status,404);
  role="madam";
  assert.equal((await prefs.PUT(pref(false))).status,400);
  assert.equal((await prefs.PUT(pref(true,"https://elsewhere.invalid"))).status,403);
  assert.equal(calls,1);
  assert.equal((await prefs.PUT(pref(true))).status,200);
  const webhook=load("src/app/api/webhooks/whatsapp/route.ts",modules,env);
  const body=JSON.stringify({object:"fixture"});
  const sig="sha256="+createHmac("sha256",config.appSecret).update(body).digest("hex");
  const post=signature=>new Request("https://www.sewsiness.com/api/webhooks/whatsapp",{method:"POST",headers:{"x-hub-signature-256":signature},body});
  assert.equal((await webhook.POST(post("sha256="+"0".repeat(64)))).status,403);
  assert.equal(inbound,0);
  assert.equal((await webhook.POST(post(sig))).status,200);
  assert.equal(inbound,1);
  const challenge="https://www.sewsiness.com/api/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=123&hub.verify_token=";
  assert.equal((await webhook.GET(new Request(challenge+"invalid"))).status,403);
  assert.equal(await (await webhook.GET(new Request(challenge+config.verifyToken))).text(),"123");
});
