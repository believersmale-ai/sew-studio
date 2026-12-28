"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { BrandMark } from "@/components/atelier/BrandMark";
import { apiPost } from "@/lib/api";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const assisted = searchParams.get("assisted") === "1";
  const [recoveryCode, setRecoveryCode] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!assisted) return;
    const code = new URLSearchParams(window.location.hash.slice(1)).get("code");
    if (code) {
      setRecoveryCode(code);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    } else setRecoveryCode(current => current ?? null);
  }, [assisted]);
  const [mfaRequired,setMfaRequired]=useState(false),[mfaCode,setMfaCode]=useState("");
  useEffect(()=>{if(assisted)return;let active=true;fetch("/api/auth/studio-security",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(info=>{if(active&&info?.recoveryOnly)setMfaRequired(true);}).catch(()=>{});return()=>{active=false;};},[assisted]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState(searchParams.get("error") ? "This reset link is invalid or expired. Request another link." : "");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (assisted && !recoveryCode) {
      setError("Open the original reset link in your email.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      if (assisted) await apiPost("/api/auth/assisted-password-reset", { password, code: recoveryCode });
      else await apiPost("/api/auth/reset-password", { password,...(mfaRequired?{mfaCode}:{}) });
      setMfaCode("");
      setRecoveryCode(null);
      setComplete(true);
    } catch (err) {
      if(err instanceof Error&&/mfa_(required|invalid|throttled|unavailable)/.test(err.message))setMfaRequired(true);setMfaCode("");
      let message="Could not reset password.";if(err instanceof Error){try{message=JSON.parse(err.message.split("—").at(-1)?.trim()||"{}").error||message;}catch{}}setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="w-full max-w-md rounded-lg border border-[#EEDFE3] bg-white p-6 sm:p-8 clean-surface">
      <div className="mb-8 text-center sm:text-left">
          <div className="mb-8 flex items-center justify-center gap-3 sm:justify-start">
            <BrandMark size={44} />
            <span className="font-sans text-xl font-semibold text-[#2F151B]">Sewsiness</span>
          </div>
          <h1 className="font-sans text-[34px] font-semibold leading-none text-[#2F151B]">Choose a new password</h1>
      </div>

      {complete ? (
        <div className="space-y-4">
          <p role="status" className="text-sm text-emerald-800">Your password has been updated.</p>
          <a href="/" className="block rounded-md bg-[#800020] px-4 py-3 text-center text-sm font-medium text-white hover:bg-[#650019]">{assisted ? "Sign in to Studio" : "Continue to studio"}</a>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <label htmlFor="new-password" className="block text-[13px] font-medium text-[#2F151B]">New password</label>
          <div className="relative">
            <LockKeyhole className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 w-full rounded-md border border-[#EEDFE3] pl-10 pr-3 text-sm outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/15" />
          </div>
          <label htmlFor="confirm-password" className="block text-[13px] font-medium text-[#2F151B]">Confirm password</label>
          <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/15" />
          {mfaRequired&&!assisted&&<label className="block text-[13px] font-medium text-[#2F151B]">Authenticator or unused recovery code<input className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm outline-none focus:border-[#800020]" autoComplete="one-time-code" maxLength={80} required value={mfaCode} onChange={e=>setMfaCode(e.target.value)}/></label>}
          {assisted && recoveryCode === null && <p role="alert" className="text-sm text-[#800020]">Open the original reset link in your email.</p>}
          {error && <p role="alert" className="rounded-md border border-[#800020]/20 bg-[#800020]/5 px-3.5 py-2.5 text-sm text-[#800020]">{error}</p>}
          <button disabled={loading || (assisted && !recoveryCode)} className="h-11 w-full rounded-md bg-[#800020] text-sm font-medium text-white hover:bg-[#650019] disabled:opacity-60">
            {loading ? "Updating…" : "Update password"}
          </button>
        </form>
      )}
    </section>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center bg-[#FCF8F9] px-5 py-10 pt-safe pb-safe clean-route">
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
