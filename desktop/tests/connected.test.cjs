const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const {prepareRequest,createTransport,createOsCredentialStore,createConnectedCandidate}=require("../connected.cjs");
const credential="snr_"+"b".repeat(43),access="sna_"+"a".repeat(43);
test("connected release gate cannot be opened by runtime settings",()=>{
 assert.throws(()=>createConnectedCandidate({safeStorage:{},baseDirectory:"/tmp/not-used",platform:"darwin",fetchImpl:()=>{throw Error("network must not be called");}}),/not approved/);
});
test("transport restricts canonical path, method, request size, redirect, access",async()=>{
 const input={endpoint:"workspace",method:"POST",body:{},token:access};
 const req=prepareRequest(input);assert.equal(req.url,"https://www.sewsiness.com/api/native/workspace");assert.equal(req.init.redirect,"error");assert.equal(req.init.credentials,"omit");
 assert.throws(()=>prepareRequest({...input,endpoint:"https://elsewhere"}));assert.throws(()=>prepareRequest({...input,endpoint:"payment"}));
 assert.throws(()=>prepareRequest({...input,method:"GET"}));assert.throws(()=>prepareRequest({...input,token:undefined}));assert.throws(()=>prepareRequest({...input,body:{data:"x".repeat(8193)}}));
 let calls=0;
 const transport=createTransport(async(url,options)=>{calls++;assert.equal(url,req.url);assert.equal(options.headers.Authorization,"Bearer "+access);return Response.json({studioName:"Example"});});
 assert.deepEqual(await transport.request(input),{status:200,data:{studioName:"Example"}});assert.equal(calls,1);
 const redirected=createTransport(async()=>({redirected:true}));await assert.rejects(()=>redirected.request(input),/redirect/);
 const tooLarge=createTransport(async()=>new Response("{}",{headers:{"content-type":"application/json","content-length":"1048577"}}));await assert.rejects(()=>tooLarge.request(input),/too large/);
});
test("OS credential candidate stores encrypted refresh only, fails closed and clears",async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),"sewsiness-credential-fixture-"));
 const key=crypto.randomBytes(32);
 const encrypt=value=>{const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",key,iv),data=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]);};
 const decrypt=value=>{const decipher=crypto.createDecipheriv("aes-256-gcm",key,value.subarray(0,12));decipher.setAuthTag(value.subarray(12,28));return Buffer.concat([decipher.update(value.subarray(28)),decipher.final()]).toString("utf8");};
 let secure=true;
 const fake={isAsyncEncryptionAvailable:async()=>secure,encryptStringAsync:async token=>encrypt(token),decryptStringAsync:async data=>({result:decrypt(data),shouldReEncrypt:false})};
 try{
  assert.throws(()=>createOsCredentialStore({baseDirectory:dir,safeStorage:fake,platform:"linux"}));
  const store=createOsCredentialStore({baseDirectory:dir,safeStorage:fake,platform:"win32"});
  await assert.rejects(()=>store.write({token:access}),/Invalid refresh/);await store.write({token:credential});
  const ciphertext=await fs.readFile(path.join(dir,"native-session","refresh.enc"));assert.equal(ciphertext.includes(Buffer.from(credential)),false);
  assert.deepEqual(await store.read(),{token:credential});secure=false;await assert.rejects(()=>store.read(),/OS key storage unavailable/);
  await store.clear();assert.equal(await fs.access(path.join(dir,"native-session","refresh.enc")).then(()=>true,()=>false),false);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
