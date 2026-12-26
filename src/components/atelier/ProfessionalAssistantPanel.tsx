"use client";
import {useEffect,useRef,useState} from "react";
import {Sparkles} from "lucide-react";
import {useCurrentAIConsent,confirmStandingConsent} from "@/components/atelier/useCurrentAIConsent";
import {intentOptions,validateProfessionalQuestion} from "@/lib/professional-assistant-policy";
const endpoint="/api/studio-assistant/professional";
export function ProfessionalAssistantPanel({text,disabled,onBusy,onUse,onAnswer}:{text:string;disabled:boolean;onBusy:(busy:boolean)=>void;onUse:(command:string)=>void;onAnswer:(question:string,answer:string)=>void}){
 const privacy=useCurrentAIConsent(),standing=privacy.revision("aiText");
 const [availability,setAvailability]=useState<{enabled:boolean;available:boolean}|null>(null),[expanded,setExpanded]=useState(false),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[proposal,setProposal]=useState<string|null>(null),[error,setError]=useState("");
 const alive=useRef(false),request=useRef<AbortController|null>(null),epoch=useRef(0),callbacks=useRef({onBusy,onUse,onAnswer});callbacks.current={onBusy,onUse,onAnswer};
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
  const generic=validateProfessionalQuestion(text);if(!generic||!availability?.available||(!consent&&!standing)||disabled||request.current||document.hidden)return;
  const ctrl=new AbortController();request.current=ctrl;const current=epoch.current,savedRevision=standing;
  setBusy(true);callbacks.current.onBusy(true);setConsent(false);setProposal(null);setError("");
  const timeout=setTimeout(()=>ctrl.abort(),25_000);
  try{if(savedRevision?!await confirmStandingConsent(privacy.current,savedRevision,["aiText"],ctrl.signal):!(await privacy.current(ctrl.signal))?.adultEligible){if(alive.current&&current===epoch.current)setError("Your saved AI privacy choice changed. Review before sending.");return;}if(!alive.current||current!==epoch.current||ctrl.signal.aborted)return;
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json",...(savedRevision?{"X-Sewsiness-Standing-Revision":savedRevision}:{})},body:JSON.stringify({text:generic,consent:true}),cache:"no-store",signal:ctrl.signal});const d=await r.json();
   if(!alive.current||current!==epoch.current||ctrl.signal.aborted||document.hidden)return;
   if(!r.ok){setError(r.status===429?"The free daily capacity or cooldown is unavailable. Use the local assistant or try later.":"The AI could not answer this request. No automatic retry; use the local assistant.");return;}
   if(typeof d.reply!=="string"||!d.reply.trim()||d.reply.length>900||typeof d.intent!=="string"||(d.intent!=="clarify"&&!Object.hasOwn(intentOptions,d.intent)))throw Error();
   callbacks.current.onAnswer(generic,d.reply);
   if(d.intent!=="clarify")setProposal(d.intent);
  }catch{if(alive.current&&current===epoch.current&&!ctrl.signal.aborted)setError("Professional AI could not complete. Use the local assistant.");}
  finally{clearTimeout(timeout);if(request.current===ctrl){request.current=null;if(alive.current){setBusy(false);callbacks.current.onBusy(false);}}}
 }
 if(!availability?.enabled)return null;
 const generic=validateProfessionalQuestion(text);
 return <section aria-label="Optional Professional AI" className="rounded-xl border border-[#800020]/20 bg-white p-3 space-y-2">
  <button type="button" className="flex min-h-11 items-center gap-2 text-[#800020] font-semibold w-full text-left" aria-expanded={expanded} onClick={()=>{if(expanded)cancel();setExpanded(!expanded);}}><Sparkles size={18}/>Professional AI <span className="text-xs font-normal ml-auto">{expanded?"Close":"Optional"}</span></button>
  {expanded&&<>{!availability.available?<p>The free daily allowance is not available. Local assistant remains available.</p>:<>
   <p>Ask about tailoring, fabrics, garments, pricing principles, production, quality or training. This free adviser uses Cloudflare Gemma. Only the approved generic question below is sent; studio facts and preferences stay here.</p>
   <p className="text-xs text-stone-600">Remove all names, contact details, measurements, financial figures and identifiers. Unknown words and numbers are blocked. Use the normal Send button for private local studio information. Three free questions per studio/day, shared capacity applies; garment concept and sketch credits are unchanged.</p>
   {generic?<p className="rounded-lg bg-[#fcf8f8] p-2 break-words" aria-label="Generic question for Cloudflare">{generic}</p>:<p role="status">Enter a short generic studio question without names, numbers or unsupported words.</p>}
   {standing?<p>Your saved privacy choice allows Cloudflare advice. Review this generic question and choose Ask.</p>:<label className="flex items-start gap-2"><input type="checkbox" className="size-5 shrink-0 accent-[#800020]" checked={consent} disabled={!generic||disabled||busy} onChange={e=>setConsent(e.target.checked)}/>I consent to send only this generic question to Cloudflare for advice.</label>}
   <div className="flex gap-2 flex-wrap"><button type="button" className="min-h-11 rounded-xl border border-[#800020]/30 px-3 text-[#800020] font-semibold disabled:opacity-40" disabled={!generic||(!consent&&!standing)||disabled||busy} onClick={()=>void interpret()}>{busy?"Thinking…":"Ask professional AI"}</button>{busy&&<button type="button" className="min-h-11 rounded-xl border px-3" onClick={cancel}>Cancel AI request</button>}</div>
   {proposal&&<div className="rounded-xl bg-[#f8f0f1] p-3 space-y-2"><p><strong>Suggested local request:</strong> {intentOptions[proposal].label}</p><p>{intentOptions[proposal].command}</p><p className="text-xs">Nothing has been opened or executed.</p><button type="button" className="min-h-11 rounded-xl bg-[#800020] px-3 text-white font-semibold" disabled={disabled||busy} onClick={()=>{const command=intentOptions[proposal].command;cancel();callbacks.current.onUse(command);}}>Use this request</button></div>}
   {error&&<p role="alert" className="text-red-700">{error}</p>}
  </>}</>}
 </section>;
}
