"use client";
import {useId,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {api,apiErrorMessage} from "@/lib/api";
import {useAuth} from "@/stores/auth";
import {currentConsent,validateAccountConsentState,type AccountConsentState as State} from "@/lib/account-consent-policy";
import {AccountConsentChoices,consentSubmission,type ConsentDraft} from "@/components/atelier/AccountConsentChoices";
function ChoiceEditor({state,userId,shopId,role,onChange}:{state:State;userId:string;shopId:string;role:string;onChange:(value?:State)=>void}){
 const effective=currentConsent(state.record,role);
 const [draft,setDraft]=useState<ConsentDraft>({required:effective.policiesCurrent,adultConfirmed:effective.adultEligible,choices:effective.choices});
 const [working,setWorking]=useState(false),[error,setError]=useState(""),[withdraw,setWithdraw]=useState(false),[stale,setStale]=useState(false);
 const isCurrent=()=>{const user=useAuth.getState().user;return user?.id===userId&&user.shopId===shopId&&user.role===role;};
 async function submit(method:"PUT"|"DELETE"){
  if(working||stale||!isCurrent()||method==="PUT"&&!draft.required||method==="DELETE"&&(!withdraw||!state.record))return;
  setWorking(true);setError("");
  try{
   const body=method==="PUT"?{scope:state.scope,expectedRevision:state.record?.revision??null,consent:consentSubmission(draft)}:{scope:state.scope,expectedRevision:state.record!.revision};
   const raw=await api<unknown>("/api/auth/account-consent",{method,body:JSON.stringify(body)});
   const next=await validateAccountConsentState(raw,userId,shopId,role);if(isCurrent())onChange(next);
  }catch(e){if(isCurrent()){setError(apiErrorMessage(e,"Could not confirm your choices. Reload to review before trying again."));setStale(true);}}
  finally{if(isCurrent())setWorking(false);}
 }
 return <div className="space-y-3">
  <p className="text-xs text-stone-600">These choices belong to you in this studio only. {state.record?`Last recorded: ${new Date(state.record.recordedAt).toLocaleDateString("en-GH")}.`:"No personal consent receipt is on file."} {!effective.aiCurrent&&" AI permission is currently off until you review the current version."}</p>
  <p className="rounded-lg bg-[#FBF7ED] p-2 text-xs text-[#6B5028]">Your saved choices tell Sewsiness what permission you give. Until each AI feature supports these current choices, it may still ask for a separate confirmation. Browser microphone access, customer permissions and action confirmations are always separate.</p>
  <fieldset disabled={working||stale}><AccountConsentChoices draft={draft} onChange={setDraft} eligible={state.eligibleRole}/></fieldset>
  <button type="button" disabled={working||stale||!draft.required} className="min-h-11 rounded-lg bg-[#800020] px-3 py-2 text-sm font-semibold text-white disabled:opacity-40" onClick={()=>void submit("PUT")}>Save privacy choices</button>
  {state.record&&<div className="space-y-2 rounded-lg border p-3"><p className="text-sm font-semibold">Withdraw all optional AI permissions</p><p className="text-xs text-stone-600">This does not require accepting a new policy and does not affect your studio records. A feature may finish a request already sent. To delete saved preferences themselves, use Personalize your assistant.</p><label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-5 accent-[#800020]" checked={withdraw} disabled={working||stale} onChange={e=>setWithdraw(e.target.checked)}/>I want to withdraw all optional AI permissions.</label><button type="button" disabled={!withdraw||working||stale} onClick={()=>void submit("DELETE")} className="min-h-11 rounded-lg border border-[#800020] px-3 text-sm font-semibold text-[#800020] disabled:opacity-40">Withdraw AI permissions</button></div>}
  {error&&<p className="text-sm text-red-700" role="alert">{error}</p>}{stale&&<button type="button" className="min-h-11 rounded-lg border px-3 text-sm" onClick={()=>onChange()}>Reload privacy choices</button>}
 </div>;
}
export function AccountPrivacySettings({initialOpen=false,onSaved}:{initialOpen?:boolean;onSaved?:()=>void}={}){
 const user=useAuth(s=>s.user),qc=useQueryClient(),[open,setOpen]=useState(initialOpen),[reloadVersion,setReloadVersion]=useState(0);
 const panelId=useId();
 const key=["account-consent",user?.id??"none",user?.shopId??"none",user?.role??"none"];
 const q=useQuery<State>({queryKey:key,queryFn:async()=>validateAccountConsentState(await api<unknown>("/api/auth/account-consent",{cache:"no-store"}),user!.id,user!.shopId,user!.role),enabled:!!user&&open,staleTime:0,gcTime:0,retry:false,refetchOnWindowFocus:true});
 if(!user)return null;
 return <section className="rounded-2xl border border-[#E8DADE] bg-white p-3" aria-label="Privacy and AI permissions"><button type="button" data-studio-disclosure-trigger aria-controls={panelId} aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-semibold text-[#800020]">Privacy and AI permissions <span className="text-xs font-normal">{open?"Close":"Manage"}</span></button>
  <div id={panelId} data-studio-disclosure-content hidden={!open}>{open&&(q.isPending?<p role="status" className="text-sm">Loading your privacy choices…</p>:q.isError||!q.data?<div className="space-y-2"><p role="alert" className="text-sm text-red-700">Privacy choices could not be verified.</p><button type="button" onClick={()=>void q.refetch()} className="min-h-11 rounded-lg border px-3 text-sm">Retry</button></div>:<ChoiceEditor key={q.data.scope+":"+(q.data.record?.revision??"initial")+":"+reloadVersion} state={q.data} userId={user.id} shopId={user.shopId} role={user.role} onChange={next=>{if(next){qc.setQueryData(key,next);onSaved?.();}else void q.refetch().then(result=>{if(result.isSuccess)setReloadVersion(v=>v+1);});}}/>)}</div>
 </section>;
}
