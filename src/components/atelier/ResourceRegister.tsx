"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {SectionCard} from "@/components/atelier/SectionCard";
type Kind="remnant"|"supplier"|"wage";
type Entry={id:string;description:string;quantity:string;unit:string;recorded_on:string;state:string};
export function ResourceRegister({kind,currency="GHS"}:{kind:Kind;currency?:string}){
 const title={remnant:"Fashion Waste-to-Value · Remnant register",supplier:"Supplier obligations",wage:"Staff wage obligations"}[kind];
 const [description,setDescription]=useState(""),[quantity,setQuantity]=useState(""),[unit,setUnit]=useState("kg"),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[id,setId]=useState("");
 const qc=useQueryClient(),key=["resource-register",kind];
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<Entry[]>("/api/resource-register?kind="+kind)});
 const field="min-h-11 w-full rounded-lg border bg-white px-3 text-sm";
 return <SectionCard title={title} className="mb-5" description={kind==="remnant"?"Record reusable fabric remnants separately from regular inventory.":"Record amounts owed, not cash payments. No automatic ledger posting."}>
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);const requestId=id||crypto.randomUUID();setId(requestId);setMessage("");try{await apiPost("/api/resource-register",{id:requestId,kind,description,quantity:Number(quantity),unit:kind==="remnant"?unit:currency});setId("");setDescription("");setQuantity("");setMessage("Recorded.");await qc.invalidateQueries({queryKey:key});}catch(err){setMessage(apiErrorMessage(err,"Could not confirm saving. Refresh before retrying."));}finally{setBusy(false);}}}>
 <label className="text-sm">{kind==="remnant"?"Material and storage location":kind==="supplier"?"Supplier and invoice reference":"Staff member and pay period"}<input required maxLength={500} className={field} value={description} onChange={e=>setDescription(e.target.value)}/></label>
 <label className="text-sm">{kind==="remnant"?"Quantity":"Amount owed ("+currency+")"}<input required type="number" min={kind==="remnant"?"0.001":"0.01"} step={kind==="remnant"?"0.001":"0.01"} max="100000000" className={field} value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
 {kind==="remnant"&&<label className="text-sm">Unit<select className={field} value={unit} onChange={e=>setUnit(e.target.value)}>{["kg","metres","yards","pieces"].map(x=><option key={x}>{x}</option>)}</select></label>}
 <button disabled={busy||q.isError||q.isLoading} className="rounded-lg bg-[#800020] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Record entry"}</button></form>
 <p role="status" className="text-sm">{message}</p>
 {q.isLoading?<p>Loading…</p>:q.isError?<p>Unable to load register. <button className="underline" onClick={()=>void q.refetch()}>Retry</button></p>:<ul className="mt-3 divide-y">{q.data?.map(x=><li key={x.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{x.description}<small className="block text-stone-500">{x.recorded_on}</small></span><strong>{x.quantity} {x.unit}</strong></li>)}</ul>}
 <p className="mt-3 text-xs text-stone-500">Initial recording only. {kind==="remnant"?"Reuse, disposal and stock reconciliation are not yet tracked.":"Settlement and payroll processing are not yet tracked; this is not a current outstanding balance."}</p>
 </SectionCard>
}
