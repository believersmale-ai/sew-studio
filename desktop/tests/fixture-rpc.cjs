const readline=require("node:readline");
const {createFixture}=require("../fixture.cjs");
const {createOffline}=require("../offline.cjs");
const f=createFixture(),drafts=createOffline(f);
const {createTransport}=require("../connected.cjs");
const {registerConnectedHandlers}=require("../connected-runtime.cjs");
const handlers=new Map(),trusted={local:true};
const transport=createTransport(async(url,options)=>{
 if(!url.startsWith("https://www.sewsiness.com/api/native/"))throw Error("Unexpected transport origin");
 const response=f.request({endpoint:url.split("/").at(-1),method:options.method,body:JSON.parse(options.body||"{}"),token:options.headers.Authorization?.replace("Bearer ","")});
 return Response.json(response.data,{status:response.status});
});
registerConnectedHandlers({ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},authorised:e=>e===trusted,transport,secureSession:f});

const methods={setMfaRequired:f.setMfaRequired,connectedRequest:input=>handlers.get("connected:request")(trusted,input),connectedRead:()=>handlers.get("connected:read")(trusted),connectedWrite:input=>handlers.get("connected:write")(trusted,input),connectedClear:()=>handlers.get("connected:clear")(trusted),request:f.request,read:f.read,write:f.write,clear:f.clear,list:drafts.list,add:drafts.add,sync:drafts.sync,resolve:drafts.resolve,stageConflict:drafts.stageConflict,online:f.isOnline,setOnline:f.setOnline};
readline.createInterface({input:process.stdin,terminal:false}).on("line",async line=>{
 try{const {method,input}=JSON.parse(line);if(!Object.hasOwn(methods,method))throw Error("Unknown method");const result=await methods[method](input);console.log(JSON.stringify({result:result??null}));}catch(e){console.log(JSON.stringify({error:e.message}));}
});
