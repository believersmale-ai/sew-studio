import type { Metadata } from "next";
import { getSystemAdminSession } from "@/lib/db/session";
import { adminHasArea } from "@/lib/admin-access";
import { AcademyAdmin } from "./AcademyAdmin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Academy", robots: { index: false, follow: false } };

export default async function AcademyAdminPage() {
  const admin = await getSystemAdminSession();
  const author = !!admin && adminHasArea(admin, "academy");
  const coordinator = !!admin && adminHasArea(admin, "trainings");
  const assessor = !!admin && adminHasArea(admin, "academy_assessor");
  if (!admin || (!author && !coordinator && !assessor)) return (
    <main className="mx-auto max-w-lg p-6 text-center clean-route">
      <h1 className="text-xl font-semibold">Academy access required</h1>
      <a href="/admin" className="mt-4 inline-block rounded-lg bg-[#800020] px-4 py-3 text-white">Back to admin sign-in</a>
    </main>
  );
  const links = [
    ...(admin.isSuper ? [{ href: "/admin/academy/staff", label: "Academy staff", detail: "Create accounts and manage roles" }] : []),
    ...(author ? [
      { href: "/admin/academy/curriculum", label: "Official curriculum", detail: "Programmes and recommendations" },
      { href: "/admin/academy/materials", label: "Private learning library", detail: "Training materials and publications" },
      { href: "/admin/academy/assessments", label: "Official assessments", detail: "Assessment creation and schedules" },
    ] : []),
    ...(assessor ? [{ href: "/admin/academy/assessments/moderation", label: "Assessment moderation", detail: "Review pending grades and evidence" }] : []),
    ...(coordinator ? [
      { href: "/admin/trainings/interest", label: "Training admissions", detail: "Applications, allocations and attendance" },
      { href: "/admin/trainings", label: "Training sessions", detail: "Schedule and administer public sessions" },
    ] : []),
  ];
  const management = <nav aria-label="Academy management" className="divide-y divide-[#E4DEDD]">{links.map(link => <a key={link.href} href={link.href} className="block min-h-11 py-3 hover:text-[#800020]"><span className="block text-sm font-semibold text-[#800020]">{link.label}</span><span className="mt-1 block text-xs text-stone-600">{link.detail}</span></a>)}</nav>;
  if(author) return <AcademyAdmin management={management}/>;
  return <>
    <section className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
      {!author && <><a href="/admin" className="text-sm font-medium text-[#800020]">← Back to admin</a><h1 className="mt-3 text-2xl font-semibold text-[#351322]">Academy workspace</h1></>}
      <nav aria-label="Academy management" className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {links.map(link => <a key={link.href} href={link.href} className="rounded-lg border border-[#E4DEDD] bg-white p-3 hover:border-[#800020]">
          <span className="block text-sm font-semibold text-[#800020]">{link.label}</span><span className="mt-1 block text-xs text-stone-600">{link.detail}</span>
        </a>)}
      </nav>
    </section>
  </>;
}
