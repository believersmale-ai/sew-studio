"use client";

import { useState } from "react";
import { apiErrorMessage, apiGet, apiPost } from "@/lib/api";

type Preview = { revision: string; rows: Array<{ id: string; name: string; registered: string; previous: string; proposed: string }> };
const path = "/api/admin/trial-alignment";
const date = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value));

export function TrialAlignment({ onChanged }: { onChanged: () => void }) {
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function review() {
    setBusy(true);
    setPreview(undefined);
    setMessage("");
    try { setPreview(await apiGet<Preview>(path)); }
    catch (error) { setMessage(apiErrorMessage(error, "Could not preview trial dates.")); }
    finally { setBusy(false); }
  }
  async function apply() {
    if (!preview?.rows.length || busy || !window.confirm(`Apply the reviewed expiry dates to ${preview.rows.length} studios?`)) return;
    setBusy(true);
    try {
      const result = await apiPost<{ count: number }>(path, { revision: preview.revision, confirm: true });
      setMessage(`Updated ${result.count} trial dates.`);
      onChanged();
    } catch (error) { setMessage(apiErrorMessage(error, "Could not correct trial dates. Preview again before retrying.")); }
    finally { setPreview(undefined); setBusy(false); }
  }
  return <details className="mb-4 rounded-xl border bg-white p-4 clean-disclosure">
    <summary className="cursor-pointer font-semibold text-[#800020]">Align trials to registration</summary>
    <div className="mt-3 space-y-3">
      <p className="text-sm">Set eligible trials to exactly three calendar months from studio registration. Preview longer and shorter trials first. Paid, suspended, expired, and immediately expiring studios are left unchanged.</p>
      <button type="button" className="min-h-11 rounded border px-3" disabled={busy} onClick={() => void review()}>Preview trial dates</button>
      {preview && (preview.rows.length ? <>
        <ul className="divide-y rounded border px-3 text-sm" aria-label="Proposed trial corrections">
          {preview.rows.map(row => <li key={row.id} className="py-3">
            <strong>{row.name}</strong>
            <p>Registered: {date(row.registered)} GMT</p>
            <p>Current expiry: {date(row.previous)} GMT</p>
            <p>Corrected expiry: {date(row.proposed)} GMT ({Date.parse(row.proposed) > Date.parse(row.previous) ? "more time" : "less time"})</p>
          </li>)}
        </ul>
        <button type="button" className="min-h-11 rounded bg-[#800020] px-4 text-white" disabled={busy} onClick={() => void apply()}>Apply reviewed dates</button>
      </> : <p role="status">No eligible trial dates need correcting.</p>)}
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  </details>;
}
