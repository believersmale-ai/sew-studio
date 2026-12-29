import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getPool } from "../src/lib/db/pool";
import { AppClient } from "../src/lib/db/appClient";
import { issueNativeToken } from "../src/lib/native/session-token";
import { rotateNativeRefresh } from "../src/lib/native/session-repository";
import { verifyNativeAccess } from "../src/lib/native/authorization";
import { touchNativeActivity } from "../src/lib/native/activity";
import { POST as postBoard } from "../src/app/api/native/board/route";
import { POST as postFittings } from "../src/app/api/native/fittings/route";
import { POST as postOrders } from "../src/app/api/native/orders/route";
import { POST as postWorkspace } from "../src/app/api/native/workspace/route";
import { POST as postActivity } from "../src/app/api/native/activity/route";
async function main(){
 if(process.env.NATIVE_TEST_DISPOSABLE_DB!=="1")throw Error("Disposable database required");
 const url=new URL(process.env.DATABASE_URL||"");
 assert.ok(["127.0.0.1","localhost"].includes(url.hostname),"Loopback disposable database only");
 const pool=getPool(),admin=new AppClient("service_role");
 const makeShop=async()=> (await pool.query("insert into public.shops(name,slug) values($1,$2) returning id",["Fixture atelier",randomUUID()])).rows[0].id as string;
 const shop=await makeShop(),other=await makeShop();
 async function user(shopId:string,role:string,board=false){
  const email=randomUUID()+"@example.invalid";
  const result=await admin.auth.admin.createUser({email,password:"Fixture-only-password-123!",provision:async(client,u)=>{
   await client.query("insert into public.profiles(id,email,full_name,role,shop_id,can_access_board) values($1,$2,$3,$4,$5,$6)",[u.id,email,"Fixture member",role,shopId,board]);return {id:u.id,shopId};
  }});
  assert.ifError(result.error);assert.ok(result.data.provisioned);return result.data.provisioned;
 }
 const owner=await user(shop,"madam"),staff=await user(shop,"staff"),otherStaff=await user(shop,"staff"),trainee=await user(shop,"trainee",true),otherOwner=await user(other,"madam");
 async function session(who:{id:string;shopId:string}){
  const access=issueNativeToken("access"),refresh=issueNativeToken("refresh");
  const row=(await pool.query("insert into private.native_device_sessions(user_id,shop_id,access_digest,refresh_digest,access_expires_at,refresh_expires_at) values($1,$2,$3,$4,$5,$6) returning id",[who.id,who.shopId,access.digest,refresh.digest,access.expiresAt,refresh.expiresAt])).rows[0];
  return {id:row.id,access:access.token,refresh:refresh.token};
 }
 const bearer=(s:{access:string})=>"Bearer "+s.access;
 const last=async(id:string)=>(await pool.query("select last_user_activity_at,revoked_at from private.native_device_sessions where id=$1",[id])).rows[0];
 const setAge=(id:string,age:string)=>pool.query("update private.native_device_sessions set last_user_activity_at=now()-$2::interval where id=$1",[id,age]);
 const a=await session(owner);await setAge(a.id,"20 minutes");
 const before=await last(a.id);assert.ok(await verifyNativeAccess(bearer(a)));
 assert.equal((await last(a.id)).last_user_activity_at.getTime(),before.last_user_activity_at.getTime(),"Read does not renew idle");
 const rotated=await rotateNativeRefresh(a.refresh);assert.ok(rotated);
 assert.equal((await last(a.id)).last_user_activity_at.getTime(),before.last_user_activity_at.getTime(),"Refresh does not renew idle");
 assert.ok(await touchNativeActivity("Bearer "+rotated.accessToken));assert.ok((await last(a.id)).last_user_activity_at.getTime()>before.last_user_activity_at.getTime());
 const expired=await session(owner);await setAge(expired.id,"21 minutes");
 assert.equal(await verifyNativeAccess(bearer(expired)),null);assert.ok((await last(expired.id)).revoked_at);
 assert.equal(await touchNativeActivity(bearer(expired)),false);assert.equal(await rotateNativeRefresh(expired.refresh),null);
 const stale=await session(owner);await setAge(stale.id,"21 minutes");
 const attempts=await Promise.all([touchNativeActivity(bearer(stale)),rotateNativeRefresh(stale.refresh)]);
 assert.deepEqual(attempts,[false,null]);assert.ok((await last(stale.id)).revoked_at);
 async function order(shopId:string,name:string,assignee:string|null){
  const c=(await pool.query("insert into public.customers(shop_id,name,phone,email,notes) values($1,$2,'fixture-phone','fixture@example.invalid','PRIVATE FIXTURE') returning id",[shopId,"Fixture customer "+name])).rows[0].id;
  const o=(await pool.query("insert into public.orders(shop_id,customer_id,garment_design,order_date,delivery_date,assigned_staff_id,status,production_stage,selling_price,notes) values($1,$2,$3,now(),now()+interval '2 days',$4,'In Production','Quality Check',999,'PRIVATE FIXTURE') returning id",[shopId,c,name,assignee])).rows[0].id;
  await pool.query("insert into public.fittings(order_id,date,status,notes) values($1,now()+interval '1 day','Scheduled','PRIVATE FIXTURE'),($1,now()-interval '1 day','Completed','PRIVATE FIXTURE')",[o]);
  return o;
 }
 await order(shop,"Staff assignment",staff.id);await order(shop,"Different staff",otherStaff.id);await order(shop,"Unassigned",null);await order(other,"Other studio",otherOwner.id);await order(shop,"Trainee assignment",trainee.id);
 async function call(handler:(r:Request)=>Promise<Response>,s:{access:string},body:object={},origin="capacitor://localhost"){
  const response=await handler(new Request("https://www.sewsiness.com/api/native/test",{method:"POST",headers:{"Content-Type":"application/json",Authorization:bearer(s),Origin:origin},body:JSON.stringify(body)}));
  return {status:response.status,data:await response.json()};
 }
 process.env.SEW_NATIVE_AUTH_ENABLED="1";
 const sa=await session(staff),so=await session(owner),st=await session(trainee),sb=await session(otherOwner);
 const ownerBoard=await call(postBoard,so);assert.equal(ownerBoard.status,200);assert.equal(ownerBoard.data.orders.length,4);assert.ok(ownerBoard.data.orders.every((o:any)=>o.board_stage==="quality"));
 const staffBoard=await call(postBoard,sa);assert.equal(staffBoard.status,200);assert.deepEqual(staffBoard.data.orders.map((o:any)=>o.garment_design).sort(),["Staff assignment","Unassigned"]);
 const serialized=JSON.stringify(staffBoard.data);for(const forbidden of ["PRIVATE FIXTURE","fixture-phone","fixture@example.invalid","selling_price","Other studio"])assert.ok(!serialized.includes(forbidden));
 assert.equal((await call(postBoard,sb)).data.orders.length,1);
 const boardOnly=await call(postBoard,st);assert.equal(boardOnly.status,200);assert.deepEqual(boardOnly.data.orders.map((o:any)=>o.garment_design).sort(),["Trainee assignment","Unassigned"]);
 assert.equal((await call(postOrders,st)).status,403);assert.equal((await call(postFittings,st)).status,403);
 const nav=await call(postWorkspace,st);assert.equal(nav.status,200);assert.ok(nav.data.navigation.some((x:any)=>x.key==="board"));assert.ok(!nav.data.navigation.some((x:any)=>x.key==="orders"));
 const fittings=await call(postFittings,sa,{range:"upcoming"});assert.equal(fittings.status,200);assert.equal(fittings.data.fittings.length,2);assert.ok(fittings.data.fittings.every((f:any)=>f.status==="Scheduled"));
 const past=await call(postFittings,sa,{range:"past"});assert.equal(past.status,200);assert.equal(past.data.fittings.length,2);assert.ok(past.data.fittings.every((f:any)=>f.status==="Completed"));assert.ok(!JSON.stringify(past.data).includes("PRIVATE FIXTURE"));
 assert.equal((await call(postFittings,sa,{range:"invalid"})).status,400);
 assert.equal((await call(postBoard,sa,{},"https://untrusted.example")).status,403);
 assert.equal((await call(postActivity,sa,{timestamp:"forged"})).status,400);
 assert.equal((await call(postActivity,sa)).status,200);
 await pool.query("insert into public.system_menu_settings(menu_key,enabled) values('board',false) on conflict(menu_key) do update set enabled=false");
 assert.equal((await call(postBoard,so)).status,403);assert.equal((await call(postBoard,st)).status,403);
 await pool.query("update public.studio_memberships set status='removed',removed_at=now() where user_id=$1 and shop_id=$2",[staff.id,shop]);
 assert.equal((await call(postFittings,sa)).status,401);assert.equal((await call(postActivity,sa)).status,401);
 // Composition regression: a session without the current MFA version cannot
 // read business data, extend idle activity, or rotate credentials. An actual
 // enabled factor and matching version are required; no real account involved.
 const beforeFactor=await session(owner),factorVersion=randomUUID();
 await pool.query("insert into private.studio_mfa(user_id,version,encrypted_secret,enabled_at) values($1,$2,'fixture-only-not-used',now())",[owner.id,factorVersion]);
 const oldActivity=(await last(beforeFactor.id)).last_user_activity_at;
 assert.equal(await verifyNativeAccess(bearer(beforeFactor)),null);
 assert.equal(await touchNativeActivity(bearer(beforeFactor)),false);
 assert.equal((await last(beforeFactor.id)).last_user_activity_at.getTime(),oldActivity.getTime());
 assert.equal(await rotateNativeRefresh(beforeFactor.refresh),null);
 assert.ok((await last(beforeFactor.id)).revoked_at);
 const current=await session(owner);
 await pool.query("update private.native_device_sessions set studio_mfa_version=$2 where id=$1",[current.id,factorVersion]);
 assert.ok(await verifyNativeAccess(bearer(current)));
 assert.ok(await touchNativeActivity(bearer(current)));
 await setAge(current.id,"21 minutes");
 assert.equal(await rotateNativeRefresh(current.refresh),null);
 assert.ok((await last(current.id)).revoked_at);
 console.log("Native idle/activity and read-only Board/Fittings role/tenant/assignment/disabled menu assertions passed, including MFA version composition.");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>getPool().end());
