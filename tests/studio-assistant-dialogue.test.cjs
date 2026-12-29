const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),crypto=require("node:crypto");
function load(path,deps={},env={}){const box={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:box,exports:box.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,URL,URLSearchParams,process:{env},console});return box.exports;}
const commands=load("src/lib/studio-assistant-commands.ts"),dialogue=load("src/lib/studio-assistant-dialogue.ts",{"./studio-assistant-commands":commands});
const menu=load("src/lib/menu-config.ts"),roles=load("src/lib/role-access.ts",{"@/lib/menu-config":menu}),trial=load("src/lib/studio-trial.ts"),plans=load("src/lib/plans.ts",{"@/lib/menu-config":menu,"@/lib/studio-trial":trial});
const pages=["orders","tasks","fittings","payments","customers","style-assist"].map(to=>({to,label:to})),now=new Date("2027-01-31T23:59:00Z"),intent=(s,ctx=null,view=pages,write=()=>true)=>dialogue.interpretStudio(s,ctx,view,write,now);
test("natural requests, follow-up period and authorization",()=>{
 const late=intent("How many orders are overdue?");assert.equal(late.kind,"fact");assert.equal(late.fact.topic,"orders");assert.equal(late.fact.period,"overdue");
 const next=intent("what about tomorrow?",late.fact);assert.equal(next.fact.period,"tomorrow");assert.equal(next.fact.topic,"orders");
 assert.equal(intent("show them",late.fact).command.params.deadline,"late");
 const needs=intent("How many fittings?");assert.equal(needs.kind,"clarify");assert.equal(intent("tomorrow",needs.context).fact.topic,"fittings");
 assert.equal(intent("How many orders are overdue?",null,[]).kind,"clarify");
 assert.equal(intent("How much money received this month?").fact.topic,"receipts");
 assert.equal(intent("How much money received tomorrow?").kind,"clarify");
});
test("form prefill allowlisted, dates Ghana boundary, mutations denied",()=>{
 const order=intent("prepare a new order for tomorrow");assert.equal(order.command.destination,"new-order");assert.equal(order.command.params.assistantDeliveryDate,"2027-02-01");
 const task=intent("make a task for a fitting due tomorrow");assert.equal(task.command.params.assistantTaskTitle,"Fitting");assert.equal(task.command.params.assistantTaskDueDate,"2027-02-01");
 assert.equal(intent("prepare a new order for tomorrow",null,pages,()=>false).kind,"clarify");
 assert.equal(intent("make a task for a fitting",null,pages,()=>false).kind,"clarify");
 for(const s of ["delete orders","new order then pay","open https://example.com","send receipt to Alice","prepare a new order for tomorrow; delete tasks","create a task for customer Alice","show me another studio","approve payment"])assert.equal(intent(s).kind,"clarify");
 assert.equal(dialogue.validAssistantDay("2027-02-01",now),"2027-02-01");for(const s of ["2027-02-30","today","2027-03-01","<script>"])assert.equal(dialogue.validAssistantDay(s,now),"");
 assert.equal(dialogue.windowFor("month",now).to,"2027-02-01");
 assert.equal(dialogue.windowFor("week",now).from,"2027-01-25");assert.equal(dialogue.windowFor("week",now).to,"2027-02-01");
 assert.equal(dialogue.windowFor("next-week",now).from,"2027-02-01");assert.equal(dialogue.windowFor("next-week",now).to,"2027-02-08");
 assert.equal(dialogue.windowFor("next7",now).from,"2027-02-01");assert.equal(dialogue.windowFor("next7",now).to,"2027-02-08");
 assert.equal(intent("How many tasks are due next week?").fact.period,"next-week");assert.equal(intent("How many tasks are due this week?").fact.period,"week");
});
test("API no-store, auth, flag, strict enum/no raw text, denied and scope",async()=>{
 let ctx=null,called=0,deny=false;class Denied extends Error {}
 const service={StudioSummaryDenied:Denied,studioFact:async()=>{called++;if(deny)throw new Denied();return {count:2,asOf:now.toISOString()}},prepareAssistant:async()=>{called++;return {allowed:true}}};
 const route=load("src/app/api/studio-assistant/summary/route.ts",{"@/lib/db/session":{getTenant:async()=>ctx},"@/lib/studio-assistant-dialogue":dialogue,"@/lib/studio-assistant-summary.server":service},{STUDIO_VOICE_NAV_ENABLED:"true"});
 const get=(q,headers={})=>route.GET(new Request("https://sewsiness.com/api/studio-assistant/summary?"+q,{headers}));
 assert.equal((await get("topic=orders&period=today")).status,401);
 ctx={userId:"u",shopId:"s",role:"madam"};for(const q of ["topic=orders&period=today&shopId=foreign","topic=orders&period=today&message=Alice","topic=receipts&period=tomorrow","topic=secret&period=today","prepare=delete","topic=orders&topic=tasks&period=today"])assert.equal((await get(q)).status,400);
 assert.equal((await get("topic=orders&period=today",{"sec-fetch-site":"cross-site"})).status,403);assert.equal(called,0);
 let response=await get("topic=orders&period=today");assert.equal(response.headers.get("cache-control"),"private, no-store");assert.equal((await response.json()).scope.shopId,"s");deny=true;assert.equal((await get("topic=orders&period=today")).status,403);
 deny=false;assert.equal((await(await get("prepare=new-order")).json()).allowed,true);
 const off=load("src/app/api/studio-assistant/summary/route.ts",{"@/lib/db/session":{getTenant:async()=>ctx},"@/lib/studio-assistant-dialogue":dialogue,"@/lib/studio-assistant-summary.server":service},{STUDIO_VOICE_NAV_ENABLED:"false",NEXT_PUBLIC_STUDIO_VOICE_NAV_ENABLED:"true"});
 assert.equal((await off.GET(new Request("https://sewsiness.com/api?topic=orders&period=today"))).status,503);
});
const url=process.env.STUDIO_ASSISTANT_FIXTURE_DB;
test("isolated PostgreSQL: tenant, assigned role, invited/revoked/suspended, menu, owner-only finance and post-trial read-only", {skip:!url}, async()=>{
 const addr=new URL(url);assert.ok(["127.0.0.1","localhost"].includes(addr.hostname));assert.equal(addr.pathname,"/studio_assistant_fixture");
 const {Pool}=require("pg"),pool=new Pool({connectionString:url,max:3}),[a,b,owner,staff,trainer,trainee,other,invite,oa,ob,oc,od]=Array.from({length:12},crypto.randomUUID);
 try{
 await pool.query(`create table public.shops(id uuid primary key,plan text,trial_ends_at timestamptz,academy_paid_until timestamptz,currency text,suspended_at timestamptz);
 create table public.profiles(id uuid primary key,shop_id uuid,role text,is_active boolean,can_access_orders boolean,mentor_id uuid);
 create table public.studio_memberships(user_id uuid,shop_id uuid,role text,status text,unique(user_id,shop_id));
 create table public.system_menu_settings(menu_key text primary key,enabled boolean);
 create table public.system_role_access(role text,menu_key text,can_view boolean,can_edit boolean,primary key(role,menu_key));
 create table public.orders(id uuid primary key,shop_id uuid,status text,assigned_staff_id uuid,delivery_date date);
 create table public.tasks(shop_id uuid,staff_id uuid,status text,due_date timestamptz);
 create table public.fittings(order_id uuid,status text,date timestamptz);
 create table public.payments(order_id uuid,amount numeric,date timestamptz);`);
 await pool.query("insert into shops values($1,'enterprise',null,null,'GHS',null),($2,'enterprise',null,null,'GHS',null)",[a,b]);
 for(const [id,shop,role,mentor,status] of [[owner,a,"madam",null,"active"],[staff,a,"staff",null,"active"],[trainer,a,"trainer",null,"active"],[trainee,a,"trainee",trainer,"active"],[other,b,"madam",null,"active"],[invite,a,"staff",null,"invited"]]){await pool.query("insert into profiles values($1,$2,$3,true,false,$4)",[id,shop,role,mentor]);await pool.query("insert into studio_memberships values($1,$2,$3,$4)",[id,shop,role,status]);}
 await pool.query("insert into orders values($1,$2,'Confirmed',$3,'2027-01-30'),($4,$2,'Confirmed',null,'2027-01-30'),($5,$2,'Confirmed',$6,'2027-01-30'),($7,$8,'Confirmed',null,'2027-01-30')",[oa,a,staff,ob,oc,trainer,od,b]);
 await pool.query("insert into tasks values($1,$2,'To Do','2027-01-31'),($1,$3,'To Do','2027-01-31'),($1,$4,'To Do','2027-01-31'),($5,$6,'To Do','2027-01-31')",[a,staff,trainer,trainee,b,other]);
 await pool.query("insert into fittings values($1,'Scheduled','2027-02-01'),($2,'Scheduled','2027-02-01')",[oa,od]);await pool.query("insert into payments values($1,100,'2027-01-31'),($2,9999,'2027-01-31')",[oa,od]);
 const server=load("src/lib/studio-assistant-summary.server.ts",{"@/lib/db/pool":{getPool:()=>pool},"@/lib/role-access":roles,"@/lib/plans":plans,"@/lib/studio-assistant-dialogue":dialogue});
 const context=(id,shop,role)=>({userId:id,shopId:shop,role}),own=context(owner,a,"madam"),worker=context(staff,a,"staff"),mentor=context(trainer,a,"trainer"),learner=context(trainee,a,"trainee");
 const read=(ctx,topic,period)=>server.studioFact(ctx,{topic,period},now);
 assert.equal((await read(own,"orders","overdue")).count,3);assert.equal((await read(worker,"orders","overdue")).count,2);assert.equal((await read(context(other,b,"madam"),"orders","overdue")).count,1);
 assert.equal((await read(worker,"tasks","today")).count,1);assert.equal((await read(mentor,"tasks","today")).count,2);assert.equal((await read(learner,"tasks","today")).count,1);
 await assert.rejects(read(learner,"orders","overdue"));assert.equal((await read(own,"fittings","tomorrow")).count,1);
 assert.equal((await read(own,"receipts","today")).amount,100);await assert.rejects(read(worker,"receipts","today"));await assert.rejects(read(context(owner,b,"madam"),"orders","overdue"));await assert.rejects(read(context(invite,a,"staff"),"tasks","today"));
 assert.equal((await server.prepareAssistant(own,"new-order")).allowed,true);await assert.rejects(server.prepareAssistant(worker,"new-task"));
 await pool.query("insert into system_role_access values('staff','orders',false,false)");await assert.rejects(read(worker,"orders","overdue"));
 await pool.query("insert into system_menu_settings values('fittings',false)");await assert.rejects(read(own,"fittings","tomorrow"));
 await pool.query("update shops set plan='trial',trial_ends_at='2020-01-01' where id=$1",[a]);await assert.rejects(server.prepareAssistant(own,"new-order"));assert.equal((await read(own,"orders","overdue")).count,3);
 await pool.query("update studio_memberships set status='removed' where user_id=$1",[staff]);await assert.rejects(read(worker,"tasks","today"));
 await pool.query("update shops set suspended_at=now() where id=$1",[a]);await assert.rejects(read(own,"orders","overdue"));
 }finally{await pool.end();}
});
