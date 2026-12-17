"use client";
import { useState } from "react";

export function SignOutButton({ returnTo = "/academy" }: { returnTo?: "/academy" | "/academy/learn" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return <><button disabled={busy} onClick={async () => {
    setBusy(true); setError(false);
    try {
      const res = await fetch("/api/academy/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error();
      window.location.assign(returnTo);
    } catch { setError(true); setBusy(false); }
  }} className="min-h-11 px-1 text-sm font-bold text-[#800020] underline disabled:opacity-60">{busy ? "Signing out…" : "Sign out"}</button>{error && <span role="alert" className="block text-sm text-red-800">Could not sign out. Please try again.</span>}</>;
}
