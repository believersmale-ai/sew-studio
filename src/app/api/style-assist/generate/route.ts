import {aiAdultEligible,aiConsentMessage,validateAIDispatchConsent} from "@/lib/ai-dispatch-consent.server";
import { getTenant } from "@/lib/db/session";
import { generationSchema, localGuide } from "@/lib/style-assist-policy";
import { generateStyleText, styleConfiguration } from "@/lib/style-assist-provider";
import { reserveStyleAttempt, reserveVisualBatch, completeVisualBatch, assertVisualBatchConsent, styleError, stylePlan } from "@/lib/style-assist.server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const ctx=await getTenant();
    if(!ctx) return Response.json({error:"Unauthorized"},{status:401});
    const plan=await stylePlan(ctx);
    const p=generationSchema.safeParse(await req.json().catch(()=>null));
    if(!p.success) return Response.json({error:"Enter a valid garment brief."},{status:400});
    const {customerId,mode,request,consent,visualBatch}=p.data;
    const {data:customer,error}=await ctx.db.from("customers").select("id").eq("id",customerId).eq("shop_id",ctx.shopId).maybeSingle();
    if(error||!customer) return Response.json({error:"Customer not found."},{status:404});
    if(mode==="guide") return Response.json({...localGuide(request),source:"guide"});
    if(!consent) return Response.json({error:"Confirm permission to send this garment brief to the AI provider."},{status:400});
    const config=await styleConfiguration();
    const permitted=async()=>await validateAIDispatchConsent(ctx,req,"aiText",config.provider??"")&&
      (!visualBatch||await validateAIDispatchConsent(ctx,req,"aiDesign",config.imageProvider??"",false,"x-sewsiness-design-revision"));
    if(!await permitted())return Response.json({error:aiConsentMessage},{status:403});
    const reservation=visualBatch?await reserveVisualBatch(ctx,plan,config,visualBatch):null;
    if(!reservation)await reserveStyleAttempt(ctx,plan,config,"text");
    // Recheck both purpose-specific choices before any provider dispatch.
    if(!await permitted())return Response.json({error:aiConsentMessage},{status:403});
    if(reservation)await assertVisualBatchConsent(ctx,reservation.consentRevision);
    const generated=await generateStyleText(config,request);
    const batch=reservation?await completeVisualBatch(ctx,reservation,generated.concepts,request):undefined;
    return Response.json({...generated,source:"ai",...(batch?{visualBatch:batch}:{})});
  } catch(e) { return styleError(e); }
}
