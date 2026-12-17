"use client";
import {useEffect,useState} from "react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
type Limit={plan:string;maxMembers:number|null};
function Editor({plan,shopId,initial}:{plan?:string;shopId?:string;initial:number|null}){
 const [value,setValue]=useState(initial===null?"":String(initial)),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 return <form className="rounded-lg border p-3 space-y-2" onSubmit={async e=>{e.preventDefault();if(busy||!window.confirm("Update member capacity? Existing accounts will not be removed."))return;setBusy(true);setMessage("");try{await apiPost("/api/admin/member-limits",{plan,shopId,maxMembers:value===""?null:Number(value)});setMessage("Saved.")}catch(e){setMessage(apiErrorMessage(e,"Could not save capacity."))}finally{setBusy(false)}}}><label className="block text-sm capitalize">{plan??"Studio override"}<input type="number" min={1} max={100000} step={1} value={value} onChange={e=>setValue(e.target.value)} placeholder={shopId?"Use plan limit":"Unlimited"} className="block w-full rounded border p-2"/></label><button disabled={busy} className="rounded bg-[#800020] px-3 py-2 text-white text-sm">Save capacity</button><p role="status" className="text-xs">{message}</p></form>
}
export function StudioMemberLimit({shopId,initial}:{shopId:string;initial:number|null}){return <Editor shopId={shopId} initial={initial}/>}
export function MemberLimits(){
 const [rows,setRows]=useState<Limit[]|null>(null),[error,setError]=useState("");
 useEffect(()=>{apiGet<Limit[]>("/api/admin/member-limits").then(setRows).catch(e=>setError(apiErrorMessage(e,"Could not load capacity.")))},[]);
 return <details className="mb-4 rounded-xl border bg-white p-4 clean-disclosure"><summary className="font-semibold cursor-pointer text-[#800020]">Plan membership limits</summary><p className="my-2 text-xs">Blank means unlimited. Existing accounts are retained when limits change.</p>{error&&<p role="alert">{error}</p>}<div className="grid gap-2 sm:grid-cols-3">{rows?.map(r=><Editor key={r.plan} plan={r.plan} initial={r.maxMembers}/>)}</div></details>
}
