import { getPool } from "@/lib/db/pool";
import { authorizeDigestSchedule, digestDay } from "@/lib/studio-daily-digest";
import { runWhatsAppDigest, whatsappConfig } from "@/lib/studio-whatsapp";

export const runtime = "nodejs";
const reply=(state:string,status=200)=>Response.json({state},{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request:Request) {
  if (process.env.SEWSINESS_WHATSAPP_DAILY_ENABLED!=="true" || process.env.SEWSINESS_WHATSAPP_SETUP_ENABLED!=="true" ||
      process.env.SEWSINESS_WHATSAPP_TEMPLATE_VERIFIED!=="true") return reply("disabled",404);
  const secret=process.env.SEWSINESS_WHATSAPP_SCHEDULER_SECRET;
  if (!secret || secret===process.env.SEWSINESS_DAILY_DIGEST_SCHEDULER_SECRET ||
      !authorizeDigestSchedule(secret,request.headers.get("authorization"))) return reply("unauthorized",401);
  const now=new Date();
  if (!digestDay(now)) return reply("outside_window");
  const config=whatsappConfig(), cap=Number(process.env.SEWSINESS_WHATSAPP_DAILY_CAP);
  if (!config || !Number.isInteger(cap) || cap<1 || cap>50) return reply("not_configured",503);
  try {
    const results:Record<string,number>={};
    const deadline=Date.now()+43_000;
    for (let i=0;i<4&&Date.now()<deadline;i++) {
      const current=new Date();
      if (digestDay(current)!==digestDay(now)) break;
      const state=await runWhatsAppDigest(getPool(),current,config,cap);
      results[state]=(results[state]??0)+1;
      if (!["accepted","failed","unconfirmed","suppressed"].includes(state)) break;
    }
    console.info("[whatsapp-digest] Scheduled result",JSON.stringify(results));
    return Response.json({state:"processed",results},{headers:{"Cache-Control":"no-store"}});
  } catch {
    console.error("[whatsapp-digest] Dispatch unavailable");
    return reply("unavailable",503);
  }
}
