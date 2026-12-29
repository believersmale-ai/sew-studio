"use client";
import {useEffect,useState} from "react";
import {ShieldCheck,Phone,KeyRound} from "lucide-react";
import {PremiumButton} from "./PremiumButton";
import {useAuth} from "@/stores/auth";
type Status={enabled:boolean;canEnroll:boolean;verifiedPhoneLastFour:string|null;phoneLoginEnabled:boolean};
const input="mt-1 h-11 w-full rounded-lg border border-[#EEDFE3] bg-white px-3 text-sm outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10";
export function StudioSecuritySettings(){
 const [info,setInfo]=useState<Status|null>(null),[mode,setMode]=useState<"idle"|"begin"|"confirm"|"disable"|"codes">("idle"),[password,setPassword]=useState(""),[code,setCode]=useState(""),[secret,setSecret]=useState(""),[codes,setCodes]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const logout=useAuth(s=>s.logout);
 async function load(){const res=await fetch("/api/auth/studio-security?manage=1",{cache:"no-store"});if(!res.ok)throw Error("Unavailable");return res.json() as Promise<Status>;}
 useEffect(()=>{let active=true;load().then(v=>{if(active)setInfo(v);}).catch(()=>{});return()=>{active=false;};},[]);
 function cancel(){setMode("idle");setPassword("");setCode("");setSecret("");setCodes([]);setError("");}
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");
  try{
   const r=await fetch("/api/auth/studio-security",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:mode,password,code}),cache:"no-store"});
   const body=await r.json();if(!r.ok)throw Error(body.error||"Could not update security.");
   if(mode==="begin"){setSecret(body.secret);setMode("confirm");}
   else if(mode==="confirm"){setSecret("");setCodes(body.recoveryCodes||[]);setMode("codes");setInfo(await load());}
   else if(mode==="disable"){cancel();await logout();}
  }catch(err){setError(err instanceof Error?err.message:"Could not update security.");}
  finally{setPassword("");setCode("");setBusy(false);}
 }
 function download(){const url=URL.createObjectURL(new Blob(["Sewsiness – keep these one-time recovery codes private\n"+codes.join("\n")+"\n"],{type:"text/plain"}));const a=document.createElement("a");a.href=url;a.download="Sewsiness-recovery-codes.txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 if(!info||(!info.enabled&&!info.canEnroll&&!info.phoneLoginEnabled&&!info.verifiedPhoneLastFour))return null;
 return <section className="mt-5 border-t border-[#EEDFE3] pt-4 space-y-3" aria-labelledby="studio-security-heading">
  <div className="flex items-center gap-3"><span className="rounded-xl bg-[#F9ECEF] p-2 text-[#800020]"><ShieldCheck className="size-5"/></span><div className="min-w-0 flex-1"><h3 id="studio-security-heading" className="text-sm font-semibold text-[#2F151B]">Two-step verification</h3><p className="text-xs text-stone-600">{info.enabled?"Enabled · authenticator and recovery codes":"Protect this account with an authenticator app."}</p></div>{mode==="idle"&&<PremiumButton type="button" size="sm" variant="outline" disabled={!info.canEnroll&&!info.enabled} onClick={()=>setMode(info.enabled?"disable":"begin")}>{info.enabled?"Manage":"Set up"}</PremiumButton>}</div>
  {["begin","confirm","disable"].includes(mode)&&<form onSubmit={submit} className="space-y-3 rounded-xl border border-[#EEDFE3] bg-[#FCF8F9] p-3 sm:p-4">
   <p className="text-sm font-semibold">{mode==="begin"?"Connect your authenticator":mode==="confirm"?"Confirm your authenticator":"Turn off two-step verification"}</p>
   {mode==="confirm"&&<div className="rounded-lg bg-white p-3"><p className="mb-1 text-xs text-stone-600">Enter this setup key in your authenticator app (time-based, six digits).</p><code className="block break-all font-mono text-sm font-semibold text-[#800020]">{secret}</code><p className="text-xs mt-1 text-stone-600">Keep the key private.</p></div>}
   <label className="block text-xs font-semibold text-[#2F151B]">Confirm current password<input className={input} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" type="password" maxLength={1024} required disabled={busy}/></label>
   {mode!=="begin"&&<label className="block text-xs font-semibold text-[#2F151B]">{mode==="disable"?"Authenticator or unused recovery code":"Six-digit authenticator code"}<input className={input} value={code} onChange={e=>setCode(e.target.value)} autoComplete="one-time-code" maxLength={80} required disabled={busy}/></label>}
   {mode==="disable"&&<p className="text-xs text-stone-600">This will sign out all devices. Your password remains available.</p>}
   {error&&<p role="alert" className="text-sm text-[#800020]">{error}</p>}
   <div className="flex flex-wrap justify-end gap-2"><PremiumButton type="button" variant="ghost" size="sm" disabled={busy} onClick={cancel}>Cancel</PremiumButton><PremiumButton type="submit" size="sm" loading={busy}>{mode==="begin"?"Continue":mode==="confirm"?"Enable":"Confirm turn off"}</PremiumButton></div>
  </form>}
  {mode==="codes"&&<div className="space-y-3 rounded-xl border border-[#EEDFE3] p-3" role="status"><h4 className="flex items-center gap-2 font-semibold"><KeyRound className="size-4 text-[#800020]"/>Save your recovery codes</h4><p className="text-xs text-stone-600">Shown only once. Each code can be used once. Store them somewhere private before closing.</p><div className="grid gap-2 sm:grid-cols-2">{codes.map(v=><code key={v} className="break-all rounded-lg bg-[#FCF8F9] p-2 text-xs">{v}</code>)}</div><div className="flex flex-wrap justify-end gap-2"><PremiumButton type="button" size="sm" variant="outline" onClick={download}>Download codes</PremiumButton><PremiumButton type="button" size="sm" onClick={cancel}>I’ve saved them</PremiumButton></div></div>}
  {(info.phoneLoginEnabled||info.verifiedPhoneLastFour)&&<div className="flex items-center gap-3 border-t border-[#EEDFE3] pt-3"><span className="rounded-xl bg-[#F9ECEF] p-2 text-[#800020]"><Phone className="size-5"/></span><div><p className="text-sm font-semibold">Verified phone sign-in</p><p className="text-xs text-stone-600">{info.verifiedPhoneLastFour?`Number ending ${info.verifiedPhoneLastFour} is verified.`:"New number verification is not enabled yet. Existing contact numbers are not login credentials."}</p></div></div>}
 </section>;
}
