const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),ts=require("typescript"),{Pool}=require("pg");
const root=path.join(__dirname,".."),connection=process.env.RTW_CHECKOUT_TEST_DB;
function load(file,deps={},env={}){const module={exports:{}},filename=path.join(root,file);vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,require:key=>{assert.ok(Object.hasOwn(deps,key),key);return deps[key]},Response,Request,Headers,URL,process:{env},console},{filename});return module.exports;}
const env={RTW_RESERVATION_EXPIRY_ENABLED:"true",NEXT_PUBLIC_APP_URL:"https://example.invalid"};
const helper=load("src/lib/ready-to-wear-reservation.ts",{},env),response=load("src/lib/private-response.ts");
test("private checkout link validation and opt-in switches",()=>{
 assert.equal(helper.reservationExpiryEnabled(),true);assert.equal(load("src/lib/ready-to-wear-reservation.ts").reservationExpiryEnabled(),false);
 for(const url of ["http://checkout.paystack.com/x","https://checkout.paystack.com.evil.invalid/x","https://checkout.paystack.com@evil.invalid/x","https://u:p@checkout.paystack.com/x","https://checkout.paystack.com:444/x"])assert.equal(helper.validCheckoutUrl(url),false);
 assert.equal(helper.validCheckoutUrl("https://checkout.paystack.com/test"),true);
});
test("isolated PostgreSQL: expiry, provider single claim, retry reuse, uncertain holds, tenant isolation", {skip:!connection},async()=>{
 const url=new URL(connection);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/rtw_checkout_safety_fixture");
 const pool=new Pool({connectionString:connection,max:12});
 try{
  await pool.query("create schema private; create table public.shops(id uuid primary key default gen_random_uuid(),name text not null,suspended_at timestamptz);create function public.current_shop_id() returns uuid language sql as 'select null::uuid';");
  for(const file of ["063_ready_to_wear.sql","064_rtw_paystack_delivery.sql","065_rtw_manual_payments.sql","20261125_rtw_image_gallery.sql","20261125_rtw_product_organisation.sql","20261126_rtw_stock_ledger.sql","20261127_rtw_promotions.sql","20261128_rtw_cost_accounting.sql","20270305_rtw_checkout_safety.sql"])await pool.query(fs.readFileSync(path.join(root,"db/migrations",file),"utf8"));
  const shops=(await pool.query("insert into shops(name) values('Synthetic A'),('Synthetic B') returning id")).rows;
  async function product(shop){const {rows:[p]}=await pool.query("insert into rtw_products(shop_id,title,price,published) values($1,'Sample garment',20,true) returning id",[shop.id]);const {rows:[v]}=await pool.query("insert into rtw_variants(product_id,size,color,stock) values($1,'M','Burgundy',0) returning id",[p.id]);return {shop:shop.id,product:p.id,variant:v.id};}
  const a=await product(shops[0]),b=await product(shops[1]);
  async function order(p,expiry="past",state="unstarted",method="paystack"){
   const {rows:[o]}=await pool.query(`insert into rtw_orders(shop_id,product_id,variant_id,quantity,unit_price,total,customer_name,customer_phone,customer_email,delivery_address,delivery_city,payment_method,reservation_expires_at,payment_status,payment_reference,payment_init_started_at)
    values($1,$2,$3,1,20,20,'Synthetic customer','0000000000','fixture@example.invalid','Fictional address','Fictional city',$4,case $5 when 'past' then now()-interval '1 minute' when 'future' then now()+interval '10 minutes' else null end,
    case when $6='unstarted' then 'Unpaid' else 'Pending verification' end,
    case when $6='unstarted' then null else 'fixture_'||gen_random_uuid()::text end,case when $6='started' then now() else null end) returning id`,[p.shop,p.product,p.variant,method,expiry,state]);return o.id;
  }
  const expired=await order(a),latest=await order(a,"future"),uncertain=await order(a,"past","started"),legacy=await order(a,"none"),manual=await order(a,"past","unstarted","manual"),other=await order(b);
  const deps={"@/lib/db/pool":{getPool:()=>pool},"@/lib/ready-to-wear-rate-limit":{enforceShopRateLimit:async()=>null},"@/lib/ready-to-wear-reservation":helper,"@/lib/private-response":response};
  let providerCalls=0,fail=false;
  deps["@/lib/ready-to-wear-paystack"]={paymentConfiguration:async()=>({enabled:true}),paystackRequest:async(_route,opts)=>{providerCalls++;const {reference}=JSON.parse(opts.body);await new Promise(r=>setTimeout(r,25));if(fail)throw Error("Synthetic uncertain network timeout");return {reference,authorization_url:"https://checkout.paystack.com/synthetic"};}};
  const init=load("src/app/api/ready-to-wear/payments/initialize/route.ts",deps,env),shop=load("src/app/api/ready-to-wear/shop/[shopId]/route.ts",deps,env);
  const start=(id,phone="0000000000")=>init.POST(new Request("https://example.invalid/init",{method:"POST",body:JSON.stringify({orderId:id,phone})}));
  const readStock=async p=>(await pool.query("select stock from rtw_variants where id=$1",[p.variant])).rows[0].stock;
  const get=async id=>(await pool.query("select * from rtw_orders where id=$1",[id])).rows[0];
  const owner=load("src/app/api/ready-to-wear/orders/[id]/route.ts",{...deps,"@/lib/db/session":{getTenant:async()=>({role:"madam",shopId:a.shop})}},env);
  const releaseOwner=(id)=>owner.POST(new Request("https://example.invalid/release",{method:"POST",body:JSON.stringify({action:"release_expired_reservation",confirmExpired:true})}),{params:Promise.resolve({id})});
  const wrong=await releaseOwner(other), pending=await releaseOwner(uncertain);assert.equal(wrong.status,409,JSON.stringify({id:other,body:await wrong.json()}));assert.equal(pending.status,409,JSON.stringify({id:uncertain,body:await pending.json()}));
  const catalog=await shop.GET(new Request("https://example.invalid/shop"),{params:Promise.resolve({shopId:a.shop})});
  assert.equal(catalog.status,200);assert.equal((await catalog.json()).products[0].variants[0].stock,1);assert.equal(await readStock(a),0);
  assert.equal((await start(expired)).status,409);assert.equal(providerCalls,0);
  const release=()=>pool.query("select private.rtw_expire_unstarted($1,$2,$3) as released",[a.shop,a.product,a.variant]).then(r=>r.rows[0].released);
  assert.equal((await Promise.all([release(),release(),release()])).reduce((x,y)=>x+y,0),1);
  assert.equal(await readStock(a),1);assert.equal(await readStock(b),0);assert.equal((await get(expired)).status,"Cancelled");assert.ok((await get(expired)).reservation_released_at);
  for(const id of [latest,uncertain,legacy,manual,other])assert.equal((await get(id)).status,"Pending payment");
  const simultaneous=await Promise.all([start(latest),start(latest),start(latest),start(latest)]);
  assert.ok(simultaneous.some(r=>r.status===200));assert.ok(simultaneous.every(r=>[200,409].includes(r.status)));assert.equal(providerCalls,1);
  const retry=await start(latest);assert.equal(retry.status,200);assert.equal((await retry.json()).authorizationUrl,"https://checkout.paystack.com/synthetic");assert.equal(retry.headers.get("cache-control"),"private, no-store, max-age=0");assert.equal(providerCalls,1);
  assert.equal((await start(latest,"1111111111")).status,404);assert.equal((await start(uncertain)).status,409);assert.equal(providerCalls,1);
  const failed=await order(a,"future");fail=true;assert.equal((await start(failed)).status,502);assert.equal((await start(failed)).status,409);assert.equal(providerCalls,2);
  await pool.query("update rtw_orders set reservation_expires_at=now()-interval '1 minute' where id in ($1,$2)",[latest,failed]);assert.equal(await release(),0);assert.equal((await get(failed)).payment_status,"Pending verification");
  assert.equal((await pool.query("select count(*)::int n from rtw_stock_movements where reason='Expired unstarted online reservation'")).rows[0].n,1);
  const place=await shop.POST(new Request("https://example.invalid/order",{method:"POST",body:JSON.stringify({productId:b.product,variantId:b.variant,quantity:1,expectedUnitMinor:2000,name:"Synthetic customer",phone:"0000000000",email:"fixture@example.invalid",address:"Fictional address",city:"Fictional city",paymentMethod:"paystack"})}),{params:Promise.resolve({shopId:b.shop})});
  assert.equal(place.status,201);assert.ok((await place.json()).reservationExpiresAt);assert.equal(await readStock(b),0);assert.equal((await get(other)).status,"Cancelled");assert.equal(await readStock(a),1);
  const ownerExpired=await order(a);assert.equal((await releaseOwner(ownerExpired)).status,200);assert.equal((await releaseOwner(ownerExpired)).status,409);assert.equal(await readStock(a),2);
 }finally{await pool.end();}
});
