import { reserveStudioActivationRequest,resendStudioActivation } from "@/lib/studio-registration-activation";
import { requestPublicOrigin } from "@/lib/public-links";

export async function POST(req:Request) {
  // Authenticated and unauthenticated users can request a link only from our own origin.
  const origin=req.headers.get("origin");
  if((origin && origin!==requestPublicOrigin(req)) || req.headers.get("sec-fetch-site")==="cross-site") return Response.json({ok:false},{status:403});
  try {
    const body=await req.json().catch(()=>null);
    const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
    if(email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && await reserveStudioActivationRequest(req,"resend")) await resendStudioActivation(email);
  } catch { /* Do not reveal account, provider or throttling state. */ }
  return Response.json({ok:true},{headers:{"Cache-Control":"no-store"}});
}
