"use client";
import { useState, type FormEvent } from "react";

type Mode = "login" | "register" | "verify";
export default function CustomerPortalPage() {
  const [mode,setMode]=useState<Mode>("login");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [token,setToken]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [signedIn,setSignedIn]=useState(false);
  function changeMode(next:Mode){setMode(next);setPassword("");setToken("");setMessage("");}
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;setBusy(true);setMessage("");
    try{
      const body=mode==="login"?{action:mode,email,password}:mode==="register"?{action:mode,email}:{action:mode,token:token.trim(),password};
      const res=await fetch("/api/customer-portal/auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
      const data=await res.json();
      if(!res.ok){setMessage(res.status===404?"Customer access is not available yet.":data.message||"Unable to continue.");return;}
      if(mode==="register"){changeMode("verify");setMessage(data.message);}
      else if(mode==="verify"){changeMode("login");setMessage("Account verified. Sign in to continue.");}
      else{setPassword("");setSignedIn(true);}
    }catch{setMessage("Connection unavailable. Please try again.");}
    finally{setBusy(false);}
  }
  async function logout(){
    if(busy)return;setBusy(true);
    try{const res=await fetch("/api/customer-portal/auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"logout"})});
      if(!res.ok)throw new Error();setSignedIn(false);changeMode("login");
    }catch{setMessage("Unable to sign out. Please try again.");}finally{setBusy(false);}
  }
  const input="mt-1 min-h-12 w-full rounded-lg border border-[#DCCDD2] bg-white px-3 text-base text-[#351823] focus-visible:outline-2 focus-visible:outline-[#580F2B]";
  return <main className="min-h-dvh bg-[#F8F4F3] px-4 py-8 flex items-center justify-center">
    <section className="w-full max-w-md rounded-2xl border border-[#EADDE0] bg-white p-6 shadow-sm sm:p-9">
      <header className="mb-7 text-center">
        <a href="/" className="inline-block text-3xl font-bold tracking-tight text-[#580F2B]">Sewsiness</a>
        <div className="mx-auto my-3 h-0.5 w-12 bg-[#B88A36]"/>
        <h1 className="text-xl font-semibold text-[#351823]">{signedIn?"Customer account":mode==="login"?"Customer sign in":mode==="register"?"Create account":"Verify email"}</h1>
      </header>
      {signedIn?<div className="space-y-4"><p className="text-sm text-[#66535A]">Your account is signed in. Customer order access is not yet available.</p><button disabled={busy} onClick={()=>void logout()} className="min-h-12 w-full rounded-lg bg-[#580F2B] text-white">Sign out</button></div>:
      <form onSubmit={submit} className="space-y-4">
        {mode!=="verify"&&<label className="block text-sm font-medium text-[#351823]">Email address<input className={input} type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>}
        {mode==="verify"&&<label className="block text-sm font-medium text-[#351823]">Verification code<input className={input} autoComplete="one-time-code" required maxLength={43} value={token} onChange={e=>setToken(e.target.value)}/></label>}
        {mode!=="register"&&<label className="block text-sm font-medium text-[#351823]">{mode==="verify"?"Create password":"Password"}<input className={input} type="password" autoComplete={mode==="verify"?"new-password":"current-password"} required minLength={mode==="verify"?12:undefined} maxLength={mode==="verify"?128:1024} value={password} onChange={e=>setPassword(e.target.value)}/>{mode==="verify"&&<span className="mt-1 block text-xs text-[#66535A]">At least 12 characters.</span>}</label>}
        <button disabled={busy} type="submit" className="min-h-12 w-full rounded-lg bg-[#580F2B] px-4 font-semibold text-white disabled:opacity-60">{busy?"Please wait…":mode==="login"?"Sign in":mode==="register"?"Send verification code":"Verify account"}</button>
        <div className="flex flex-wrap justify-center gap-3 text-sm font-medium text-[#580F2B]">
          {mode!=="login"&&<button type="button" disabled={busy} onClick={()=>changeMode("login")} className="min-h-11">Sign in</button>}
          {mode!=="register"&&<button type="button" disabled={busy} onClick={()=>changeMode("register")} className="min-h-11">Create account</button>}
          {mode!=="verify"&&<button type="button" disabled={busy} onClick={()=>changeMode("verify")} className="min-h-11">Enter verification code</button>}
        </div>
      </form>}
      {message&&<p role="status" className="mt-3 rounded-lg bg-[#F8F4F3] p-3 text-sm text-[#351823]">{message}</p>}
      <footer className="mt-5 text-center"><a href="/" className="text-sm text-[#66535A] underline">Back to Sewsiness</a></footer>
    </section>
  </main>;
}
