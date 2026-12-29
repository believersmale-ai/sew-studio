import {enabled,overview,readCookie} from "@/lib/business/server";
import {privateJson} from "@/lib/private-response";
export const dynamic="force-dynamic";
export async function GET(req:Request){if(!enabled())return privateJson({error:"Unavailable"},404);if(req.headers.get("sec-fetch-site")==="cross-site"||new URL(req.url).search)return privateJson({error:"Forbidden"},403);try{const data=await overview(readCookie(req));return data?privateJson(data):privateJson({error:"Unauthorized"},401);}catch{return privateJson({error:"Business data unavailable"},503);}}
