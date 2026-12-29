import {MAX_STYLE_ENVELOPE_BYTES} from "@/lib/cloud-speech-policy";
import {styleConfiguration,StyleProviderError} from "@/lib/style-assist-provider";
import {providers} from "@/lib/style-assist-policy";
import {conversationInstruction,safeGarmentText,type StylistTurn,type GarmentAudience} from "@/lib/style-conversation-policy";
import type {AssistantPreferences} from "@/lib/assistant-preferences-policy";
type Config=Awaited<ReturnType<typeof styleConfiguration>>;
export function conversationReady(config:Config){
  return process.env.STYLE_CONVERSATION_ENABLED==="true" && config.textReady && config.provider==="cloudflare" && config.textModel===providers.cloudflareText && config.cfg.style_cloudflare_free_confirmed==="true" && process.env.STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT===config.cfg.style_cloudflare_account;
}
export async function replyToStylist(config:Config,turns:StylistTurn[],garmentAudience:GarmentAudience="unspecified",approvedPreferences?:AssistantPreferences){
  if(!conversationReady(config)) throw new StyleProviderError(503,"Stylist conversation is not available. Use the style guide.");
  const messages=[{role:"system",content:conversationInstruction},{role:"user",content:JSON.stringify({garmentAudience,turns,...(approvedPreferences?{approvedPreferences}: {})})}];
  if(new TextEncoder().encode(JSON.stringify(messages)).length>MAX_STYLE_ENVELOPE_BYTES)throw new StyleProviderError(400,"Conversation is too large.");
  let res:Response;
  try{
    res=await fetch(`https://api.cloudflare.com/client/v4/accounts/${config.cfg.style_cloudflare_account}/ai/run/${providers.cloudflareText}`,{method:"POST",redirect:"error",headers:{"content-type":"application/json",authorization:`Bearer ${config.cfg.style_cloudflare_token}`},body:JSON.stringify({messages,max_completion_tokens:400,temperature:0.3,store:false,n:1,stream:false,chat_template_kwargs:{enable_thinking:false}}),signal:AbortSignal.timeout(45_000)});
  }catch{throw new StyleProviderError(502,"The AI service could not respond. No automatic retry was made.");}
  if(!res.ok)throw new StyleProviderError(502,"The AI service is unavailable. No automatic retry was made.");
  let data;
  try{data=await res.json();}catch{throw new StyleProviderError(502,"The AI service returned an invalid reply.");}
  const choice=data?.result?.choices?.[0];
  const reply=data?.result?.response??choice?.message?.content;
  if(data?.success!==true||choice?.finish_reason==="length"||typeof reply!=="string"||!reply.trim()||reply.length>900||!safeGarmentText(reply))throw new StyleProviderError(502,"The AI service returned an unusable reply.");
  return reply.trim();
}
