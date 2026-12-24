import { getPool } from "@/lib/db/pool";
import { getTenant } from "@/lib/db/session";
import { disableWhatsApp, normalizeWhatsAppPhone, requestWhatsAppConsent, whatsappConfig, whatsappPreference } from "@/lib/studio-whatsapp";

export const runtime = "nodejs";
const setup = () => process.env.SEWSINESS_WHATSAPP_SETUP_ENABLED === "true" && Boolean(whatsappConfig());
const reply = (body: object, status = 200) => Response.json(body, { status, headers: {"Cache-Control":"no-store"} });

export async function GET() {
  const tenant = await getTenant();
  if (!tenant || tenant.role !== "madam") return reply({},404);
  try {
    return reply({...await whatsappPreference(getPool(),tenant.shopId,tenant.userId),
      available:setup(), sending:process.env.SEWSINESS_WHATSAPP_DAILY_ENABLED==="true" && setup()});
  } catch { return reply({error:"WhatsApp preferences unavailable."},503); }
}
export async function PUT(request: Request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||"") ||
      request.headers.get("sec-fetch-site")==="cross-site") return reply({error:"Expected same-site JSON."},415);
  const origin=request.headers.get("origin");
  if (origin && !["https://www.sewsiness.com","https://sewsiness.com",new URL(request.url).origin].includes(origin))
    return reply({error:"Expected same-site JSON."},403);
  const tenant=await getTenant();
  if (!tenant || tenant.role!=="madam") return reply({},404);
  const data=await request.json().catch(()=>null);
  if (!data || typeof data!=="object") return reply({error:"Invalid preference."},400);
  try {
    if (data.action==="disable") {
      await disableWhatsApp(getPool(),tenant.shopId,tenant.userId);
      return reply({enabled:false,pending:false,maskedPhone:null,available:setup(),sending:process.env.SEWSINESS_WHATSAPP_DAILY_ENABLED==="true"&&setup()});
    }
    const phone=normalizeWhatsAppPhone(data.phone), config=whatsappConfig();
    if (data.action!=="verify" || data.consent!==true || !phone) return reply({error:"Enter an international WhatsApp number and agree to receive daily studio alerts."},400);
    if (!setup() || !config) return reply({error:"WhatsApp reminders are not available yet."},409);
    const verificationUrl=await requestWhatsAppConsent(getPool(),tenant.shopId,tenant.userId,phone,config);
    if (!verificationUrl) return reply({error:"An eligible owner may request verification once per minute."},409);
    return reply({...await whatsappPreference(getPool(),tenant.shopId,tenant.userId),
      available:true,sending:process.env.SEWSINESS_WHATSAPP_DAILY_ENABLED==="true",verificationUrl});
  } catch { return reply({error:"Could not save WhatsApp preference."},503); }
}
