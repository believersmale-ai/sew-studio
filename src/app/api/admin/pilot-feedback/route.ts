import {getSystemAdminSession} from "@/lib/db/session";
import {syntheticFeedbackEnabled} from "@/lib/pilot-feedback-gate";
import {sampleSyntheticEvents,summarizeSyntheticEvents} from "@/lib/pilot-feedback";

export const dynamic="force-dynamic";
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
// Read-only. No event ingestion endpoint, no body/query fields, no databases,
// logs, external processing or alerts. Only fabricated data is computed.
export async function GET(req:Request){
 if(!syntheticFeedbackEnabled(process.env))return out({error:"Not found."},404);
 if(req.headers.get("sec-fetch-site")==="cross-site")return out({error:"Access denied."},403);
 if(new URL(req.url).search)return out({error:"Filters are not available."},400);
 const s=await getSystemAdminSession();
 if(!s)return out({error:"Sign in as a system administrator."},401);
 if(!s.isSuper)return out({error:"Super administrator access required."},403);
 return out(summarizeSyntheticEvents(sampleSyntheticEvents()));
}
