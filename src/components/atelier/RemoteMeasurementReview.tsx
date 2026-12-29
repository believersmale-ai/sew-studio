"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {MEASUREMENT_FIELDS, DEFAULT_MEASUREMENT_UNIT} from "@/lib/measurements";
import {MeasurementLink} from "@/components/atelier/MeasurementLink";
import {SectionCard} from "@/components/atelier/SectionCard";
type RecordRow={id:string;measurements:Record<string,number>;unit:string;source:string;status:string;review_note:string|null};
const fields=MEASUREMENT_FIELDS.filter(f=>!f.unitOverride);
export function RemoteMeasurementReview({customerId}:{customerId:string}){
 const qc=useQueryClient(),key=["remote-measurements",customerId],url="/api/customers/"+customerId+"/remote-measurements";
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<RecordRow[]>(url)});
 const [unit,setUnit]=useState<string>(DEFAULT_MEASUREMENT_UNIT),[values,setValues]=useState<Record<string,string>>({}),[source,setSource]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[requestId,setRequestId]=useState(""),[review,setReview]=useState(""),[note,setNote]=useState("");
 const field="block w-full rounded-lg border p-2 text-sm";
 async function save(body:object){if(busy)return false;setBusy(true);setMessage("");try{await apiPost(url,body);await qc.invalidateQueries({queryKey:key});setMessage("Saved.");return true;}catch(e){setMessage(apiErrorMessage(e,"Unable to confirm saving. Review history before retrying."));return false;}finally{setBusy(false);}}
 return <SectionCard collapsible title="Remote measurement review" className="mb-4" description="Record measurements received externally. These are not official production measurements.">
 <MeasurementLink key={customerId} customerId={customerId}/><details><summary className="cursor-pointer font-medium">Record received measurements</summary><form className="mt-3 space-y-3" onSubmit={async e=>{e.preventDefault();const id=requestId||crypto.randomUUID();setRequestId(id);if(await save({id,unit,source,measurements:Object.fromEntries(Object.entries(values).filter(([,v])=>v.trim()).map(([k,v])=>[k,Number(v)]))})){setRequestId("");setValues({});setSource("");}}}>
 <label>Unit<select className={field} value={unit} onChange={e=>{setUnit(e.target.value);setValues({});}}><option value="in">Inches</option><option value="cm">Centimetres</option></select></label>
 <label>Source / communication reference<textarea required maxLength={1000} className={field} value={source} onChange={e=>setSource(e.target.value)}/></label>
 <div className="grid gap-3 sm:grid-cols-2">{fields.map(f=><label key={f.key} className="text-sm">{f.label} ({unit})<input type="number" min="0.01" step="0.01" className={field} value={values[f.key]||""} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}/><small className="block text-stone-500">{f.how}</small></label>)}</div>
 <button disabled={busy||q.isLoading||q.isError} className="rounded-lg bg-[#800020] p-3 text-white">Save for review</button></form></details>
 <p role="status">{message}</p>
 {q.isError?<button onClick={()=>void q.refetch()}>Unable to load. Retry</button>:<div className="divide-y">{q.data?.map(r=><div key={r.id} className="py-3 text-sm"><strong>{r.status.replaceAll("_"," ")}</strong><p>{r.source}</p><p>{Object.entries(r.measurements).map(([k,v])=> (fields.find(f=>f.key===k)?.label||k)+": "+v+" "+r.unit).join(" · ")}</p>{r.review_note&&<p>{r.review_note}</p>}{r.status==="pending"&&<><button className="underline" onClick={()=>{setReview(r.id);setNote("");}}>Review</button>{review===r.id&&<div className="space-y-2"><textarea className={field} maxLength={1000} placeholder="Review findings" value={note} onChange={e=>setNote(e.target.value)}/>{["reviewed","correction_requested"].map(status=><button key={status} disabled={busy||!note.trim()} className="mr-2 rounded border p-2" onClick={async()=>{if(await save({id:r.id,action:"review",status,note}))setReview("");}}>{status==="reviewed"?"Mark reviewed":"Request correction (record only)"}</button>)}</div>}</>}</div>)}</div>}
 <p className="text-xs text-stone-500">No automatic transfer into production measurements or customer notification. Use the existing measurement editor after independent verification.</p>
 </SectionCard>
}
