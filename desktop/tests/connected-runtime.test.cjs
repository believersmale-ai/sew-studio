const {test}=require("node:test"),assert=require("node:assert/strict");
const {registerConnectedHandlers}=require("../connected-runtime.cjs");
const {createTransport}=require("../connected.cjs");
const {createFixture}=require("../fixture.cjs");
test("same connected IPC routes call canonical native API through an isolated fake backend",async()=>{
 const handlers=new Map(),f=createFixture(),authorized={sender:"trusted local main frame"};
 const transport=createTransport(async(url,options)=>{
  assert.match(url,/^https:\/\/www\.sewsiness\.com\/api\/native\/[a-z-]+$/);
  assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");
  const result=f.request({endpoint:url.split("/").at(-1),method:options.method,body:JSON.parse(options.body||"{}"),token:options.headers.Authorization?.replace("Bearer ","")});
  return Response.json(result.data,{status:result.status});
 });
 registerConnectedHandlers({ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},authorised:e=>e===authorized,transport,secureSession:f});
 const invoke=(name,input)=>handlers.get("connected:"+name)(authorized,input);
 assert.throws(()=>handlers.get("connected:request")({},{}),/Restricted/);
 assert.throws(()=>invoke("request",{body:"x".repeat(18000)}),/large/);
 const login=await invoke("request",{endpoint:"login",method:"POST",body:{email:"review@example.invalid",password:"review-only"}});
 assert.equal(login.status,200);const access=login.data.accessToken;
 await invoke("write",{token:login.data.refreshToken});assert.equal((await invoke("read")).token,login.data.refreshToken);
 for(const endpoint of ["workspace","dashboard","customers","orders","board","fittings","activity"]){
  const result=await invoke("request",{endpoint,method:"POST",body:{},token:access});assert.equal(result.status,200,endpoint);
 }
 await invoke("clear");assert.equal((await invoke("read")).token,null);
 assert.equal((await invoke("request",{endpoint:"logout",method:"POST",body:{refreshToken:login.data.refreshToken}})).status,200);
 assert.equal((await invoke("request",{endpoint:"workspace",method:"POST",body:{},token:access})).status,401);
});
test("synthetic MFA challenge issues no tokens, then same account authenticates with code",async()=>{
 const f=createFixture();f.setMfaRequired(true);
 const body={email:"review@example.invalid",password:"review-only"};
 const request=(b)=>f.request({endpoint:"login",method:"POST",body:b});
 const challenge=request(body);assert.equal(challenge.status,428);assert.equal(challenge.data.accessToken,undefined);assert.equal(challenge.data.code,"mfa_required");
 assert.equal(request({...body,mfaCode:"bad"}).status,401);
 const success=request({...body,mfaCode:"123456"});assert.equal(success.status,200);assert.ok(success.data.accessToken);
});
