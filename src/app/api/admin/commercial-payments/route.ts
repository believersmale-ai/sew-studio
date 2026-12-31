import {getSystemAdminSession} from "@/lib/db/session";
import {businessOriginAllowed} from "@/lib/business/origin";
import {privateJson} from "@/lib/private-response";
import {readNativeJson} from "@/lib/native/http";
import {releaseReadiness,stageRelease,changeRelease,stageRecipient,revokeRecipient} from "@/lib/commercial-payments/release";
import {financeQueue,reconcileReceipt} from "@/lib/commercial-payments/ledger";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const admin=await getSystemAdminSession();if(!admin?.isSuper||req.headers.get("sec-fetch-site")==="cross-site")return privateJson({error:"Forbidden"},403);
 try{return privateJson({...await releaseReadiness(),finance:await financeQueue()});}catch{return privateJson({error:"Release readiness unavailable"},503);}
}
export async function POST(req:Request){
 const admin=await getSystemAdminSession();if(!admin?.isSuper||!businessOriginAllowed(req))return privateJson({error:"Forbidden"},403);
 const p=await readNativeJson(req,4096);if(!p.ok)return privateJson({error:"Invalid request"},p.status);
 const b=p.body;
 try{
 if(b.action==="stage"){const draft=await stageRelease(admin.adminId,b);return draft?privateJson(draft,201):privateJson({error:"Complete valid evidence, separate company credentials and price approval first."},409);}
 if(b.action==="enable"&&typeof b.id==="string"&&b.confirmation==="ENABLE APPROVED ONE-TIME PAYMENTS"){return await changeRelease(admin.adminId,b.id,true)?privateJson({ok:true}):privateJson({error:"Independently authorised exact release and prerequisites required."},409);}
 if(b.action==="disable"&&typeof b.id==="string")return await changeRelease(admin.adminId,b.id,false)?privateJson({ok:true}):privateJson({error:"Release unavailable"},409);
 if(b.action==="reconcile"&&typeof b.reference==="string"&&typeof b.note==="string"&&b.confirmation==="VERIFIED PROVIDER SETTLEMENT"){return await reconcileReceipt(admin.adminId,b.reference,b.note)?privateJson({ok:true}):privateJson({error:"An independently verified receipt and matching settlement evidence are required."},409);}
 if(b.action==="revokeRecipient"&&typeof b.id==="string")return await revokeRecipient(b.id)?privateJson({ok:true}):privateJson({error:"Recipient unavailable"},409);
 if(b.action==="recipient")return await stageRecipient(admin.adminId,b)?privateJson({ok:true},201):privateJson({error:"Recipient verification required"},409);
 return privateJson({error:"Invalid action"},400);
 }catch{return privateJson({error:"Unable to record configuration. No payments started."},409);}
}
