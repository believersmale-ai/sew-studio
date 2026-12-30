import {getPool} from "@/lib/db/pool";
import {privateJson} from "@/lib/private-response";
import {secrets} from "@/lib/commercial-payments/release";
import {signedCommercialEvent} from "@/lib/commercial-payments/providers";
import {recordException,verifyReference} from "@/lib/commercial-payments/ledger";
import {isProvider} from "@/lib/commercial-payments/policy";
export const dynamic="force-dynamic";
export async function POST(req:Request,{params}:{params:Promise<{provider:string}>}){
 const {provider}=await params;if(!isProvider(provider))return privateJson({error:"Unavailable"},404);
 // No webhook is active merely because a key has been saved. Only a
 // previously authorised checkout release may have outstanding receipts.
 const used=await getPool().query("select 1 from private.commercial_payment_releases where provider=$1 and enabled_at is not null limit 1",[provider]);if(!used.rowCount)return privateJson({error:"Unavailable"},404);
 const s=await secrets(provider);if(!s)return privateJson({error:"Unavailable"},404);
 let raw="",event;
 try{
  const len=Number(req.headers.get("content-length")??0);if(len>262144)return privateJson({error:"Too large"},413);
  const read=req.body?.getReader();let chunks:Uint8Array[]=[],size=0;
  if(read)for(;;){const q=await read.read();if(q.done)break;size+=q.value.byteLength;if(size>262144){await read.cancel();return privateJson({error:"Too large"},413);}chunks.push(q.value);}
  raw=Buffer.concat(chunks).toString("utf8");
  event=signedCommercialEvent(provider,s,raw,req.headers.get(provider==="paystack"?"x-paystack-signature":"stripe-signature"));
 }catch{return privateJson({error:"Invalid event"},401);}
 try{
 if(!event)return privateJson({received:true});
 if(event.kind==="exception"){await recordException(provider,event.transaction,event.category,raw);return privateJson({received:true});}
 return await verifyReference(provider,event.reference,event.session)?privateJson({received:true}):privateJson({error:"Pending verification"},409);
 }catch{return privateJson({error:"Verification unavailable"},503);}
}
