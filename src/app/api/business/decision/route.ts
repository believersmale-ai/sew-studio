import {enabled,decision,readCookie} from "@/lib/business/server";
import {privateJson} from "@/lib/private-response";
import {businessOriginAllowed} from "@/lib/business/origin";
import {readNativeJson} from "@/lib/native/http";
export const dynamic="force-dynamic";
export async function POST(req:Request){if(!enabled())return privateJson({error:"Unavailable"},404);if(!businessOriginAllowed(req))return privateJson({error:"Forbidden"},403);try{const p=await readNativeJson(req,2048);if(!p.ok)return privateJson({error:"Invalid request"},p.status);if(Object.keys(p.body).length!==4||Object.keys(p.body).some(k=>!["id","version","decision","reason"].includes(k)))return privateJson({error:"Invalid request"},400);const r=await decision(readCookie(req),p.body);return privateJson(r.body,r.status);}catch{return privateJson({error:"Decision unavailable"},503);}}
