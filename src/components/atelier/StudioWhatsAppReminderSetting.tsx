"use client";
import { useState } from "react";
import { useMutation,useQuery,useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/stores/auth";
import { SectionCard } from "./SectionCard";

type Preference={enabled:boolean;pending:boolean;maskedPhone:string|null;available:boolean;sending:boolean;verificationUrl?:string};
const endpoint="/api/auth/studio-whatsapp-reminders";
export function StudioWhatsAppReminderSetting() {
  const user=useAuth(state=>state.user);
  if (user?.role!=="madam") return null;
  return <WhatsAppSetting key={user.id+":"+user.shopId}/>;
}
function WhatsAppSetting() {
  const user=useAuth(state=>state.user), cache=useQueryClient();
  const [phone,setPhone]=useState(""), [consent,setConsent]=useState(false), [link,setLink]=useState("");
  const key=["studio-whatsapp-reminder",user?.id,user?.shopId] as const;
  const query=useQuery({queryKey:key,enabled:user?.role==="madam",queryFn:async():Promise<Preference>=>{
    const response=await fetch(endpoint,{cache:"no-store"});
    if (!response.ok) throw new Error("WhatsApp reminders unavailable.");
    return response.json();
  }});
  const change=useMutation({mutationFn:async(action:"verify"|"disable"):Promise<Preference>=>{
    const response=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(action==="verify"?{action,phone,consent}:{action})});
    const data=await response.json().catch(()=>null);
    if (!response.ok) throw new Error(data?.error||"Could not save WhatsApp settings.");
    return data;
  },onSuccess:data=>{
    setLink(data.verificationUrl||"");
    setPhone("");setConsent(false);
    const {verificationUrl:_,...safe}=data;
    cache.setQueryData(key,safe);
  }});
  const value=query.data;
  if (user?.role!=="madam" || !value || (!value.available&&!value.enabled&&!value.pending)) return null;
  const active=value.enabled;
  return <SectionCard title="Daily WhatsApp alerts">
    <p className="max-w-xl text-sm text-stone-600">Receive one daily summary at 7 am Ghana time when orders, fittings or tasks need attention. This is separate from email reminders.</p>
    {active?<div className="mt-3 space-y-2">
      <p className="text-sm font-semibold text-[#800020]">Verified {value.maskedPhone} · {value.sending?"On":"Delivery paused"}</p>
      <button type="button" onClick={()=>change.mutate("disable")} disabled={change.isPending} className="min-h-11 rounded-lg border border-[#800020] px-3 text-sm font-semibold text-[#800020]">Turn off WhatsApp alerts</button>
    </div>:<>
      {value.pending&&<div className="mt-3 space-y-2"><p className="text-sm">Verification pending for {value.maskedPhone}. Send the verification message from your own WhatsApp account, then check again.</p>
        {link&&<a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-[#800020] px-3 text-sm font-semibold text-white">Open WhatsApp and verify</a>}
        <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-lg border px-3 text-sm" onClick={()=>query.refetch()}>Check verification</button><button type="button" className="min-h-11 rounded-lg border px-3 text-sm" onClick={()=>change.mutate("disable")} disabled={change.isPending}>Cancel</button></div>
      </div>}
      {value.available&&<form className="mt-4 space-y-3" onSubmit={event=>{event.preventDefault();change.mutate("verify");}}>
        <label className="block text-sm font-medium">Your WhatsApp number (international format)
          <input type="tel" autoComplete="tel" value={phone} onChange={event=>setPhone(event.target.value)} placeholder="+233 …" maxLength={40} required className="mt-1 block min-h-11 w-full max-w-sm rounded-lg border px-3"/></label>
        <label className="flex max-w-xl items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)} className="mt-1" required/>I agree to receive daily operational alerts from Sewsiness on this WhatsApp number. I can turn them off here or reply STOP at any time.</label>
        <button type="submit" disabled={!phone||!consent||change.isPending} className="min-h-11 rounded-lg bg-[#800020] px-4 text-sm font-semibold text-white disabled:opacity-50">{value.pending?"Request new verification":"Verify number"}</button>
      </form>}
    </>}
    {change.isError&&<p role="alert" className="mt-2 text-sm text-red-700">{change.error.message}</p>}
  </SectionCard>;
}
