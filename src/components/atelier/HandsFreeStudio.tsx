"use client";
import {useEffect,useRef,useState} from "react";
import {Mic,PhoneOff} from "lucide-react";
import {useCurrentAIConsent,confirmStandingConsent} from "@/components/atelier/useCurrentAIConsent";
import {encodeCanonicalPcm,SPEECH_SECONDS,SPEECH_STUDIO_LIMIT} from "@/lib/cloud-speech-policy";
const endpoint="/api/studio-assistant/speech";
const maxSession=90_000;
// Conservative monotonic wait from confirmed response, not server request start.
// Server reservation independently enforces the 15-second studio cooldown.
const responseCooldown=15_500;
type Phase="idle"|"opening"|"listening"|"transcribing"|"answering"|"speaking"|"cooldown";
type Capture={context:AudioContext;stream?:MediaStream;node?:AudioWorkletNode;source?:MediaStreamAudioSourceNode;gain?:GainNode;samples?:Float32Array;count:number;voiced:number;quiet:number;timer?:ReturnType<typeof setTimeout>};
export function HandsFreeStudio({disabled,onBusy,onTurn,stopSignal}:{disabled:boolean;onBusy:(value:boolean)=>void;onTurn:(text:string,signal:AbortSignal,professionalOptIn:boolean,professionalRevision:string|null)=>Promise<{reply:string;stop?:boolean;stopMessage?:string}>;stopSignal:boolean}){
 const privacy=useCurrentAIConsent(),audioStanding=privacy.revision("cloudAudio","automaticTurns"),textStanding=privacy.revision("aiText","automaticTurns");
 const sessionAudioRevision=useRef<string|null>(null),sessionTextRevision=useRef<string|null>(null);
 const [allowed,setAllowed]=useState(false),[professionalAvailable,setProfessionalAvailable]=useState(false),[professionalConsent,setProfessionalConsent]=useState(false),[consent,setConsent]=useState(false),[phase,setPhase]=useState<Phase>("idle"),[notice,setNotice]=useState(""),[voice,setVoice]=useState(false),[readyIn,setReadyIn]=useState(0);
 const life=useRef(0),active=useRef(false),mounted=useRef(false),cap=useRef<Capture|null>(null),controller=useRef<AbortController|null>(null),deadline=useRef<ReturnType<typeof setTimeout>|null>(null),turns=useRef(0),utterance=useRef<SpeechSynthesisUtterance|null>(null),speakTimer=useRef<ReturnType<typeof setTimeout>|null>(null),cooldownTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const sessionProfessional=useRef(false);
 const callbacks=useRef({onBusy,onTurn});callbacks.current={onBusy,onTurn};
 function release(c:Capture){clearTimeout(c.timer);if(c.node){c.node.port.onmessage=null;c.node.port.close();c.node.disconnect();}c.source?.disconnect();c.gain?.disconnect();c.stream?.getTracks().forEach(t=>t.stop());c.samples?.fill(0);void c.context.close().catch(()=>{});if(cap.current===c)cap.current=null;}
 function stop(reason=""){life.current++;active.current=false;sessionProfessional.current=false;sessionAudioRevision.current=null;sessionTextRevision.current=null;controller.current?.abort();controller.current=null;if(deadline.current)clearTimeout(deadline.current);deadline.current=null;if(cap.current)release(cap.current);if(speakTimer.current)clearTimeout(speakTimer.current);speakTimer.current=null;if(cooldownTimer.current)clearTimeout(cooldownTimer.current);cooldownTimer.current=null;if(utterance.current){utterance.current.onend=null;utterance.current.onerror=null;utterance.current=null;window.speechSynthesis?.cancel();}if(mounted.current){setConsent(false);setProfessionalConsent(false);setPhase("idle");setReadyIn(0);setNotice(reason);callbacks.current.onBusy(false);}}
 useEffect(()=>{mounted.current=true;const ctrl=new AbortController();void fetch(endpoint,{cache:"no-store",signal:ctrl.signal}).then(r=>r.ok?r.json():null).then(d=>{if(!ctrl.signal.aborted&&d?.enabled&&d?.available&&d?.handsFree===true&&window.isSecureContext&&typeof navigator.mediaDevices?.getUserMedia==="function"&&typeof window.AudioContext==="function"&&typeof window.AudioWorkletNode==="function")setAllowed(true);}).catch(()=>{});
 void fetch("/api/studio-assistant/professional",{cache:"no-store",signal:ctrl.signal}).then(r=>r.ok?r.json():null).then(d=>{if(!ctrl.signal.aborted&&d?.enabled===true&&d?.available===true)setProfessionalAvailable(true);}).catch(()=>{});
 const refresh=()=>setVoice(Boolean(window.speechSynthesis?.getVoices().some(v=>v.localService&&v.lang.toLowerCase().startsWith("en"))));refresh();window.speechSynthesis?.addEventListener("voiceschanged",refresh);
 const hide=()=>{if(document.hidden)stop();},blur=()=>stop();document.addEventListener("visibilitychange",hide);window.addEventListener("blur",blur);window.addEventListener("pagehide",blur);
 return()=>{mounted.current=false;ctrl.abort();stop();callbacks.current.onBusy(false);document.removeEventListener("visibilitychange",hide);window.removeEventListener("blur",blur);window.removeEventListener("pagehide",blur);window.speechSynthesis?.removeEventListener("voiceschanged",refresh);};
 },[]);
 useEffect(()=>{if((disabled||stopSignal)&&active.current)stop();},[disabled,stopSignal]);
 const valid=(id:number)=>mounted.current&&active.current&&life.current===id&&!document.hidden;
 function speak(id:number,text:string,resume:()=>void){
  if(!valid(id))return;
  const voices=window.speechSynthesis?.getVoices()??[],local=voices.find(v=>v.localService&&v.lang.toLowerCase()==="en-gh")??voices.find(v=>v.localService&&v.lang.toLowerCase().startsWith("en"));
  if(!local||!window.SpeechSynthesisUtterance){stop("No on-device reading voice. Read the reply on screen; start again if needed.");return;}
  const u=new SpeechSynthesisUtterance(text);u.voice=local;u.lang=local.lang;utterance.current=u;setPhase("speaking");
  u.onend=()=>{if(!valid(id)||utterance.current!==u)return;utterance.current=null;if(speakTimer.current)clearTimeout(speakTimer.current);speakTimer.current=setTimeout(()=>{speakTimer.current=null;if(valid(id))resume();},400);};
  u.onerror=()=>{if(valid(id))stop("Local voice playback failed. Read the reply on screen.");};
  speakTimer.current=setTimeout(()=>{if(valid(id))stop("Local playback timed out. Read the reply on screen.");},20_000);
  try{window.speechSynthesis.speak(u);}catch{stop("Local voice playback unavailable. Read the reply on screen.");}
 }
 function waitForCooldown(id:number,notBefore:number){
  if(!valid(id))return;
  const remaining=notBefore-performance.now();
  if(remaining<=0){cooldownTimer.current=null;setReadyIn(0);const ctrl=new AbortController();controller.current=ctrl;void (async()=>{const saved=sessionAudioRevision.current,ok=saved?await confirmStandingConsent(privacy.current,saved,["cloudAudio","automaticTurns"],ctrl.signal):!!(await privacy.current(ctrl.signal))?.adultEligible;if(controller.current===ctrl)controller.current=null;if(!valid(id)||ctrl.signal.aborted)return;if(!ok){stop("Your voice privacy choice changed. Microphone remains off.");return;}void listen(id);})();return;}
  setPhase("cooldown");setReadyIn(Math.ceil(remaining/1000));
  cooldownTimer.current=setTimeout(()=>waitForCooldown(id,notBefore),Math.min(remaining,250));
 }
 async function finish(c:Capture,id:number){if(!valid(id)||cap.current!==c)return;
  if(c.voiced<c.context.sampleRate*.25){stop("No speech detected. Nothing was sent.");return;}
  let bytes:Uint8Array;
  try{bytes=encodeCanonicalPcm(c.samples!.subarray(0,c.count),c.context.sampleRate);}catch{stop("Speech was too short. Nothing was sent.");return;}
  release(c);setPhase("transcribing");turns.current++;
  const ctrl=new AbortController();controller.current=ctrl;const timer=setTimeout(()=>ctrl.abort(),35_000);
  try{
   const savedRevision=sessionAudioRevision.current;
   if(savedRevision?!await confirmStandingConsent(privacy.current,savedRevision,["cloudAudio","automaticTurns"],ctrl.signal):!(await privacy.current(ctrl.signal))?.adultEligible){if(valid(id))stop("Your saved voice privacy choice changed. No audio was sent.");return;}
   if(!valid(id)||ctrl.signal.aborted)return;
   const r=await fetch(endpoint,{method:"POST",body:new Blob([new Uint8Array(bytes)],{type:"audio/wav"}),headers:{"Content-Type":"audio/wav","X-Sewsiness-Audio-Consent":"yes","X-Sewsiness-Hands-Free":"yes",...(savedRevision?{"X-Sewsiness-Standing-Revision":savedRevision}:{})},cache:"no-store",signal:ctrl.signal});
   const data=await r.json();if(!valid(id)||ctrl.signal.aborted)return;
   if(!r.ok||typeof data.text!=="string"||!data.text.trim()){stop(r.status===429?"Free voice capacity or cooldown reached. Type instead.":"Voice could not complete. No retry was made; this attempt may count.");return;}
   const notBefore=performance.now()+responseCooldown;
   bytes.fill(0);setPhase("answering");
   const result=await callbacks.current.onTurn(data.text.slice(0,240),ctrl.signal,sessionProfessional.current,sessionTextRevision.current);if(!valid(id)||ctrl.signal.aborted)return;
   const end=result.stop||turns.current>=SPEECH_STUDIO_LIMIT;
   const resume=()=>{if(!valid(id))return;if(end)stop(result.stop?(result.stopMessage??"Review the action on screen. No action was opened."):"Session clip limit reached. Type to continue.");else waitForCooldown(id,notBefore);};
   if(result.reply)speak(id,result.reply,resume);else resume();
  }catch{if(valid(id))stop("Voice request could not complete. No automatic retry was made.");}
  finally{clearTimeout(timer);bytes.fill(0);if(controller.current===ctrl)controller.current=null;if(valid(id)&&ctrl.signal.aborted)stop("Voice request timed out. No automatic retry was made.");}
 }
 async function listen(id:number){if(!valid(id))return;setPhase("opening");let context:AudioContext;
  try{context=new AudioContext();void context.resume().catch(()=>{});}catch{stop("Microphone unavailable. Type instead.");return;}
  const c:Capture={context,count:0,voiced:0,quiet:0};cap.current=c;
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
   if(!valid(id)||cap.current!==c){stream.getTracks().forEach(t=>t.stop());return;}c.stream=stream;
   if(context.sampleRate<8000||context.sampleRate>96000||!context.audioWorklet)throw Error();
   await context.audioWorklet.addModule("/assistant-pcm-v1.js");if(!valid(id)||cap.current!==c)return;
   const maxSamples=Math.floor(context.sampleRate*SPEECH_SECONDS);c.samples=new Float32Array(maxSamples);
   c.source=context.createMediaStreamSource(stream);c.node=new AudioWorkletNode(context,"sewsiness-pcm-capture",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],processorOptions:{maxSamples}});c.gain=context.createGain();c.gain.gain.value=0;
   c.node.port.onmessage=e=>{
    if(!valid(id)||cap.current!==c)return;
    if(e.data==="done"){void finish(c,id);return;}
    if(e.data instanceof Float32Array){const samples=e.data as Float32Array,n=Math.min(samples.length,maxSamples-c.count);let power=0;for(let i=0;i<n;i++)power+=samples[i]*samples[i];c.samples!.set(samples.subarray(0,n),c.count);c.count+=n;
     if(n&&Math.sqrt(power/n)>=.015){c.voiced+=n;c.quiet=0;}else c.quiet+=n;samples.fill(0);
     if(c.count>=maxSamples||(c.voiced>=context.sampleRate*.25&&c.quiet>=context.sampleRate*.8)){void finish(c,id);}
     else if(c.voiced===0&&c.count>=context.sampleRate*5)stop("No speech detected. Nothing was sent.");
    }
   };
   await context.resume();if(!valid(id)||cap.current!==c)return;setPhase("listening");c.source.connect(c.node);c.node.connect(c.gain);c.gain.connect(context.destination);
   c.timer=setTimeout(()=>void finish(c,id),SPEECH_SECONDS*1000);for(const track of stream.getTracks())track.addEventListener("ended",()=>{if(cap.current===c)stop("Microphone stopped. Type instead.");},{once:true});
  }catch{if(valid(id))stop("Could not access the microphone. Check permission or type instead.");}
 }
 const start=()=>{if(!allowed||(!consent&&!audioStanding)||disabled||stopSignal||active.current||document.hidden)return;active.current=true;sessionAudioRevision.current=audioStanding;sessionTextRevision.current=professionalAvailable?textStanding:null;sessionProfessional.current=professionalAvailable&&(professionalConsent||!!sessionTextRevision.current);turns.current=0;setNotice("");callbacks.current.onBusy(true);const id=++life.current;deadline.current=setTimeout(()=>stop("Voice session ended after 90 seconds."),maxSession);void listen(id);};
 if(!allowed)return null;
 const busy=phase!=="idle";
 return <section aria-label="Hands-free studio conversation" className="rounded-xl border border-[#800020]/25 bg-white p-3 space-y-2 text-sm">
  <div className="flex items-center gap-2 text-[#800020] font-semibold"><Mic size={18}/>Hands-free conversation <span className="text-xs text-stone-600">Turn-based preview</span></div>
  {!busy?<><p>Speak, pause, hear a reply. Turn-based, not live streaming. A short cooldown follows each reply.</p><p>90s session · up to 4 shared free clips/day. No names, measurements, contact, payment or confidential details. Audio is not stored by Sewsiness.</p>{audioStanding?<p>Your saved privacy choices allow automatic Cloudflare transcription. The microphone only starts when you choose Start.</p>:<label className="flex items-start gap-2"><input type="checkbox" className="size-5 shrink-0 accent-[#800020]" checked={consent} disabled={disabled||stopSignal} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)setProfessionalConsent(false);}}/>I agree to automatically send short non-private clips to Cloudflare for transcription.</label>}{professionalAvailable&&(textStanding?<p>Your saved privacy choices allow vetted generic professional questions to be sent automatically in this session. Studio facts and saved preferences stay private.</p>:<label className="flex items-start gap-2"><input type="checkbox" className="size-5 shrink-0 accent-[#800020]" checked={professionalConsent} disabled={(!consent&&!audioStanding)||disabled||stopSignal} onChange={e=>setProfessionalConsent(e.target.checked)}/>Also allow approved generic tailoring questions to be sent automatically to Cloudflare AI during this session. Studio facts, saved preferences and identifiers stay private.</label>)}<button type="button" className="min-h-11 rounded-xl bg-[#800020] px-4 text-white disabled:opacity-40" disabled={(!consent&&!audioStanding)||disabled||stopSignal} onClick={start}>Start hands-free</button></>:<><div role="status" className="font-semibold text-[#800020]">{phase==="opening"?"Opening microphone…":phase==="listening"?"Listening… pause when finished":phase==="transcribing"?"Microphone off · transcribing…":phase==="answering"?"Microphone off · checking studio…":phase==="cooldown"?`Microphone off · Ready in ${readyIn} sec`:"Microphone off · reading reply…"}</div><button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#800020] px-4 text-[#800020]" onClick={()=>stop("Hands-free session ended.")}><PhoneOff size={17}/>Stop hands-free</button></>}
  {!voice&&<p className="text-stone-600">No local reading voice is available; answers appear as text and the session stops after a reply.</p>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
