"use client";

import { useEffect,useState } from "react";
import { Fingerprint } from "lucide-react";
import GoogleIcon from "../GoogleIcon";
import { browserSupportsWebAuthn,startAuthentication,startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON,PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { PremiumButton } from "./PremiumButton";

const PATH="/api/auth/alternative";
function availableBrowser(){
  const native=(window as Window & {Capacitor?:{isNativePlatform?:()=>boolean}}).Capacitor?.isNativePlatform?.();
  return window.location.origin==="https://www.sewsiness.com" && !native && !/; wv\)|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
}
type Status={google:boolean;passkeys:boolean;linked?:boolean;googleCurrent?:boolean;keys?:{id:string;createdAt:string;lastUsedAt:string|null;current:boolean}[]};
async function status(manage=false):Promise<Status>{
  const r=await fetch(PATH+(manage?"?manage=1":""),{cache:"no-store"});
  if(!r.ok)throw new Error("Unavailable");
  return r.json();
}
async function post(body:Record<string,unknown>){
  const r=await fetch(PATH,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
  if(!r.ok)throw new Error("Unavailable");
  return r.json();
}
function googleRedirect(url: unknown){
  if(typeof url!=="string")throw new Error("Unavailable");
  const target=new URL(url);
  if(target.origin!=="https://accounts.google.com" || target.pathname!=="/o/oauth2/v2/auth")throw new Error("Unavailable");
  window.location.assign(target.href);
}
export function AlternativeSignIn({disabled=false}:{disabled?:boolean}){
  const [flags,setFlags]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    if(!availableBrowser())return;
    let active=true;
    status().then(s=>{if(active)setFlags(s);}).catch(()=>{});
    return()=>{active=false;};
  },[]);
  const passkey=flags?.passkeys && browserSupportsWebAuthn();
  if(!flags?.google&&!passkey)return null;
  async function run(google:boolean){
    setBusy(true);setError("");
    try{
      if(google){googleRedirect((await post({action:"google-login"})).url);return;}
      const start=await post({action:"passkey-login"}) as {state:string;options:PublicKeyCredentialRequestOptionsJSON};
      const response=await startAuthentication({optionsJSON:start.options});
      const result=await post({action:"passkey-login-finish",state:start.state,response});
      window.location.assign(result.mfaRequired?"/app?signin=mfa-required":"/app");
    }catch{setError("Sign-in could not be completed. Try again or use your password.");setBusy(false);}
  }
  const style="min-h-11 w-full rounded-xl border border-[#E8DADD] bg-white px-3 text-sm font-medium text-[#2F151B] hover:bg-[#FCF5F6] disabled:opacity-60";
  return <div className="mt-4 space-y-2">
    <div className="flex items-center gap-3 text-xs text-stone-500 max-sm:text-white"><span className="h-px flex-1 bg-[#E8DADD] max-sm:bg-white/30"/>or<span className="h-px flex-1 bg-[#E8DADD] max-sm:bg-white/30"/></div>
    {flags?.google&&<button type="button" className={style+" flex items-center justify-center gap-2"} disabled={busy||disabled} onClick={()=>void run(true)}><GoogleIcon className="size-5"/>Continue with Google</button>}
    {passkey&&<button type="button" className={style+" flex items-center justify-center gap-2"} disabled={busy||disabled} onClick={()=>void run(false)}><Fingerprint className="size-5" aria-hidden/>Sign in with a passkey</button>}
    <p className="text-xs text-stone-500 max-sm:text-white/85">Set up these sign-in methods first in your profile.</p>
    {error&&<p role="alert" className="rounded-lg bg-white px-3 py-2 text-sm text-[#800020]">{error}</p>}
  </div>;
}
export function AlternativeSignInSettings(){
  const [info,setInfo]=useState<Status|null>(null),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  useEffect(()=>{
    if(!availableBrowser())return;
    let active=true;
    status(true).then(s=>{if(active)setInfo(s);}).catch(()=>{});
    return()=>{active=false;};
  },[]);
  if(!info?.google&&!info?.passkeys&&!info?.keys?.length)return null;
  const passkeySupported=browserSupportsWebAuthn();
  async function run(action:string,id?:string){
    if(!password||busy)return;
    setBusy(true);setMessage("");
    try{
      const start=await post({action,password,id});
      setPassword("");
      if(action==="google-link"){googleRedirect(start.url);return;}
      if(action==="passkey-enroll"){
        const options=start.options as PublicKeyCredentialCreationOptionsJSON;
        const response=await startRegistration({optionsJSON:options});
        await post({action:"passkey-enroll-finish",state:start.state,response});
      }
      setInfo(await status(true));setMessage("Sign-in settings updated.");
    }catch{setPassword("");setMessage("Could not update the sign-in method. Check your current password and try again.");}
    finally{setBusy(false);}
  }
  return <section className="mt-5 space-y-3 border-t border-[#EEDFE3] pt-5">
    <h3 className="text-sm font-semibold text-[#2F151B]">Faster sign-in</h3>
    <p className="text-sm text-stone-600">Link Google or add a passkey for fingerprint, face recognition or your device PIN. Sewsiness never receives your fingerprint or face data. Your password and recovery options stay available.</p>
    <label className="block text-xs font-medium text-stone-600">Confirm your current password to make changes
      <input type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy} className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm text-[#2F151B] outline-none focus:border-[#800020]"/>
    </label>
    {info.google&&<div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="text-sm font-medium">Google</p><p className="text-xs text-stone-600">{info.googleCurrent?"Linked":info.linked?"Reconnect after password change":"Not linked"}</p></div>
      <div className="flex flex-wrap gap-2">
      {!info.googleCurrent&&<PremiumButton type="button" size="sm" variant="outline" disabled={!password||busy} onClick={()=>void run("google-link")}>{info.linked?"Reconnect Google":"Link Google"}</PremiumButton>}
      {info.linked&&<PremiumButton type="button" size="sm" variant="outline" disabled={!password||busy} onClick={()=>void run("google-unlink")}>Unlink Google</PremiumButton>}
      </div>
    </div>}
    {(info.passkeys||!!info.keys?.length)&&<div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Passkeys</p><p className="text-xs text-stone-600">{!info.passkeys?"Passkey sign-in is unavailable for this account. You can still remove old passkeys.":passkeySupported?"Use a supported device to set up a passkey.":"Use a supported browser to add a passkey."}</p></div>
      {info.passkeys&&passkeySupported&&<PremiumButton type="button" size="sm" variant="outline" disabled={!password||busy||(info.keys?.length??0)>=10} onClick={()=>void run("passkey-enroll")}>Add passkey</PremiumButton>}</div>
      {info.keys?.map((key,i)=><div className="flex items-center justify-between gap-3 border-t border-[#EEDFE3] pt-2" key={key.id}><div><p className="text-sm font-medium">Passkey {i+1}</p><p className="text-xs text-stone-600">Added {new Date(key.createdAt).toLocaleDateString()}{!key.current?" · Replace after password change":""}</p></div><PremiumButton type="button" size="sm" variant="outline" disabled={!password||busy} onClick={()=>void run("passkey-remove",key.id)}>Remove</PremiumButton></div>)}
    </div>}
    {message&&<p role="status" className="text-sm text-[#650019]">{message}</p>}
  </section>;
}

