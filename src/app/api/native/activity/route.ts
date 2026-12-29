import {nativeHeaders,nativeOriginAllowed,nativePreflight,readNativeJson} from "@/lib/native/http";
import {touchNativeActivity} from "@/lib/native/activity";
export const dynamic="force-dynamic";
export const OPTIONS=nativePreflight;
export async function POST(request:Request){
 const headers=nativeHeaders(request),reply=(body:object,status:number)=>Response.json(body,{status,headers});
 if(process.env.SEW_NATIVE_AUTH_ENABLED!=="1")return reply({error:"Unavailable"},404);
 if(!nativeOriginAllowed(request))return reply({error:"Forbidden"},403);
 try{
  const input=await readNativeJson(request,128);if(!input.ok)return reply({error:"Invalid request"},input.status);
  if(Object.keys(input.body).length)return reply({error:"Invalid request"},400);
  if(!await touchNativeActivity(request.headers.get("authorization")))return reply({error:"Unauthorized"},401);
  return reply({ok:true},200);
 }catch{return reply({error:"Service unavailable"},503);}
}
