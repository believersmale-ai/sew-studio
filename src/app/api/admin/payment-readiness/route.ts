import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {readNativeJson} from "@/lib/native/http";
import {privateJson} from "@/lib/private-response";
import {businessOriginAllowed} from "@/lib/business/origin";
import {isolated,readiness,type Provider} from "@/lib/payment-readiness/policy";
import {createFixture,listFixtures,verifyFixture} from "@/lib/payment-readiness/ledger";
import {publicCommercialStatus} from "@/lib/commercial-payments/release";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const s=await getSystemAdminSession();if(!s)return privateJson({error:"Unauthorized"},401);if(!adminHasArea(s,"integrations"))return privateJson({error:"Forbidden"},403);
 if(req.headers.get("sec-fetch-site")==="cross-site")return privateJson({error:"Forbidden"},403);
 try{return privateJson({providers:readiness(),sandboxEnabled:isolated(),liveEnabled:(await publicCommercialStatus()).enabled,fixtures:isolated()?await listFixtures(s.adminId):[]});}catch{return privateJson({error:"Test ledger unavailable"},503);}
}
export async function POST(req:Request){
 const s=await getSystemAdminSession();if(!s)return privateJson({error:"Unauthorized"},401);if(!adminHasArea(s,"integrations")||!businessOriginAllowed(req))return privateJson({error:"Forbidden"},403);
 if(!isolated())return privateJson({error:"Payment sandbox is disabled."},404);
 const parsed=await readNativeJson(req,4096);if(!parsed.ok)return privateJson({error:"Invalid request"},parsed.status);const b=parsed.body;
 try{
  if(b.action==="verify"&&["paystack","stripe"].includes(String(b.provider))&&typeof b.reference==="string")return privateJson({verified:await verifyFixture(b.provider as Provider,b.reference,undefined,s.adminId)});
  if(b.action!=="create")return privateJson({error:"Invalid request"},400);
  const r=await createFixture(s.adminId,b);return privateJson(r.data,r.status);
 }catch{return privateJson({error:"Sandbox operation unavailable. Do not retry a new checkout until the existing reference is reviewed."},503);}
}
