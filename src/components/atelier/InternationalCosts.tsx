"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {SectionCard} from "@/components/atelier/SectionCard";
type Cost={id:string;category:string;currency:string;amount:string;ghs_per_unit:string;ghs_equivalent:string;reference:string;created_at:string};
export function InternationalCosts({orderId}:{orderId:string}){
 const qc=useQueryClient(),key=["international-costs",orderId],url="/api/orders/"+orderId+"/international-costs";
 const q=useQuery({queryKey:key,queryFn:()=>apiGet<Cost[]>(url)});
 const [category,setCategory]=useState("shipping"),[currency,setCurrency]=useState("USD"),[amount,setAmount]=useState(""),[rate,setRate]=useState(""),[reference,setReference]=useState(""),[id,setId]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const field="block w-full rounded-lg border p-2 text-sm";
 return <SectionCard title="International order costs" className="mb-4" description="Supplementary cost records with manually agreed GHS exchange rates. Not posted to the financial ledger.">
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);const requestId=id||crypto.randomUUID();setId(requestId);try{await apiPost(url,{id:requestId,category,currency,amount,rate:currency==="GHS"?"1":rate,reference});setId("");setAmount("");setReference("");setMessage("Cost recorded.");await qc.invalidateQueries({queryKey:key});}catch(e){setMessage(apiErrorMessage(e,"Unable to confirm saving. Check history before retrying."));}finally{setBusy(false);}}}>
 <label>Cost category<select className={field} value={category} onChange={e=>setCategory(e.target.value)}>{["shipping","customs","payment_fee","other"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label>
 <label>Currency code<input required maxLength={3} pattern="[A-Z]{3}" className={field} value={currency} onChange={e=>{setCurrency(e.target.value.toUpperCase());setRate("");}}/></label>
 <label>Original amount<input required type="number" min="0.01" step="0.01" className={field} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
 <label>GHS per 1 unit of currency<input required type="number" min="0.00000001" step="0.00000001" disabled={currency==="GHS"} className={field} value={currency==="GHS"?"1":rate} onChange={e=>setRate(e.target.value)}/></label>
 <label className="sm:col-span-2">Receipt / rate source and date<textarea required maxLength={500} className={field} value={reference} onChange={e=>setReference(e.target.value)}/></label>
 <button disabled={busy||q.isLoading||q.isError} className="rounded-lg bg-[#800020] p-3 text-white">Record cost</button></form><p role="status">{message}</p>
 {q.isError?<button onClick={()=>void q.refetch()}>Unable to load. Retry</button>:<div className="divide-y">{q.data?.map(c=><div key={c.id} className="py-3 text-sm"><strong>{c.category.replaceAll("_"," ")} · {c.currency} {c.amount}</strong><p>GHS {c.ghs_equivalent} · rate {c.ghs_per_unit}</p><p className="break-words">{c.reference}</p><small>{new Date(c.created_at).toLocaleString()}</small></div>)}</div>}
 <p className="text-xs text-stone-500">Latest 100 records. GHS equivalent is informational, not settlement or profit. Do not add these again if already included in True Cost or expenses.</p></SectionCard>
}
