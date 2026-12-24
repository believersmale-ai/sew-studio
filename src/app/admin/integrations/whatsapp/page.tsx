import type { Metadata } from "next";
import { ArrowLeft, ExternalLink, LockKeyhole, MessageCircle, ShieldCheck } from "lucide-react";
import { adminHasArea } from "@/lib/admin-access";
import { getSystemAdminSession } from "@/lib/db/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "WhatsApp connection", robots: { index: false, follow: false } };

const panel = "rounded-2xl border border-[#EADDE0] bg-white p-5 sm:p-7";
const external = { target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" } as const;

export default async function AdminWhatsAppConnectionPage() {
  // Server-side authorization is mandatory even when the navigation is hidden.
  const admin = await getSystemAdminSession();
  if (!admin || !adminHasArea(admin, "integrations")) {
    return <main className="mx-auto max-w-lg p-6 clean-route">
      <h1 className="text-xl font-semibold">Integration administrator access required</h1>
      <p className="mt-2 text-sm text-slate-600">Ask the main administrator for access to Integrations &amp; keys.</p>
      <a className="mt-4 inline-flex min-h-11 items-center text-[#800020] underline" href="/admin">Back to admin</a>
    </main>;
  }

  return (
    <main className="min-h-dvh bg-[#FAF6F6] px-4 py-7 text-slate-900 sm:px-8 clean-route">
      <div className="mx-auto max-w-3xl space-y-5">
        <a href="/admin/integrations" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#800020]"><ArrowLeft className="size-4" aria-hidden="true" /> Integrations &amp; keys</a>
        <header>
          <p className="text-xs font-semibold text-[#85563A]">Platform • Messaging</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">WhatsApp connection</h1>
          <p className="mt-2 text-sm text-slate-600">Link the official Sewsiness WhatsApp Business number for future studio alerts.</p>
        </header>

        <section className={panel} aria-labelledby="whatsapp-provider">
          <div className="flex items-start gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#F8E9EE] text-[#800020]"><MessageCircle className="size-5" aria-hidden="true" /></div>
            <div className="min-w-0 flex-1">
              <h2 id="whatsapp-provider" className="text-lg font-semibold">iZap · WhatsApp Business</h2>
              <p className="mt-1 break-all text-sm text-slate-600">Company workspace: sewsinessapp@gmail.com</p>
              <p className="mt-1 text-sm font-semibold">+233 54 097 6290</p>
            </div>
          </div>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-[#FAF6F6] p-3">
              <dt className="text-xs font-medium text-slate-500">Connection status</dt>
              <dd className="mt-1 text-sm font-semibold text-[#85563A]">Verify in iZap</dd>
              <dd className="mt-1 text-xs text-slate-600">Sewsiness cannot yet verify the iZap connection directly.</dd>
            </div>
            <div className="rounded-xl bg-[#FAF6F6] p-3">
              <dt className="text-xs font-medium text-slate-500">Automated alerts via iZap</dt>
              <dd className="mt-1 text-sm font-semibold text-slate-700">Not configured</dd>
              <dd className="mt-1 text-xs text-slate-600">Provider integration and approved templates are still required.</dd>
            </div>
          </dl>
          <a href="https://dash.izap.ai/login" {...external} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#800020] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#650019] sm:w-auto">Connect WhatsApp in iZap <ExternalLink className="size-4" aria-hidden="true" /></a>
          <p className="mt-2 text-xs text-slate-500">Opens the official provider sign-in in a new tab. No messages are sent from this page.</p>
        </section>

        <section className={panel} aria-labelledby="whatsapp-setup">
          <h2 id="whatsapp-setup" className="text-lg font-semibold">Connect the existing number</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-slate-700">
            <li>Sign in to the Sewsiness-owned iZap workspace. Choose Connect WhatsApp and continue to Meta with an authorised Facebook profile.</li>
            <li>Select or create the company-owned business portfolio. Select the existing WhatsApp Business app number above; use the option to keep using the app.</li>
            <li>The number owner opens the official Facebook Business message in WhatsApp Business and follows its connection and verification prompts. Enter verification codes only in the official setup flow.</li>
            <li>Review permissions and decline past chat-history sharing if offered. Confirm only when the owner accepts the displayed changes. Keep the app installed and do not delete the account.</li>
            <li>Return to iZap and verify that the exact number is connected. Automated studio alerts must remain off until the provider and template are tested separately.</li>
          </ol>
          <p className="mt-4 rounded-lg border border-[#EADDE0] bg-[#FAF6F6] p-3 text-xs leading-relaxed text-slate-600">Connecting to the business platform can affect broadcast lists, disappearing messages, view-once messages, live location and linked devices. Review the provider consent screen before continuing.</p>
          <a href="https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users" {...external} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#800020] underline">Official Meta connection guide <ExternalLink className="size-4 shrink-0" aria-hidden="true" /></a>
        </section>

        <section className={panel} aria-labelledby="whatsapp-access">
          <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-[#800020]" aria-hidden="true" /><h2 id="whatsapp-access" className="text-lg font-semibold">Administrator access</h2></div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">The CEO retains ownership. In Meta Business Suite, open Settings → People, invite the authorised administrator and assign only the WhatsApp business asset and permissions needed. iZap membership is separate and subject to the company plan.</p>
          <a href="https://business.facebook.com/" {...external} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#800020] underline">Open Meta Business Suite <ExternalLink className="size-4" aria-hidden="true" /></a>
          <div className="mt-3 flex gap-2 border-t border-[#EADDE0] pt-3 text-xs leading-relaxed text-slate-600"><LockKeyhole className="mt-0.5 size-4 shrink-0 text-[#800020]" aria-hidden="true" />Never share passwords, verification codes or API tokens in this portal. The email reminder service remains separate.</div>
        </section>
      </div>
    </main>
  );
}
