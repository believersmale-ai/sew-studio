"use client";
import {useEffect,useRef,useState} from "react";
import {api,apiErrorMessage} from "@/lib/api";
import {useQueryClient} from "@tanstack/react-query";
import {memoryKey} from "@/components/atelier/AssistantMemoryPanel";
import {choicesForPreference,preferenceLabels,preferenceSavePayload,validatedPreferenceState,type PreferenceProposal} from "@/lib/studio-preference-learning";

export function StudioPreferenceSuggestion({proposal,userId,shopId,isCurrent,onDone,onCancel,onBusy}:{proposal:PreferenceProposal;userId:string;shopId:string;isCurrent:()=>boolean;onDone:()=>void;onCancel:()=>void;onBusy:(value:boolean)=>void}){
 const [value,setValue]=useState<string>(proposal.change.value),[consent,setConsent]=useState(false),[working,setWorking]=useState(false),[error,setError]=useState(""),[stale,setStale]=useState(false);
 const busy=useRef(false),card=useRef<HTMLElement>(null),qc=useQueryClient();
 useEffect(()=>{card.current?.scrollIntoView({block:"nearest"});},[]);
 async function save(){
   const payload=preferenceSavePayload(proposal,value,consent);
   if(!payload||busy.current||stale||!isCurrent())return;
   // Never refresh/retry a stale proposal automatically: the original
   // revision is the explicit Save's compare-and-swap precondition.
   busy.current=true;setWorking(true);onBusy(true);setError("");
   try{
     const raw=await api<unknown>("/api/auth/assistant-preferences",{method:"PUT",body:JSON.stringify(payload)});
     const saved=await validatedPreferenceState(raw,userId,shopId);
     if(!isCurrent())return;
     if(!saved?.available||!saved.memory)throw Error("Unexpected preference response");
     qc.setQueryData(memoryKey(userId,shopId),saved);void qc.invalidateQueries({queryKey:memoryKey(userId,shopId)});
     onDone();
   }catch(e){
     if(isCurrent()){setError(apiErrorMessage(e,"Could not confirm the save. Check Personalize your assistant before trying again."));setStale(true);setConsent(false);void qc.invalidateQueries({queryKey:memoryKey(userId,shopId)});}
   }finally{busy.current=false;if(isCurrent()){setWorking(false);onBusy(false);}}
 }
 return <section ref={card} aria-label="Review suggested preference" className="space-y-2 rounded-xl border border-[#800020]/20 bg-[#fcf8f8] p-3">
   <p className="font-semibold text-[#800020]">Remember this preference?</p>
   <label className="block space-y-1"><span>{preferenceLabels[proposal.change.field]}</span><select className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-2" value={value} disabled={working||stale} onChange={e=>{setValue(e.target.value);setConsent(false);}}>{choicesForPreference(proposal.change.field).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
   <p className="text-xs text-stone-600">Only this selected preference is added to your private account in this studio. No conversation is saved.</p>
   <label className="flex items-start gap-2"><input type="checkbox" className="size-5 shrink-0 accent-[#800020]" checked={consent} disabled={working||stale} onChange={e=>setConsent(e.target.checked)}/>I choose to remember this preference.</label>
   <div className="flex flex-wrap gap-2"><button type="button" disabled={!consent||working||stale} onClick={()=>void save()} className="min-h-11 rounded-xl bg-[#800020] px-3 font-semibold text-white disabled:opacity-40">Save preference</button><button type="button" disabled={working} onClick={onCancel} className="min-h-11 rounded-xl border bg-white px-3 text-[#800020]">Not now</button></div>
   {error&&<p role="alert" className="text-red-700">{error} Review a fresh suggestion before saving again.</p>}
 </section>;
}
