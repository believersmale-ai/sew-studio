const test = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");
const { randomUUID } = require("node:crypto");
const db = process.env.DAILY_DIGEST_TEST_DB;
const { localGreeting, digestDay, digestMessage, authorizeDigestSchedule, runStudioDigest, digestPreference } =
  require("../src/lib/studio-daily-digest.ts");
const blank = { overdue_orders: 0, due_soon: 0, today_fittings: 0, overdue_tasks: 0 };

test("Accra window, separate bearer and minimum-data template", () => {
  assert.equal(digestDay(new Date("2027-01-09T06:59:59Z")), null);
  assert.equal(digestDay(new Date("2027-01-09T07:00:00Z")), "2027-01-09");
  assert.equal(digestDay(new Date("2027-01-10T07:59:59Z")), "2027-01-10");
  assert.equal(digestDay(new Date("2027-01-10T08:00:00Z")), null);
  assert.equal(authorizeDigestSchedule("s".repeat(32), "Bearer " + "s".repeat(32)), true);
  assert.equal(authorizeDigestSchedule("s".repeat(32), "Bearer " + "x".repeat(32)), false);
  assert.equal(authorizeDigestSchedule("s", "Bearer s"), false);
  assert.equal(digestMessage(blank), null);
  assert.equal(digestMessage({ ...blank, due_soon: 1 }, "Ghana", new Date("2027-01-09T07:00:00Z")).body,
    "Good morning,\n\nHere is what needs your attention in Sewsiness today:\n\nOrders due within 7 days: 1\n\nOpen your Dashboard for details:\n\nhttps://www.sewsiness.com/app\n\nWarm regards,\nOffice of the CEO, Sewsiness");
});

test("recipient country determines local greeting, including DST and unknown or ambiguous countries", () => {
  for (const [country, instant, expected] of [["Ghana","2026-12-22T07:00:00Z","Good morning,"],["Ghana","2026-12-22T15:05:00Z","Good afternoon,"],["Ghana","2026-12-22T18:00:00Z","Good evening,"],["Kenya","2026-12-22T15:05:00Z","Good evening,"],["Mozambique","2026-12-22T10:00:00Z","Good afternoon,"],["United Kingdom","2026-12-22T11:59:00Z","Good morning,"],["UK","2026-07-22T11:59:00Z","Good afternoon,"],["US","2026-12-22T17:00:00Z","Hello,"],[null,"2026-12-22T07:00:00Z","Hello,"],["not known","2026-12-22T07:00:00Z","Hello,"],["Ghana","2026-12-22T03:00:00Z","Hello,"]]) {
    assert.equal(localGreeting(country,new Date(instant)),expected);
    assert.ok(digestMessage({...blank,due_soon:1},country,new Date(instant)).body.startsWith(expected+"\n\n"));
  }
});


test("personalized daily reminder uses real display names, local greeting and safe fallbacks", () => {
  const at = new Date("2026-12-22T15:05:00Z");
  const counts = {...blank, due_soon: 1};
  let mail = digestMessage(counts,"Kenya",at,false,true,undefined,{ownerName:"Ési O’Neill",studioName:"Esma Closet & Co."});
  assert.match(mail.body,/^Good evening, Ési O’Neill,\n\nStudio: Esma Closet & Co\.\nHere is what needs your attention/);
  mail = digestMessage(counts,null,at,false,false,undefined,{ownerName:"Bad\nName",studioName:"https://outside.invalid"});
  assert.match(mail.body,/^Hello,\n\nHere is what needs your attention/);
  for(const unsafe of ["<img src=x>","john@example.com","evil.example","A\u202eB","X".repeat(121)]) {
    const body=digestMessage(counts,"Ghana",at,false,false,undefined,{ownerName:unsafe,studioName:unsafe}).body;
    assert.ok(!body.includes(unsafe));
    assert.ok(body.startsWith("Good afternoon,\n\nHere"));
  }
  assert.equal(digestMessage(blank,"Ghana",at,false,false,undefined,{ownerName:"A",studioName:"B"}),null);
});

