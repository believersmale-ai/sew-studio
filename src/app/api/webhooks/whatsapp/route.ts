import { createHash,timingSafeEqual } from "node:crypto";
import { getPool } from "@/lib/db/pool";
import { processWhatsAppWebhook,validWebhookSignature,whatsappConfig } from "@/lib/studio-whatsapp";

export const runtime="nodejs";
const reply=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
const setup=()=>process.env.SEWSINESS_WHATSAPP_SETUP_ENABLED==="true";
const sha=(s:string)=>createHash("sha256").update(s).digest();
export async function GET(request:Request) {
  const config=whatsappConfig();
  if (!config || !setup()) return reply(404);
  const params=new URL(request.url).searchParams;
  const token=params.get("hub.verify_token")||"",challenge=params.get("hub.challenge")||"";
  if (params.get("hub.mode")!=="subscribe" || token.length>512 ||
      !timingSafeEqual(sha(token),sha(config.verifyToken)) || !/^\d{1,128}$/.test(challenge)) return reply(403);
  return new Response(challenge,{headers:{"Content-Type":"text/plain","Cache-Control":"no-store"}});
}
export async function POST(request:Request) {
  const config=whatsappConfig();
  // Keep signed STOP and status handling available even if new enrolment/sends
  // are paused. Provider credentials can only be removed after retirement.
  if (!config) return reply(404);
  if (!request.body) return reply(400);
  try {
    const max=256*1024,reader=request.body.getReader(),chunks:Uint8Array[]=[];
    let size=0;
    while (true) {
      const part=await reader.read();
      if (part.done) break;
      size+=part.value.length;
      if (size>max) { await reader.cancel(); return reply(413); }
      chunks.push(part.value);
    }
    const raw=Buffer.concat(chunks);
    if (!validWebhookSignature(raw,request.headers.get("x-hub-signature-256"),config.appSecret)) return reply(403);
    const event=JSON.parse(raw.toString("utf8"));
    await processWhatsAppWebhook(getPool(),event,config,setup());
    return reply(200);
  } catch {
    // No event body, tokens, phone numbers or provider errors in logs.
    return reply(503);
  }
}
