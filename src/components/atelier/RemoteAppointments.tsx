"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {SectionCard} from "@/components/atelier/SectionCard";
type Activity={id:string;kind:string;subject:string;details:string|null;occurredAt:string};
export function RemoteAppointments({customerId}:{customerId:string}){
 const qc=useQueryClient(),key=["customer-interactions",customerId];
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<Activity[]>("/api/customers/"+customerId+"/interactions")});
 const pref=useQuery({queryKey:["remote-client",customerId],queryFn:()=>apiGet<{timezone:string}|null>("/api/customers/"+customerId+"/remote")});
 const [kind,setKind]=useState("Virtual consultation"),[date,setDate]=useState(""),[notes,setNotes]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const zone=pref.data?.timezone||"UTC";
 const display=(value:string,tz:string)=>{try{return new Intl.DateTimeFormat("en-GB",{timeZone:tz,dateStyle:"medium",timeStyle:"short"}).format(new Date(value));}catch{return "Unavailable";}};
 const field="block w-full rounded-lg border bg-white p-2 text-sm";
 return <SectionCard collapsible title="Remote consultations & fittings" className="mb-4" description="Schedule appointments in UTC and review the corresponding customer time.">
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();if(busy)return;const d=new Date(date+":00Z");if(!Number.isFinite(d.getTime())||d.getTime()<=Date.now()){setMessage("Choose a future appointment time.");return;}setBusy(true);setMessage("");try{await apiPost("/api/customers/"+customerId+"/interactions",{kind:"appointment",subject:kind,details:notes,occurredAt:d.toISOString()});setDate("");setNotes("");setMessage("Appointment recorded. Contact the client to confirm.");await qc.invalidateQueries({queryKey:key});}catch(e){setMessage(apiErrorMessage(e,"Unable to confirm appointment. Review activity before retrying."));}finally{setBusy(false);}}}>
 <label className="text-sm">Appointment type<select className={field} value={kind} onChange={e=>setKind(e.target.value)}>{["Virtual consultation","Remote fitting","Remote design review"].map(v=><option key={v}>{v}</option>)}</select></label>
 <label className="text-sm">Appointment date and time (UTC)<input required type="datetime-local" className={field} value={date} onChange={e=>setDate(e.target.value)}/>{date&&<small>Customer time ({zone}): {display(date+":00Z",zone)}</small>}</label>
 <label className="text-sm sm:col-span-2">Meeting instructions / notes<textarea maxLength={3000} className={field} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
 <button disabled={busy||q.isLoading||q.isError||pref.isLoading||pref.isError} className="rounded-lg bg-[#800020] p-3 text-white disabled:opacity-50">Record appointment</button><p role="status">{message}</p></form>
 {pref.isError&&<p>Customer time zone unavailable. <button onClick={()=>void pref.refetch()} className="underline">Retry</button></p>}
 {q.isError?<p>Unable to load appointments. <button onClick={()=>void q.refetch()} className="underline">Retry</button></p>:<ul className="mt-3 divide-y">{q.data?.filter(a=>a.kind==="appointment"&&["Virtual consultation","Remote fitting","Remote design review"].includes(a.subject)).sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)).map(a=><li key={a.id} className="py-3 text-sm"><strong>{a.subject}</strong><p>{display(a.occurredAt,"UTC")} UTC · {display(a.occurredAt,zone)} ({zone})</p><p className="whitespace-pre-wrap break-words">{a.details}</p></li>)}</ul>}
 <p className="text-xs text-stone-500">Internal appointment records only. No automatic invitations, video meeting creation, conflict checks or customer confirmation.</p>
 </SectionCard>
}
