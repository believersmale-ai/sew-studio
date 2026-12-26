"use client";

import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {ShieldCheck} from "lucide-react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
import {useAuth} from "@/stores/auth";
import {CUSTOMER_NOTICE_VERSION,currentMarketingDecision,currentNoticeAllowsMarketing,marketingLabels,marketingPurposes,type CustomerPrivacyReceipt,type CustomerPrivacyState,type CustomerPrivacySubmission,type MarketingPurpose} from "@/lib/customer-privacy-policy";

export function CustomerCollectionNotice(){
  return <details className="rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] px-3 py-2 text-sm text-stone-700">
    <summary className="min-h-10 cursor-pointer font-semibold text-[#580F2B]">Customer privacy and minimum information</summary>
    <p className="pb-2">Explain your studio’s privacy notice, purpose, recipients, retention and privacy-request contact before collecting information. Only collect what is needed for the garment or requested service. Avoid unnecessary sensitive notes, identification documents or third-party contact details.</p>
    <p className="pb-2">For a child or someone requiring a guardian, verify the appropriate authority and follow your studio’s approved safeguards first. Do not assume permission to use information for promotions or external AI.</p>
    <p>Only the name is required here. The studio owner can separately record the notice and actual marketing choices in the saved customer profile. Saving a customer does not opt them into marketing.</p>
  </details>;
}
type Action={kind:"notice"}|{kind:"grant"|"withdraw";purpose:MarketingPurpose};
function date(value:string){const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat("en-GH",{dateStyle:"medium",timeZone:"Africa/Accra"}).format(d):"Date unavailable";}
function receiptLabel(r:CustomerPrivacyReceipt|null,valid:boolean) {
  if(!r)return "Not recorded";
  if(r.decision==="withdrawn")return "Withdrawn";
  if(r.decision==="invalidated")return "Review required";
  return valid?(r.decision==="recorded"?"Recorded":"Opt-in recorded"):"Review required";
}
export function CustomerPrivacyPanel({customerId}:{customerId:string}){
  const user=useAuth(s=>s.user);
  if(user?.role!=="madam"||!user.shopId)return null;
  return <PrivacyPanel key={user.id+":"+user.shopId+":"+customerId} customerId={customerId} userId={user.id} shopId={user.shopId}/>;
}
async function verifiedState(value:CustomerPrivacyState,userId:string,shopId:string,customerId:string){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("customer-privacy:"+userId+":"+shopId+":"+customerId));
  const expected=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  if(!value||value.scope!==expected)throw new Error("Privacy context changed. Reload the customer.");
  return value;
}
function PrivacyPanel({customerId,userId,shopId}:{customerId:string;userId:string;shopId:string}){
  const qc=useQueryClient();
  const key=["customer-privacy",userId,shopId,customerId];
  const url="/api/customers/"+encodeURIComponent(customerId)+"/privacy";
  const q=useQuery<CustomerPrivacyState>({queryKey:key,queryFn:async()=>verifiedState(await apiGet<CustomerPrivacyState>(url),userId,shopId,customerId),retry:false,staleTime:0});
  const [action,setAction]=useState<Action|null>(null);
  const [authority,setAuthority]=useState<"customer_service_request"|"guardian_service_request">("customer_service_request");
  const [evidence,setEvidence]=useState<"customer_verbal"|"customer_written">("customer_verbal");
  const [confirmed,setConfirmed]=useState(false);
  const [adult,setAdult]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [failed,setFailed]=useState(false);
  const data=q.data;
  const noticeCurrent=!!data&&data.notice?.decision==="recorded"&&data.notice.noticeVersion===data.noticeVersion;
  const pick=(value:Action|null)=>{setAction(value);setConfirmed(false);setAdult(false);setAuthority("customer_service_request");setEvidence("customer_verbal");setMessage("");setFailed(false);};
  const submit=async()=>{
    if(!data||!action||!confirmed||busy)return;
    let body:CustomerPrivacySubmission;
    if(action.kind==="notice")body={action:"record-notice",scope:data.scope,expectedRevision:data.notice?.revision??null,noticeVersion:CUSTOMER_NOTICE_VERSION,confirmed:true,authority};
    else if(action.kind==="grant"){
      if(!adult||!data.notice||!currentNoticeAllowsMarketing(data.notice)||!data.contacts[action.purpose])return;
      body={action:"grant-marketing",scope:data.scope,expectedRevision:data.marketing[action.purpose]?.revision??null,noticeVersion:CUSTOMER_NOTICE_VERSION,noticeRevision:data.notice.revision,confirmed:true,purpose:action.purpose,evidence,adultCustomerConfirmed:true};
    }else body={action:"withdraw-marketing",scope:data.scope,expectedRevision:data.marketing[action.purpose]?.revision??null,confirmed:true,purpose:action.purpose};
    setBusy(true);setMessage("");setFailed(false);
    try{
      const result=body.action==="withdraw-marketing"?await fetch(url,{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(async response=>{const value=await response.json();if(!response.ok)throw new Error(value.error||"Could not record withdrawal.");return value as CustomerPrivacyState;}):await apiPost<CustomerPrivacyState>(url,body);
      await verifiedState(result,userId,shopId,customerId);
      qc.setQueryData(key,result);pick(null);setMessage("Choice recorded. No message was sent.");
    }catch(err){pick(null);setFailed(true);setMessage(apiErrorMessage(err,"Could not confirm the change. Review the latest choices before trying again."));await qc.invalidateQueries({queryKey:key});}
    finally{setBusy(false);}
  };
  const button="min-h-11 rounded-md border border-[#EEDFE3] bg-white px-3 py-1.5 text-sm font-semibold text-[#800020] disabled:opacity-50";
  return <details className="mt-4 rounded-lg border border-[#EEDFE3] bg-white p-3" data-customer-privacy>
    <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-[#351322]"><ShieldCheck className="size-4 shrink-0"/>Customer privacy &amp; communication choices</summary>
    <p className="mb-3 text-xs leading-relaxed text-stone-600">Owner-only records of real choices. These are your attestations, not a guarantee of legal consent. Keep the studio’s approved notice and underlying evidence securely; don’t upload a signature, ID or private conversation here. Operational order and fitting updates are not promotional permission.</p>
    {q.isLoading?<p>Loading privacy records…</p>:q.isError||!data?<p role="alert" className="text-sm">Privacy records could not be loaded. <button type="button" className="underline" onClick={()=>void q.refetch()}>Retry</button></p>:<>
      <div className="rounded-lg bg-[#FCF8F9] p-3">
        <h3 className="font-semibold text-[#351322]">Collection notice &amp; authority</h3>
        <p className="text-sm">{receiptLabel(data.notice,noticeCurrent)}{data.notice&&" · "+date(data.notice.recordedAt)}</p>
        {noticeCurrent&&<p className="mt-1 text-xs text-stone-600">{data.notice?.evidence==="guardian_service_request"?"Guardian service authority recorded; marketing unavailable.":"Direct customer service request recorded."}</p>}
        <button type="button" className={button+" mt-2"} disabled={busy} onClick={()=>pick({kind:"notice"})}>Record notice discussion</button>
      </div>
      <h3 className="mt-4 font-semibold text-[#351322]">Optional promotional choices</h3>
      <p className="mb-2 text-xs text-stone-600">No choice is assumed. Record a separate affirmative adult customer opt-in for each channel only when given. Withdrawal can be recorded even if no opt-in was saved. Sending promotional messages is not enabled by these records.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {marketingPurposes.map(p=>{const r=data.marketing[p];return <div key={p} className="rounded-lg border border-[#EEDFE3] p-3">
          <h4 className="font-semibold">{marketingLabels[p]}</h4><p className="text-sm">{receiptLabel(r,Boolean(currentMarketingDecision(r,data.notice,data.contacts[p])))}{r&&" · "+date(r.recordedAt)}</p>
          {!data.contacts[p]&&<p className="text-xs text-stone-500">No contact on file.</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy||!currentNoticeAllowsMarketing(data.notice)||!data.contacts[p]} onClick={()=>pick({kind:"grant",purpose:p})}>Record opt-in</button>
            <button type="button" className={button} disabled={busy} onClick={()=>pick({kind:"withdraw",purpose:p})}>Record withdrawal</button>
          </div>
        </div>})}
      </div>
      {action&&<form onSubmit={e=>{e.preventDefault();void submit();}} className="mt-3 grid gap-3 rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] p-3">
        <h4 className="font-semibold">{action.kind==="notice"?"Record notice and authority discussion":action.kind==="grant"?"Record "+marketingLabels[action.purpose]+" promotional opt-in":"Record "+marketingLabels[action.purpose]+" withdrawal"}</h4>
        {action.kind==="notice"&&<>
          <label className="grid gap-1 text-sm">Service request authority<select value={authority} onChange={e=>{setAuthority(e.target.value as typeof authority);setConfirmed(false);}} className="min-h-11 rounded-md border bg-white px-2">
            <option value="customer_service_request">Direct customer requested the service</option>
            <option value="guardian_service_request">Verified guardian requested the service</option>
          </select></label>
          <p className="text-xs text-stone-600">Version {data.noticeVersion}. Recording a new notice clears recorded marketing opt-ins for renewed review.</p>
        </>}
        {action.kind==="grant"&&<>
          <label className="grid gap-1 text-sm">How the customer opted in<select value={evidence} onChange={e=>{setEvidence(e.target.value as typeof evidence);setConfirmed(false);}} className="min-h-11 rounded-md border bg-white px-2"><option value="customer_verbal">Customer’s direct verbal choice</option><option value="customer_written">Customer’s direct written choice</option></select></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={adult} onChange={e=>setAdult(e.target.checked)} className="mt-1"/>I confirmed this customer is an adult. Do not record promotional opt-in for a minor or uncertain age.</label>
        </>}
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1"/>
          {action.kind==="notice"?"I provided our actual studio privacy notice, explained the data use and rights, and confirmed the stated service authority.":action.kind==="grant"?"The adult customer freely agreed specifically to promotional messages on this channel; no service or AI permission was assumed.":"The customer withdrew or declined promotional contact on this channel; respect that choice."}
        </label>
        <div className="flex flex-wrap gap-2"><button type="submit" className="min-h-11 rounded-md bg-[#800020] px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={busy||!confirmed||(action.kind==="grant"&&!adult)}>{busy?"Recording…":"Save privacy choice"}</button><button type="button" className={button} onClick={()=>pick(null)} disabled={busy}>Cancel</button></div>
      </form>}
    </>}
    {message&&<p role={failed?"alert":"status"} className="mt-3 text-sm text-[#580F2B]">{message}</p>}
  </details>;
}
