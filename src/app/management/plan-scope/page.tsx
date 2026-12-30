import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { enabled, overview, readCookie } from "@/lib/business/server";
import { proposedScopePreviewEnabled } from "@/lib/proposed-plan-scope";
import { PlanScopePreview } from "./PlanScopePreview";
import "./plan-scope.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sewsiness | Proposed plan scope", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function Page() {
  // Disabled separately by default. Do not add a public link or authorize
  // from studio/admin cookies; only the existing business session may view.
  if (!enabled() || !proposedScopePreviewEnabled(process.env.SEW_PLAN_SCOPE_PREVIEW_ENABLED)) notFound();
  const requestHeaders = await headers();
  if (requestHeaders.get("sec-fetch-site") === "cross-site") notFound();
  const request = new Request("https://www.sewsiness.com/management/plan-scope", {headers: requestHeaders});
  const raw = readCookie(request);
  if (!raw) notFound();
  // Reuse the business portal's server-side account and session verification.
  // None of the overview's business records are sent to the preview component.
  let authorized = false;
  try { authorized = Boolean(await overview(raw)); } catch { authorized = false; }
  if (!authorized) notFound();
  return <PlanScopePreview />;
}
