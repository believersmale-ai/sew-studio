"use strict";
// A connected-client integration candidate. Deliberately NOT imported by main.cjs
// and explicitly excluded from all unsigned review packages. Do not enable via env.
const fs=require("node:fs/promises"),path=require("node:path"),{randomUUID}=require("node:crypto");
const canonical="https://www.sewsiness.com";
const allowed=new Set(["health","login","refresh","logout","workspace","dashboard","customers","customer-profile","customer-save","measurement-create","measurement-detail","orders","board","fittings","activity"]);
const validToken=(value,prefix)=>typeof value==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9_-]{43}$").test(value);
function prepareRequest(input){
 if(!input||typeof input!=="object"||!allowed.has(input.endpoint))throw Error("Restricted native endpoint");
 const method=input.endpoint==="health"?"GET":"POST";
 if(input.method!==method)throw Error("Restricted native method");
 if(!input.body||typeof input.body!=="object"||Array.isArray(input.body))throw Error("Invalid request");
 const needsAccess=!["health","login","refresh","logout"].includes(input.endpoint);
 if(needsAccess&&!validToken(input.token,"sna"))throw Error("Authentication required");
 if(input.token!==undefined&&!validToken(input.token,"sna"))throw Error("Invalid access credential");
 const json=JSON.stringify(input.body);if(Buffer.byteLength(json)>8192)throw Error("Request too large");
 return {url:canonical+"/api/native/"+input.endpoint,
  init:{method,credentials:"omit",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",...(input.token?{Authorization:"Bearer "+input.token}:{})},...(method==="POST"?{body:json}:{}),signal:AbortSignal.timeout(15000)}};
}
async function boundedJson(response){
 if(!response.body||!response.headers.get("content-type")?.toLowerCase().includes("application/json"))throw Error("Invalid response");
 const length=response.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>1048576))throw Error("Response too large");
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,text="";
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>1048576){await reader.cancel();throw Error("Response too large");}
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();const data=JSON.parse(text);if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Bad response");
  return data;
 }finally{reader.releaseLock();}
}
// Dependency injected so tests use fake transport ONLY. Future reviewed,
// signed main process must supply its built-in Node fetch (TLS defaults intact).
function createTransport(fetchImpl){
 if(typeof fetchImpl!=="function")throw Error("No approved HTTPS transport");
 return Object.freeze({
  async request(input){
   const {url,init}=prepareRequest(input);
   const response=await fetchImpl(url,init);
   if(response.redirected||(response.url&&response.url!==url))throw Error("Unexpected redirect");
   return {status:response.status,data:await boundedJson(response)};
  }
 });
}
function createOsCredentialStore({baseDirectory,safeStorage,platform}){
 if(!["win32","darwin"].includes(platform)||!path.isAbsolute(baseDirectory)||!safeStorage||
   !["isAsyncEncryptionAvailable","encryptStringAsync","decryptStringAsync"].every(key=>typeof safeStorage[key]==="function"))throw Error("Approved secure OS credential storage unavailable");
 const dir=path.join(baseDirectory,"native-session"),file=path.join(dir,"refresh.enc");
 let generation=0,queue=Promise.resolve();
 const serial=fn=>{const result=queue.then(fn);queue=result.catch(()=>{});return result;};
 async function check(){
  if(!await safeStorage.isAsyncEncryptionAvailable())throw Error("OS key storage unavailable");
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  const info=await fs.lstat(dir);if(!info.isDirectory()||info.isSymbolicLink())throw Error("Invalid credential directory");
 }
 async function checkFile(){
   try{const info=await fs.lstat(file);if(!info.isFile()||info.isSymbolicLink()||info.size>65536)throw Error("Invalid credential file");return true;}
   catch(err){if(err.code==="ENOENT")return false;throw err;}
 }
 async function persist(token){
  if(!validToken(token,"snr"))throw Error("Invalid refresh credential");await check();await checkFile();
  const cipher=await safeStorage.encryptStringAsync(token);
  if(!Buffer.isBuffer(cipher)||!cipher.length||cipher.length>65536||cipher.includes(Buffer.from(token)))throw Error("Invalid encryption output");
  const tmp=path.join(dir,".refresh-"+randomUUID());
  try{await fs.writeFile(tmp,cipher,{flag:"wx",mode:0o600});await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}
 }
 return Object.freeze({
  read:()=>{const epoch=generation;return serial(async()=>{
   if(epoch!==generation)return {token:null};await check();if(!await checkFile())return {token:null};
   const decrypted=await safeStorage.decryptStringAsync(await fs.readFile(file));
   if(epoch!==generation)return {token:null};
   if(!validToken(decrypted?.result,"snr"))throw Error("Invalid encrypted credential");
   if(decrypted.shouldReEncrypt)await persist(decrypted.result);
   return epoch===generation?{token:decrypted.result}:{token:null};
  });},
  write:({token}={})=>{const epoch=generation;return serial(async()=>{if(epoch!==generation)throw Error("Session cancelled");await persist(token);if(epoch!==generation)throw Error("Session cancelled");return {};});},
  clear:()=>{generation++;return serial(async()=>{
   // Clear does not require access to the OS key; logout can unlink ciphertext even
   // when the key store is locked. Directory/file symlinks are rejected.
   try{const info=await fs.lstat(dir);if(!info.isDirectory()||info.isSymbolicLink())throw Error("Invalid credential directory");}
   catch(err){if(err.code==="ENOENT")return {};throw err;}
   if(await checkFile())await fs.unlink(file);return {};
  });},
  biometricAvailability:async()=>({available:false})
 });
}
// Explicit release switch: requires a reviewed source change, not a runtime
// environment flag. This candidate is not activated by the design review.
const CONNECTED_RELEASE_ENABLED=false;
function createConnectedCandidate({safeStorage,baseDirectory,platform,fetchImpl}){
 if(!CONNECTED_RELEASE_ENABLED)throw Error("Connected desktop release not approved");
 return {transport:createTransport(fetchImpl),secureSession:createOsCredentialStore({baseDirectory,safeStorage,platform})};
}
module.exports={prepareRequest,createTransport,createOsCredentialStore,createConnectedCandidate};
