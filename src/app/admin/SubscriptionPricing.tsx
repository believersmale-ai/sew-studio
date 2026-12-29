"use client";
import {useEffect,useState} from "react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
type Price={plan:string;cycle:string;amountMinor:string;enabled:boolean};
function PriceEditor({plan,cycle,initial}:{plan:string;cycle:string;initial?:Price}){
 const [amount,setAmount]=useState(initial?(Number(initial.amountMinor)/100).toFixed(2):"");
 const [enabled,setEnabled]=useState(initial?.enabled??false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 return <form className="rounded-lg border p-3 space-y-2" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage("");try{await apiPost("/api/admin/subscription-prices",{plan,cycle,amountMinor:Math.round(Number(amount)*100),enabled});setMessage("Saved.")}catch(e){setMessage(apiErrorMessage(e,"Could not save price."))}finally{setBusy(false)}}}><h3 className="text-sm font-semibold capitalize">{plan} · {cycle}</h3><label className="block text-xs">Price (GHS)<input required type="number" min="0.01" max="1000000000" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className="mt-1 w-full rounded border p-2"/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Available for new billing</label><button disabled={busy} className="rounded bg-[#800020] px-3 py-2 text-sm text-white disabled:opacity-50">Save price</button><p role="status" className="text-xs">{message}</p></form>
}
export function SubscriptionPricing(){
 const [rows,setRows]=useState<Price[]|null>(null);const [error,setError]=useState("");
 useEffect(()=>{let active=true;apiGet<Price[]>("/api/admin/subscription-prices").then(r=>{if(active)setRows(r)}).catch(e=>{if(active)setError(apiErrorMessage(e,"Could not load prices."))});return()=>{active=false}},[]);
 return <details className="mb-4 rounded-xl border bg-white p-4 clean-disclosure"><summary className="cursor-pointer font-semibold text-[#800020]">Subscription & Academy pricing</summary><p className="my-3 text-xs text-slate-600">Configure future billing prices. Existing payments and access are unchanged. Online checkout is not connected yet.</p>{error&&<p role="alert">{error}</p>}{rows?<div className="grid gap-3 sm:grid-cols-2">{["pro","enterprise","academy"].flatMap(plan=>["monthly","annual"].map(cycle=><PriceEditor key={plan+cycle} plan={plan} cycle={cycle} initial={rows.find(r=>r.plan===plan&&r.cycle===cycle)}/>))}</div>:!error&&<p>Loading prices…</p>}</details>
}
