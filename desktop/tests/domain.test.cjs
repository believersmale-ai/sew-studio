const test=require("node:test"),assert=require("node:assert/strict");
const {createFixture}=require("../fixture.cjs");
const {validate,createOffline}=require("../offline.cjs");
const login={endpoint:"login",method:"POST",body:{email:"review@example.invalid",password:"review-only"}};
test("fixture rejects other accounts and unsupported operations",()=>{
 const f=createFixture();assert.equal(f.request({...login,body:{email:"real@example.org",password:"guess"}}).status,401);
 assert.equal(f.request({endpoint:"workspace",method:"POST",body:{}}).status,401);
 const auth=f.request(login);assert.equal(auth.status,200);
 assert.equal(f.request({endpoint:"payments",method:"POST",body:{},token:auth.data.accessToken}).status,400);
 assert.equal(f.request({endpoint:"workspace",method:"POST",body:{},token:auth.data.accessToken}).status,200);
 f.setOnline(false);assert.equal(f.request({endpoint:"orders",method:"POST",body:{},token:auth.data.accessToken}).status,503);
 f.revoke();assert.equal(f.isAuthorized(),false);
});
test("offline validates strictly numeric/checklist fields and rejects privileged activity",()=>{
 assert.deepEqual(validate("measurement",{waist:28}),{waist:28});assert.throws(()=>validate("measurement",{customerId:"x"}));
 assert.throws(()=>validate("order",{waist:28}));assert.throws(()=>validate("payment",{material:4}));
 assert.throws(()=>validate("costing",{material:-1}));assert.throws(()=>validate("checklist",{fabric:"yes"}));
});
test("local routine draft queues offline; sync idempotent, no implicit overwrite",()=>{
 let active=true,online=false;
 const store=createOffline({isAuthorized:()=>active,isOnline:()=>online});
 const d=store.add({kind:"costing",values:{material:120,labour:60}});
 assert.equal(d.state,"pending");assert.throws(()=>store.sync({id:d.id}));
 online=true;assert.equal(store.sync({id:d.id}).baseRevision,1);assert.equal(store.sync({id:d.id}).baseRevision,1);
 const c=store.add({kind:"measurement",values:{waist:28}});
 store.stageConflict(c.id);const conflict=store.sync({id:c.id});assert.equal(conflict.state,"conflict");assert.equal(conflict.serverValues.waist,27);
 const separate=store.resolve({id:c.id,choice:"keep-copy"});assert.notEqual(separate.id,c.id);assert.equal(separate.values.waist,28);assert.equal(store.list().find(x=>x.id===c.id).values.waist,27);
 active=false;assert.throws(()=>store.list());assert.throws(()=>store.add({kind:"costing",values:{material:1}}));
 store.clear();active=true;assert.deepEqual(store.list(),[]);
});
