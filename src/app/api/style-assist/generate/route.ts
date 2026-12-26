import {aiAdultEligible,aiConsentMessage,validateAIDispatchConsent} from "@/lib/ai-dispatch-consent.server";
import { getTenant } from "@/lib/db/session";
import { generationSchema, localGuide } from "@/lib/style-assist-policy";
import { generateStyleText, styleConfiguration } from "@/lib/style-assist-provider";
import { reserveStyleAttempt, styleError, stylePlan } from "@/lib/style-assist.server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const ctx=await getTenant();
    if(!ctx) return Response.json({error:"Unauthorized"},{status:401});
    const plan=await stylePlan(ctx);
    const p=generationSchema.safeParse(await req.json().catch(()=>null));
    if(!p.success) return Response.json({error:"Enter a valid garment brief."},{status:400});
    const {customerId,mode,request,consent}=p.data;
    const {data:customer,error}=await ctx.db.from("customers").select("id").eq("id",customerId).eq("shop_id",ctx.shopId).maybeSingle();
    if(error||!customer) return Response.json({error:"Customer not found."},{status:404});
    if(mode==="guide") return Response.json({...localGuide(request),source:"guide"});
    if(!consent) return Response.json({error:"Confirm permission to send this garment brief to the AI provider."},{status:400});
    const config=await styleConfiguration();
    if(!await validateAIDispatchConsent(ctx,req,"aiText",config.provider??""))return Response.json({error:aiConsentMessage},{status:403});
    await reserveStyleAttempt(ctx,plan,config,"text");
    // Recheck consent after reservation, immediately before any provider dispatch.
    if(!await validateAIDispatchConsent(ctx,req,"aiText",config.provider??""))return Response.json({error:aiConsentMessage},{status:403});
    return Response.json({...await generateStyleText(config,request),source:"ai"});
  } catch(e) { return styleError(e); }
}
