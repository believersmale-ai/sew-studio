"use client";
import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
type Expense={id:string;description:string;spent_on:string;amount:string;currency:string};
export function ExpenseMatch({movementId}:{movementId:string}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const qc=useQueryClient();
 const q=useQuery({queryKey:["expense-match",movementId],queryFn:()=>apiGet<Expense[]>("/api/resource-register/reconcile?movementId="+movementId),enabled:open});
 return <div className="my-2 text-sm"><button type="button" className="text-[#800020] underline" onClick={()=>setOpen(x=>!x)}>Match existing cash expense</button>{open&&<div className="mt-2 space-y-2 rounded-lg border p-3"><p>Only unlinked expenses with the same amount and currency are shown. Verify the description and date before linking.</p>{q.isLoading?<p>Loading…</p>:q.isError?<button onClick={()=>void q.refetch()}>Retry</button>:<><select aria-label="Existing cash expense" className="w-full rounded-lg border p-2" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select matching expense</option>{q.data?.map(e=><option key={e.id} value={e.id}>{e.spent_on} · {e.description} · {e.amount} {e.currency}</option>)}</select>{!q.data?.length&&<p>No matching unlinked expenses found.</p>}<button type="button" disabled={busy||!selected||!q.data?.some(e=>e.id===selected)} className="rounded-lg bg-[#800020] px-3 py-2 text-white disabled:opacity-50" onClick={async()=>{if(busy)return;setBusy(true);try{await apiPost("/api/resource-register/reconcile",{movementId,expenseId:selected});await qc.invalidateQueries({queryKey:["resource-register"]});await qc.invalidateQueries({queryKey:["expense-match"]});setMessage("Linked.");setOpen(false);}catch(e){setMessage(apiErrorMessage(e));}finally{setBusy(false);}}}>Confirm match</button></>}<p role="status">{message}</p></div>}</div>
}
