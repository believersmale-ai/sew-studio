import {getTenant} from "@/lib/db/session";
import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import {validateGenericIntentText} from "@/lib/openai-intent-policy";
import {openAIIntentConfig,openAIIntentAvailability,reserveOpenAIIntent,finishOpenAIIntent,classifyOpenAIIntent,OpenAIIntentError} from "@/lib/openai-intent.server";
export const dynamic="force-dynamic";
export const maxDuration=25;
const out=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function boundedJson(req:Request){
 if(!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,raw="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return null;}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}catch{return null;}finally{reader.releaseLock();}
}
export async function GET(req:Request){
 try{if(req.headers.get("sec-fetch-site")==="cross-site")return out({enabled:false},403);
 const ctx=await getTenant();if(!ctx)return out({enabled:false},401);
 const config=await openAIIntentConfig();if(!config)return out({enabled:false});
 return out(await openAIIntentAvailability(ctx,config));
 }catch{return out({enabled:false},503);}
}
export async function POST(req:Request){
 try{
 if(!isInvitationOriginAllowed(req)||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return out({error:"Invalid request origin."},403);
 const ctx=await getTenant();if(!ctx)return out({error:"Unauthorized"},401);
 const config=await openAIIntentConfig();if(!config)return out({error:"OpenAI interpretation is disabled."},503);
 const body=await boundedJson(req);
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==2||body.consent!==true||typeof body.text!=="string")return out({error:"Confirm consent and a generic command."},400);
 const text=validateGenericIntentText(body.text);if(!text)return out({error:"Use generic studio words only. Names, private details, numbers and unsupported operations cannot be sent."},400);
 if(req.signal.aborted)return out({error:"Request cancelled."},499);
 const r=await reserveOpenAIIntent(ctx,config);
 // Uncertain provider failures retain the lease and reservation; no retries.
 const intent=await classifyOpenAIIntent(config,text,req.signal);
 await finishOpenAIIntent(ctx,r).catch(()=>{});
 return out({intent});
 }catch(e){return out({error:e instanceof OpenAIIntentError?e.message:"OpenAI interpretation is unavailable."},e instanceof OpenAIIntentError?e.status:503);}
}