export function GoogleRegistrationOption({onVerified,disabled=false}:{onVerified:(email:string|null)=>void;disabled?:boolean}){
 const [flag,setFlag]=useState(false),[verified,setVerified]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{if(!availableBrowser())return;let active=true;fetch(PATH+"?signup=1",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{if(active&&data){setFlag(data.googleRegistration===true);if(typeof data.email==="string"){setVerified(data.email);onVerified(data.email);}}}).catch(()=>{});return()=>{active=false;};},[onVerified]);
 if(!flag)return null;
 async function run(){setBusy(true);setMessage("");try{if(verified){await post({action:"google-register-cancel"});setVerified(null);onVerified(null);}else{googleRedirect((await post({action:"google-register"})).url);return;}}catch{setMessage("Could not complete Google verification. Use email registration or try again.");}finally{setBusy(false);}}
 return <div className="mt-3 rounded-xl border border-[#EEDFE3] bg-white p-3">{verified?<div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold text-[#2F151B]">Google email verified</p><p className="break-all text-xs text-stone-600">{verified}</p></div><button type="button" disabled={busy||disabled} className="min-h-11 text-sm font-semibold text-[#800020]" onClick={run}>Use email instead</button></div>:<button type="button" disabled={busy||disabled} onClick={run} className="min-h-11 w-full rounded-lg border border-[#E8DADD] px-3 text-sm font-semibold text-[#2F151B] flex items-center justify-center gap-2"><GoogleIcon className="size-5"/>Continue with Google</button>}<p className="mt-2 text-xs text-stone-600">Complete all studio details and create a password for account recovery.</p>{message&&<p role="alert" className="text-xs text-[#800020]">{message}</p>}</div>;
}
