import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTenant } from "@/lib/db/session";
import { studioScopePreviewAllowed } from "@/lib/proposed-plan-eligibility";
import { PlanSimulation } from "./PlanSimulation";
import "../../management/plan-scope/plan-scope.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {title:"Sewsiness | Studio plan simulation",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Page() {
 const flag = process.env.SEW_STUDIO_PLAN_SCOPE_PREVIEW_ENABLED;
 if (flag !== "1") notFound();
 const requestHeaders = await headers();
 if (requestHeaders.get("sec-fetch-site") === "cross-site") notFound();
 const tenant = await getTenant();
 if (!studioScopePreviewAllowed(flag, process.env.SEW_STUDIO_PLAN_SCOPE_PREVIEW_STUDIO_ID, tenant)) notFound();
 return <PlanSimulation />;
}
