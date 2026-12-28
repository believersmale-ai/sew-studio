import {aiAdultEligible,aiConsentMessage,validateAIDispatchConsent} from "@/lib/ai-dispatch-consent.server";
import { getTenant } from "@/lib/db/session";
import { imageSchema } from "@/lib/style-assist-policy";
import { generateStyleImage, styleConfiguration } from "@/lib/style-assist-provider";
import { reserveStyleAttempt, reserveVisualBatchImage, assertVisualBatchConsent, styleError, stylePlan } from "@/lib/style-assist.server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req:Request) {
  try {
    const ctx=await getTenant();
    if(!ctx) return Response.json({error:"Unauthorized"},{status:401});
    const plan=await stylePlan(ctx);
    const p=imageSchema.safeParse(await req.json().catch(()=>null));
    if(!p.success) return Response.json({error:"Confirm permission and provide a valid garment description."},{status:400});
    const config=await styleConfiguration();
    if(!await validateAIDispatchConsent(ctx,req,"aiDesign",config.imageProvider??""))return Response.json({error:aiConsentMessage},{status:403});
    const batchRevision=p.data.batch?await reserveVisualBatchImage(ctx,plan,config,p.data.batch,p.data.concept):null;
    if(!batchRevision)await reserveStyleAttempt(ctx,plan,config,"image");
    // Recheck consent after reservation, immediately before any provider dispatch.
    if(!await validateAIDispatchConsent(ctx,req,"aiDesign",config.imageProvider??""))return Response.json({error:aiConsentMessage},{status:403});
    if(batchRevision)await assertVisualBatchConsent(ctx,batchRevision);
    return Response.json({imageUrl:await generateStyleImage(config,p.data.concept)});
  } catch(e) { return styleError(e); }
}
