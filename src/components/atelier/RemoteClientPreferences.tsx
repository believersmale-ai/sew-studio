"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {SectionCard} from "@/components/atelier/SectionCard";
type Preferences={timezone:string;service_mode:string;contact_channel:string;measurement_unit:string;preferred_currency:string};
const defaults:Preferences={timezone:"UTC",service_mode:"local",contact_channel:"none",measurement_unit:"cm",preferred_currency:"GHS"};
export function RemoteClientPreferences({customerId}:{customerId:string}){
 const qc=useQueryClient(),key=["remote-client",customerId];
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<Preferences|null>("/api/customers/"+customerId+"/remote")});
 const [draft,setDraft]=useState<Preferences|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const p=draft||q.data||defaults;
 const update=(k:keyof Preferences,v:string)=>setDraft({...p,[k]:v});
 const field="block w-full min-w-0 rounded-lg border bg-white p-2 text-sm";
 let localTime="Invalid time zone";try{localTime=new Intl.DateTimeFormat("en-GB",{timeZone:p.timezone,dateStyle:"medium",timeStyle:"short"}).format(new Date());}catch{}
 return <SectionCard collapsible title="Diaspora & remote customer preferences" className="mb-4" description="Coordinate international service without changing existing customer measurements or financial records.">
 {q.isLoading?<p>Loading preferences…</p>:q.isError?<p>Unable to load preferences. <button onClick={()=>void q.refetch()} className="underline">Retry</button></p>:<form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage("");try{await apiPost("/api/customers/"+customerId+"/remote",p);await qc.invalidateQueries({queryKey:key});setDraft(null);setMessage("Preferences saved.");}catch(e){setMessage(apiErrorMessage(e));}finally{setBusy(false);}}}>
 {([{key:"service_mode",label:"Service mode",options:["local","remote","hybrid"]},{key:"contact_channel",label:"Preferred communication",options:["none","email","whatsapp","phone"]},{key:"measurement_unit",label:"Preferred measurement unit",options:["cm","in"]}] as const).map(f=><label key={f.key} className="text-sm">{f.label}<select className={field} value={p[f.key]} onChange={e=>update(f.key,e.target.value)}>{f.options.map(v=><option key={v}>{v}</option>)}</select></label>)}
 <label className="text-sm">Customer time zone<input required maxLength={100} list="remote-timezones" className={field} value={p.timezone} onChange={e=>update("timezone",e.target.value)}/><datalist id="remote-timezones">{["UTC","Africa/Accra","Europe/London","Europe/Paris","America/New_York","America/Chicago","America/Los_Angeles","America/Toronto","Asia/Dubai","Australia/Sydney"].map(v=><option key={v} value={v}/>)}</datalist><small>Customer local time at render: {localTime}</small></label>
 <label className="text-sm">Preferred quotation currency (ISO code)<input required pattern="[A-Z]{3}" maxLength={3} className={field} value={p.preferred_currency} onChange={e=>update("preferred_currency",e.target.value.toUpperCase())}/></label>
 <button disabled={busy} className="rounded-lg bg-[#800020] px-4 py-3 text-white disabled:opacity-50">Save preferences</button><p role="status" className="text-sm">{message}</p></form>}
 <p className="mt-2 text-xs text-stone-500">Preferences only: no automatic currency conversion, customer notifications, measurement changes or remote appointment booking.</p>
 </SectionCard>
}
