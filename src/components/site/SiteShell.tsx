import Link from "next/link";
import Image from "next/image";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { SkipLink } from "@/components/atelier/clean/SkipLink";
import { SiteFragmentLanding } from "@/components/site/SiteFragmentLanding";
import { EditorialScroll } from "@/components/site/EditorialScroll";
import { MobileMenu } from "@/components/site/MobileMenu";
import motion from "./editorial-motion.module.css";
import { BrandLogo } from "@/components/atelier/BrandMark";
import { loadWebsiteContent } from "@/lib/website-content.server";
import { resolveStudioUrl, type WebsiteContent } from "@/lib/website-content";
import { isExternalHref, resolveSiteNavHref } from "@/lib/site-navigation";
import { studioRegistrationHref } from "@/lib/studio-entry";
import { NewYearGreeting } from "@/components/SeasonalTheme";

const serif = localFont({
  src: [
    { path: "../../fonts/cormorant-garamond/cormorant-garamond-latin-500-normal.woff2", weight: "500" },
    { path: "../../fonts/cormorant-garamond/cormorant-garamond-latin-600-normal.woff2", weight: "600" },
    { path: "../../fonts/cormorant-garamond/cormorant-garamond-latin-700-normal.woff2", weight: "700" },
  ], variable: "--font-serif", display: "swap",
});
const sans = localFont({
  src: [
    { path: "../../fonts/plus-jakarta-sans/plus-jakarta-sans-latin-400-normal.woff2", weight: "400" },
    { path: "../../fonts/plus-jakarta-sans/plus-jakarta-sans-latin-500-normal.woff2", weight: "500" },
    { path: "../../fonts/plus-jakarta-sans/plus-jakarta-sans-latin-600-normal.woff2", weight: "600" },
    { path: "../../fonts/plus-jakarta-sans/plus-jakarta-sans-latin-700-normal.woff2", weight: "700" },
  ], variable: "--font-sans-site", display: "swap",
});

export const heading = "font-[family-name:var(--font-serif)] tracking-tight";
export const eyebrow = "text-xs font-bold uppercase tracking-[0.22em] text-[#800020]";

/** A link that opens external addresses normally and keeps site paths client-side. */
function NavLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  href = resolveSiteNavHref(href);
  return isExternalHref(href)
    ? <a href={href} className={className} target="_blank" rel="noopener noreferrer">{children}</a>
    : href.includes("#") ? <a href={href} className={className}>{children}</a> : <Link href={href} className={className}>{children}</Link>;
}

