"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {BadgeCheck,ClipboardCheck,ShieldCheck,UserRoundCheck,ChevronDown} from "lucide-react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {useAuth} from "@/stores/auth";
type State={required:boolean,revision:string,latest:null|{id:string,outcome:"passed"|"rework",inspector:string,at:string,current:boolean},certificate:null|{approver:string,at:string,exceptionReason:string|null,valid:boolean},canCertify:boolean,exceptionRequired:boolean};
type Officer={id:string,full_name:string,role:string,grant_id:string|null};
const date=(value:string)=>new Intl.DateTimeFormat("en-GH",{timeZone:"Africa/Accra",dateStyle:"medium",timeStyle:"short"}).format(new Date(value));

export function QualityCertification({orderId}:{orderId:string}){
 const qc=useQueryClient(),owner=useAuth(s=>s.user?.role==="madam"),key=["quality-certification",orderId];
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<State>(`/api/orders/${orderId}/quality-certification`)});
 const [reason,setReason]=useState(""),[confirm,setConfirm]=useState(false),[requestId,setRequestId]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[showOfficers,setShowOfficers]=useState(false);
 const d=q.data;
 const status=d?.certificate?.valid?"Certified":d?.latest?.outcome==="rework"?"Rework required":d?.latest?.current?"Awaiting certification":"Inspection required";
 const tone=d?.certificate?.valid?"border-[#C6DFD1] bg-[#F1FAF5] text-[#24613D]":d?.latest?.outcome==="rework"?"border-[#F2CFD3] bg-[#FFF4F4] text-[#991A30]":"border-[#E9DAB5] bg-[#FFFAEC] text-[#825B15]";
 async function certify(){
  if(!d?.latest||!confirm||busy||!d.canCertify)return;setBusy(true);setMessage("");const id=requestId||crypto.randomUUID();setRequestId(id);
  try{await apiPost(`/api/orders/${orderId}/quality-certification`,{requestId:id,inspectionId:d.latest.id,revision:d.revision,confirm:true,exceptionReason:reason.trim()});setConfirm(false);setReason("");setRequestId("");setMessage("Certification recorded. Move the order separately.");await qc.invalidateQueries({queryKey:key});}
  catch(e){setMessage(apiErrorMessage(e,"Unable to certify. Refresh and review."));await qc.invalidateQueries({queryKey:key});}
  finally{setBusy(false);}
 }
 return <section aria-labelledby="quality-cert-title" className="mb-4 rounded-xl border border-[#E8DDE0] bg-white p-3 sm:p-4">
  <div className="flex items-center justify-between gap-2">
   <div className="flex min-w-0 items-center gap-2"><ClipboardCheck className="size-5 shrink-0 text-[#800020]" aria-hidden="true"/><h3 id="quality-cert-title" className="text-base font-semibold text-[#35121D]">Quality certification</h3></div>
   {d&&<span className="shrink-0 text-xs font-medium text-[#725A61]">{d.required?"Required":"Legacy order"}</span>}
  </div>
  {q.isLoading?<p role="status" className="mt-3 text-sm text-stone-600">Checking certification…</p>:q.isError?<p role="alert" className="mt-3 text-sm text-rose-700">Certification unavailable. <button type="button" className="min-h-11 underline" onClick={()=>void q.refetch()}>Retry</button></p>:d&&<>
   <div className={`mt-3 flex items-center gap-2 rounded-lg border p-3 text-sm font-semibold ${tone}`}><BadgeCheck className="size-5 shrink-0" aria-hidden="true"/>{status}</div>
   <div className="mt-3 grid gap-2 sm:grid-cols-2">
    <div className="rounded-lg border border-[#E8DDE0] p-3"><div className="flex items-center gap-1.5 text-xs font-medium text-[#725A61]"><UserRoundCheck className="size-4 text-[#800020]" aria-hidden="true"/>Inspector</div><p className="mt-1 break-words text-sm font-semibold text-[#35121D]">{d.latest?.inspector||"Not inspected"}</p>{d.latest&&<p className="mt-1 text-xs text-[#725A61]">{date(d.latest.at)} · {d.latest.outcome==="passed"?"Passed":"Rework"}</p>}</div>
    <div className="rounded-lg border border-[#E8DDE0] p-3"><div className="flex items-center gap-1.5 text-xs font-medium text-[#725A61]"><ShieldCheck className="size-4 text-[#800020]" aria-hidden="true"/>Final certifier</div><p className="mt-1 break-words text-sm font-semibold text-[#35121D]">{d.certificate?.approver||"Not certified"}</p>{d.certificate&&<p className="mt-1 text-xs text-[#725A61]">{date(d.certificate.at)} · {d.certificate.valid?"Current":"Stale / invalid"}</p>}</div>
   </div>
   {d.certificate?.exceptionReason&&<p className="mt-2 rounded-lg bg-[#FFFAEC] p-2 text-xs text-[#825B15]">Sole-owner accountable exception: {d.certificate.exceptionReason}</p>}
   {d.required&&!d.certificate?.valid&&<p className="mt-3 text-xs font-medium text-[#725A61]">Final approval and release remain blocked until the current inspection is certified.</p>}
   {d.canCertify&&<form className="mt-3 space-y-2 border-t border-[#E8DDE0] pt-3" onSubmit={e=>{e.preventDefault();void certify()}}>
    {d.exceptionRequired&&<label className="block text-sm font-medium text-[#825B15]">Sole-owner exception reason<textarea required minLength={12} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} className="mt-1 min-h-20 w-full rounded-lg border border-[#E9DAB5] p-2 text-sm" placeholder="Why independent approval is unavailable"/></label>}
    <label className="flex min-h-11 items-center gap-2 text-sm text-[#51343C]"><input type="checkbox" className="size-5 accent-[#800020]" checked={confirm} onChange={e=>setConfirm(e.target.checked)} required/>I reviewed this inspection and certify the garment.</label>
    <button type="submit" disabled={busy||!confirm||(d.exceptionRequired&&reason.trim().length<12)} className="min-h-11 w-full rounded-lg bg-[#800020] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">{busy?"Saving…":"Certify quality"}</button>
   </form>}
   {message&&<p role="status" className="mt-2 text-sm text-[#725A61]">{message}</p>}
  </>}
  {owner&&<div className="mt-3 border-t border-[#E8DDE0] pt-2"><button type="button" aria-expanded={showOfficers} onClick={()=>setShowOfficers(!showOfficers)} className="flex min-h-11 w-full items-center justify-between text-left text-sm font-semibold text-[#800020]">Quality officers<ChevronDown className={`size-4 transition-transform ${showOfficers?"rotate-180":""}`} aria-hidden="true"/></button>{showOfficers&&<QualityOfficers onChanged={()=>qc.invalidateQueries({queryKey:key})}/>}</div>}
 </section>;
}
function QualityOfficers({onChanged}:{onChanged:()=>void}){
 const qc=useQueryClient(),key=["quality-officers"],q=useQuery({queryKey:key,queryFn:()=>apiGet<{officers:Officer[]}>("/api/quality-officers")});
 const [pending,setPending]=useState<Officer|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function change(){if(!pending||busy)return;setBusy(true);setMessage("");try{await apiPost("/api/quality-officers",{officerId:pending.id,action:pending.grant_id?"revoke":"grant",confirm:true});setPending(null);await qc.invalidateQueries({queryKey:key});onChanged();}catch(e){setMessage(apiErrorMessage(e,"Unable to change officer access."));}finally{setBusy(false);}}
 return <div className="space-y-2">
  <p className="text-xs text-[#725A61]">Grant certification authority to a qualified staff member or trainer. This does not grant other access.</p>
  {q.isLoading?<p role="status" className="text-xs">Loading staff…</p>:q.isError?<p role="alert" className="text-xs text-rose-700">Officer list unavailable.</p>:q.data?.officers.length===0?<p className="text-xs">No eligible staff or trainer.</p>:q.data?.officers.map(o=><div key={o.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E8DDE0] px-2.5 py-2"><div className="min-w-0"><p className="break-words text-sm font-semibold text-[#35121D]">{o.full_name}</p><span className="text-xs capitalize text-[#725A61]">{o.role} · {o.grant_id?"Authorized":"Not authorized"}</span></div><button type="button" onClick={()=>setPending(o)} className="min-h-11 rounded-md border px-3 text-xs font-semibold text-[#800020]">{o.grant_id?"Revoke":"Authorize"}</button></div>)}
  {pending&&<div className="rounded-lg bg-[#F8EDEF] p-3"><p className="text-sm">{pending.grant_id?"Revoke":"Authorize"} quality certification for {pending.full_name}?</p><div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={()=>void change()} className="min-h-11 rounded-md bg-[#800020] px-3 text-sm font-semibold text-white">Confirm</button><button type="button" disabled={busy} onClick={()=>setPending(null)} className="min-h-11 rounded-md border bg-white px-3 text-sm">Cancel</button></div></div>}
  {message&&<p role="alert" className="text-xs text-rose-700">{message}</p>}
 </div>;
}
