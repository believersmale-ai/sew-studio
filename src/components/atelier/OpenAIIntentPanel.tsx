"use client";
import {useEffect,useRef,useState} from "react";
import {Sparkles} from "lucide-react";
import {intentOptions,validateGenericIntentText} from "@/lib/openai-intent-policy";
const endpoint="/api/studio-assistant/openai-intent";
export function OpenAIIntentPanel({text,disabled,onBusy,onUse}:{text:string;disabled:boolean;onBusy:(busy:boolean)=>void;onUse:(command:string)=>void}){
 const [availability,setAvailability]=useState<{enabled:boolean;available:boolean}|null>(null),[expanded,setExpanded]=useState(false),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[proposal,setProposal]=useState<string|null>(null),[error,setError]=useState("");
 const alive=useRef(false),request=useRef<AbortController|null>(null),epoch=useRef(0),callbacks=useRef({onBusy,onUse});callbacks.current={onBusy,onUse};
 const cancel=()=>{epoch.current++;request.current?.abort();request.current=null;if(alive.current){setConsent(false);setBusy(false);setProposal(null);setError("");callbacks.current.onBusy(false);}};
 useEffect(()=>{
  alive.current=true;const ctrl=new AbortController();
  void fetch(endpoint,{cache:"no-store",signal:ctrl.signal}).then(r=>r.ok?r.json():null).then(d=>{if(alive.current&&!ctrl.signal.aborted&&d?.enabled===true)setAvailability({enabled:true,available:d.available===true});}).catch(()=>{});
  const hide=()=>{if(document.hidden)cancel();};
  document.addEventListener("visibilitychange",hide);window.addEventListener("pagehide",cancel);
  return()=>{ctrl.abort();alive.current=false;cancel();callbacks.current.onBusy(false);document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",cancel);};
 },[]);
 useEffect(()=>{cancel();},[text]);
 useEffect(()=>{if(disabled&&request.current)cancel();},[disabled]);
 async function interpret(){
  const generic=validateGenericIntentText(text);if(!generic||!availability?.available||!consent||disabled||request.current||document.hidden)return;
  const ctrl=new AbortController();request.current=ctrl;const current=epoch.current;
  setBusy(true);callbacks.current.onBusy(true);setConsent(false);setProposal(null);setError("");
  const timeout=setTimeout(()=>ctrl.abort(),20_000);
  try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:generic,consent:true}),cache:"no-store",signal:ctrl.signal});const d=await r.json();
   if(!alive.current||current!==epoch.current||ctrl.signal.aborted||document.hidden)return;
   if(!r.ok){setError(r.status===429?"The paid pilot's capacity or cooldown is unavailable. Use the local assistant or try later.":"OpenAI could not interpret this request. No automatic retry; use the local assistant.");return;}
   if(d.intent==="clarify"){setError("OpenAI could not identify a supported studio request. Use the local assistant.");return;}
   if(typeof d.intent!=="string"||!Object.hasOwn(intentOptions,d.intent))throw Error();
   setProposal(d.intent);
  }catch{if(alive.current&&current===epoch.current&&!ctrl.signal.aborted)setError("OpenAI interpretation could not complete. Use the local assistant.");}
  finally{clearTimeout(timeout);if(request.current===ctrl){request.current=null;if(alive.current){setBusy(false);callbacks.current.onBusy(false);}}}
 }
 if(!availability?.enabled)return null;
 const generic=validateGenericIntentText(text);
 return <section aria-label="Optional OpenAI interpretation" className="rounded-xl border border-[#800020]/20 bg-white p-3 space-y-2">
  <button type="button" className="flex min-h-11 items-center gap-2 text-[#800020] font-semibold w-full text-left" aria-expanded={expanded} onClick={()=>{if(expanded)cancel();setExpanded(!expanded);}}><Sparkles size={18}/>OpenAI interpretation <span className="text-xs font-normal ml-auto">{expanded?"Close":"Optional"}</span></button>
  {expanded&&<>{!availability.available?<p>The approved optional pilot allowance is not available. Local assistant remains available.</p>:<>
   <p>Use OpenAI to interpret a generic studio command, not run it. This is a separate paid pilot. Only the approved command words below go to OpenAI; studio facts stay here.</p>
   <p className="text-xs text-stone-600">Remove all names, contact details, measurements, financial figures and identifiers. Unknown words and numbers are blocked. Use the normal Send button for local help.</p>
   {generic?<p className="rounded-lg bg-[#fcf8f8] p-2 break-words" aria-label="Generic command for OpenAI">{generic}</p>:<p role="status">Enter a short generic studio command without names, numbers or unsupported words.</p>}
   <label className="flex items-start gap-2"><input type="checkbox" className="size-5 shrink-0 accent-[#800020]" checked={consent} disabled={!generic||disabled||busy} onChange={e=>setConsent(e.target.checked)}/>I consent to send only this generic command to OpenAI for interpretation.</label>
   <div className="flex gap-2 flex-wrap"><button type="button" className="min-h-11 rounded-xl border border-[#800020]/30 px-3 text-[#800020] font-semibold disabled:opacity-40" disabled={!generic||!consent||disabled||busy} onClick={()=>void interpret()}>{busy?"Interpreting…":"Interpret with OpenAI"}</button>{busy&&<button type="button" className="min-h-11 rounded-xl border px-3" onClick={cancel}>Cancel interpretation</button>}</div>
   {proposal&&<div className="rounded-xl bg-[#f8f0f1] p-3 space-y-2"><p><strong>Suggested local request:</strong> {intentOptions[proposal].label}</p><p>{intentOptions[proposal].command}</p><p className="text-xs">Nothing has been opened or executed.</p><button type="button" className="min-h-11 rounded-xl bg-[#800020] px-3 text-white font-semibold" disabled={disabled||busy} onClick={()=>{const command=intentOptions[proposal].command;cancel();callbacks.current.onUse(command);}}>Use this request</button></div>}
   {error&&<p role="alert" className="text-red-700">{error}</p>}
  </>}</>}
 </section>;
}