function SiteHeader({ content, editorialHome = false }: { content: WebsiteContent; editorialHome?: boolean }) {
  const { site, nav, contact } = content;
  // Only the approved homepage header is compacted. Retain every configured
  // item in the mobile navigation and the desktop More disclosure.
  const items = [...nav.items.filter(item => item.href !== "/ready-to-wear" && item.href !== "/verify-certificate"), {href:"/ready-to-wear",label:"Ready to Wear"}, {href:"/verify-certificate",label:"Verify certificate"}];
  const primaryHrefs = ["/#app", "/academy", "/ready-to-wear", "/#products", "/our-story"];
  const primary = primaryHrefs.flatMap(href => items.filter(item => resolveSiteNavHref(item.href) === href));
  const other = items.filter(item => !primaryHrefs.includes(resolveSiteNavHref(item.href)));
  const studioUrl = resolveStudioUrl(site);
  const mainNavClass = "inline-flex min-h-11 items-center text-[13px] font-semibold text-[#35121D] underline-offset-8 transition hover:text-[#800020] hover:underline focus-visible:outline-[#800020]";
  return (
    <header className={`sticky top-0 z-40 border-b border-[#eadde0] ${editorialHome ? "bg-[#FAF6EF]" : "bg-white"} shadow-[0_3px_16px_rgba(53,18,29,.05)]`}>
      <div className="bg-[#35121D] text-white"><div className="mx-auto flex min-h-9 max-w-7xl items-center justify-between gap-x-2 px-3 py-1 text-[11px] sm:gap-x-4 sm:px-8 sm:text-xs"><span className="min-w-0 max-w-[64%] text-[#E6C58D] sm:max-w-none">{site.line}</span><div className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 sm:gap-x-4">{contact.generalEmail && <a className="hidden hover:underline sm:inline" href={`mailto:${contact.generalEmail}`}>{contact.generalEmail}</a>}{contact.whatsappLink && <a className="hover:underline" href={contact.whatsappLink}>WhatsApp</a>}<a className="hover:underline" href="/#contact">Contact</a></div></div></div>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:h-[72px] sm:gap-4 sm:px-8">
        <Link href="/" aria-label={`${site.name} home`} className="shrink-0"><BrandLogo width={116} className="!w-[108px] sm:!w-[124px]" /></Link>
        <nav aria-label="Main navigation" className="hidden min-w-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 xl:flex">
          {(editorialHome ? primary : items).map(item => <NavLink key={`${item.href}-${item.label}`} href={item.href} className={mainNavClass}>{item.label}</NavLink>)}
          {editorialHome && other.length > 0 && <details className="group relative"><summary className={`${mainNavClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>More ▾</summary><div className="absolute right-0 top-full min-w-40 border border-[#E7D8CE] bg-[#FAF6EF] p-2 shadow-lg">{other.map(item => <NavLink key={`${item.href}-${item.label}`} href={item.href} className={`${mainNavClass} !flex px-3`}>{item.label}</NavLink>)}</div></details>}
        </nav>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {editorialHome && <>
            <a href={studioUrl} className="hidden min-h-11 items-center text-sm font-semibold text-[#35121D] hover:underline xl:inline-flex">{nav.enterLabelShort}</a>
            <a href={studioRegistrationHref(studioUrl)} className="inline-flex min-h-11 items-center rounded-[3px] bg-[#800020] px-3 text-xs font-bold text-white hover:bg-[#650019] sm:px-4 sm:text-sm">Start free</a>
          </>}
          <MobileMenu items={[...items,{href:"/ready-to-wear/track",label:"Track my order"},...(editorialHome ? [{href:studioUrl,label:nav.enterLabelShort}] : [])]} />
        </div>
      </div>
      <span aria-hidden="true" data-editorial-progress className={motion.progress} />
    </header>
  );
}

const footerItem = "flex min-h-11 min-w-0 items-center py-2 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3d097]";
const trackOrderHref = "/ready-to-wear/track";

function FooterExplore({ compact = false }: { compact?: boolean }) {
  return (
    <nav aria-label="Footer navigation" className={`grid gap-x-3 text-sm text-white/80 ${compact ? "grid-cols-2 pb-2" : "mt-2 grid-cols-1"}`}>
      <Link className={footerItem} href="/our-story">Our story</Link>
      <a className={footerItem} href="/#app">The platform</a>
      <Link className={footerItem} href="/academy">Free Academy</Link>
      <Link className={footerItem} href="/verify-certificate">Verify certificate</Link>
      <Link className={footerItem} href="/ready-to-wear">Ready to Wear</Link>
      {!compact && <Link className={footerItem} href={trackOrderHref}>Track my order</Link>}
      <a className={footerItem} href="/#products">Resources</a>
    </nav>
  );
}

function FooterContact({ contact, compact = false }: { contact: WebsiteContent["contact"]; compact?: boolean }) {
  return (
    <div className={`flex flex-col text-sm text-white/80 ${compact ? "pb-2" : "mt-2"}`}>
      {contact.generalEmail && <a className={`${footerItem} [overflow-wrap:anywhere]`} href={`mailto:${contact.generalEmail}`}>{contact.generalEmail}</a>}
      {contact.supportEmail && <a className={`${footerItem} [overflow-wrap:anywhere]`} href={`mailto:${contact.supportEmail}`}>{contact.supportEmail}</a>}
      {contact.whatsappLink && (!compact || contact.whatsappDisplay) && (
        <a className={`${footerItem} flex-wrap gap-x-2`} href={contact.whatsappLink}>
          <span>WhatsApp</span>{contact.whatsappDisplay && <span className="whitespace-nowrap tabular-nums">{contact.whatsappDisplay}</span>}
        </a>
      )}
      {contact.community && <a className={footerItem} href={contact.community}>WhatsApp community</a>}
    </div>
  );
}

function FooterDisclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details name="sewsiness-mobile-footer" className="group border-t border-white/15">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3d097] [&::-webkit-details-marker]:hidden">
        {label}
        <span aria-hidden="true" className="text-lg font-normal text-[#f3d097] group-open:hidden">+</span>
        <span aria-hidden="true" className="hidden text-lg font-normal text-[#f3d097] group-open:inline">−</span>
      </summary>
      {children}
    </details>
  );
}

function FooterLegal({ siteName }: { siteName: string }) {
  return (
    <div className="border-t border-white/15 text-xs leading-5 text-white/70 sm:mt-8">
      <div className="flex min-w-0 items-center justify-between gap-x-3">
        <p className="min-w-0 leading-4 sm:py-2 sm:leading-5">© {new Date().getFullYear()} {siteName}<span className="hidden sm:inline">. All rights reserved.</span></p>
        <nav aria-label="Legal links" className="flex shrink-0 gap-3 sm:gap-5"><Link className={footerItem} href="/privacy">Privacy</Link><Link className={footerItem} href="/terms">Terms</Link></nav>
      </div>
      <div data-developer-credit className="flex min-w-0 items-center justify-center gap-3 border-t border-white/10 py-2.5 sm:gap-4 sm:py-4">
        <Image src="/brand/bmle-tech-invoice-logo.jpg" width={374} height={114} alt="" unoptimized className="h-auto w-[88px] shrink-0 rounded bg-white p-1 sm:w-[104px]" />
        <p className="min-w-0 text-[11px] leading-4 text-white/75 sm:text-xs sm:leading-[18px]">Designed and developed by <strong className="block text-xs font-semibold text-white sm:text-sm">BMLE Tech</strong></p>
      </div>
    </div>
  );
}

function SiteFooter({ content }: { content: WebsiteContent }) {
  const { site, contact, footer, nav } = content;
  const studioUrl = resolveStudioUrl(site);
  const hasContactDetails = Boolean(contact.generalEmail || contact.supportEmail || contact.community || (contact.whatsappLink && contact.whatsappDisplay));
  return (
    <footer className="border-t-[3px] border-t-[#C79A45] bg-[#260711] text-white">
      <div className="px-4 pt-4 sm:hidden">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Link href="/" aria-label={`${site.name} home`} className="inline-flex min-h-11 shrink-0 items-center rounded-md bg-white px-1.5"><BrandLogo width={78} eager={false} /></Link>
          <a href={studioUrl} className={`${footerItem} max-w-full break-words text-sm font-semibold text-[#f3d097] underline-offset-4 hover:underline`}>{nav.enterLabelShort}</a>
        </div>
        <nav aria-label="Footer shortcuts" className="mt-1 flex flex-wrap gap-x-5 text-sm text-white/80">
          <Link className={footerItem} href={trackOrderHref}>Track my order</Link>
          {contact.whatsappLink && <a className={footerItem} href={contact.whatsappLink}>WhatsApp</a>}
        </nav>
        <FooterDisclosure label="Explore"><FooterExplore compact /></FooterDisclosure>
        {hasContactDetails && <FooterDisclosure label="Contact"><FooterContact contact={contact} compact /></FooterDisclosure>}
        <FooterLegal siteName={site.name} />
      </div>
      <div className="mx-auto hidden max-w-7xl px-8 pt-12 sm:block">
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-8">
          <div className="col-span-2 min-w-0 md:col-span-1">
            <div className="inline-flex rounded-lg bg-white px-2 py-1.5"><BrandLogo width={116} eager={false} /></div>
            <p className="mt-3 max-w-sm text-sm leading-6 text-white/75">{site.line}.{footer.blurb ? ` ${footer.blurb}` : ""}</p>
            <a href={studioUrl} className={`${footerItem} mt-2 inline-flex text-sm font-semibold text-[#f3d097] underline underline-offset-4`}>{nav.enterLabel}</a>
          </div>
          <div className="min-w-0">
            <h2 className="text-xs font-bold uppercase tracking-[.14em] text-[#e5bd83]">Explore</h2>
            <FooterExplore />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs font-bold uppercase tracking-[.14em] text-[#e5bd83]">Get in touch</h2>
            <FooterContact contact={contact} />
          </div>
        </div>
        <FooterLegal siteName={site.name} />
      </div>
    </footer>
  );
}

/** Wraps a public page with the header and footer. Content comes from the admin-editable website settings. */
export async function SiteShell({ children, editorialHome = false }: { children: ReactNode; editorialHome?: boolean }) {
  const content = await loadWebsiteContent();
  return <div className={`${serif.variable} ${sans.variable} public-site-shell min-h-dvh bg-[#FCF8F5] font-[family-name:var(--font-sans-site)] text-[#2F151B] antialiased`}><SkipLink target="main" /><SiteFragmentLanding /><EditorialScroll /><SiteHeader content={content} editorialHome={editorialHome} /><NewYearGreeting variant="site" /><div id="main" role="main" tabIndex={-1} className="outline-none">{children}</div><SiteFooter content={content} /></div>;
}

export async function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const { site } = await loadWebsiteContent();
  return <SiteShell><article className="mx-auto max-w-3xl px-5 py-10 sm:py-20"><p className={eyebrow}>{site.name} / Legal</p><h1 className={`${heading} mt-3 text-[clamp(2rem,5vw,3rem)] break-words font-semibold`}>{title}</h1><p className="mt-3 text-sm text-[#80666D]">Last updated {site.lastUpdated}</p><div className="mt-10 space-y-8 text-[.97rem] leading-8 text-[#5f4b50] [&_a]:font-semibold [&_a]:text-[rgb(128,0,32)] [&_a]:underline [&_h2]:font-[family-name:var(--font-serif)] [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-[rgb(128,0,32)] [&_h2+*]:mt-3 [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">{children}</div></article></SiteShell>;
}
