"use client";
import {useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {apiPost,apiErrorMessage} from "@/lib/api";
export function ExpenseUnlink({movementId,expenseId}:{movementId:string;expenseId:string}){
 const [open,setOpen]=useState(false),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const qc=useQueryClient();
 return <div className="my-2 text-sm"><button type="button" className="underline" onClick={()=>setOpen(!open)} disabled={busy}>Correct expense link</button>{open&&<form className="space-y-2 rounded-lg border p-3" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);try{await apiPost("/api/resource-register/reconcile/unlink",{movementId,expenseId,reason});await qc.invalidateQueries({queryKey:["resource-register"]});await qc.invalidateQueries({queryKey:["expense-match"]});setOpen(false);}catch(e){setMessage(apiErrorMessage(e,"Unable to correct link"));}finally{setBusy(false);}}}><p>Remove the link only. Both payment and cash expense remain recorded and balances stay unchanged. Do not create another expense for the same payment.</p><label className="block">Correction reason<textarea required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} className="block w-full rounded-lg border p-2"/></label><button disabled={busy||!reason.trim()} className="rounded-lg bg-[#800020] p-2 text-white">Confirm unlink</button><p role="status">{message}</p></form>}</div>
}
