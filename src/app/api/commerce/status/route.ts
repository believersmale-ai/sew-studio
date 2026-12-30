import {getTenant} from "@/lib/db/session";
import {privateJson} from "@/lib/private-response";
import {getRelease} from "@/lib/commercial-payments/release";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const t=await getTenant();if(!t||t.role!=="madam"||req.headers.get("sec-fetch-site")==="cross-site")return privateJson({enabled:false,subscription:[],freelancer:[]},403);
 if(process.env.SEW_COMMERCIAL_ONLINE_ALLOWED!=="1")return privateJson({enabled:false,subscription:[],freelancer:[]});
 const subscription:{provider:'paystack'|'stripe';channel:'card'|'mobile_money'}[]=[],freelancer:typeof subscription=[];
 for(const p of ["paystack","stripe"] as const)for(const c of ["card","mobile_money"] as const){
  if(await getRelease(p,"subscription",c))subscription.push({provider:p,channel:c});
  if(await getRelease(p,"freelancer",c))freelancer.push({provider:p,channel:c});
 }
 return privateJson({enabled:!!(subscription.length||freelancer.length),subscription,freelancer});
}
