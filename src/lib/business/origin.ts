import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
export function businessOriginAllowed(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site")return false;
 if(isInvitationOriginAllowed(req))return true;
 // Local development only: Next can normalise the loopback hostname; require
 // matching protocol and port, never allow arbitrary forwarded host headers.
 if(process.env.NODE_ENV==="production")return false;
 try{const a=new URL(req.headers.get("origin")??""),b=new URL(req.url);const loopback=new Set(["127.0.0.1","localhost","[::1]"]);return loopback.has(a.hostname)&&loopback.has(b.hostname)&&a.protocol===b.protocol&&a.port===b.port;}catch{return false;}
}
