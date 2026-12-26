// Reviewed 2026-12-26: Cloudflare pricing and Whisper-large-v3-turbo schema.
// This is conservative reservation accounting, not billing or exact neurons.
export const SPEECH_SECONDS=12;
export const PCM_RATE=16000;
export const MIN_PCM_SAMPLES=PCM_RATE/4;
export const MAX_WAV_BYTES=44+PCM_RATE*SPEECH_SECONDS*2;
export const SPEECH_PLATFORM_LIMIT=24;
export const SPEECH_STUDIO_LIMIT=4;
export const DAILY_NEURON_BUDGET=8500;
export const RESERVED_NEURONS={text:240,image:200,speech:20} as const;
export const CLOUD_SPEECH_MODEL="@cf/openai/whisper-large-v3-turbo";
export const MAX_STYLE_ENVELOPE_BYTES=16000;
type Config={cfg:Record<string,string>;provider:string|null;imageProvider:string|null;textReady:boolean;imageReady:boolean;textModel:string};
export function cloudSpeechApproved(config:Config,env:Record<string,string|undefined>){
 const account=config.cfg.style_cloudflare_account;
 return env.STYLE_CLOUD_SPEECH_ENABLED==="true"&&env.STYLE_PAID_PROVIDER_APPROVED!=="true"&&
 config.textReady&&config.imageReady&&config.provider==="cloudflare"&&config.imageProvider==="cloudflare"&&
 config.textModel==="@cf/google/gemma-4-26b-a4b-it"&&config.cfg.style_cloudflare_free_confirmed==="true"&&
 /^[a-f0-9]{32}$/i.test(account)&&Boolean(config.cfg.style_cloudflare_token)&&
 env.STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT===account&&env.STYLE_CLOUD_SPEECH_FREE_APPROVED_ACCOUNT===account;
}
export function reservedNeurons(text:number,image:number,speech:number){
 if([text,image,speech].some(n=>!Number.isSafeInteger(n)||n<0))throw Error("Invalid reservation counters");
 return text*RESERVED_NEURONS.text+image*RESERVED_NEURONS.image+speech*RESERVED_NEURONS.speech;
}
export function validateCanonicalWav(bytes:Uint8Array){
 if(bytes.length<44+MIN_PCM_SAMPLES*2||bytes.length>MAX_WAV_BYTES||(bytes.length-44)%2!==0)return false;
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const is=(at:number,s:string)=>[...s].every((c,i)=>bytes[at+i]===c.charCodeAt(0));
 return is(0,"RIFF")&&d.getUint32(4,true)===bytes.length-8&&is(8,"WAVE")&&is(12,"fmt ")&&
 d.getUint32(16,true)===16&&d.getUint16(20,true)===1&&d.getUint16(22,true)===1&&
 d.getUint32(24,true)===PCM_RATE&&d.getUint32(28,true)===PCM_RATE*2&&d.getUint16(32,true)===2&&
 d.getUint16(34,true)===16&&is(36,"data")&&d.getUint32(40,true)===bytes.length-44;
}
// Browser-side canonical encoding; no metadata, compressed payload or raw recording object is transmitted.
export function encodeCanonicalPcm(samples:Float32Array,inputRate:number){
 if(!Number.isFinite(inputRate)||inputRate<8000||inputRate>96000)throw Error("Unsupported sample rate");
 const count=Math.min(Math.floor(samples.length*PCM_RATE/inputRate),PCM_RATE*SPEECH_SECONDS);
 if(count<MIN_PCM_SAMPLES)throw Error("Speak for at least a moment");
 const out=new Uint8Array(44+count*2),v=new DataView(out.buffer),tag=(at:number,s:string)=>[...s].forEach((c,i)=>out[at+i]=c.charCodeAt(0));
 tag(0,"RIFF");v.setUint32(4,out.length-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,PCM_RATE,true);v.setUint32(28,PCM_RATE*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,count*2,true);
 for(let i=0;i<count;i++){
   // Average source samples for downsampling; interpolate only for lower rates.
   const pos=i*inputRate/PCM_RATE,end=(i+1)*inputRate/PCM_RATE;let x=0;
   if(inputRate>=PCM_RATE){const a=Math.floor(pos),b=Math.min(samples.length,Math.max(a+1,Math.floor(end)));for(let j=a;j<b;j++)x+=samples[j]||0;x/=b-a;}
   else{const a=Math.floor(pos),part=pos-a;x=(samples[a]||0)*(1-part)+(samples[Math.min(samples.length-1,a+1)]||0)*part;}
   x=Math.min(1,Math.max(-1,x));v.setInt16(44+i*2,Math.round(x<0?x*32768:x*32767),true);
 }
 return out;
}
