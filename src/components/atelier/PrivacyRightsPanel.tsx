"use client";
import {useId,useState,useRef} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {api,apiErrorMessage} from "@/lib/api";
import {useAuth} from "@/stores/auth";
import {categoryLabel,typeLabel,statusLabel,requestTypes,requestCategories,isOpenPrivacyRequest,validatePrivacyUserState,type RequestSubject,type RequestType,type RequestCategory,type PrivacyCase} from "@/lib/privacy-rights-policy";
const selectClass="min-h-11 w-full rounded-lg border border-[#E8DADE] bg-white px-3 text-sm";
export function PrivacyRightsPanel(){
 const panelId=useId();
 const user=useAuth(s=>s.user),qc=useQueryClient(),[open,setOpen]=useState(false),[subject,setSubject]=useState<RequestSubject>("self"),[type,setType]=useState<RequestType>("access"),[category,setCategory]=useState<RequestCategory>("account_profile"),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState(""),[withdraw,setWithdraw]=useState<PrivacyCase|null>(null),[withdrawConfirmed,setWithdrawConfirmed]=useState(false);
 const pending=useRef(false),key=["privacy-rights",user?.id??"",user?.shopId??"",user?.role??""];
 const q=useQuery({queryKey:key,queryFn:async()=>validatePrivacyUserState(await api<unknown>("/api/auth/privacy-rights",{cache:"no-store"}),user!.id,user!.shopId),enabled:!!user&&open,staleTime:0,gcTime:0,retry:false,refetchOnWindowFocus:true});
 if(!user)return null;
 const same=()=>{const u=useAuth.getState().user;return u?.id===user.id&&u.shopId===user.shopId&&u.role===user.role;};
 async function submit(kind:"new"|"withdraw"){
  if(pending.current||!q.data||!same()||(kind==="new"&&!confirmed)||(kind==="withdraw"&&(!withdraw||!withdrawConfirmed)))return;
  pending.current=true;setBusy(true);setError("");setSuccess("");
  try{
   const body=kind==="new"?{scope:q.data.scope,subject,type,category,confirm:true}:{scope:q.data.scope,id:withdraw!.id,revision:withdraw!.revision,confirm:true};
   const result=await api<{created?:boolean}>("/api/auth/privacy-rights",{method:kind==="new"?"POST":"PATCH",body:JSON.stringify(body)});
   if(!same())return;setConfirmed(false);setWithdraw(null);setWithdrawConfirmed(false);
   setSuccess(kind==="withdraw"?"Request withdrawn. This does not change your AI permission settings.":result.created===false?"You already have an open matching request.":"Request recorded for separate identity and privacy review.");await qc.invalidateQueries({queryKey:key});
  }catch(e){if(same()){setError(apiErrorMessage(e,"Could not complete this request."));setConfirmed(false);setWithdrawConfirmed(false);void q.refetch();}}
  finally{pending.current=false;if(same())setBusy(false);}
 }
 return <section className="rounded-2xl border border-[#E8DADE] bg-white p-3" aria-label="Privacy rights requests">
  <button type="button" data-studio-disclosure-trigger aria-controls={panelId} aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-semibold text-[#800020]">Privacy rights requests <span className="text-xs font-normal">{open?"Close":"Manage"}</span></button>
  <div id={panelId} data-studio-disclosure-content hidden={!open}>{open&&<div className="space-y-3 text-sm">
   <p className="text-xs leading-relaxed text-stone-600">Request access, correction, a copy, withdrawal or objection to processing, account closure or deletion. Nothing is exported, changed, closed or deleted automatically. Identity and authority must be verified separately. To withdraw AI permission now, use Privacy and AI permissions above.</p>
   <p className="rounded-lg bg-[#FBF7ED] p-2 text-xs text-[#6B5028]">Choose a category only. Do not enter names, IDs, measurements, contact details or documents. Use the existing privacy contact in our <a href="/privacy" target="_blank" rel="noreferrer" className="font-semibold underline">Privacy Policy</a> for a secure identity review or if you cannot sign in.</p>
   {q.isPending?<p role="status">Loading requests…</p>:q.isError||!q.data?<div><p role="alert">Could not verify your privacy requests.</p><button type="button" onClick={()=>void q.refetch()} className="min-h-11 underline">Retry</button></div>:<>
   <fieldset disabled={busy} className="space-y-2 rounded-xl border p-3"><legend className="px-1 font-semibold">New request</legend>
    {q.data.canRequestCustomerGuidance&&<label className="block space-y-1"><span>Who is the request about?</span><select className={selectClass} value={subject} onChange={e=>{const next=e.target.value as RequestSubject;setSubject(next);setType("access");setCategory(next==="self"?"account_profile":"studio_customer_records");setConfirmed(false);}}><option value="self">My own personal information</option><option value="studio_customer_guidance">Customer request guidance (studio owner)</option></select></label>}
    {subject==="studio_customer_guidance"&&<p className="text-xs text-stone-600">This is a request for guidance, not verification or consent on behalf of a customer. Their identity and your authority must be checked outside this form before any disclosure, change or deletion.</p>}
    <label className="block space-y-1"><span>Request type</span><select className={selectClass} value={type} onChange={e=>{setType(e.target.value as RequestType);setConfirmed(false);}}>{requestTypes.filter(t=>subject==="self"||t!=="close_account").map(t=><option key={t} value={t}>{typeLabel[t]}</option>)}</select></label>
    <label className="block space-y-1"><span>Information category</span><select className={selectClass} value={category} onChange={e=>{setCategory(e.target.value as RequestCategory);setConfirmed(false);}}>{requestCategories.filter(c=>subject==="self"?c!=="studio_customer_records":c==="studio_customer_records").map(c=><option key={c} value={c}>{categoryLabel[c]}</option>)}</select></label>
    <label className="flex min-h-11 items-start gap-2"><input className="mt-1 size-5 shrink-0 accent-[#800020]" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I am submitting this review request. It does not authorize automatic disclosure or deletion.</label>
    <button type="button" disabled={busy||!confirmed} onClick={()=>void submit("new")} className="min-h-11 rounded-lg bg-[#800020] px-3 text-white font-semibold disabled:opacity-40">Submit review request</button>
   </fieldset>
   {error&&<p role="alert" className="text-red-700">{error}</p>}{success&&<p role="status" className="text-[#306143]">{success}</p>}
   <h3 className="font-semibold">Your existing requests</h3>
   {!q.data.requests.length&&<p className="text-xs text-stone-600">No privacy rights requests yet.</p>}
   {q.data.requests.map(r=><div key={r.id} className="space-y-1 rounded-lg border p-3"><p className="font-semibold">{typeLabel[r.type]} · {statusLabel[r.status]}</p><p className="text-xs">{categoryLabel[r.category]} · {new Date(r.createdAt).toLocaleDateString("en-GH")}</p><p className="break-all text-xs text-stone-600">Reference: {r.id}</p>
    {isOpenPrivacyRequest(r.status)&&<>{withdraw?.id===r.id?<div className="space-y-2"><label className="flex min-h-11 items-start gap-2"><input type="checkbox" className="mt-1 size-5 accent-[#800020]" checked={withdrawConfirmed} onChange={e=>setWithdrawConfirmed(e.target.checked)}/>Withdraw this request only.</label><button type="button" disabled={busy||!withdrawConfirmed} onClick={()=>void submit("withdraw")} className="min-h-11 rounded-lg border border-[#800020] px-3 font-semibold text-[#800020] disabled:opacity-40">Confirm withdrawal</button> <button type="button" disabled={busy} onClick={()=>setWithdraw(null)} className="min-h-11 px-2 underline">Cancel</button></div>:<button type="button" disabled={busy} onClick={()=>{setWithdraw(r);setWithdrawConfirmed(false);}} className="min-h-11 text-xs font-semibold text-[#800020] underline">Withdraw request</button>}</>}
   </div>)}
   </>}
  </div>}</div>
 </section>;
}
