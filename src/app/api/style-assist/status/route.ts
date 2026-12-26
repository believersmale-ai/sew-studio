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
    return Response.json({...await styleUsage(ctx,plan,config),conversationEnabled:conversationReady(config)},{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return styleError(e); }
}
