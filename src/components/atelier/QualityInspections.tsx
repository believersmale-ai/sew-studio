"use client";
import {useState} from "react";
import {ChevronDown} from "lucide-react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {QUALITY_CHECKS,type QualityResult} from "@/lib/quality-checks";
import {QualityCertification} from "@/components/atelier/QualityCertification";
import {SectionCard} from "@/components/atelier/SectionCard";
type Inspection={id:string;inspector_name:string;checks:{label:string;result:QualityResult}[];outcome:"passed"|"rework";notes:string;created_at:string};
export function QualityInspections({orderId,canInspect}:{orderId:string;canInspect:boolean}){
 const qc=useQueryClient(),key=["quality-inspections",orderId];
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<Inspection[]>(`/api/orders/${orderId}/quality`)});
 const [checks,setChecks]=useState<string[]>(QUALITY_CHECKS.map(()=>"")),[notes,setNotes]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[id,setId]=useState("");
 const latest=q.data?.[0];
 return <><QualityCertification orderId={orderId}/><SectionCard title="Garment quality inspections" className="mb-6">
 {q.isLoading?<p>Loading inspections…</p>:q.isError?<p role="alert">Unable to load inspections. <button className="underline" onClick={()=>void q.refetch()}>Retry</button></p>:<p className="mb-4 rounded-lg border p-3 text-sm font-semibold">{latest?(latest.outcome==="passed"?"Latest inspection: Passed":"Latest inspection: Rework required"):"Not yet inspected"}</p>}
 {canInspect&&<details className="group rounded-lg border p-3" open={!latest}><summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-semibold text-[#800020]">Record new inspection<ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true"/></summary><form className="mt-2 space-y-3" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage("");const requestId=id||crypto.randomUUID();setId(requestId);try{await apiPost(`/api/orders/${orderId}/quality`,{id:requestId,checks,notes});setChecks(QUALITY_CHECKS.map(()=>""));setNotes("");setId("");setMessage("Inspection recorded.");await qc.invalidateQueries({queryKey:key});await qc.invalidateQueries({queryKey:["quality-certification",orderId]});}catch(err){setMessage(apiErrorMessage(err,"Could not confirm saving. Refresh before retrying."));}finally{setBusy(false);}}}>
 {QUALITY_CHECKS.map((label,i)=><label key={label} className="grid gap-1 text-sm sm:grid-cols-2 sm:items-center">{label}<select aria-label={label} required className="min-h-11 rounded-lg border bg-white px-3" value={checks[i]} onChange={e=>setChecks(old=>old.map((v,j)=>j===i?e.target.value:v))}><option value="">Select result</option><option value="pass">Pass</option><option value="fail">Fail — rework</option><option value="not_applicable">Not applicable</option></select></label>)}
 <label className="block text-sm">Defects, corrections or inspection notes<textarea maxLength={2000} required={checks.includes("fail")||checks.includes("not_applicable")} className="mt-1 w-full rounded-lg border p-3" value={notes} onChange={e=>setNotes(e.target.value)}/></label>
 <button disabled={busy||q.isError||q.isLoading} className="rounded-lg bg-[#800020] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Record inspection"}</button><p role="status" className="text-sm">{message}</p></form></details>}
 <div className="mt-4 space-y-2">{q.data?.map(v=><details key={v.id} className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-medium">{v.outcome==="passed"?"Passed":"Rework required"} · {new Date(v.created_at).toLocaleString()} · {v.inspector_name}</summary><ul className="mt-2 space-y-1">{v.checks.map(c=><li key={c.label}>{c.label}: {c.result.replace("_"," ")}</li>)}</ul><p className="mt-2 whitespace-pre-wrap break-words">{v.notes}</p></details>)}</div>
 <p className="mt-3 text-xs text-stone-500">Inspection results do not automatically move or release orders. Reinspect after corrections.</p>
 </SectionCard></>
}
