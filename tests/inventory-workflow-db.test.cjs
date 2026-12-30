const assert=require("node:assert/strict"),{test}=require("node:test"),{randomUUID,randomBytes,createHash}=require("node:crypto"),{Pool}=require("pg"),sharp=require("sharp");
const db=new URL(process.env.INVENTORY_TEST_DB),base=new URL(process.env.INVENTORY_TEST_URL);
assert.equal(db.hostname,"127.0.0.1");assert.equal(db.port,"55482");assert.equal(db.pathname,"/sew_inventory_fixture");assert.equal(base.hostname,"127.0.0.1");assert.equal(base.port,"35482");
const pool=new Pool({connectionString:db.href});
const one=async(sql,args=[]) => (await pool.query(sql,args)).rows[0];
const query=(sql,args=[])=>pool.query(sql,args);
async function studio(name){
 const shop=(await one("insert into public.shops(name,slug,plan,trial_ends_at) values($1,$2,'enterprise',now()+interval '30 days') returning id",[name,randomUUID()])).id;
 const id=randomUUID(),email=id+"@example.invalid",token=randomBytes(32).toString("base64url");
 await query("insert into auth.users(id,email) values($1,$2)",[id,email]);
 await query("insert into public.profiles(id,email,full_name,role,shop_id) values($1,$2,$3,'madam',$4)",[id,email,"Sample Owner",shop]);
 await query("insert into private.sessions(token_hash,user_id,active_shop_id,expires_at) values($1,$2,$3,now()+interval '1 day')",[createHash("sha256").update(token).digest("hex"),id,shop]);
 await query("insert into public.settings(shop_id,studio_name) values($1,$2)",[shop,name]);
 const customer=(await one("insert into public.customers(shop_id,name) values($1,'Example Customer') returning id",[shop])).id;
 const orders={};
 for(const [key,status,own] of [["active","In Production",false],["quote","Quoted",false],["customer","In Production",true],["unknown","In Production",null],["completed","Completed",false]]){
  const order=(await one("insert into public.orders(shop_id,customer_id,garment_design,selling_price,fabric_cost,labour_cost,order_date,status,customer_supplied_fabric) values($1,$2,$3,500,120,90,now(),$4,$5) returning id",[shop,customer,"Example "+key,status,own])).id;
  await query("insert into public.order_cost_reconciliations(shop_id,order_id,quoted_price,estimated_lines) values($1,$2,500,$3)",[shop,order,JSON.stringify([{key:"materials",label:"Fabric / materials",amount:110},{key:"wastage",label:"Material wastage",amount:10},{key:"labour",label:"Labour",amount:90},{key:"other",label:"Other production costs",amount:0}])]);
  orders[key]=order;
 }
 return {shop,id,token,orders};
}
async function req(studio,path,method="GET",body){
 const response=await fetch(new URL(path,base),{method,headers:{Cookie:"sew_session="+studio.token,Origin:base.origin,"Content-Type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{data=raw;}
 return {status:response.status,data,raw};
}
const expect=async(p,status)=>{const r=await p;assert.equal(r.status,status,r.raw.slice(0,500));return r.data;};
const itemPath=id=>"/api/inventory/"+id;
test("inventory end-to-end: codes, weighted prices, order issues/returns, count, market run, QR data and isolation",async()=>{
 try{
  const a=await studio("Synthetic Inventory A"),b=await studio("Synthetic Inventory B");
  const payload={name:"Lemon organza",category:"Fabric",unit:"yards",openingQuantity:20,reorderLevel:4,unitCost:35,skuPrefix:"FAB",widthInches:60};
  const created=await expect(req(a,"/api/inventory","POST",payload),201),id=created.id;
  assert.equal(created.sku,"FAB-001");
  assert.equal((await expect(req(b,"/api/inventory","POST",payload),201)).sku,"FAB-001");
  const variants=await Promise.all(["Ivory","Black","Royal blue"].map(color=>expect(req(a,"/api/inventory","POST",{...payload,name:"Satin",variantColor:color,openingQuantity:8,skuPrefix:"STU"}),201)));
  assert.equal(new Set(variants.map(v=>v.sku)).size,3);
  assert.deepEqual(variants.map(v=>v.sku).sort(),["STU-001","STU-002","STU-003"]);
  const manual=await expect(req(a,"/api/inventory","POST",{...payload,name:"Zip",category:"Zippers",widthInches:null,sku:"12345678"}),201);assert.equal(manual.sku,"12345678");
  await expect(req(a,"/api/inventory","POST",{...payload,name:"Second zip",sku:"12345678"}),409);
  const list=await expect(req(a,"/api/inventory"),200);
  assert.equal(list.skuPrefix,"STU");
  assert.equal(list.items.filter(x=>x.variant_group==="Satin").length,3);
  assert.equal(Number(list.items.find(x=>x.id===id).width_inches),60);
  assert.equal((await expect(req(b,"/api/inventory"),200)).items.some(x=>x.id===id),false);
  const issue={type:"issue",quantity:4,note:"Actual garment consumption",orderId:a.orders.active,requestId:randomUUID()};
  await expect(req(a,itemPath(id)+"/movements","POST",issue),201);
  await expect(req(a,itemPath(id)+"/movements","POST",issue),200);
  await expect(req(a,itemPath(id)+"/movements","POST",{...issue,quantity:5}),409);
  for(const orderId of [a.orders.quote,a.orders.completed,a.orders.customer,a.orders.unknown,b.orders.active]){const response=await req(a,itemPath(id)+"/movements","POST",{...issue,orderId,requestId:randomUUID()});assert.ok([404,409].includes(response.status),response.raw);}
  assert.equal(Number((await one("select quantity from public.inventory_items where id=$1",[id])).quantity),16);
  let usage=await expect(req(a,"/api/orders/"+a.orders.active+"/inventory"),200);
  assert.equal(usage.totalMaterialCost,140);
  assert.equal(usage.lines.length,1);
  const issueId=usage.lines[0].id;
  await expect(req(a,itemPath(id)+"/movements","POST",{type:"receive",quantity:10,receiptUnitCost:40,requestId:randomUUID()}),201);
  assert.equal(Number((await one("select unit_cost from public.inventory_items where id=$1",[id])).unit_cost),36.92);
  assert.equal((await expect(req(a,"/api/orders/"+a.orders.active+"/inventory"),200)).totalMaterialCost,140);
  const available=await expect(req(a,itemPath(id)+"/movements?orderId="+a.orders.active),200);assert.equal(available[0].id,issueId);
  await expect(req(a,itemPath(id)+"/movements","POST",{type:"return",orderId:a.orders.active,reversalOf:issueId,quantity:1,requestId:randomUUID()}),201);
  await expect(req(a,itemPath(id)+"/movements","POST",{type:"return",orderId:a.orders.active,reversalOf:issueId,quantity:4,requestId:randomUUID()}),409);
  usage=await expect(req(a,"/api/orders/"+a.orders.active+"/inventory"),200);assert.equal(usage.totalMaterialCost,105);
  assert.equal(Number((await one("select unit_cost_at_movement from public.inventory_movements where reversal_of=$1",[issueId])).unit_cost_at_movement),35);
  await expect(req(a,itemPath(id)+"/movements","POST",{type:"stocktake",expectedQuantity:16,countedQuantity:14,note:"Stale count"}),409);
  await expect(req(a,itemPath(id)+"/movements","POST",{type:"stocktake",expectedQuantity:27,countedQuantity:14,note:"Physical count"}),201);
  const row=await one("select stocktake_expected,stocktake_counted,quantity_delta from public.inventory_movements where item_id=$1 and stocktake_counted is not null",[id]);
  assert.deepEqual([Number(row.stocktake_expected),Number(row.stocktake_counted),Number(row.quantity_delta)],[27,14,-13]);
  await expect(req(a,itemPath(id)+"/movements","POST",{type:"adjustment",quantity:-11,note:"Correction"}),201);
  assert.equal(Number((await one("select quantity from public.inventory_items where id=$1",[id])).quantity),3);
  const added=await expect(req(a,itemPath(id)+"/replenish","POST",{}),201);
  const again=await expect(req(a,itemPath(id)+"/replenish","POST",{}),200);assert.equal(again.tripId,added.tripId);assert.equal(again.alreadyAdded,true);
  assert.equal(Number((await one("select count(*) from public.accra_run_items where inventory_item_id=$1",[id])).count),1);
  await expect(req(b,itemPath(id)+"/replenish","POST",{}),404);
  await expect(req(b,"/api/orders/"+a.orders.active+"/inventory"),404);
  await expect(req(b,itemPath(id)+"/movements","POST",{type:"adjustment",quantity:-1,note:"Cross-tenant"}),404);
  const photo=await sharp({create:{width:80,height:80,channels:3,background:"#d4b532"}}).jpeg().toBuffer();
  const upload=async(studio,bytes)=>fetch(new URL(itemPath(id)+"/photo",base),{method:"PUT",headers:{Cookie:"sew_session="+studio.token,Origin:base.origin,"Content-Type":"image/jpeg"},body:bytes});
  assert.equal((await upload(a,photo)).status,200);assert.equal((await upload(a,Buffer.from("not image"))).status,400);assert.equal((await upload(b,photo)).status,404);
  const ownPhoto=await fetch(new URL(itemPath(id)+"/photo",base),{headers:{Cookie:"sew_session="+a.token}});assert.equal(ownPhoto.status,200);assert.equal(ownPhoto.headers.get("Cache-Control"),"private, no-store");
  assert.equal((await fetch(new URL(itemPath(id)+"/photo",base),{headers:{Cookie:"sew_session="+b.token}})).status,404);
  await query("update public.orders set status='Completed' where id=$1",[a.orders.active]);
  const reconciliation=await expect(req(a,"/api/orders/"+a.orders.active+"/cost-reconciliation"),200);
  assert.equal(reconciliation.inventory.total,105);assert.equal(reconciliation.estimatedCost,210);assert.equal(reconciliation.actualCost,null);
  const final=await expect(req(a,"/api/orders/"+a.orders.active+"/cost-reconciliation","PATCH",{actualLines:reconciliation.estimatedLines,applyInventoryMaterials:true,reviewedInventoryTotal:105}),200);
  assert.equal(final.estimatedCost,210);assert.equal(final.actualCost,195);assert.equal(final.actualProfit,305);assert.equal(final.actualLines.find(x=>x.key==="wastage").amount,0);
  assert.equal((await expect(req(a,"/api/inventory/cost-summary"),200)).find(x=>x.orderId===a.orders.active).total,105);
  await expect(req(a,itemPath(id)+"/movements","POST",{type:"issue",quantity:1,orderId:a.orders.active}),409);
  // Save a synthetic-only fixture for responsive visual review on this local server.
  await require("node:fs/promises").writeFile("/tmp/inventory-fixture-browser.json",JSON.stringify({token:a.token,shop:a.shop,id,orders:a.orders,variant:variants[0].id}));
  console.log("Verified all transactional inventory scenarios and immutable estimates on disposable data.");
 }finally{await pool.end();}
});
