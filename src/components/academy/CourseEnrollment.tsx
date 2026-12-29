"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CleanButton } from "@/components/atelier/clean/WorkspaceUI";

export function CourseEnrollment({ slug }: { slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function enrol() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/academy/courses/${encodeURIComponent(slug)}/enroll`, {
        method: "POST", headers: {"Content-Type":"application/json"}, body: "{}",
      });
      if (!response.ok) throw new Error("Unable to enrol.");
      router.refresh();
    } catch { setError("Unable to enrol. Please try again."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3"><p className="text-sm text-stone-600">Enrol in this Academy course to access its lessons, progress and certificate. This does not enrol your studio or its team.</p>
    <CleanButton disabled={busy} onClick={() => void enrol()}>{busy ? "Enrolling…" : "Enrol in this course"}</CleanButton>
    {error && <p role="alert" className="text-sm text-[#800020]">{error}</p>}
  </div>;
}
