import {getConfig,isolated,type Provider} from "@/lib/payment-readiness/policy";
import {parseWebhook} from "@/lib/payment-readiness/providers";
import {verifyFixture} from "@/lib/payment-readiness/ledger";
import {privateJson} from "@/lib/private-response";
export const dynamic="force-dynamic";
export async function POST(req:Request,{params}:{params:Promise<{provider:string}>}){
 const {provider}=await params;
 if(!isolated()||!["paystack","stripe"].includes(provider))return privateJson({error:"Unavailable"},404);
 // Use a configured test key only; the verified ledger record chooses the exact
 // scenario and channel before provider lookup. RTW webhook is untouched.
 const cfg=getConfig(provider as Provider,"subscription","card");
 if(!cfg)return privateJson({error:"Unavailable"},404);
 let event;
 try{
  const contentLength=Number(req.headers.get("content-length")??0);if(contentLength>262144)return privateJson({error:"Too large"},413);
  const reader=req.body?.getReader();let chunks:Uint8Array[]=[],size=0;
  if(reader)for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>262144){await reader.cancel();return privateJson({error:"Too large"},413);}chunks.push(r.value);}
  const raw=Buffer.concat(chunks).toString("utf8");
  event=parseWebhook(cfg,raw,req.headers.get(provider==="paystack"?"x-paystack-signature":"stripe-signature"));
 }catch{return privateJson({error:"Invalid event"},401);}
 if(!event)return privateJson({received:true});
 try{const verified=await verifyFixture(provider as Provider,event.reference,event.sessionId);return verified?privateJson({received:true}):privateJson({error:"Pending test verification"},409);}catch{return privateJson({error:"Test verification unavailable"},503);}
}
