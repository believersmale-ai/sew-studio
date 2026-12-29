import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import {PrivacyWorkflowError} from "@/lib/privacy-rights.server";
export const privateResponse=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export const validPrivacyMutation=(req:Request)=>isInvitationOriginAllowed(req)&&req.headers.get("sec-fetch-site")!=="cross-site"&&req.headers.get("content-type")?.split(";")[0].trim()==="application/json";
export async function boundedPrivacyBody(req:Request){if(!req.body)return null;const r=req.body.getReader(),decoder=new TextDecoder();let length=0,raw="";try{while(true){const {done,value}=await r.read();if(done)break;length+=value.byteLength;if(length>2048){await r.cancel();return null;}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}catch{return null;}finally{r.releaseLock();}}
export const privacyFailure=(e:unknown)=>e instanceof PrivacyWorkflowError?privateResponse({error:e.message},e.status):privateResponse({error:"Could not complete this privacy request. Try again later."},503);
