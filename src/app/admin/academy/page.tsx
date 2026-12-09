import type { Metadata } from "next";
import { AcademyAdmin } from "./AcademyAdmin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Academy", robots: { index: false, follow: false } };

export default function AcademyAdminPage() {
  return <><div className="mx-auto max-w-6xl px-6 pt-4"><a href="/admin/academy/curriculum" className="inline-flex rounded-lg bg-[#800020] px-4 py-3 text-sm font-semibold text-white">Official apprenticeship curriculum</a></div><><div className="mx-auto max-w-6xl px-6 pt-4"><a href="/admin/academy/materials" className="inline-flex rounded-lg bg-[#800020] px-4 py-3 text-white">Private learning library</a></div><div className="mx-auto max-w-6xl px-6 pt-4"><a href="/admin/academy/assessments" className="text-[#800020] underline">Official assessments</a></div><AcademyAdmin /></></>;
}
