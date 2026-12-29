"use strict";
const {randomUUID}=require("node:crypto");
const ALLOWED=new Set(["health","login","refresh","logout","workspace","dashboard","customers","customer-profile","customer-save","measurement-create","measurement-detail","orders","board","fittings","activity"]);
const access="sna_"+"a".repeat(43),refresh="snr_"+"b".repeat(43);
function createFixture(){
 let signedIn=false, online=true, sessionToken=null, permission=false,requireMfa=false;
 const customers=[{id:"fixture-alma",name:"Alma Example",status:"active",city:"Sample town",country:"Ghana",phone:"",email:"",whatsapp:""},{id:"fixture-sam",name:"Sam Example",status:"active",city:"Sample town",country:"Ghana"}];
 const orders=[
  {garment_design:"Gold-trimmed linen shirt",customer_name:"Alma Example",status:"Confirmed",priority:"Normal",order_date:"2026-12-14",delivery_date:"2027-01-06"},
  {garment_design:"Burgundy occasion dress",customer_name:"Sam Example",status:"Fitting",priority:"High",order_date:"2026-12-18",delivery_date:"2027-01-04"},
  {garment_design:"Tailored cotton trousers",customer_name:"Alma Example",status:"In Production",priority:"Normal",order_date:"2026-12-21",delivery_date:"2027-01-12"}
 ];
 const measurements=[{id:"fixture-measurement",customerId:"fixture-alma",date_taken:"2026-12-20",unit:"cm",bust:91.44,waist:71.12,hip:96.52,sleeve:50.8}];
 const tokens=()=>({accessToken:access,refreshToken:refresh,accessExpiresAt:new Date(Date.now()+15*60000).toISOString(),refreshExpiresAt:new Date(Date.now()+3600000).toISOString()});
 const response=(status,data={})=>({status,data});
 function request({endpoint,method,body,token}={}){
  if(!ALLOWED.has(endpoint)||!["GET","POST"].includes(method)||method!==(endpoint==="health"?"GET":"POST")||body===null||typeof body!=="object"||Array.isArray(body))return response(400);
  if(endpoint==="logout"){signedIn=false;sessionToken=null;permission=false;return response(200);}
  if(!online)return response(503);
  if(endpoint==="health")return response(200,{ok:true,service:"sewsiness-native",version:1});
  if(endpoint==="login"){
    if(body.email!=="review@example.invalid"||body.password!=="review-only")return response(401);
    if(requireMfa&&body.mfaCode===undefined)return response(428,{code:"mfa_required"});if(requireMfa&&body.mfaCode!=="123456")return response(401,{code:"mfa_invalid"});
    signedIn=true;permission=true;return response(200,tokens());
  }
  if(endpoint==="refresh")return signedIn&&body.refreshToken===refresh?response(200,tokens()):response(401);
  if(!signedIn||token!==access)return response(401);
  if(endpoint==="activity")return response(200,{ok:true});
  if(endpoint==="workspace")return response(200,{userId:"fixture-user",shopId:"fixture-shop",studioName:"Sample Atelier",role:"madam",navigation:[
 {key:"dashboard",label:"Dashboard",section:"Overview"},{key:"customers",label:"Customers",section:"Clients"},
 {key:"orders",label:"Orders",section:"Studio"},{key:"board",label:"Production Board",section:"Studio"},{key:"fittings",label:"Fittings",section:"Studio"},
 {key:"tasks",label:"Tasks",section:"Studio"},{key:"quote",label:"Quotes",section:"Studio"},{key:"payments",label:"Finance",section:"Money"},
 {key:"costing",label:"True cost",section:"Money"},{key:"projection",label:"Business Projection",section:"Money"},{key:"accra-runs",label:"Market runs",section:"Studio"},
 {key:"assets",label:"Inventory",section:"Studio"},{key:"contacts",label:"Contacts",section:"Studio"},{key:"asset-register",label:"Asset Register",section:"Studio"},
 {key:"style-assist",label:"Style Assist",section:"Studio"},{key:"team",label:"Team",section:"People"},{key:"community",label:"Community",section:"People"},
 {key:"curriculum",label:"Curriculum",section:"Learning"},{key:"webinars",label:"Webinars & Training",section:"Learning"},{key:"progress",label:"Progress",section:"Learning"},{key:"portfolio",label:"Portfolio",section:"Learning"},{key:"certificate",label:"Certificates",section:"Learning"},
 {key:"messages",label:"Messages",section:"Clients"},{key:"settings",label:"Settings",section:"Admin"}]});
  if(endpoint==="dashboard")return response(200,{metrics:[{label:"Customers",value:customers.length,key:"customers"},{label:"Orders",value:orders.length,key:"orders"},{label:"Tasks",value:5,key:"tasks"}]});
  if(endpoint==="customers")return response(200,{customers:customers.filter(x=>x.name.toLowerCase().includes(String(body.search||"").toLowerCase())),nextOffset:null});
  if(endpoint==="board")return response(200,{orders:orders.map((o,i)=>({...o,board_stage:["waiting","garment","quality"][i],production_stage:[null,"Ready for First Fitting","Quality Check"][i]})).filter(x=>(x.garment_design+" "+x.customer_name).toLowerCase().includes(String(body.search||"").toLowerCase())),nextOffset:null});
  if(endpoint==="fittings")return response(200,{fittings:body.range==="past"?[{id:"fixture-past",date:"2026-12-19T10:00:00Z",status:"Completed",garment_design:"Gold-trimmed linen shirt",customer_name:"Alma Example"}]:[{id:"fixture-next",date:"2027-01-04T11:00:00Z",status:"Scheduled",garment_design:"Burgundy occasion dress",customer_name:"Sam Example"},{id:"fixture-next2",date:"2027-01-08T13:00:00Z",status:"Scheduled",garment_design:"Tailored cotton trousers",customer_name:"Alma Example"}],nextOffset:null});
  if(endpoint==="orders")return response(200,{orders:orders.filter(x=>(x.garment_design+" "+x.customer_name).toLowerCase().includes(String(body.search||"").toLowerCase())),nextOffset:null});
  if(endpoint==="customer-profile"){const customer=customers.find(x=>x.id===body.id);return customer?response(200,{customer,measurements:measurements.filter(x=>x.customerId===customer.id),orders:orders.filter(x=>x.customer_name===customer.name)}):response(404);}
  // Existing form interactions remain demonstrable in this synthetic workspace;
  // real customer names or free-text records are never persisted to disk here.
  if(endpoint==="customer-save"){
    if(typeof body.name!=="string"||!body.name.trim()||body.name.length>200)return response(400);
    const existing=customers.find(x=>x.id===body.id);
    if(body.id&&!existing)return response(404);
    const record={...(existing||{id:"fixture-"+randomUUID(),status:"active"}),name:body.name};
    if(existing)Object.assign(existing,record); else customers.push(record);
    return response(existing?200:201,{customer:record});
  }
  if(endpoint==="measurement-detail"){const m=measurements.find(x=>x.id===body.id&&x.customerId===body.customerId);return m?response(200,{measurement:m}):response(404);}
  if(endpoint==="measurement-create"){
    if(!customers.some(x=>x.id===body.customerId))return response(404);
    const record={id:"fixture-"+randomUUID(),customerId:body.customerId,date_taken:"2026-12-28",unit:"cm"};
    for(const key of ["bust","waist","hip","shoulder","length","sleeve","inseam","neck","height","acrossBack","upperArm","wrist","thigh","outseam"])if(Number.isFinite(body[key])&&body[key]>0&&body[key]<=1000)record[key]=body[key];
    measurements.push(record);return response(201,{measurement:record});
  }
  return response(404);
 }
 return Object.freeze({request,setMfaRequired:value=>{requireMfa=value===true;},read:()=>({token:sessionToken}),write:({token}={})=>{if(!signedIn||token!==refresh)throw Error("Invalid synthetic session");sessionToken=token;return {};},clear:()=>{sessionToken=null;return {};},isAuthorized:()=>signedIn&&permission,setOnline:value=>{if(typeof value!=="boolean")throw Error("Invalid connectivity");online=value;return online;},isOnline:()=>online, revoke:()=>{signedIn=false;sessionToken=null;permission=false;}});
}
module.exports={createFixture};
