import {aiAdultEligible,aiConsentMessage,validateAIDispatchConsent} from "@/lib/ai-dispatch-consent.server";
import { getTenant } from "@/lib/db/session";
import { styleConfiguration } from "@/lib/style-assist-provider";
import { styleError, stylePlan, styleUsage } from "@/lib/style-assist.server";
import { conversationReady } from "@/lib/style-conversation-provider";
export const dynamic = "force-dynamic";
export async function GET(){
  try {
    const ctx=await getTenant();
    if(!ctx) return Response.json({error:"Unauthorized"},{status:401});
    const plan=await stylePlan(ctx);
    const config=await styleConfiguration();
    const eligible=await aiAdultEligible(ctx);
    return Response.json({...await styleUsage(ctx,plan,config),conversationEnabled:eligible&&conversationReady(config),consentRequired:!eligible},{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return styleError(e); }
}
