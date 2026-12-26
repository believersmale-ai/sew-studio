import {aiAdultEligible,aiConsentMessage,validateAIDispatchConsent} from "@/lib/ai-dispatch-consent.server";
import {getTenant} from "@/lib/db/session";
import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import {styleConfiguration,StyleProviderError} from "@/lib/style-assist-provider";
import {MAX_WAV_BYTES,validateCanonicalWav} from "@/lib/cloud-speech-policy";
import {cloudSpeechReady,reserveCloudSpeech,releaseCloudSpeech,speechAvailability,transcribeCloudSpeech} from "@/lib/cloud-speech.server";
export const dynamic="force-dynamic";
export const maxDuration=45;
const out=(b:unknown,status=200)=>Response.json(b,{status,headers:{"Cache-Control":"private, no-store"}});
async function readWav(req:Request){
 const length=req.headers.get("content-length");
 if(length&&(!/^\d+$/.test(length)||Number(length)>MAX_WAV_BYTES))return null;
 if(!req.body)return null;
 const stream=req.body.getReader(),buffer=new Uint8Array(MAX_WAV_BYTES);let count=0;
 try{while(true){if(req.signal.aborted){await stream.cancel();return null;}const {done,value}=await stream.read();if(done)break;if(count+value.byteLength>buffer.length){await stream.cancel();return null;}buffer.set(value,count);count+=value.byteLength;}
 const wav=buffer.subarray(0,count);return (!length||Number(length)===count)&&validateCanonicalWav(wav)?wav:null;
 }catch{return null;}finally{stream.releaseLock();}
}
export async function GET(req:Request){
 try{if(req.headers.get("sec-fetch-site")==="cross-site")return out({enabled:false},403);const ctx=await getTenant();if(!ctx)return out({enabled:false},401);
 if(process.env.STYLE_CLOUD_SPEECH_ENABLED!=="true")return out({enabled:false});
 if(!await aiAdultEligible(ctx))return out({enabled:false,consentRequired:true});
 const availability=await speechAvailability(ctx,await styleConfiguration());
 return out({...availability,handsFree:availability.enabled&&process.env.STUDIO_HANDSFREE_ENABLED==="true"});
 }catch{return out({enabled:false},503);}
}
export async function POST(req:Request){
 let wav:Uint8Array|null=null;
 try{
 if(!isInvitationOriginAllowed(req)||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")!=="audio/wav"||req.headers.get("x-sewsiness-audio-consent")!=="yes")return out({error:"Recording consent or request format is missing."},403);
 if(req.headers.get("x-sewsiness-hands-free")==="yes"&&process.env.STUDIO_HANDSFREE_ENABLED!=="true")return out({error:"Hands-free conversation is unavailable."},403);
 const ctx=await getTenant();if(!ctx)return out({error:"Unauthorized"},401);
 if(process.env.STYLE_CLOUD_SPEECH_ENABLED!=="true")return out({error:"Cloud microphone is unavailable."},503);
 const config=await styleConfiguration();if(!cloudSpeechReady(config))return out({error:"Cloud microphone is unavailable."},503);
 // Reject revoked/unauthorized accounts before reading audio. Reserve again
 // after validating bytes; the locked reservation rechecks access and budget.
 const available=await speechAvailability(ctx,config);
 if(!available.enabled)return out({error:"Cloud microphone is not available for your role or plan."},403);
 if(!available.available)return out({error:"Today's free voice capacity is used. Type instead."},429);
 if(!await validateAIDispatchConsent(ctx,req,"cloudAudio","cloudflare",req.headers.get("x-sewsiness-hands-free")==="yes"))return out({error:aiConsentMessage},403);
 wav=await readWav(req);if(!wav)return out({error:"Record a valid short mono WAV clip (up to 12 seconds)."},400);
 if(req.signal.aborted)return out({error:"Voice request cancelled."},499);
 const reservation=await reserveCloudSpeech(ctx,config);
    // Recheck consent after reservation, immediately before any provider dispatch.
    if(!await validateAIDispatchConsent(ctx,req,"cloudAudio","cloudflare",req.headers.get("x-sewsiness-hands-free")==="yes"))return out({error:aiConsentMessage},403);
 const text=await transcribeCloudSpeech(config,wav,req.signal);
 // Only confirmed success clears the lease. Uncertain/failed provider calls
 // remain reserved with a 90-second lease; no retry or refund.
 await releaseCloudSpeech(ctx,reservation).catch(()=>{});
 return out({text});
 }catch(e){return out({error:e instanceof StyleProviderError?e.message:"Voice transcription is unavailable."},e instanceof StyleProviderError?e.status:503);}
 finally{wav?.fill(0);}
}
