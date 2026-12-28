import {enabled,signIn,activity,cookie,readCookie} from "@/lib/business/server";
import {privateJson} from "@/lib/private-response";
import {businessOriginAllowed} from "@/lib/business/origin";
import {readNativeJson} from "@/lib/native/http";
export const dynamic="force-dynamic";
export async function POST(req:Request){if(!enabled())return privateJson({error:"Unavailable"},404);if(!businessOriginAllowed(req))return privateJson({error:"Forbidden"},403);
 try{const p=await readNativeJson(req,4096);if(!p.ok)return privateJson({error:"Invalid request"},p.status);const b=p.body;
 const allowed:Record<string,string[]>={login:["action","email","password","code"],activate:["action","email","password","code","invitation"],"activate-independent-start":["action","email","password","invitation"],"activate-independent-complete":["action","email","invitation","setupToken","code"],logout:["action"],activity:["action"]};
 if(typeof b.action!=="string"||!Object.hasOwn(allowed,b.action)||Object.keys(b).some(k=>!allowed[b.action as string].includes(k)))return privateJson({error:"Invalid request"},400);
 if(b.action==="logout"||b.action==="activity"){const ok=await activity(readCookie(req),b.action==="logout");return privateJson({ok},ok?200:401,b.action==="logout"?{"Set-Cookie":cookie("",true)}:undefined);}
 const r=await signIn(b);return privateJson(r.body,r.status,r.token?{"Set-Cookie":cookie(r.token)}:undefined);
 }catch{return privateJson({error:"Business service unavailable"},503);}
}
