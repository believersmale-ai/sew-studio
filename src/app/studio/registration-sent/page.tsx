"use client";

import { useState } from "react";
import { MailCheck } from "lucide-react";
import { BrandLogo } from "@/components/atelier/BrandMark";

export default function RegistrationSent() {
  const [email,setEmail]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function resend(event:React.FormEvent){
    event.preventDefault(); if(busy)return; setBusy(true);
    try{
      await fetch("/api/auth/registration-resend",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email})});
      setMessage("If there is a pending registration, a confirmation link can be sent. Check your inbox or spam folder. Please wait five minutes between requests.");
    }catch{setMessage("Could not request another link. Please try again shortly.");}
    finally{setBusy(false);}
  }
  return <main className="min-h-dvh bg-[#F8F3F4] px-4 py-8 sm:grid sm:place-items-center sm:p-8">
    <section className="mx-auto w-full max-w-md rounded-3xl border border-[#E8D9DC] bg-white p-6 shadow-[0_18px_50px_rgba(53,18,29,.08)] sm:p-9">
      <div className="flex justify-center"><BrandLogo width={170}/></div>
      <div className="mt-7 flex size-12 items-center justify-center rounded-xl bg-[#FAF4E8] text-[#800020]"><MailCheck className="size-6" aria-hidden/></div>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#35121D]">Check your email</h1>
      <p className="mt-2 text-sm leading-6 text-[#6F565D]">Confirm your studio email using the link sent to your registered address. Once confirmed, sign in to your studio. If delivery was unconfirmed or the link expired, request another one below.</p>
      <form onSubmit={resend} className="mt-6 space-y-3 border-t border-[#E8D9DC] pt-5">
        <label htmlFor="confirmation-email" className="block text-sm font-semibold text-[#35121D]">Registration email</label>
        <input id="confirmation-email" type="email" autoComplete="email" inputMode="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} className="h-12 w-full rounded-xl border border-[#DCC9CD] px-3 text-base focus:outline-2 focus:outline-[#800020]" />
        <button type="submit" disabled={busy} className="min-h-12 w-full rounded-xl bg-[#800020] px-4 font-semibold text-white disabled:opacity-60">{busy?"Requesting…":"Request another link"}</button>
      </form>
      {message&&<p role="status" className="mt-3 text-sm leading-5 text-[#6F565D]">{message}</p>}
      <a href="/app?activation=signin" className="mt-4 flex min-h-11 items-center justify-center font-semibold text-[#800020] underline-offset-4 hover:underline">Back to sign in</a>
    </section>
  </main>;
}