test("owner default-on and durable opt-out, tenant-local counts, claim/rate limits and safe retries", { skip: !db }, async () => {
  const url = new URL(db);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/sew_daily_digest_fixture");
  const pool = new Pool({ connectionString: db });
  const shops = [], owners = [];
  const day = "2027-01-11";
  const minute = (m) => new Date(day + "T07:" + String(m).padStart(2,"0") + ":00Z");
  const config = { url: "https://script.google.com/macros/s/TEST_ONLY/exec", secret: "s".repeat(32) };
  const seen = [];
  let answer = "accepted";
  const fake = async (target, req) => {
    assert.equal(target, config.url);
    const mail = JSON.parse(req.body);
    assert.equal(mail.type, "daily_digest");
    assert.equal(mail.channel, "email");
    seen.push(mail);
    if (answer === "timeout") throw new Error("ambiguous delivery");
    return Response.json({ ok: answer === "accepted", code: answer });
  };
  async function studio(label, role = "madam") {
    const shop = randomUUID(), owner = randomUUID(), email = label + "-" + owner + "@example.invalid";
    shops.push(shop); owners.push(owner);
    await pool.query("insert into auth.users(id,email) values ($1,$2)", [owner,email]);
    await pool.query("insert into public.shops(id,name,slug) values($1,'Fixture',$2)", [shop,shop]);
    await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,$3,'Fixture',$4)", [owner,shop,role,email]);
    return { shop, owner, email };
  }
  async function records(s, number = 1) {
    const { rows: [c] } = await pool.query("insert into public.customers(shop_id,name) values($1,'Sensitive Fixture Customer') returning id",[s.shop]);
    const order = async (date, status) => {
      const released=["Ready","Completed"].includes(status);
      const {rows:[row]}=await pool.query("insert into public.orders(shop_id,customer_id,garment_design,order_date,delivery_date,status,production_stage) values($1,$2,'Sensitive Fixture Garment',now(),$3,$4,$5) returning id,quality_revision",[s.shop,c.id,date,released?"In Production":status,released?"Quality Check":null]);
      if(released){
        const {rows:[inspection]}=await pool.query("insert into private.order_quality_inspections(order_id,inspector_id,inspector_name,checks,outcome) values($1,$2,'Fixture', $3::jsonb,'passed') returning id",[row.id,s.owner,JSON.stringify(["Measurements and fit","Seams and stitching","Finishing and pressing","Fastenings and closures","Fabric condition and cleanliness","Design and client specifications"].map(label=>({label,result:"pass"})))]);
        await pool.query("insert into private.order_quality_certifications(id,order_id,shop_id,inspection_id,quality_revision,approver_id,approver_name,exception_reason) values(gen_random_uuid(),$1,$2,$3,$4,$5,'Fixture','Synthetic single owner accountable exception')",[row.id,s.shop,inspection.id,row.quality_revision,s.owner]);
        await pool.query("update public.orders set status=$2,production_stage=$3 where id=$1",[row.id,status,status==="Ready"?"Ready for Collection/Delivery":"Collected/Delivered"]);
      }
      return row.id;
    };
    const first = await order("2027-01-10","In Production");
    for(let i=1;i<number;i++)await order("2027-01-10","In Production");
    await order(day,"Ready"); await order("2027-01-18","In Production"); await order("2027-01-19","In Production");
    await order("2027-01-01","Completed"); await order("2027-01-01","Cancelled");
    await pool.query("insert into public.fittings(order_id,date,status) values($1,'2027-01-11T00:00:00Z','Scheduled'),($1,'2027-01-11T06:00:00Z','Scheduled'),($1,'2027-01-11T14:00:00Z','Scheduled'),($1,'2027-01-11T17:00:00Z','Attended')",[first]);
    await pool.query("insert into public.tasks(shop_id,title,due_date,status) values($1,'Sensitive Task','2027-01-10','To Do'),($1,'Completed task','2027-01-10','Done'),($1,'Today task','2027-01-11','To Do')",[s.shop]);
  }
  try {
    const a=await studio("a"), b=await studio("b"), quiet=await studio("quiet"), staff=await studio("staff","staff"),
      changed=await studio("changed"), disabled=await studio("disabled"), removed=await studio("removed"), optedOut=await studio("optedout");
    await records(a); await records(b,4); await records(changed); await records(disabled); await records(removed); await records(optedOut);
    assert.equal(await digestPreference(pool,a.shop,a.owner),true);
    assert.equal(await digestPreference(pool,b.shop,b.owner),true);
    assert.equal(await digestPreference(pool,staff.shop,staff.owner),false);
    const defaultDisabled=await studio("default-disabled"); await records(defaultDisabled);
    assert.equal(await digestPreference(pool,defaultDisabled.shop,defaultDisabled.owner),true);
    await digestPreference(pool,defaultDisabled.shop,defaultDisabled.owner,false);
    assert.equal(await digestPreference(pool,defaultDisabled.shop,defaultDisabled.owner),false);
    assert.equal((await pool.query("select reason from public.studio_daily_digest_opt_outs where shop_id=$1",[defaultDisabled.shop])).rows[0].reason,"owner_off");
    const legacy=await studio("legacy-off"); await records(legacy);
    await pool.query("insert into public.studio_daily_digest_opt_outs(shop_id,reason) values($1,'legacy_off')",[legacy.shop]);
    assert.equal(await digestPreference(pool,legacy.shop,legacy.owner),false);
    assert.equal(await digestPreference(pool,staff.shop,staff.owner,true),false);
    assert.equal(await digestPreference(pool,b.shop,a.owner,true),false);
    for(const s of [b,quiet,changed,disabled,removed,optedOut])assert.equal(await digestPreference(pool,s.shop,s.owner,true),true);
    await digestPreference(pool,optedOut.shop,optedOut.owner,false);
    assert.equal(await digestPreference(pool,optedOut.shop,optedOut.owner),false);
    assert.equal((await pool.query("select reason from public.studio_daily_digest_opt_outs where shop_id=$1",[optedOut.shop])).rows[0].reason,"owner_off");
    assert.equal(await digestPreference(pool,optedOut.shop,optedOut.owner,true),true);
    assert.equal(await digestPreference(pool,optedOut.shop,optedOut.owner),true);
    await digestPreference(pool,optedOut.shop,optedOut.owner,false);
    await digestPreference(pool,a.shop,staff.owner,false);
    assert.equal(await digestPreference(pool,a.shop,a.owner),true);
    await pool.query("update auth.users set email=$2 where id=$1",[changed.owner,"different@example.invalid"]);
    await pool.query("update public.shops set suspended_at=now() where id=$1",[disabled.shop]);
    await pool.query("update public.studio_memberships set status='removed',removed_at=now() where shop_id=$1 and user_id=$2",[removed.shop,removed.owner]);
    const connection = await pool.connect();
    try {
      await connection.query("set role authenticated");
      await assert.rejects(connection.query("select * from public.studio_daily_digest_preferences"),{code:"42501"});
      await assert.rejects(connection.query("select * from public.studio_daily_digest_opt_outs"),{code:"42501"});
    } finally { await connection.query("reset role"); connection.release(); }
    assert.equal(await runStudioDigest(pool,minute(0),{...config,url:"https://elsewhere.invalid"},40,fake),"not_configured");
    const both = await Promise.all([runStudioDigest(pool,minute(0),config,40,fake),runStudioDigest(pool,minute(0),config,40,fake)]);
    assert.equal(both.filter(s=>s==="accepted").length,1);
    assert.equal(seen.length,1);
    assert.equal(await runStudioDigest(pool,minute(1),config,1,fake),"rate_limited");
    answer="timeout";
    assert.equal(await runStudioDigest(pool,minute(5),config,40,fake),"unconfirmed");
    assert.equal(await runStudioDigest(pool,minute(12),config,40,fake),"no_work");
    assert.deepEqual(seen.map(m=>m.recipient).sort(),[a.email,b.email].sort());
    for(const m of seen) {
      assert.doesNotMatch(m.body,/Sensitive|Completed task|Today task/);
      assert.match(m.body,new RegExp("Overdue orders: "+(m.recipient===a.email?1:4)));
      assert.match(m.body,/Orders due within 7 days: 2\nToday's fittings: 2\nOverdue tasks: 1/);
    }
    const retry = await studio("retry"); await records(retry); await digestPreference(pool,retry.shop,retry.owner,true);
    answer="quota_exhausted";
    assert.equal(await runStudioDigest(pool,minute(13),config,40,fake),"retryable");
    assert.equal(await runStudioDigest(pool,minute(22),config,40,fake),"no_work");
    answer="accepted";
    assert.equal(await runStudioDigest(pool,minute(23),config,40,fake),"accepted");
    assert.equal(await runStudioDigest(pool,minute(35),config,40,fake),"no_work");
    const row = await pool.query("select state,attempts from public.studio_daily_digest_deliveries where shop_id=$1",[retry.shop]);
    assert.deepEqual(row.rows,[{state:"accepted",attempts:2}]);
    for(let n=0;n<5;n++){
      const s=await studio("batch-"+n);
      await records(s);
      assert.equal(await digestPreference(pool,s.shop,s.owner,true),true);
    }
    for(let n=0;n<4;n++) assert.equal(await runStudioDigest(pool,minute(40),config,40,fake,4),"accepted");
    assert.equal(await runStudioDigest(pool,minute(44),config,40,fake,4),"rate_limited");
    assert.equal(await runStudioDigest(pool,minute(45),config,40,fake,4),"accepted");
    // Opt into the new format only in this isolated synthetic run. All previous
    // recipient eligibility, quota and retry checks exercised the legacy mode.
    const oldFlag=process.env.SEWSINESS_DAILY_DIGEST_DETAILS_ENABLED;
    const oldPersonalize=process.env.SEWSINESS_DAILY_DIGEST_PERSONALIZED_ENABLED;
    process.env.SEWSINESS_DAILY_DIGEST_DETAILS_ENABLED="true";
    process.env.SEWSINESS_DAILY_DIGEST_PERSONALIZED_ENABLED="true";
    try {
      const detailed=await studio("detailed"), outside=await studio("outside");
      await pool.query("update public.profiles set full_name=$2 where id=$1",[detailed.owner,"Synthetic Owner"]);
      await pool.query("update public.shops set name=$2 where id=$1",[detailed.shop,"Synthetic Studio"]);
      await pool.query("update public.profiles set full_name=$2 where id=$1",[outside.owner,"Other Owner"]);
      await pool.query("update public.shops set name=$2 where id=$1",[outside.shop,"Other Studio"]);
      await records(detailed,8); await records(outside);
      await digestPreference(pool,outside.shop,outside.owner,false);
      const ids=(await pool.query("select id from public.orders where shop_id=$1",[detailed.shop])).rows.map(x=>x.id);
      const outsiders=(await pool.query("select id from public.orders where shop_id=$1",[outside.shop])).rows.map(x=>x.id);
      assert.equal(await runStudioDigest(pool,minute(50),config,40,fake,4),"accepted");
      const mail=seen.at(-1);
      assert.equal(mail.recipient,detailed.email);
      assert.match(mail.body,/^(Good morning|Good afternoon|Good evening|Hello), Synthetic Owner,\n\nStudio: Synthetic Studio\n/);
      assert.doesNotMatch(mail.body,/Other Owner|Other Studio/);
      assert.match(mail.body,/Overdue orders: 8/);
      assert.match(mail.body,/And 3 more in your Dashboard\./);
      assert.equal((mail.body.match(/#attention=order:/g)||[]).length,7);
      assert.equal((mail.body.match(/#attention=fitting:/g)||[]).length,2);
      assert.equal((mail.body.match(/#attention=task:/g)||[]).length,1);
      assert.match(mail.body,/14:00 GMT/);
      assert.match(mail.body,/time not specified/);
      assert.doesNotMatch(mail.body,/Sensitive|Completed task|Today task/);
      for(const match of mail.body.matchAll(/#attention=(order|fitting|task):([a-f0-9-]+):([a-f0-9-]+)/g)){
        assert.equal(match[2],detailed.shop);
        if(match[1]==="order")assert.ok(ids.includes(match[3]));
        assert.ok(!outsiders.includes(match[3]));
      }
      assert.equal(await runStudioDigest(pool,minute(55),config,40,fake,4),"no_work");
    } finally { if(oldFlag===undefined) delete process.env.SEWSINESS_DAILY_DIGEST_DETAILS_ENABLED; else process.env.SEWSINESS_DAILY_DIGEST_DETAILS_ENABLED=oldFlag;
      if(oldPersonalize===undefined) delete process.env.SEWSINESS_DAILY_DIGEST_PERSONALIZED_ENABLED; else process.env.SEWSINESS_DAILY_DIGEST_PERSONALIZED_ENABLED=oldPersonalize; }
  } finally {
    await pool.query("delete from public.orders where shop_id=any($1::uuid[])",[shops]);
    await pool.query("delete from public.shops where id=any($1::uuid[])",[shops]);
    await pool.query("delete from auth.users where id=any($1::uuid[])",[owners]);
    await pool.end();
  }
});

test("HTTP handlers keep feature default-off, enforce scheduler authentication and block staff changes", async () => {
  const ts = require("typescript"), fs = require("node:fs"), vm = require("node:vm");
  function load(file, modules, env={}) {
    const js = ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const exports = {};
    vm.runInNewContext(js,{
      exports, require: (name) => {
        assert.ok(Object.hasOwn(modules,name),name);
        return modules[name];
      }, Response, Request, Date: class extends Date { constructor() { super("2027-01-11T07:01:00Z"); } },
      process:{env}, console, fetch: () => { throw new Error('unexpected network request'); },
    });
    return exports;
  }
  const real = require("../src/lib/studio-daily-digest.ts");
  let schedulerCalls=0;
  const scheduledDeps = {
    "@/lib/db/pool": { getPool: () => "fixture" },
    "@/lib/integration-settings": { getSettings: async () => ({apps_script_url:"https://script.google.com/macros/s/FIXTURE/exec",apps_script_secret:"m".repeat(32)}) },
    "@/lib/studio-daily-digest": {...real,runStudioDigest:async(pool, now, provider) => {
      schedulerCalls++;
      assert.equal(pool,"fixture");
      assert.equal(real.digestDay(now),"2027-01-11");
      assert.ok(real.appsScriptReady(provider));
      return schedulerCalls < 4 ? "accepted" : "no_work";
    }},
  };
  const key="s".repeat(32);
  const call = (auth) => new Request("https://app.example.invalid/api/internal/daily-digest",{method:"POST",headers:auth?{authorization:auth}:undefined});
  const internal="src/app/api/internal/daily-digest/route.ts";
  const closed=load(internal,scheduledDeps);
  assert.equal((await closed.POST(call("Bearer "+key))).status,404);
  const internalRoute=load(internal,scheduledDeps,{SEWSINESS_DAILY_DIGEST_ENABLED:"true",SEWSINESS_DAILY_DIGEST_SCHEDULER_SECRET:key});
  assert.equal((await internalRoute.POST(call("Bearer "+"m".repeat(32)))).status,401);
  assert.equal((await internalRoute.POST(call())).status,401);
  assert.equal(schedulerCalls,0);
  assert.deepEqual(await (await internalRoute.POST(call("Bearer "+key))).json(),{state:"processed",results:{accepted:3,no_work:1}});
  assert.equal(schedulerCalls,4);
  let role="staff", options=[];
  const preferenceDeps = {
    "@/lib/db/pool": { getPool: () => "fixture" },
    "@/lib/db/session": { getTenant: async () => ({role,shopId:"s",userId:"u"}) },
    "@/lib/studio-daily-digest": { digestPreference: async (...args) => { options.push(args); return args[3] ?? false; }},
  };
  const preferenceFile="src/app/api/auth/studio-reminders/route.ts";
  const preferenceRoute=load(preferenceFile,preferenceDeps,{SEWSINESS_DAILY_DIGEST_ENABLED:"true"});
  const change = (enabled, site="same-origin") => new Request("https://app.example.invalid/api/auth/studio-reminders",{
    method:"PUT",headers:{"content-type":"application/json","sec-fetch-site":site},body:JSON.stringify({enabled,recipient:"not-accepted@example.invalid"}),
  });
  assert.equal((await preferenceRoute.PUT(change(true))).status,404);
  assert.equal((await preferenceRoute.PUT(change(true,"cross-site"))).status,415);
  assert.equal(options.length,0);
  role="madam";
  assert.deepEqual(await (await preferenceRoute.PUT(change(true))).json(),{enabled:true,available:true});
  assert.deepEqual(options,[["fixture","s","u",true]]);
  const unavailable=load(preferenceFile,preferenceDeps);
  assert.equal((await unavailable.PUT(change(true))).status,409);
  assert.deepEqual(await (await unavailable.PUT(change(false))).json(),{enabled:false,available:false});
});

test("gateway accepts exact scoped count and detailed templates in explicitly enabled transactional mode", () => {
  const fs = require("node:fs"), vm = require("node:vm");
  const source = fs.readFileSync("integrations/google-apps-script/Code.gs","utf8");
  const values = { SEWSINESS_SECRET:"m".repeat(32), SEWSINESS_MODE:"transactional" };
  const mockOutbox = [];
  const context = vm.createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>values[k]})},
    ContentService:{MimeType:{JSON:"application/json"},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})},
    Session:{getEffectiveUser:()=>({getEmail:()=>"sewsinessapp@gmail.com"})},
    MailApp:{getRemainingDailyQuota:()=>1,sendEmail:message=>mockOutbox.push(message)},
  });
  vm.runInContext(source,context);
  const content=digestMessage({overdue_orders:1,due_soon:0,today_fittings:2,overdue_tasks:0});
  const data={secret:values.SEWSINESS_SECRET,channel:"email",type:"daily_digest",recipient:"owner@example.invalid",...content};
  const post=override=>context.doPost({postData:{contents:JSON.stringify({...data,...override})}});
  assert.equal(post().code,"digest_not_enabled");
  values.SEWSINESS_DAILY_DIGEST_ENABLED="true";
  values.SEWSINESS_MODE="live";
  assert.equal(post().code,"digest_not_enabled");
  values.SEWSINESS_MODE="recovery";
  assert.equal(post().code,"digest_not_enabled");
  values.SEWSINESS_MODE="transactional";
  assert.equal(post({body:content.body.replace("Today’s","Tomorrow’s").replace("Today's", "Tomorrow's")}).code,"template_not_enabled");
  assert.equal(post({body:content.body.replace("Overdue orders: 1","Overdue orders: 0")}).code,"template_not_enabled");
  assert.equal(post({body:content.body.replace("Overdue orders: 1","Today's fittings: 1")}).code,"template_not_enabled");
  assert.equal(post({body:content.body.replace("Overdue orders: 1","Overdue tasks: 1")}).code,"template_not_enabled");
  assert.equal(post({body:content.body.replace("https://www.sewsiness.com/app","https://somewhere.invalid/")}).code,"template_not_enabled");
  assert.equal(post({body:content.body.replace("Overdue orders: 1","Overdue orders: 1 for Someone")}).code,"template_not_enabled");
  assert.equal(mockOutbox.length,0);
  assert.equal(post().code,"accepted");
  assert.equal(mockOutbox.length,1);
  for (const greeting of ["Good morning,", "Good afternoon,", "Good evening,", "Hello,"]) {
    assert.equal(post({body:content.body.replace(/^.*\n/,greeting+"\n")}).code,"accepted");
  }
  assert.equal(post({body:content.body.replace(/^.*\n/,"Unexpected link\n")}).code,"template_not_enabled");
  assert.equal(mockOutbox.length,5);
  const withFooter=digestMessage({overdue_orders:1,due_soon:0,today_fittings:2,overdue_tasks:0},"GH",new Date("2027-01-11T07:00:00Z"),false,true);
  assert.equal(post({body:withFooter.body}).code,"accepted");
  assert.match(mockOutbox[5].body,/Studio Settings → Operations → Daily reminder email/);
  assert.equal(post({body:withFooter.body.replace("turn it off","click an unrelated link")}).code,"template_not_enabled");
  const shopId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const info={shopId,items:[{kind:"overdue_orders",id,order_id:null,date:"2027-01-10",clock:"00:00",days:-1,total:1}]};
  const detailed=digestMessage({...blank,overdue_orders:1},"GH",new Date("2027-01-11T07:00:00Z"),false,true,info);
  assert.match(detailed.body,/Order #bbbbbbbb: overdue by 1 day/);
  assert.equal(post({body:detailed.body}).code,"accepted");
  assert.match(mockOutbox.at(-1).htmlBody,/sewsiness-wordmark.png/);
  assert.match(mockOutbox.at(-1).htmlBody,/View record/);
  for (const body of [
    detailed.body.replace("Order #bbbbbbbb","Order #cccccccc"),
    detailed.body.replace("#attention=order:","#attention=task:"),
    detailed.body.replace("overdue by 1 day","customer Jane"),
    detailed.body.replace("https://www.sewsiness.com/app#attention","https://outside.invalid/app#attention"),
    detailed.body.replace("Overdue orders: 1","Overdue orders: 2"),
    detailed.body.replace("due 2027-01-10","due 2027-01-10 <script>"),
  ]) assert.equal(post({body}).code,"template_not_enabled");
  const named=digestMessage({...blank,overdue_orders:1},"GH",new Date("2027-01-11T07:00:00Z"),false,true,info,{ownerName:"Ama O’Neil",studioName:"Example & Studio"});
  assert.equal(post({body:named.body}).code,"accepted");
  assert.match(mockOutbox.at(-1).htmlBody,/Good morning, Ama O’Neil,/);
  assert.match(mockOutbox.at(-1).htmlBody,/Studio: Example &amp; Studio/);
  for(const body of [
    named.body.replace("Ama O’Neil","<script>alert(1)</script>"),
    named.body.replace("Ama O’Neil","person@example.com"),
    named.body.replace("Ama O’Neil","A\nB"),
    named.body.replace("Example & Studio","https://outside.invalid"),
    named.body.replace("Example & Studio","outside.invalid"),
    named.body.replace("Example & Studio","X".repeat(121)),
  ]) assert.equal(post({body}).code,"template_not_enabled");
  const {parseAttentionLink}=require("../src/lib/digest-attention-link.ts");
  assert.deepEqual(parseAttentionLink("#attention=order:"+shopId+":"+id),{kind:"order",shopId,id});
  assert.equal(parseAttentionLink("#attention=order:"+shopId+":"+id+"?next=https://outside.invalid"),null);
  assert.equal(parseAttentionLink("#attention=admin:"+shopId+":"+id),null);
  assert.equal(mockOutbox[0].name,"Sewsiness");
  assert.equal(mockOutbox[0].replyTo,"hello@sewsiness.com");
});
