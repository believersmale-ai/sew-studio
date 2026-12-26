import {aiAdultEligible,aiConsentMessage,validateAIDispatchConsent} from "@/lib/ai-dispatch-consent.server";
import {getTenant} from "@/lib/db/session";
import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import {validateProfessionalQuestion} from "@/lib/professional-assistant-policy";
import {professionalConfig,professionalAvailability,reserveProfessional,finishProfessional,askProfessional} from "@/lib/professional-assistant.server";
import {StyleProviderError} from "@/lib/style-assist-provider";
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
 const config=await professionalConfig();if(!config)return out({enabled:false});
 if(!await aiAdultEligible(ctx))return out({enabled:false,consentRequired:true});
 return out(await professionalAvailability(ctx,config));
 }catch{return out({enabled:false},503);}
}
export async function POST(req:Request){
 try{
 if(!isInvitationOriginAllowed(req)||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return out({error:"Invalid request origin."},403);
 const ctx=await getTenant();if(!ctx)return out({error:"Unauthorized"},401);
 const config=await professionalConfig();if(!config)return out({error:"Professional AI is disabled."},503);
 const body=await boundedJson(req);
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==2||body.consent!==true||typeof body.text!=="string")return out({error:"Confirm consent and a generic question."},400);
 const text=validateProfessionalQuestion(body.text);if(!text)return out({error:"Use generic atelier words only. Names, private details, numbers and unsupported operations cannot be sent."},400);
 if(!await validateAIDispatchConsent(ctx,req,"aiText","cloudflare",req.headers.get("x-sewsiness-automatic-turn")==="yes"))return out({error:aiConsentMessage},403);
 if(req.signal.aborted)return out({error:"Request cancelled."},499);
 const r=await reserveProfessional(ctx,config);
    // Recheck consent after reservation, immediately before any provider dispatch.
    if(!await validateAIDispatchConsent(ctx,req,"aiText","cloudflare",req.headers.get("x-sewsiness-automatic-turn")==="yes"))return out({error:aiConsentMessage},403);
 // Uncertain provider failures retain the lease and reservation; no retries.
 const result=await askProfessional(config,text,req.signal);
 await finishProfessional(ctx,r).catch(()=>{});
 return out(result);
 }catch(e){return out({error:e instanceof StyleProviderError?e.message:"Professional AI is unavailable."},e instanceof StyleProviderError?e.status:503);}
}
