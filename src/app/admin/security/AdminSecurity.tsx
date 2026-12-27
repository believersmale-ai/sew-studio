"use client";
import {useEffect,useState} from "react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
type Status={enabled:boolean;canEnroll:boolean};
export function AdminSecurity(){
 const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 const [password,setPassword]=useState(""),[code,setCode]=useState(""),[secret,setSecret]=useState(""),[recovery,setRecovery]=useState<string[]>([]);
 useEffect(()=>{apiGet<Status>("/api/admin-auth/mfa").then(setStatus).catch(e=>setError(apiErrorMessage(e,"Security settings are unavailable.")));},[]);
 async function submit(e:React.FormEvent){
  e.preventDefault();if(loading||!status)return;
  const action=status.enabled?"disable":secret?"confirm":"begin";
  if(action==="disable"&&!window.confirm("Disable two-step verification and sign out all devices?"))return;
  setLoading(true);setError("");
  try{
   const result=await apiPost<{secret?:string;recoveryCodes?:string[];disabled?:boolean}>("/api/admin-auth/mfa",{action,password,code});
   setPassword("");setCode("");
   if(result.secret)setSecret(result.secret);
   if(result.recoveryCodes){setSecret("");setRecovery(result.recoveryCodes);setStatus({...status,enabled:true});}
   if(result.disabled)window.location.assign("/admin");
  }catch(e){setError(apiErrorMessage(e,"Unable to change security settings."));}
  finally{setLoading(false);}
 }
 return <main className="mx-auto min-h-dvh max-w-xl space-y-5 px-5 py-8 text-[#351322]">
  <a href="/admin" className="text-sm text-[#800020] underline">Back to administration</a>
  <h1 className="text-2xl font-semibold">Account security</h1>
  <p className="text-sm">Two-step verification adds an authenticator code to administrator sign-in. It is optional.</p>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {recovery.length>0?<section className="space-y-3 rounded-xl border p-4" aria-label="Recovery codes"><h2 className="font-semibold">Save your recovery codes now</h2><p className="text-sm">Each code works once. Store them offline in a safe place. These codes cannot be retrieved later. Losing all of them and your authenticator may prevent access.</p><ul className="space-y-1 font-mono text-xs break-all">{recovery.map((c,i)=><li key={i}>{c}</li>)}</ul><button className="rounded-lg bg-[#800020] px-4 py-3 text-white" type="button" onClick={()=>setRecovery([])}>I have saved my codes</button></section>:
  status&&<section className="rounded-xl border p-4 space-y-4">
   <p className="font-semibold">Two-step verification: {status.enabled?"Enabled":"Disabled"}</p>
   {!status.enabled&&!status.canEnroll?<p className="text-sm">New enrollment is not available yet.</p>:<form onSubmit={submit} className="space-y-4">
    {secret&&<div><p className="text-sm">Add this setup key manually to an authenticator app (time-based, six digits, 30 seconds). Confirm within ten minutes.</p><p className="mt-2 break-all rounded-md bg-stone-100 p-3 font-mono text-sm select-all">{secret}</p></div>}
    <label className="block text-sm">Current password<input className="block mt-1 h-12 w-full rounded-lg border px-3" value={password} type="password" autoComplete="current-password" onChange={e=>setPassword(e.target.value)} required/></label>
    {(secret||status.enabled)&&<label className="block text-sm">{secret?"Authenticator code":"Fresh authenticator or recovery code"}<input className="block mt-1 h-12 w-full rounded-lg border px-3" value={code} autoComplete="one-time-code" maxLength={80} onChange={e=>setCode(e.target.value)} required/></label>}
    <button className="rounded-lg bg-[#800020] px-4 py-3 text-white disabled:opacity-60" disabled={loading}>{loading?"Working…":status.enabled?"Disable two-step verification":secret?"Verify and enable":"Set up two-step verification"}</button>
   </form>}
  </section>}
 </main>;
}
