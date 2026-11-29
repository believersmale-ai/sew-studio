"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {DesignReviewLink} from "@/components/atelier/DesignReviewLink";
import {SectionCard} from "@/components/atelier/SectionCard";
type Decision={id:string;design_snapshot:string;decision:string;evidence:string;created_at:string;matches_current:boolean;source:string};
export function DesignDecisions({orderId,design,image}:{orderId:string;design:string;image:string|null}){
 const qc=useQueryClient(),key=["design-decisions",orderId,design,image];
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<Decision[]>("/api/orders/"+orderId+"/design-decisions")});
 const [decision,setDecision]=useState("approved"),[evidence,setEvidence]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[id,setId]=useState("");
 return <SectionCard title="Customer design decisions" className="mb-4" description="Studio-recorded and private-link feedback. Neither independently verifies customer identity.">
 <DesignReviewLink key={orderId} orderId={orderId}/><p className="text-sm font-medium">Current design: {design}</p>
 <form className="mt-3 space-y-3" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);const requestId=id||crypto.randomUUID();setId(requestId);try{await apiPost("/api/orders/"+orderId+"/design-decisions",{id:requestId,design,image,decision,evidence});setId("");setEvidence("");setMessage("Decision recorded.");await qc.invalidateQueries({queryKey:["design-decisions",orderId]});}catch(e){setMessage(apiErrorMessage(e,"Unable to confirm saving. Review history before retrying."));}finally{setBusy(false);}}}>
 <label className="block text-sm">Customer response<select className="block w-full rounded-lg border p-2" value={decision} onChange={e=>setDecision(e.target.value)}><option value="approved">Approved</option><option value="changes_requested">Changes requested</option></select></label>
 <label className="block text-sm">Evidence / communication reference<textarea required maxLength={2000} className="block w-full rounded-lg border p-2" value={evidence} onChange={e=>setEvidence(e.target.value)}/></label>
 <button disabled={busy||q.isLoading||q.isError||!evidence.trim()} className="rounded-lg bg-[#800020] p-3 text-white disabled:opacity-50">Record customer response</button><p role="status">{message}</p></form>
 {q.isError?<p>Unable to load history. <button onClick={()=>void q.refetch()}>Retry</button></p>:<ul className="mt-3 divide-y">{q.data?.map(d=><li key={d.id} className="py-3 text-sm"><strong>{d.decision==="approved"?"Approved":"Changes requested"}</strong> · {d.matches_current?"Matches current design fields":"Previous design fields"}<p>{d.source==="private_link"?"Private link":"Studio recorded"} · {d.design_snapshot} · {new Date(d.created_at).toLocaleString()}</p><p className="whitespace-pre-wrap break-words">{d.evidence}</p></li>)}</ul>}
 <p className="text-xs text-stone-500">Snapshots compare design name and image reference only; they do not verify image contents or other specifications. No automatic production release.</p>
 </SectionCard>
}
