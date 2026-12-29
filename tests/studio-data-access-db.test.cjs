// Runs only against the named local, disposable synthetic server/database.
const assert = require("node:assert/strict");
const {test}=require("node:test");
const {randomUUID,randomBytes,createHash}=require("node:crypto");
const {Pool}=require("pg");
test("studio operational routes scope role data, grants and inactive sessions",async()=>{
  const db=new URL(process.env.STUDIO_ROLE_TEST_DB);
  const base=new URL(process.env.STUDIO_ROLE_TEST_URL);
  assert.equal(db.hostname,"127.0.0.1"); assert.equal(db.port,"54981");
  assert.equal(base.hostname,"127.0.0.1"); assert.equal(base.port,"34981");
  const pool=new Pool({connectionString:db.href});
  const Q=(sql,args=[])=>pool.query(sql,args);
  const one=async(sql,args=[]) => (await Q(sql,args)).rows[0];
  const fixture=async(name)=>{
    const shop=(await one("insert into public.shops(name,slug,plan,trial_ends_at) values($1,$2,'trial',now()+interval '30 days') returning id",[name,randomUUID()])).id;
    const members={};
    for(const role of ["madam","staff","trainer","trainee"]){
      const id=randomUUID(),email=id+"@example.invalid",token=randomBytes(32).toString("base64url");
      await Q("insert into auth.users(id,email) values($1,$2)",[id,email]);
      await Q("insert into public.profiles(id,email,full_name,role,shop_id,phone,mentor_id) values($1,$2,$3,$4,$5,'SYNTHETIC-PRIVATE-PHONE',$6)",[id,email,name+" "+role,role,shop,role==="trainee"?members.trainer.id:null]);
      await Q("insert into private.sessions(token_hash,user_id,active_shop_id,expires_at) values($1,$2,$3,now()+interval '1 day')",[createHash("sha256").update(token).digest("hex"),id,shop]);
      members[role]={id,token};
    }
    const orders={};
    for(const role of ["madam","staff","trainer","trainee","unassigned"]){
      const cust=(await one("insert into public.customers(shop_id,name,email,phone) values($1,$2,'SYNTHETIC-PRIVATE-CUSTOMER@example.invalid','SYNTHETIC-PRIVATE-PHONE') returning id",[shop,name+" "+role+" customer"])).id;
      const order=(await one("insert into public.orders(shop_id,customer_id,garment_design,assigned_staff_id,selling_price,fabric_cost,labour_cost,order_date,status) values($1,$2,$3,$4,500,120,90,now(),'Confirmed') returning id",[shop,cust,name+" "+role+" garment",members[role]?.id??null])).id;
      await Q("insert into public.payments(order_id,amount,note) values($1,100,'SYNTHETIC PRIVATE PAYMENT')",[order]);
      await Q("insert into public.fittings(order_id,date) values($1,now()+interval '1 day')",[order]);
      if(members[role]) await Q("insert into public.tasks(shop_id,order_id,staff_id,title) values($1,$2,$3,$4)",[shop,order,members[role].id,name+" "+role+" task"]);
      orders[role]={id:order,cust};
    }
    await Q("insert into public.settings(shop_id,studio_name,overhead_amount) values($1,$2,12345)",[shop,name]);
    return {shop,members,orders};
  };
  const req=async(member,route,method="GET",body)=> {
    const response=await fetch(new URL(route,base),{method,headers:{"Cookie":"sew_session="+member.token,"Origin":base.origin,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
    let raw=await response.text();let data;try{data=JSON.parse(raw)}catch{data=raw;}
    return {status:response.status,data,raw};
  };
  async function ok(member,route){const r=await req(member,route);assert.equal(r.status,200,route+" "+r.raw.slice(0,400));return r.data;}
  const denied=async(member,route,status=403,method="GET",body)=>assert.equal((await req(member,route,method,body)).status,status,route);
  try{
    await Q("delete from public.system_role_access");
    const a=await fixture("SYNTHETIC_A"),b=await fixture("SYNTHETIC_B");
    const {madam,staff,trainer,trainee}=a.members;
    const owner=await ok(madam,"/api/dashboard");assert.equal(owner.orders.length,5);assert.equal(owner.payments.length,5);assert.equal(owner.customers.length,5);
    assert.equal(owner.settings.overheadAmount,12345);
    const work=await ok(staff,"/api/dashboard");
    assert.equal(work.orders.length,2);assert.equal(work.payments.length,0);assert.equal(work.customers.length,0);assert.equal(work.tasks.length,1);
    assert.equal(work.fittings.length,2);assert.equal(work.settings.overheadAmount,undefined);
    assert.doesNotMatch(JSON.stringify(work),/SYNTHETIC_B|sellingPrice|fabricCost|SYNTHETIC-PRIVATE|PRIVATE PAYMENT/);
    const roster=await ok(staff,"/api/users");assert.equal(roster.length,4);assert.doesNotMatch(JSON.stringify(roster),/SYNTHETIC-PRIVATE|@example.invalid/);
    const settings=await ok(staff,"/api/settings");assert.equal(settings.overheadAmount,undefined);
    const tasks=await ok(staff,"/api/tasks");assert.equal(tasks.length,1);assert.doesNotMatch(JSON.stringify(tasks),/sellingPrice|fabricCost|SYNTHETIC-PRIVATE|@example.invalid/);
    const coach=await ok(trainer,"/api/dashboard");assert.equal(coach.orders.length,5);assert.equal(coach.payments.length,0);assert.equal(coach.tasks.length,2);
    const pupil=await ok(trainee,"/api/dashboard");assert.equal(pupil.orders.length,0);assert.equal(pupil.tasks.length,1);assert.equal(pupil.payments.length,0);assert.deepEqual(pupil.orderAccess,{orders:false,board:false});
    let traineeAccess=await ok(trainee,"/api/role-access");assert.equal(traineeAccess.access.orders.view,false);assert.equal(traineeAccess.access.board.view,false);
    await denied(trainee,"/api/orders");
    await denied(trainee,"/api/orders?scope=board");
    const staffOrders=await ok(staff,"/api/orders");assert.equal(staffOrders.length,2);assert.doesNotMatch(JSON.stringify(staffOrders),/sellingPrice|PRIVATE PAYMENT|SYNTHETIC-PRIVATE/);
    await denied(staff,"/api/orders/"+a.orders.trainer.id,404);
    await denied(staff,"/api/orders/"+b.orders.staff.id,404);
    const customers=await ok(staff,"/api/customers");assert.equal(customers.length,1);assert.equal(customers[0].id,a.orders.staff.cust);
    await denied(staff,"/api/customers/"+a.orders.trainer.cust,404);
    await denied(staff,"/api/customers/"+b.orders.staff.cust,404);
    assert.equal((await ok(staff,"/api/customers/"+a.orders.staff.cust)).orders.length,1);
    await denied(staff,"/api/orders/"+a.orders.staff.id+"/payments",403,"POST",{amount:1});
    // Explicit personal grant is mirrored by membership, board-only enables stage updates ONLY.
    await Q("update public.profiles set can_access_board=true where id=$1",[trainee.id]);
    assert.equal((await ok(trainee,"/api/orders?scope=board")).length,2);
    const boardHome=await ok(trainee,"/api/dashboard");assert.deepEqual(boardHome.orderAccess,{orders:false,board:true});assert.deepEqual(boardHome.orders.map(o=>o.id),[a.orders.trainee.id]);assert.equal(boardHome.payments.length,0);assert.equal(boardHome.customers.length,0);assert.doesNotMatch(JSON.stringify(boardHome),/sellingPrice|PRIVATE PAYMENT|SYNTHETIC-PRIVATE/);
    traineeAccess=await ok(trainee,"/api/role-access");assert.equal(traineeAccess.access.orders.view,false);assert.equal(traineeAccess.access.board.view,true);
    await denied(trainee,"/api/orders");
    await denied(trainee,"/api/orders/"+a.orders.trainee.id+"?scope=board",403,"PATCH",{notes:"Should not be saved"});
    const boardMutation=await req(trainee,"/api/orders/"+a.orders.trainee.id+"?scope=board","PATCH",{status:"Confirmed"});assert.equal(boardMutation.status,200,boardMutation.raw);
    // Override denial wins immediately; explicit role-level grant is still supported.
    await Q("insert into public.system_role_access(role,menu_key,can_view,can_edit) values('trainee','board',false,false)");
    await denied(trainee,"/api/orders?scope=board");
    const deniedHome=await ok(trainee,"/api/dashboard");assert.deepEqual(deniedHome.orderAccess,{orders:false,board:false});assert.equal(deniedHome.orders.length,0);
    await Q("insert into public.system_role_access(role,menu_key,can_view,can_edit) values('staff','payments',true,false),('trainee','orders',true,false)");
    const granted=await ok(staff,"/api/dashboard");assert.equal(granted.payments.length,2);
    assert.equal((await ok(trainee,"/api/orders")).length,2);
    const orderHome=await ok(trainee,"/api/dashboard");assert.deepEqual(orderHome.orderAccess,{orders:true,board:false});assert.deepEqual(orderHome.orders.map(o=>o.id),[a.orders.trainee.id]);
    traineeAccess=await ok(trainee,"/api/role-access");assert.deepEqual(traineeAccess.access.orders,{view:true,edit:false});assert.equal(traineeAccess.access.board.view,false);
    await Q("update public.system_role_access set can_view=true,can_edit=false where role='trainee' and menu_key='board'");
    const bothHome=await ok(trainee,"/api/dashboard");assert.deepEqual(bothHome.orderAccess,{orders:true,board:true});assert.deepEqual(bothHome.orders.map(o=>o.id),[a.orders.trainee.id]);
    await denied(trainee,"/api/orders/"+a.orders.trainee.id,403,"PATCH",{status:"In Production"});
    await Q("update public.shops set trial_ends_at=now()-interval '1 day' where id=$1",[a.shop]);
    await ok(madam,"/api/dashboard");await denied(madam,"/api/orders/"+a.orders.staff.id,403,"PATCH",{status:"In Production"});
    await Q("update public.shops set suspended_at=now() where id=$1",[a.shop]);
    await denied(madam,"/api/dashboard",401);
    await Q("update public.shops set suspended_at=null where id=$1",[a.shop]);
    await Q("update public.profiles set is_active=false where id=$1",[staff.id]);
    await denied(staff,"/api/dashboard",401);
    await ok(b.members.madam,"/api/dashboard");
    await Q("update private.sessions set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where user_id=$1",[b.members.staff.id]);
    await denied(b.members.staff,"/api/dashboard",401);
  }finally{await pool.end();}
});
