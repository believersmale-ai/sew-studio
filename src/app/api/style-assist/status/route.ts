import { getTenant } from "@/lib/db/session";
import { styleConfiguration } from "@/lib/style-assist-provider";
import { styleError, stylePlan, styleUsage } from "@/lib/style-assist.server";
export const dynamic = "force-dynamic";
export async function GET(){
  try {
    const ctx=await getTenant();
    if(!ctx) return Response.json({error:"Unauthorized"},{status:401});
    const plan=await stylePlan(ctx);
    return Response.json(await styleUsage(ctx,plan,await styleConfiguration()),{headers:{"Cache-Control":"no-store"}});
  } catch(e) { return styleError(e); }
}
