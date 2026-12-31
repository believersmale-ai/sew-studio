import {getTenant} from "@/lib/db/session";
import {businessOriginAllowed} from "@/lib/business/origin";
import {privateJson} from "@/lib/private-response";
import {readNativeJson} from "@/lib/native/http";
import {createCheckout,getQuote} from "@/lib/commercial-payments/ledger";
export const dynamic="force-dynamic";
type Ctx={params:Promise<{id:string}>};
export async function GET(req:Request,{params}:Ctx){
 const t=await getTenant();if(!t||t.role!=="madam"||req.headers.get("sec-fetch-site")==="cross-site")return privateJson({error:"Forbidden"},403);
 try{const b={...Object.fromEntries(new URL(req.url).searchParams.entries()),jobId:(await params).id},quote=await getQuote(t,"freelancer",b);return quote?privateJson(quote):privateJson({error:"Approved settlement unavailable"},503);}catch{return privateJson({error:"Checkout unavailable"},503);}
}
export async function POST(req:Request,{params}:Ctx){
 const t=await getTenant();if(!t||t.role!=="madam"||!businessOriginAllowed(req))return privateJson({error:"Forbidden"},403);
 const p=await readNativeJson(req,4096);if(!p.ok)return privateJson({error:"Invalid request"},p.status);
 try{const r=await createCheckout(t,"freelancer",{...p.body,jobId:(await params).id});return privateJson(r.data,r.status);}catch{return privateJson({error:"Checkout unavailable. Verify any outstanding reference first."},503);}
}
