"use client";
import { useEffect,useRef,useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter } from "@/components/ui/dialog";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { apiGet,apiErrorMessage } from "@/lib/api";

type Customer={id:string;name:string};
type SetSummary={id:string;setName:string|null;garmentType:string|null;dateTaken:string;customerApproval:string|null};
type CopyResult={studioId:string;bodyCm:Record<string,number>;finishedCm:Record<string,number>;dateTaken:string;setName:string|null};
const endpoint="/api/design-plans";
const field="min-h-11 w-full rounded-md border border-[#EADDE0] bg-white px-3 py-2 text-sm text-[#35121d] outline-none focus:ring-2 focus:ring-[#800020]/25";
function localDate(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?"Date unavailable":date.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});}
export function CustomerMeasurementPicker({open,onClose,studioId,ownerId,initialCustomer,onApply}:{open:boolean;onClose:()=>void;studioId:string;ownerId:string;initialCustomer?:string;onApply:(result:CopyResult)=>boolean}){
 const [q,setQ]=useState(""),[customer,setCustomer]=useState(""),[setId,setSetId]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const wasOpen=useRef(false);
 useEffect(()=>{if(open&&!wasOpen.current){setQ("");setCustomer(initialCustomer??"");setSetId("");setMessage("");}wasOpen.current=open;},[open,initialCustomer]);
 const people=useQuery({queryKey:["design-measurement-customers",studioId,ownerId,q],enabled:open,queryFn:()=>apiGet<{studioId:string;customers:Customer[]}>(endpoint+"?measurementCustomers="+encodeURIComponent(q))});
 const saved=useQuery({queryKey:["design-measurement-sets",studioId,ownerId,customer],enabled:open&&!!customer,queryFn:()=>apiGet<{studioId:string;customer:Customer;sets:SetSummary[]}>(endpoint+"?measurementCustomer="+encodeURIComponent(customer))});
 const choices=people.data?.studioId===studioId?people.data.customers:[];
 const sets=saved.data?.studioId===studioId&&saved.data.customer.id===customer?saved.data.sets:[];
 const selected=sets.find(s=>s.id===setId)??sets[0];
 const selectedCustomer=saved.data?.studioId===studioId&&saved.data.customer.id===customer?saved.data.customer:null;
 async function copy(){
  if(!customer||!selected||busy)return;
  setBusy(true);setMessage("");
  try{
   const result=await apiGet<CopyResult>(endpoint+"?measurementCustomer="+encodeURIComponent(customer)+"&measurementSet="+encodeURIComponent(selected.id));
   if(result.studioId!==studioId)throw Error("Studio changed.");
   if(!Object.keys(result.bodyCm).length&&!Object.keys(result.finishedCm).length){setMessage("This set does not have any recorded tailoring dimensions.");return;}
   if(onApply(result))onClose();
  }catch(e){setMessage(apiErrorMessage(e,"Could not copy the selected set."));}finally{setBusy(false);}
 }
 return <Dialog open={open} onOpenChange={v=>{if(!v&&!busy)onClose();}}>
  <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" style={{maxWidth:"min(calc(100vw - 24px), 36rem)"}}>
   <DialogHeader><DialogTitle>Use customer measurements</DialogTitle><DialogDescription>Choose an existing customer and a confirmed measurement set. The original record will not be changed.</DialogDescription></DialogHeader>
   <div className="space-y-3">
    <label className="block space-y-1 text-xs font-semibold text-[#624650]">Search customers<input value={q} onChange={e=>setQ(e.target.value)} maxLength={80} placeholder="Search by name" className={field} disabled={busy}/></label>
    <label className="block space-y-1 text-xs font-semibold text-[#624650]">Customer<select className={field} value={customer} disabled={busy||people.isLoading} onChange={e=>{setCustomer(e.target.value);setSetId("");setMessage("");}}>
     <option value="">Choose a customer</option>
     {customer&&!choices.some(c=>c.id===customer)&&<option value={customer}>{selectedCustomer?.name??"Selected customer"}</option>}
     {choices.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select></label>
    {people.isError&&<p role="alert" className="text-sm text-[#800020]">Could not load customers. <button className="min-h-11 underline" onClick={()=>void people.refetch()}>Retry</button></p>}
    {people.isSuccess&&!choices.length&&!customer&&<p className="text-sm text-stone-600">No matching customers. Try another name.</p>}
    {customer&&<label className="block space-y-1 text-xs font-semibold text-[#624650]">Confirmed measurement set<select className={field} disabled={busy||saved.isLoading||!sets.length} value={selected?.id??""} onChange={e=>{setSetId(e.target.value);setMessage("");}}>
     {!sets.length&&<option value="">{saved.isLoading?"Loading sets…":"No confirmed measurement sets"}</option>}
     {sets.map(s=><option key={s.id} value={s.id}>{s.setName||s.garmentType||"Measurement set"} · {localDate(s.dateTaken)}{s.customerApproval==="Approved"?" · Customer approved":""}</option>)}
    </select></label>}
    {selected&&<p className="text-xs text-stone-600">Recorded {localDate(selected.dateTaken)}. {selected.customerApproval==="Approved"?"Customer approved.":"Studio-confirmed; customer approval is not recorded."}</p>}
    {customer&&saved.isError&&<p role="alert" className="text-sm text-[#800020]">Could not load measurement sets. <button className="min-h-11 underline" onClick={()=>void saved.refetch()}>Retry</button></p>}
    {customer&&saved.isSuccess&&!sets.length&&<p className="text-sm text-stone-600">Confirm a measurement set in this customer's profile before using it here.</p>}
    {message&&<p role="alert" className="text-sm text-[#800020]">{message}</p>}
   </div>
   <DialogFooter><PremiumButton type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</PremiumButton><PremiumButton type="button" loading={busy} disabled={!selected||busy} onClick={()=>void copy()}>Use original measurements</PremiumButton></DialogFooter>
  </DialogContent>
 </Dialog>;
}
