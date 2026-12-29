"use client";
import {useEffect,useRef,useState} from "react";
import {Mic,Square,CloudUpload,Trash2} from "lucide-react";
import {useCurrentAIConsent,confirmStandingConsent} from "@/components/atelier/useCurrentAIConsent";
import {encodeCanonicalPcm,SPEECH_SECONDS} from "@/lib/cloud-speech-policy";
type Phase="idle"|"starting"|"recording"|"ready"|"transcribing";
type Capture={context:AudioContext;stream?:MediaStream;node?:AudioWorkletNode;source?:MediaStreamAudioSourceNode;silence?:GainNode;samples?:Float32Array;count:number;timer?:ReturnType<typeof setTimeout>};
const endpoint="/api/studio-assistant/speech";
export function CloudSpeechInput({onText,onBusy,disabled}:{onText:(text:string)=>void;onBusy:(busy:boolean)=>void;disabled:boolean}){
 const privacy=useCurrentAIConsent(),standing=privacy.revision("cloudAudio"),recordStanding=useRef<string|null>(null);
 const [status,setStatus]=useState<{enabled:boolean;available:boolean}|null>(null),[supported,setSupported]=useState(false),[consent,setConsent]=useState(false),[phase,setPhase]=useState<Phase>("idle"),[error,setError]=useState("");
 const capture=useRef<Capture|null>(null),clip=useRef<Uint8Array|null>(null),epoch=useRef(0),mounted=useRef(false),request=useRef<AbortController|null>(null),phaseRef=useRef<Phase>("idle");
 const callbacks=useRef({onText,onBusy});callbacks.current={onText,onBusy};
 function setState(next:Phase){phaseRef.current=next;if(mounted.current){setPhase(next);callbacks.current.onBusy(next!=="idle");}}
 function release(c:Capture){if(c.timer)clearTimeout(c.timer);if(c.node){c.node.port.onmessage=null;c.node.port.close();c.node.disconnect();}c.source?.disconnect();c.silence?.disconnect();c.stream?.getTracks().forEach(track=>track.stop());void c.context.close().catch(()=>{});c.samples?.fill(0);if(capture.current===c)capture.current=null;}
 function cancel(){epoch.current++;recordStanding.current=null;request.current?.abort();request.current=null;if(capture.current)release(capture.current);clip.current?.fill(0);clip.current=null;setState("idle");if(mounted.current)setConsent(false);}
 useEffect(()=>{
  mounted.current=true;
  setSupported(Boolean(window.isSecureContext&&typeof navigator.mediaDevices?.getUserMedia==="function"&&typeof window.AudioContext==="function"&&typeof window.AudioWorkletNode==="function"));
  const ctrl=new AbortController();
  void fetch(endpoint,{cache:"no-store",signal:ctrl.signal}).then(r=>r.ok?r.json():null).then(data=>{if(mounted.current&&!ctrl.signal.aborted&&data?.enabled===true)setStatus({enabled:true,available:data.available===true});}).catch(()=>{});
  const hide=()=>{if(document.hidden)cancel();}, blur=()=>cancel();
  document.addEventListener("visibilitychange",hide);window.addEventListener("pagehide",blur);window.addEventListener("blur",blur);
  return()=>{ctrl.abort();mounted.current=false;cancel();callbacks.current.onBusy(false);document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",blur);window.removeEventListener("blur",blur);};
 },[]);
 useEffect(()=>{if(disabled&&phaseRef.current!=="idle")cancel();},[disabled]);
 function finish(){
  const c=capture.current;if(!c||phaseRef.current!=="recording")return;
  // Detach microphone and close context immediately. Encoded bytes remain only
  // in memory until the user explicitly transcribes or discards.
  try{clip.current=encodeCanonicalPcm(c.samples!.subarray(0,c.count),c.context.sampleRate);release(c);setState("ready");}
  catch{release(c);setState("idle");setConsent(false);setError("Recording was too short or unsupported. Try again, or type.");}
 }
 async function start(){
  if(disabled||!supported||!status?.available||(!consent&&!standing)||phaseRef.current!=="idle"||document.hidden)return;
  const id=++epoch.current;recordStanding.current=standing;setError("");setState("starting");
  let context:AudioContext;
  try{context=new AudioContext();void context.resume().catch(()=>{});}catch{setState("idle");setError("Microphone capture is unavailable. Type instead.");return;}
  const c:Capture={context,count:0};capture.current=c;
  // Invoke browser permission from user gesture. If it resolves after cancel,
  // stop the returned stream without recording anything.
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
   if(!mounted.current||id!==epoch.current||document.hidden){stream.getTracks().forEach(t=>t.stop());return;}
   c.stream=stream;
   if(context.sampleRate<8000||context.sampleRate>96000||!context.audioWorklet)throw Error();
   await context.audioWorklet.addModule("/assistant-pcm-v1.js");
   if(!mounted.current||id!==epoch.current||document.hidden)return;
   const maxSamples=Math.floor(context.sampleRate*SPEECH_SECONDS);c.samples=new Float32Array(maxSamples);
   c.source=context.createMediaStreamSource(stream);c.node=new AudioWorkletNode(context,"sewsiness-pcm-capture",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],processorOptions:{maxSamples}});
   c.silence=context.createGain();c.silence.gain.value=0;
   c.node.port.onmessage=e=>{
    if(id!==epoch.current||capture.current!==c||phaseRef.current!=="recording")return;
    if(e.data==="done"){finish();return;}
    if(e.data instanceof Float32Array){const length=Math.min(e.data.length,maxSamples-c.count);c.samples!.set(e.data.subarray(0,length),c.count);c.count+=length;e.data.fill(0);if(c.count>=maxSamples)finish();}
   };
   await context.resume();
   if(!mounted.current||id!==epoch.current||document.hidden)return;
   setState("recording");c.source.connect(c.node);c.node.connect(c.silence);c.silence.connect(context.destination);
   c.timer=setTimeout(finish,SPEECH_SECONDS*1000);
   for(const track of stream.getTracks())track.addEventListener("ended",()=>{if(capture.current===c){cancel();if(mounted.current)setError("Microphone stopped. Type or record again.");}},{once:true});
  }catch{if(capture.current===c)release(c);if(mounted.current&&epoch.current===id){setState("idle");setConsent(false);setError("Could not access or capture this microphone. Check permission or type instead.");}}
 }
 async function transcribe(){
  if(disabled||(!consent&&!recordStanding.current)||phaseRef.current!=="ready"||!clip.current||document.hidden)return;
  const id=epoch.current,bytes=clip.current,savedRevision=recordStanding.current;clip.current=null;
  const ctrl=new AbortController();request.current=ctrl;setState("transcribing");setError("");
  const timeout=setTimeout(()=>ctrl.abort(),35_000);
  try{
   if(savedRevision?!await confirmStandingConsent(privacy.current,savedRevision,["cloudAudio"],ctrl.signal):!(await privacy.current(ctrl.signal))?.adultEligible){setError("Your saved voice privacy choice changed. Review it before recording again.");return;}
   if(id!==epoch.current||!mounted.current||ctrl.signal.aborted)return;
   const r=await fetch(endpoint,{method:"POST",body:new Blob([new Uint8Array(bytes)],{type:"audio/wav"}),headers:{"Content-Type":"audio/wav","X-Sewsiness-Audio-Consent":"yes",...(savedRevision?{"X-Sewsiness-Standing-Revision":savedRevision}:{})},cache:"no-store",signal:ctrl.signal});
   const data=await r.json();if(id!==epoch.current||!mounted.current||document.hidden)return;
   if(!r.ok||typeof data.text!=="string"||!data.text.trim()){
     if(r.status===429){
       const recent=data.error==="Your studio has a recent voice request. Wait a moment or type instead.";
       setError(recent?"A recent voice request is still cooling down. Wait and try manually, or type.":"Today's shared free voice capacity is used. Type instead.");
       if(!recent)setStatus(s=>s?{...s,available:false}:s);
     }else setError("Voice transcription could not complete. Type or try again manually. The attempt may count.");
     return;
   }
   callbacks.current.onText(data.text.slice(0,400)); // draft only; never send implicitly
  }catch{if(mounted.current&&id===epoch.current)setError("Voice request could not complete. No automatic retry was made. Type instead.");}
  finally{clearTimeout(timeout);bytes.fill(0);if(request.current===ctrl)request.current=null;if(mounted.current&&id===epoch.current){recordStanding.current=null;setConsent(false);setState("idle");}}
 }
 if(!status?.enabled)return null;
 const button="inline-flex items-center justify-center gap-2 rounded-xl border border-[#800020]/25 min-h-11 px-3 font-semibold text-[#800020] disabled:opacity-40";
 return <section aria-label="Optional cloud microphone" className="rounded-xl border border-[#800020]/20 bg-white p-3 space-y-3">
  <p className="font-semibold text-[#800020]">Cloud microphone · free allowance</p>
  {!supported?<p>Microphone capture is not supported here. Type instead.</p>:!status.available&&phase==="idle"?<p>Today's free voice capacity is unavailable. Type instead; try again tomorrow.</p>:<>
   <p>Record up to {SPEECH_SECONDS} seconds. If you choose Transcribe, your audio goes to Cloudflare. Sewsiness does not store it. Speak only your own non-private request; never say names, contact details, measurements, payment details or other confidential information.</p>
   {(standing||phase!=="idle"&&recordStanding.current)?<p>Your saved privacy choice allows Cloudflare transcription. Record and transcribe only when ready.</p>:<label className="flex gap-2 items-start"><input type="checkbox" className="size-5 shrink-0 accent-[#800020]" checked={consent} disabled={disabled} onChange={e=>{if(!e.target.checked)cancel();else setConsent(true);}}/>I consent to send this short non-private recording to Cloudflare for transcription.</label>}
   <div className="flex flex-wrap gap-2">
    {phase==="idle"&&<button type="button" className={button} disabled={(!consent&&!standing)||disabled} onClick={()=>void start()}><Mic size={17}/>Record voice</button>}
    {phase==="recording"&&<button type="button" className={button} onClick={finish}><Square size={17}/>Stop recording</button>}
    {phase==="ready"&&<button type="button" className="inline-flex items-center gap-2 min-h-11 rounded-xl bg-[#800020] px-3 font-semibold text-white disabled:opacity-40" disabled={(!consent&&!recordStanding.current)||disabled} onClick={()=>void transcribe()}><CloudUpload size={17}/>Transcribe clip</button>}
    {phase!=="idle"&&<button type="button" className={button} onClick={cancel}><Trash2 size={17}/>{phase==="transcribing"?"Cancel transcription":"Discard recording"}</button>}
   </div>
   {phase!=="idle"&&<p role="status">{phase==="starting"?"Opening microphone…":phase==="recording"?"Recording locally (up to 12 seconds)":phase==="ready"?"Microphone off. Audio has not been sent.": "Transcribing via Cloudflare…"}</p>}
   <p className="text-xs text-stone-600">Review and edit the transcript before sending your message. Voice attempts use a separate limited free allowance shared with Style Assist.</p>
  </>}
  {error&&<p role="alert" className="text-red-700">{error}</p>}
 </section>;
}
