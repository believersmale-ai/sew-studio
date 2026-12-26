import {aiAdultEligible,aiConsentMessage,validateAIDispatchConsent} from "@/lib/ai-dispatch-consent.server";
import {getTenant} from "@/lib/db/session";
import {styleConfiguration} from "@/lib/style-assist-provider";
import {reserveStyleAttempt,styleError,stylePlan,styleUsage} from "@/lib/style-assist.server";
import {conversationReady,replyToStylist} from "@/lib/style-conversation-provider";
import {conversationSchema} from "@/lib/style-conversation-policy";
import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import {memoryAvailable,readPreferences} from "@/lib/assistant-preferences.server";
export const dynamic="force-dynamic";
export const maxDuration=60;
const response=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function boundedJson(req:Request){
  if(!req.body) return null;
  const reader=req.body.getReader(),decoder=new TextDecoder();let raw="",bytes=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>18000){await reader.cancel();return null;}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}catch{return null;}finally{reader.releaseLock();}
}
export async function GET(){
  try{const ctx=await getTenant();if(!ctx)return response({error:"Unauthorized"},401);
    if(process.env.STYLE_CONVERSATION_ENABLED!=="true")return response({enabled:false});
    if(!await aiAdultEligible(ctx))return response({enabled:false,consentRequired:true});
    const plan=await stylePlan(ctx),config=await styleConfiguration();
    if(!conversationReady(config))return response({enabled:false});
    const usage=await styleUsage(ctx,plan,config);return response({enabled:true,provider:"cloudflare",textRemaining:usage.textRemaining,sharedDailyCapacityLimited:usage.sharedDailyCapacityLimited});
  }catch(e){return styleError(e);}
}
export async function POST(req:Request){
  try{if(!isInvitationOriginAllowed(req)||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return response({error:"Invalid request origin."},403);const ctx=await getTenant();if(!ctx)return response({error:"Unauthorized"},401);
    if(process.env.STYLE_CONVERSATION_ENABLED!=="true")return response({error:"Stylist conversation is not available."},503);
    const plan=await stylePlan(ctx),p=conversationSchema.safeParse(await boundedJson(req));
    if(!p.success)return response({error:"Use a brief garment-only message. Remove any private details and confirm consent."},400);
    const {customerId,turns,garmentAudience,memoryRevision}=p.data;
    const {data:customer,error}=await ctx.db.from("customers").select("id").eq("id",customerId).eq("shop_id",ctx.shopId).maybeSingle();
    if(error||!customer)return response({error:"Customer not found."},404);
    const config=await styleConfiguration();if(!conversationReady(config))return response({error:"Stylist conversation is not available."},503);
    let approvedPreferences;
    if(memoryRevision){
      if(!memoryAvailable())return response({error:"Personalization is disabled. Review without saved preferences."},409);
      const saved=await readPreferences(ctx);
      if(!saved||saved.revision!==memoryRevision)return response({error:"Saved preferences changed. Review before sending again."},409);
      approvedPreferences=saved.preferences;
    }
    if(!await validateAIDispatchConsent(ctx,req,"aiText",config.provider??""))return response({error:aiConsentMessage},403);
    await reserveStyleAttempt(ctx,plan,config,"text");
    // Recheck consent after reservation, immediately before any provider dispatch.
    if(!await validateAIDispatchConsent(ctx,req,"aiText",config.provider??""))return response({error:aiConsentMessage},403);
    return response({reply:await replyToStylist(config,turns,garmentAudience,approvedPreferences)});
  }catch(e){return styleError(e);}
}
