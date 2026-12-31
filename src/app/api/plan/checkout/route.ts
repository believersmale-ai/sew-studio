import {getTenant} from "@/lib/db/session";
import {businessOriginAllowed} from "@/lib/business/origin";
import {privateJson} from "@/lib/private-response";
import {readNativeJson} from "@/lib/native/http";
import {createCheckout,getQuote} from "@/lib/commercial-payments/ledger";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const t=await getTenant();if(!t||t.role!=="madam"||req.headers.get("sec-fetch-site")==="cross-site")return privateJson({error:"Forbidden"},403);
 try{const b=Object.fromEntries(new URL(req.url).searchParams.entries()),quote=await getQuote(t,"subscription",b);return quote?privateJson(quote):privateJson({error:"Approved checkout unavailable"},503);}catch{return privateJson({error:"Checkout unavailable"},503);}
}
export async function POST(req:Request){
 const t=await getTenant();if(!t||t.role!=="madam"||!businessOriginAllowed(req))return privateJson({error:"Forbidden"},403);
 const p=await readNativeJson(req,4096);if(!p.ok)return privateJson({error:"Invalid request"},p.status);
 try{const r=await createCheckout(t,"subscription",p.body);return privateJson(r.data,r.status);}catch{return privateJson({error:"Checkout unavailable. Do not duplicate an unresolved payment."},503);}
}
