import type { Metadata } from "next";
import { getSystemAdminSession } from "@/lib/db/session";
import { AcademyStaffAdmin } from "./AcademyStaffAdmin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Academy staff", robots: { index: false, follow: false } };

export default async function AcademyStaffPage() {
  const admin = await getSystemAdminSession();
  if (!admin?.isSuper) return <main className="mx-auto max-w-lg p-6 clean-route"><h1 className="text-xl font-semibold">Main administrator access required</h1><a className="mt-4 inline-block text-[#800020] underline" href="/admin">Back to admin</a></main>;
  return <AcademyStaffAdmin />;
}
