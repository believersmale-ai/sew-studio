"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {formatCurrency} from "@/lib/format";
import {SectionCard} from "@/components/atelier/SectionCard";
type Expense={id:string;spent_on:string;category:string;description:string;amount:string;currency:string};
const categories=["Materials","Labour","Rent","Utilities","Transport","Equipment","Other"];
export function CashExpenses({currency}:{currency:string}){
 const today=new Date().toISOString().slice(0,10);
 const [month,setMonth]=useState(today.slice(0,7)),[date,setDate]=useState(today),[category,setCategory]=useState("Materials"),[description,setDescription]=useState(""),[amount,setAmount]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[id,setId]=useState("");
 const qc=useQueryClient();
 const q=useQuery({queryKey:["cash-expenses",month],queryFn:()=>apiGet<Expense[]>("/api/financial-house/expenses?month="+month)});
 const totals=new Map<string,number>();
 for(const e of q.data||[])totals.set(e.currency,(totals.get(e.currency)||0)+Math.round(Number(e.amount)*100));
 const field="w-full min-w-0 rounded-lg border bg-white px-3 py-2 text-sm";
 return <SectionCard title="Financial House · Cash expenses" description="Record actual money paid out, not estimated order costs. Do not record the same payment twice.">
 <div className="space-y-4">
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage("");const key=id||crypto.randomUUID();setId(key);try{await apiPost("/api/financial-house/expenses",{id:key,date,category,description,amount:Number(amount),currency});setDescription("");setAmount("");setId("");setMonth(date.slice(0,7));setMessage("Expense recorded.");await qc.invalidateQueries({queryKey:["cash-expenses"]});}catch(err){setMessage(apiErrorMessage(err,"Could not confirm saving. Refresh before retrying."));}finally{setBusy(false);}}}>
 <label className="text-sm">Payment date<input required type="date" max={today} value={date} onChange={e=>setDate(e.target.value)} className={field}/></label>
 <label className="text-sm">Category<select value={category} onChange={e=>setCategory(e.target.value)} className={field}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
 <label className="text-sm">Description<input required maxLength={500} value={description} onChange={e=>setDescription(e.target.value)} className={field}/></label>
 <label className="text-sm">Amount ({currency})<input required type="number" min="0.01" max="100000000" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className={field}/></label>
 <button disabled={busy} className="rounded-lg bg-[#800020] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Record expense"}</button>
 </form><p role="status" className="text-sm">{message}</p>
 <label className="block text-sm">Reporting month<input type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}} className={field}/></label>
 {q.isLoading?<p>Loading expenses…</p>:q.isError?<p role="alert">Could not load expenses. <button onClick={()=>void q.refetch()} className="underline">Retry</button></p>:<><div className="rounded-lg bg-[#F7F1F2] p-3 text-sm font-semibold">Recorded cash outflow: {totals.size?[...totals].map(([c,n])=>formatCurrency(n/100,c)).join(" · "):formatCurrency(0,currency)}</div><ul className="divide-y">{(q.data||[]).map(e=><li key={e.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{e.description} <span className="block text-xs text-stone-500">{e.spent_on} · {e.category}</span></span><strong>{formatCurrency(Number(e.amount),e.currency)}</strong></li>)}</ul></>}
 <p className="text-xs text-stone-500">This register is not a bank balance, profit statement or complete accounting ledger. Order estimates are not automatically posted here.</p>
 </div></SectionCard>
}
