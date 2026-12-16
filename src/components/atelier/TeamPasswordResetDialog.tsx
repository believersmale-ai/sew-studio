"use client";

import { useRef, useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { apiPost, apiErrorMessage } from "@/lib/api";
import type { User } from "@/lib/types";

type ResetResult = { email: string; temporaryPassword: string };

export function TeamPasswordResetDialog({ member, onClose }: { member: User; onClose: () => void }) {
  const [result, setResult] = useState<ResetResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const inFlight = useRef(false);

  async function resetPassword() {
    if (inFlight.current || result) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      // Keep the returned credential only in this dialog, not in the query cache.
      setResult(await apiPost<ResetResult>("/api/auth/team-password-reset", { memberId: member.id }));
    } catch (err) {
      setError(apiErrorMessage(err, "Unable to reset password."));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function copyPassword() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.temporaryPassword);
      setCopied(true);
    } catch {
      setError("Could not copy. Select and copy the password manually.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !inFlight.current && !result) onClose(); }}>
      <DialogContent className="max-w-[calc(100%_-_2rem)] sm:max-w-md" onEscapeKeyDown={(event) => { if (pending || result) event.preventDefault(); }} onPointerDownOutside={(event) => { if (pending || result) event.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-[#800020]" aria-hidden="true" />{result ? "Temporary password created" : "Reset password?"}</DialogTitle>
          <DialogDescription>
            {result ? "Share the temporary password privately with this team member. It will not be displayed again after you close this window." :
              <>Generate a new temporary password for <strong>{member.fullName}</strong>? The old password will stop working, existing sessions will end, and the member will be asked to choose a new password on sign-in.</>}
          </DialogDescription>
        </DialogHeader>
        {result && <div className="space-y-3 rounded-lg border border-[#EEDFE3] bg-[#FAF0F2] p-4">
          <div><p className="text-xs font-medium text-stone-600">Sign-in email</p><p className="break-all text-sm font-medium">{result.email}</p></div>
          <div><p className="text-xs font-medium text-stone-600">Temporary password</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 select-all break-all rounded border bg-white p-2 text-base font-semibold">{result.temporaryPassword}</code>
              <PremiumButton type="button" variant="outline" size="sm" onClick={copyPassword}><Copy className="h-4 w-4" aria-hidden="true" />{copied ? "Copied" : "Copy"}</PremiumButton>
            </div>
          </div>
        </div>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <DialogFooter>
          {result ? <PremiumButton type="button" onClick={onClose}>Done</PremiumButton> : <>
            <PremiumButton type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</PremiumButton>
            <PremiumButton type="button" disabled={pending} onClick={resetPassword}>{pending ? "Resetting…" : "Reset password"}</PremiumButton>
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
