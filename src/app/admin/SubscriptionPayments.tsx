"use client";
import {useEffect,useState} from "react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
type Payment={id:string;plan:string;amountMinor:string;currency:string;reference:string;paidAt:string;periodStart:string;periodEnd:string};
function downloadReceipt(row:Payment,shopId:string){
 const text=["SEWSINESS","Subscription payment receipt","Receipt: SUB-"+row.id,"Studio ID: "+shopId,"Plan: "+row.plan,"Amount: "+row.currency+" "+(Number(row.amountMinor)/100).toFixed(2),"Reference: "+row.reference,"Paid: "+row.paidAt.slice(0,10),"Coverage: "+row.periodStart+" to "+row.periodEnd,"Recorded manual payment; not independent bank verification."].join("\n");
 const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="Sewsiness-SUB-"+row.id+".txt";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function SubscriptionPayments({shopId}:{shopId:string}){
 const [rows,setRows]=useState<Payment[]>([]);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const [plan,setPlan]=useState("pro");
 const [amount,setAmount]=useState("");
 const [reference,setReference]=useState("");
 const [paidAt,setPaidAt]=useState(new Date().toISOString().slice(0,10));
 const [periodStart,setPeriodStart]=useState("");
 const [periodEnd,setPeriodEnd]=useState("");
 const url="/api/admin/subscription-payments?shopId="+encodeURIComponent(shopId);
 useEffect(()=>{let active=true;setLoaded(false);setRows([]);setError("");apiGet<Payment[]>(url).then(data=>{if(active){setRows(data);setLoaded(true)}}).catch(e=>{if(active)setError(apiErrorMessage(e,"Could not load payments."))});return()=>{active=false}},[url]);
 const today=new Date().toISOString().slice(0,10);
 const current=rows.filter(row=>row.plan!=="academy"&&row.periodStart<=today&&row.periodEnd>today);
 const academyCoverage=rows.filter(row=>row.plan==="academy"&&row.periodStart<=today&&row.periodEnd>today).reduce((latest,row)=>row.periodEnd>latest?row.periodEnd:latest,"");
 const coverage=current.reduce((latest,row)=>row.periodEnd>latest?row.periodEnd:latest,"");
 const remaining=coverage?Math.ceil((Date.parse(coverage)-Date.parse(today))/86400000):0;
 const upcoming=rows.some(row=>row.plan!=="academy"&&row.periodStart>today);
 return <section className="rounded-xl border bg-white p-4 space-y-3 clean-surface"><h3 className="text-sm font-semibold text-[#800020]">Subscription payments</h3>{loaded&&<p className="text-xs">Current recorded coverage: {coverage?`${coverage} · ${remaining} days remaining${remaining<=14?" · Renewal due soon":""}`:upcoming?"Future coverage recorded; none current":"No current coverage recorded"}</p>}{loaded&&<p className="text-xs">Academy recorded coverage: {academyCoverage||"None current"}</p>}<p className="text-xs text-slate-600">Record verified payments only. Recording alone does not activate a plan. Review the owner’s pending request to activate verified current coverage.</p>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<form className="grid gap-2 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError("");try{await apiPost("/api/admin/subscription-payments",{shopId,plan,amountMinor:Math.round(Number(amount)*100),reference,paidAt,periodStart,periodEnd});setReference("");setAmount("");setRows(await apiGet<Payment[]>(url));setLoaded(true)}catch(e){setError(apiErrorMessage(e,"Could not record payment. Check history before retrying."))}finally{setBusy(false)}}}><label className="text-xs">Plan<select value={plan} onChange={e=>setPlan(e.target.value)} className="block w-full rounded border p-2"><option value="starter">Starter</option><option value="pro">Pro</option><option value="enterprise">Enterprise</option><option value="academy">Academy add-on</option></select></label><label className="text-xs">Amount (GHS)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className="block w-full rounded border p-2"/></label><label className="text-xs">Payment reference<input required maxLength={150} value={reference} onChange={e=>setReference(e.target.value)} className="block w-full rounded border p-2"/></label><label className="text-xs">Payment date<input required type="date" value={paidAt} onChange={e=>setPaidAt(e.target.value)} className="block w-full rounded border p-2"/></label><label className="text-xs">Coverage start<input required type="date" value={periodStart} onChange={e=>setPeriodStart(e.target.value)} className="block w-full rounded border p-2"/></label><label className="text-xs">Coverage end<input required type="date" value={periodEnd} onChange={e=>setPeriodEnd(e.target.value)} className="block w-full rounded border p-2"/></label><button disabled={busy||!loaded} className="rounded-lg bg-[#800020] p-2 text-sm text-white disabled:opacity-50 sm:col-span-2">Record verified payment</button></form><div className="divide-y">{rows.map(row=><article key={row.id} className="py-2 text-xs"><p className="font-semibold">{row.currency} {(Number(row.amountMinor)/100).toFixed(2)} · {row.plan}</p><p>{row.reference} · {row.paidAt.slice(0,10)}</p><p>Coverage: {row.periodStart} – {row.periodEnd}</p><button type="button" onClick={()=>downloadReceipt(row,shopId)} className="mt-2 rounded border px-3 py-2 font-semibold text-[#800020]">Download receipt</button></article>)}</div>{loaded&&!rows.length&&<p className="text-xs text-slate-500">No recorded payments.</p>}</section>;
}
