import {getTenant} from "@/lib/db/session";
import {businessOriginAllowed} from "@/lib/business/origin";
import {privateJson} from "@/lib/private-response";
import {readNativeJson} from "@/lib/native/http";
import {verifyReference,listCommercial} from "@/lib/commercial-payments/ledger";
import {isProvider,reference} from "@/lib/commercial-payments/policy";
export const dynamic="force-dynamic";
export async function GET(req:Request){const t=await getTenant();if(!t||t.role!=="madam"||req.headers.get("sec-fetch-site")==="cross-site")return privateJson({error:"Forbidden"},403);try{return privateJson({payments:await listCommercial(t)});}catch{return privateJson({error:"Payment references unavailable"},503);}}
export async function POST(req:Request){const t=await getTenant();if(!t||t.role!=="madam"||!businessOriginAllowed(req))return privateJson({error:"Forbidden"},403);const p=await readNativeJson(req,4096);if(!p.ok)return privateJson({error:"Invalid request"},p.status);const b=p.body;if(!isProvider(b.provider)||!reference(b.reference))return privateJson({error:"Invalid reference"},400);
 try{return privateJson({verified:await verifyReference(b.provider,b.reference,undefined,t),reviewRequired:true});}catch{return privateJson({error:"Verification unavailable. Retain your reference."},503);}}
