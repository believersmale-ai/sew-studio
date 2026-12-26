// Synthetic local database only. Never use DATABASE_URL or external AI/SMTP.
const {test}=require("node:test"),assert=require("node:assert/strict"),{randomUUID,randomBytes}=require("node:crypto"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),{Pool}=require("pg");
test("owner-only audited downloads, tracking credentials and admin access are isolated",async()=>{
 const db=process.env.ACCESS_EXPORT_TEST_DB;
 assert.ok(db,"Use disposable access_export_fixture");
 const url=new URL(db);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/access_export_fixture");
 const pool=new Pool({connectionString:db}),root=path.resolve(__dirname,"../src"),mods=new Map(),logs=[];
 let tenant=null,systemAdmin=null,requestDb=null;
 const logger={warn:(...args)=>logs.push(args),error:(...args)=>logs.push(args),log:()=>{}};
 function load(file){
  if(mods.has(file))return mods.get(file).exports;
  const mod={exports:{}};mods.set(file,mod);
  const compiled=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  new Function("require","module","exports","console",compiled)(name=>{
   if(name==="@/lib/db/pool" || path.resolve(path.dirname(file),name)==path.join(root,"lib/db/pool"))return {getPool:()=>pool};
   if(name==="@/lib/db/session")return {getTenant:async()=>tenant,getSystemAdminSession:async()=>systemAdmin};
   if(name==="@/lib/db/requestClient")return {createRequestClient:async()=>requestDb};
   if(name==="@/lib/db/adminClient")return {createAdminClient:()=>new (load(path.join(root,"lib/db/client.ts")).DbClient)("service_role")};
   if(name.startsWith("@/"))return load(path.join(root,name.slice(2)+".ts"));
   if(name.startsWith("."))return load(path.resolve(path.dirname(file),name+".ts"));
   return require(name);
  },mod,mod.exports,logger);return mod.exports;
 }
 const roleDb=(id,shopId)=>{const d=new (load(path.join(root,"lib/db/client.ts")).DbClient)("authenticated",id);d.activeShopId=shopId;return d;};
 const route=p=>load(path.join(root,p+"/route.ts"));
 const req=(uri="/api/test",method="GET",body,headers={})=>new Request("https://www.sewsiness.com"+uri,{method,headers:{...(body===undefined?{}:{"content-type":"application/json"}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const ctx=(name,v)=>({params:Promise.resolve({[name]:v})});
 const token=()=>randomBytes(32).toString("base64url");
 const hasPrivate=res=>assert.match(res.headers.get("cache-control")??"",/private.*no-store/);
 try{
  const {migrate}=await import("../scripts/migrate.mjs");await migrate(db,()=>{});
  async function studio(tag){
   const shopId=randomUUID(),owner=randomUUID(),trainer=randomUUID(),cust=randomUUID(),order=randomUUID(),upload=randomUUID(),notice=randomUUID(),credential=token();
   await pool.query("insert into public.shops(id,name,slug) values($1,$2,$3)",[shopId,tag,shopId]);
   for(const [id,role] of [[owner,"madam"],[trainer,"trainer"]]){
    await pool.query("insert into auth.users(id,email) values($1,$2)",[id,id+"@example.invalid"]);
    await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,$3,$4,$5)",[id,shopId,role,tag+" "+role,id+"@example.invalid"]);
   }
   await pool.query("insert into public.settings(shop_id,studio_name,contact_phone,contact_email) values($1,$2,'0240000000','studio@example.invalid')",[shopId,tag]);
   await pool.query("insert into public.customers(id,shop_id,name,phone,email,notes,portal_token) values($1,$2,$3,'0241234567','private@example.invalid',$4,$5)",[cust,shopId,tag,"  =PRIVATE("+tag+")",credential]);
   await pool.query("insert into public.uploads(id,shop_id,content_type,bytes) values($1,$2,'image/png',$3)",[upload,shopId,Buffer.from([137,80,78,71])]);
   await pool.query("insert into public.orders(id,shop_id,customer_id,garment_design,design_image,order_date,selling_price,fabric_cost,notes) values($1,$2,$3,$4,$5,now(),500,30,'INTERNAL COST NOTE')",[order,shopId,cust,tag+" dress","/api/files/"+upload]);
   await pool.query("insert into public.payments(order_id,amount,note) values($1,12,'PRIVATE PAYMENT NOTE')",[order]);
   await pool.query("insert into public.fittings(order_id,date,notes) values($1,now(),'PRIVATE FITTING NOTE')",[order]);
   await pool.query("insert into public.customer_notifications(id,shop_id,customer_id,order_id,type,title,body) values($1,$2,$3,$4,'message','Update',$5)",[notice,shopId,cust,order,tag+" notice"]);
   return {shopId,owner,trainer,cust,order,upload,notice,credential};
  }
  const a=await studio("Fixture A"),b=await studio("Fixture B");
  const asMember=(s,role)=>({shopId:s.shopId,userId:role==="madam"?s.owner:s.trainer,role,db:roleDb(role==="madam"?s.owner:s.trainer,s.shopId)});
  const exp=route("app/api/export/[kind]");
  assert.equal((await exp.GET(req(),ctx("kind","customers"))).status,401);
  tenant=asMember(a,"trainer");
  for(const kind of ["customers","orders"])assert.equal((await exp.GET(req(),ctx("kind",kind))).status,403);
  assert.equal((await pool.query("select count(*)::int as n from private.studio_export_audit")).rows[0].n,0);
  tenant=asMember(a,"madam");
  assert.equal((await exp.GET(req("/api/test","GET",undefined,{"Sec-Fetch-Site":"cross-site"}),ctx("kind","customers"))).status,403);
  const csv=await exp.GET(req(),ctx("kind","customers"));assert.equal(csv.status,200);hasPrivate(csv);
  const body=await csv.text();assert.match(body,/Fixture A/);assert.doesNotMatch(body,/Fixture B|portal_token/);assert.match(body,/'  =PRIVATE/);
  const orders=await exp.GET(req(),ctx("kind","orders"));assert.equal(orders.status,200);hasPrivate(orders);
  assert.match(await orders.text(),/Fixture A dress/);
  const audits=(await pool.query("select shop_id,actor_id,kind,row_count from private.studio_export_audit order by id")).rows;
  assert.equal(audits.length,2);assert.deepEqual(audits.map(x=>[x.shop_id,x.actor_id,x.kind,x.row_count]),[[a.shopId,a.owner,"customers",1],[a.shopId,a.owner,"orders",1]]);
  const connection=await pool.connect();try{await connection.query("set role authenticated");await assert.rejects(connection.query("select * from private.studio_export_audit"),{code:"42501"});}finally{await connection.query("reset role");connection.release();}
  await pool.query("update public.studio_memberships set status='removed',removed_at=now() where user_id=$1 and shop_id=$2",[a.owner,a.shopId]);
  const revoked=await exp.GET(req(),ctx("kind","customers"));assert.equal(revoked.status,403);
  await pool.query("update public.studio_memberships set status='active',removed_at=null where user_id=$1 and shop_id=$2",[a.owner,a.shopId]);
  // Tenant-scoped portal and protected file checks; header path preferred.
  const issue=route("app/api/customers/[id]/portal-token"),portal=route("app/api/portal/[token]"),notices=route("app/api/portal/[token]/notifications"),files=route("app/api/files/[id]");
  tenant=asMember(a,"trainer");assert.equal((await issue.POST(req("/api/issue","POST",{}),ctx("id",a.cust))).status,403);
  tenant=asMember(a,"madam");assert.equal((await issue.POST(req("/api/issue","POST",{}),ctx("id",b.cust))).status,404);
  const issued=await issue.POST(req("/api/issue","POST",{}),ctx("id",a.cust));hasPrivate(issued);
  assert.deepEqual(await issued.json(),{token:a.credential,url:"/portal#token="+a.credential});
  tenant=null;
  const header={Authorization:"Bearer "+a.credential},access=req("/api/portal/access","GET",undefined,header);
  const response=await portal.GET(access,ctx("token","access"));assert.equal(response.status,200);hasPrivate(response);
  const pd=await response.json();assert.equal(pd.customer.name,"Fixture A");assert.deepEqual(Object.keys(pd.customer),["id","name"]);assert.equal(pd.shop.contactEmail,"studio@example.invalid");
  assert.equal(pd.orders.length,1);assert.equal(pd.orders[0].sellingPrice,500);assert.equal(pd.orders[0].designImage,"/api/files/"+a.upload);
  assert.equal("note" in pd.orders[0].payments[0],false);assert.equal("notes" in pd.orders[0].fittings[0],false);assert.doesNotMatch(JSON.stringify(pd),/Fixture B|private@example|PRIVATE PAYMENT|INTERNAL COST|Bearer/);
  assert.equal((await portal.GET(req(),ctx("token",a.credential))).status,200);
  assert.equal((await portal.GET(req(),ctx("token","access"))).status,404);
  assert.equal((await files.GET(req("/api/files/"+a.upload,"GET",undefined,header),ctx("id",a.upload))).status,200);
  assert.equal((await files.GET(req("/api/files/"+b.upload,"GET",undefined,header),ctx("id",b.upload))).status,404);
  assert.equal((await files.GET(req("/api/files/"+a.upload+"?t="+a.credential),ctx("id",a.upload))).status,200);
  const n=await notices.GET(access,ctx("token","access"));assert.equal(n.status,200);const ns=await n.json();assert.equal(ns.length,1);assert.equal(ns[0].body,"Fixture A notice");assert.equal("recipient" in ns[0],false);
  assert.equal((await notices.PATCH(req("/api/portal/access/notifications","PATCH",undefined,header),ctx("token","access"))).status,200);
  assert.ok((await pool.query("select read_at from public.customer_notifications where id=$1",[a.notice])).rows[0].read_at);
  assert.equal((await pool.query("select read_at from public.customer_notifications where id=$1",[b.notice])).rows[0].read_at,null);
  tenant=asMember(a,"madam");
  const rotate=await issue.PUT(req("/api/issue","PUT",{}),ctx("id",a.cust));assert.equal(rotate.status,200);
  const replacement=(await rotate.json()).token;assert.notEqual(replacement,a.credential);
  tenant=null;assert.equal((await portal.GET(access,ctx("token","access"))).status,404);
  assert.equal((await portal.GET(req("/api/portal/access","GET",undefined,{Authorization:"Bearer "+replacement}),ctx("token","access"))).status,200);
  tenant=asMember(a,"madam");assert.equal((await issue.DELETE(req("/api/issue","DELETE"),ctx("id",a.cust))).status,200);
  tenant=null;assert.equal((await portal.GET(req("/api/portal/access","GET",undefined,{Authorization:"Bearer "+replacement}),ctx("token","access"))).status,404);
  // Real migrated authority, no legacy promotion on unavailable columns.
  const adminId=randomUUID(),delegated=randomUUID();
  for(const [id,isSuper] of [[adminId,true],[delegated,false]]){
   await pool.query("insert into auth.users(id,email) values($1,$2)",[id,id+"@example.invalid"]);
   await pool.query("insert into public.system_admins(id,email,full_name,is_super,areas) values($1,$2,'Fixture',$3,$4)",[id,id+"@example.invalid",isSuper,isSuper?[]:["studios"]]);
  }
  const adminLogin=route("app/api/admin-auth/login"),adminStatus=route("app/api/admin-auth/status"),adminDetail=route("app/api/admin/shops/[id]");
  const makeLogin=(id,authorityFailure=false)=>{
   const d=new (load(path.join(root,"lib/db/client.ts")).DbClient)("service_role");
   let signouts=0;
   return {get signouts(){return signouts;},auth:{signInWithPassword:async()=>({data:{user:{id}}}),signOut:async()=>{signouts++}},from:authorityFailure?()=>({select:()=>({eq:()=>({maybeSingle:async()=>({error:{message:"PRIVATE: fixture@example.invalid"}})})})}):d.from.bind(d)};
  };
  requestDb=makeLogin(adminId);let login=await adminLogin.POST(req("/api/admin-auth/login","POST",{email:"fixture@example.invalid",password:"synthetic-only"}));assert.equal(login.status,200);assert.equal((await login.json()).admin.isSuper,true);
  requestDb=makeLogin(delegated);login=await adminLogin.POST(req("/api/admin-auth/login","POST",{email:"fixture@example.invalid",password:"synthetic-only"}));assert.equal(login.status,200);assert.equal((await login.json()).admin.isSuper,false);
  requestDb=makeLogin(delegated,true);login=await adminLogin.POST(req("/api/admin-auth/login","POST",{email:"fixture@example.invalid",password:"synthetic-only"}));assert.equal(login.status,503);assert.equal(requestDb.signouts,1);
  assert.doesNotMatch(await login.text(),/PRIVATE|fixture@example/);assert.doesNotMatch(JSON.stringify(logs),/PRIVATE:|fixture@example|synthetic-only/);
  assert.equal((await adminStatus.GET()).status,401);
  systemAdmin={adminId:delegated,email:"fixture@example.invalid",isSuper:false,areas:["academy"]};
  assert.equal((await adminDetail.GET(req(),ctx("id",a.shopId))).status,403);
  systemAdmin={...systemAdmin,areas:["studios"]};
  const detail=await adminDetail.GET(req(),ctx("id",a.shopId));assert.equal(detail.status,200);
  const data=await detail.json();assert.equal(data.recentOrders[0].sellingPrice,null);assert.equal(data.recentOrders[0].customerName,null);
  assert.equal((await adminDetail.PATCH(req("/api/shop","PATCH",{plan:"pro"}),ctx("id",a.shopId))).status,403);
  assert.equal((await pool.query("select plan from public.shops where id=$1",[a.shopId])).rows[0].plan,"trial");
 }finally{await pool.end();}
});
