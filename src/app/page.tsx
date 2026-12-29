import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, BookOpen, ClipboardList, Gem, Layers, LayoutTemplate,
  MessageCircle, Package, PenTool, Ruler, Scissors, Shirt, Store, Users, Target, Eye, Calculator, TrendingUp,
} from "lucide-react";
import { FeaturedAteliers, ShopGatewayPhoto } from "@/components/site/FeaturedAteliers";
import { HomeDisclosure } from "@/components/site/HomeDisclosure";
import { AtelierStory } from "@/components/site/AtelierStory";
import { EditorialPhoto } from "@/components/site/EditorialPhoto";
import { FabricDetails, StudioWorkPhotos } from "@/components/site/OwnerEditorialPhoto";
import motion from "@/components/site/editorial-motion.module.css";
import { ExampleQuote } from "@/components/site/ExampleQuote";
import { SiteShell, heading } from "@/components/site/SiteShell";
import { TrainingSessions } from "@/components/site/TrainingSessions";
import { ContinueLearning } from "@/components/academy/ContinueLearning";
import { listPublishedCoursesStrict } from "@/lib/academy/data";
import {
  CostBars, ExampleNote, RulerRule, ShoppingTicks, Sparkline, StagePills, StockGauges,
} from "@/components/site/Visuals";
import { isPastSession, loadPublicTrainings } from "@/lib/public-trainings";
import { loadWebsiteContent } from "@/lib/website-content.server";
import { resolveStudioUrl } from "@/lib/website-content";
import { studioRegistrationHref } from "@/lib/studio-entry";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await loadWebsiteContent();
  return { title: { absolute: seo.title }, description: seo.description };
}

export const dynamic = "force-dynamic";

const wrap = "mx-auto w-full min-w-0 max-w-7xl px-3 sm:px-6 lg:px-8";
const h2 = `${heading} ${motion.beat} text-[clamp(1.75rem,4vw,3.4rem)] font-semibold leading-[1.12] text-[#35121d] break-words`;
const pill = "inline-flex min-h-12 max-w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-center sm:min-h-14 sm:px-7 text-[15px] font-semibold transition-colors";

const AUDIENCE_ICONS = [PenTool, Scissors, Gem, Shirt];
const PRODUCT_ICONS: Record<string, typeof Ruler> = {
  "Basic Client Measurement Sheet": Ruler,
  "Fashion Business Blueprint Workbook": ClipboardList,
  "New Designer Starter Pack": Package,
  "Sewsiness Ebook Series": BookOpen,
  "Business Builder Template Kit": LayoutTemplate,
  "Madam's Studio Starter": Store,
  "Madam's Studio System": Layers,
  "Sewsiness Pro Bundle": Gem,
};

export default async function HomePage() {
  const content = await loadWebsiteContent();
  const { home, contact } = content;
  const createStudio = studioRegistrationHref(resolveStudioUrl(content.site));
  const upcoming = (await loadPublicTrainings()).filter((s) => !isPastSession(s)).slice(0, 3);
  const courses = await listPublishedCoursesStrict(6).catch(error=>{console.error("[home academy]",error);return null;});
  const [costing, clients, accra, projection, inventory] = home.features;

  return (
    <SiteShell editorialHome>
      {/* Lead with one action and a single existing atelier image sequence. */}
      <section data-public-hero className="bg-[#FAF6EF] pb-5 pt-5 sm:pb-8 sm:pt-7">
        <div className={`${wrap} grid min-w-0 gap-6 lg:grid-cols-[minmax(0,.88fr)_minmax(0,1.12fr)] lg:items-center lg:gap-10`}>
          <div data-editorial-intro className={`${motion.intro} min-w-0`}>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[.21em] text-[#800020]">Design • Manage • Grow</p>
            <h1 className={`${heading} max-w-xl text-[clamp(2.55rem,5.1vw,4.8rem)] font-semibold leading-[1.02] text-[#35121D]`}>The work behind the stitch.</h1>
            <p className="mt-5 max-w-xl text-[15px] leading-7 text-[#624650] sm:text-lg sm:leading-8">{home.heroText}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a href={createStudio} className={`${pill} ${motion.action} !rounded-[3px] bg-[#800020] text-white hover:bg-[#650019]`}>{home.heroPrimaryCta}<ArrowRight aria-hidden="true" className={`size-4 shrink-0 ${motion.arrow}`} /></a>
              <a href="#explore" className={`${pill} !rounded-[3px] border border-[#C79A45]/60 text-[#35121D] hover:bg-[#F5ECE8]`}>Explore Sewsiness</a>
            </div>
            {home.heroNote && <p className="mt-3 text-xs leading-5 text-[#624650]">{home.heroNote}</p>}
          </div>
          <div data-public-hero-photo className="min-w-0">
            <AtelierStory studioImage={home.heroImage} studioImageAlt={home.heroImageAlt} />
          </div>
        </div>
      </section>

      <div className={`${wrap} border-b border-[#E7D8CE] py-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#35121D]">{home.heroHeadline}</h2>
          <p className="text-xs text-[#624650]">{home.promises.map(({title}) => title).join(" · ")}</p>
        </div>
      </div>

      <section id="explore" className="scroll-mt-32 bg-[#FAF6EF] py-7 sm:py-12">
        <div className={wrap}>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.18em] text-[#800020]">Find your next step</p>
              <h2 className={`${heading} mt-2 text-[clamp(1.8rem,3vw,2.8rem)] font-semibold leading-tight text-[#35121D]`}>One brand. Four ways to grow.</h2>
            </div>
            <p className="max-w-xs text-sm leading-6 text-[#624650]">Choose what brings you here today.</p>
          </div>
          <nav aria-label="Explore Sewsiness" className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-5 lg:grid-cols-4">
            {[
              {href:"/#app",label:"Studio management",eyebrow:"01 · Operate",description:"Orders, design, costing, production and finances.",photo:<div className="aspect-[16/9] overflow-hidden bg-[#F5ECE8]"><img src="/site/design-planner-sample.png" alt="Actual Sewsiness Design Planner" loading="lazy" decoding="async" className="size-full object-cover object-top" /></div>},
              {href:"/academy",label:"Free Academy",eyebrow:"02 · Learn",description:"Build practical business skills at your own pace.",photo:<EditorialPhoto name="academy" className="aspect-[16/9]" />},
              {href:"/ready-to-wear",label:"Ready to wear",eyebrow:"03 · Shop",description:"Discover garments and shop by atelier.",photo:<Suspense fallback={<div className="aspect-[16/9] bg-[#EDE4D9]" />}><ShopGatewayPhoto /></Suspense>},
              {href:"/#products",label:"Business resources",eyebrow:"04 · Build",description:"Guides, measurement sheets and practical templates.",photo:<EditorialPhoto name="resources" className="aspect-[16/9]" />},
            ].map(({href,label,eyebrow,description,photo}) => (
              <a key={href} href={href} className={`${motion.action} group block min-w-0 border-t border-[#C79A45]/60 pt-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#800020]`}>
                {photo}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[.12em] text-[#800020]">{eyebrow}</span>
                  <ArrowUpRight aria-hidden="true" className={`size-4 shrink-0 text-[#800020] ${motion.arrow}`} />
                </div>
                <h3 className={`${heading} mt-1 break-words text-[clamp(1.2rem,2vw,1.65rem)] font-semibold leading-tight text-[#35121D] group-hover:underline group-hover:underline-offset-4`}>{label}</h3>
                <p className="mt-1 text-xs leading-5 text-[#624650] sm:text-sm sm:leading-6">{description}</p>
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className={`${wrap} pb-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-l-[3px] border-[#C79A45] bg-[#F5ECE8] p-4 sm:p-6">
          <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#800020]">Our story</p><h2 className={`${heading} mt-1 text-2xl font-semibold text-[#35121D]`}>Craft meets business.</h2><p className="mt-1 text-sm text-[#624650]">{home.whoBadge}</p></div>
          <Link href="/our-story" className={`${pill} !rounded-[3px] border border-[#C79A45]/60 text-[#35121D]`}>Read our story <ArrowRight aria-hidden="true" className="size-4" /></Link>
        </div>
        <nav aria-label="Customer support shortcuts" className="mt-2 grid gap-x-6 sm:grid-cols-2">{[
          {href:"/academy/me",label:"My learning",description:"Access your courses."},
          {href:"/academy/verify",label:"Verify certificate",description:"Check a certificate securely."},
          {href:"/ready-to-wear/track",label:"Track an order",description:"Access the status of your purchase."},
          {href:"/#contact",label:"Contact and support",description:"Get in touch or join our community."},
          {href:"/products/studio-systems",label:"Compare studio systems",description:"Find the tools that fit your business."},
          {href:"/our-story",label:"Our story",description:"Learn about the brand."},
        ].map(item=><a key={item.href} href={item.href} className="flex min-h-12 min-w-0 items-center justify-between gap-3 border-b border-[#E7D8CE] py-3 text-sm font-semibold text-[#35121D] hover:text-[#800020] focus-visible:outline-2 focus-visible:outline-[#800020]"><span><span className="block">{item.label}</span><span className="mt-1 block text-xs font-normal text-[#624650]">{item.description}</span></span><ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-[#800020]"/></a>)}</nav>
      </section>

      <div className={`${wrap} pb-2 pt-3`}><p className="text-[11px] font-bold uppercase tracking-[.18em] text-[#800020]">Explore in detail</p></div>

      <HomeDisclosure id="shop" title="Shop by atelier" description="Discover featured garments and explore studio collections.">
        <nav aria-label="Shop shortcuts" className="border-b border-[#E7D8CE] bg-white">
          <div className={`${wrap} flex flex-wrap items-center justify-between gap-x-6`}>
            <Link href="/ready-to-wear" className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-[#800020] hover:underline">Shop ready-to-wear dresses <ArrowRight aria-hidden="true" className="size-4 shrink-0" /></Link>
            <Link href="/ready-to-wear/track" className="inline-flex min-h-12 items-center text-sm font-semibold text-[#624650] hover:underline">Track my order</Link>
          </div>
        </nav>
        <Suspense fallback={null}><FeaturedAteliers /></Suspense>
      </HomeDisclosure>

      {/* ───────── Who we are ───────── */}
      <HomeDisclosure id="who" title={home.whoHeading} description="Our story, mission, vision and the community behind the brand.">
        <div className="py-9 sm:py-20">
        <div className={`${wrap} mb-8 grid divide-y divide-dashed divide-[#C79A45]/60 md:grid-cols-3 md:divide-x md:divide-y-0`}>
          {home.promises.map(({title,text}) => <div key={title} className="py-4 md:px-5 md:first:pl-0"><p className={`${heading} text-2xl font-semibold text-[#35121D]`}>{title}</p><p className="mt-2 max-w-xs text-sm leading-6 text-[#624650]">{text}</p></div>)}
        </div>

        <div className={`${wrap} grid gap-8 lg:grid-cols-[.8fr_1.2fr] lg:items-center`}>
          <div className="relative mx-auto w-full max-w-sm lg:max-w-none">
            <img
              src={home.whoImage} loading="lazy"
              alt={home.whoImageAlt}
              className="aspect-[4/3] w-full rounded-xl object-cover shadow-md"
            />
            {home.whoBadge && <p className="relative -mt-5 ml-4 mr-4 rounded-lg border-l-4 border-[#E6C58D] bg-[#800020] px-5 py-4 text-sm leading-6 text-white shadow-lg">
              {home.whoBadge}
            </p>}
          </div>

          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[.18em] text-[#800020]">About Sewsiness</p>
            <h2 className={h2}>{home.whoHeading}</h2>
            <div className="mt-7 max-w-xl space-y-4 text-base leading-8 text-[#6F565D]">
              {home.whoParagraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
            </div>
            <Link href="/our-story" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#800020] underline">Read our story <ArrowRight className="size-4" /></Link>
            <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5">
              {home.audience.map((a, i) => {
                const Icon = AUDIENCE_ICONS[i] ?? Users;
                return (
                  <li key={a} className="flex items-center gap-3 text-sm font-semibold text-[#35121d]">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#F5ECE8] text-[#800020]"><Icon className="size-[18px]" /></span>
                    {a}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className={`${wrap} mt-10 grid gap-4 md:grid-cols-2`}>
          <article className="relative overflow-hidden rounded-xl bg-[#800020] p-6 text-white sm:p-9">
            <RulerRule className="absolute inset-x-8 top-0 text-white/30 sm:inset-x-12" />
            <Target className="mb-4 size-8 text-[#E6C58D]" aria-hidden="true"/>
            <h3 className={`${heading} text-3xl font-semibold text-white sm:text-4xl`}>{home.missionTitle}</h3>
            <p className="mt-5 max-w-xl text-lg leading-8 text-white/90 sm:text-xl sm:leading-9">{home.mission}</p>
          </article>
          <article className="rounded-xl border border-[#EADDE0] border-t-4 border-t-[#C79A45] bg-white p-6 sm:p-9">
            <Eye className="mb-4 size-8 text-[#800020]" aria-hidden="true"/>
            <h3 className={`${heading} text-3xl font-semibold text-[#35121d] sm:text-4xl`}>{home.visionTitle}</h3>
            <p className="mt-5 text-base leading-8 text-[#6F565D]">{home.vision}</p>
          </article>
        </div>

        </div>
      </HomeDisclosure>

      {/* ───────── The app ───────── */}
      <HomeDisclosure id="app" title={home.appHeading} description="Learn how the platform works, from a quote to a completed order.">
        <div className="bg-white py-9 sm:py-20">
        <div className={wrap}>
          <div className="grid items-end gap-6 lg:grid-cols-[1.1fr_.9fr]">
            <div><p className="mb-3 text-xs font-bold uppercase tracking-[.18em] text-[#800020]">Studio management platform</p><h2 className={h2}>{home.appHeading}</h2></div>
            <p className="max-w-md text-base leading-8 text-[#6F565D]">{home.appIntro}</p>
          </div>

          <StudioWorkPhotos />

          {/* True cost and profitability — three connected outcomes */}
          <div className="mt-8 overflow-hidden border border-[#EADDE0] bg-[#FCF8F6]">
            <div className="grid lg:grid-cols-[1.05fr_.95fr]">
              <div className="flex flex-col justify-center p-5 sm:p-8">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#800020]">Costing · Pricing · Profit</p>
                <h3 className={`${heading} mt-3 text-3xl font-semibold text-[#35121d] sm:text-4xl`}>From true cost to real profit.</h3>
                <p className="mt-4 max-w-2xl text-base leading-7 text-[#6F565D]">Make every pricing decision with a clearer picture of what goes into your work and what comes back to your studio.</p>
              </div>
              <EditorialPhoto name="costing" className="aspect-[2/1] min-h-36 lg:aspect-auto lg:min-h-64" />
            </div>
            <div className="grid gap-0 border-t border-[#EADDE0] md:grid-cols-3 md:divide-x md:divide-[#EADDE0]">
              {[
                { number: "01", title: "Know your true cost", text: "Account for fabric, wastage, labour, accessories, production expenses and your share of studio overhead." },
                { number: "02", title: "Price with confidence", text: "Build quotes around your actual costs and desired profit, with a warning when a proposed price falls below cost." },
                { number: "03", title: "Know what you earned", text: "See the profit or loss on each completed order, not just what the customer paid." },
              ].map((item) => (
                <article key={item.number} className="border-b border-[#EADDE0] bg-white p-5 last:border-b-0 md:border-b-0 sm:p-6">
                  <span className="text-sm font-semibold text-[#A47B35]">{item.number}</span>
                  <h4 className={`${heading} mt-4 text-2xl font-semibold text-[#35121d]`}>{item.title}</h4>
                  <p className="mt-3 text-sm leading-7 text-[#6F565D]">{item.text}</p>
                </article>
              ))}
            </div>
            <p className={`${heading} border-t border-[#EADDE0] px-5 py-5 text-center text-xl font-semibold text-[#800020] sm:text-2xl`}>Finish every order knowing whether you made money.</p>
          </div>

          <div className="mt-8 grid gap-4 lg:grid-cols-6">
            <article className="flex flex-col border border-[#EADDE0] bg-[#F5ECE8] p-5 sm:p-8 lg:col-span-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className={`${heading} flex items-center gap-3 text-3xl font-semibold text-[#35121d] sm:text-4xl`}><Calculator className="size-7 shrink-0 text-[#800020]" aria-hidden="true"/>{costing.name}</h3>
                <ExampleNote>Example job</ExampleNote>
              </div>
              <p className="mt-3 max-w-xl text-[15px] leading-7 text-[#5b3e46]">{costing.text}</p>
              <CostBars />
              <ExampleQuote />
            </article>

            <article className={`${motion.editorialCard} overflow-hidden border border-[#EADDE0] lg:col-span-2`}>
              <EditorialPhoto name="fittings" className="aspect-[2/1] lg:aspect-[16/10]" />
              <div className="p-5 sm:p-6">
                <Users className="mb-3 size-6 text-[#800020]" aria-hidden="true"/><h3 className="text-lg font-bold leading-snug text-[#35121d]">{clients.name}</h3>
                <p className="mt-2 text-sm leading-7 text-[#6F565D]">{clients.text}</p>
                <StagePills />
              </div>
            </article>

            <article className={`${motion.editorialCard} overflow-hidden border border-[#EADDE0] lg:col-span-2`}>
              <EditorialPhoto name="materials" className="aspect-[2/1] lg:aspect-[16/10]" />
              <div className="p-5 sm:p-6">
                <ClipboardList className="mb-3 size-6 text-[#800020]" aria-hidden="true"/><h3 className="text-lg font-bold text-[#35121d]">{accra.name}</h3>
                <p className="mt-2 text-sm leading-7 text-[#6F565D]">{accra.text}</p>
                <ShoppingTicks />
              </div>
            </article>

            <article className="border border-[#EADDE0] p-5 sm:p-6 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-lg font-bold text-[#35121d]"><TrendingUp className="size-6 text-[#800020]" aria-hidden="true"/>{projection.name}</h3>
                <ExampleNote>Example</ExampleNote>
              </div>
              <p className="mt-2 text-sm leading-7 text-[#6F565D]">{projection.text}</p>
              <Sparkline />
            </article>

            <article className="border border-[#EADDE0] p-5 sm:p-6 lg:col-span-2">
              <Package className="mb-3 size-6 text-[#800020]" aria-hidden="true"/><h3 className="text-lg font-bold text-[#35121d]">{inventory.name}</h3>
              <p className="mt-2 text-sm leading-7 text-[#6F565D]">{inventory.text}</p>
              <FabricDetails />
              <StockGauges />
            </article>
          </div>
        </div>

        </div>
      </HomeDisclosure>

      {/* ───────── Try it + free training ───────── */}
      <HomeDisclosure id="training" title={"Studio trial and free training"} description="Explore academy courses, training interest and your studio trial.">
        <div className="py-9 sm:py-20">
        <div className={`${wrap} grid gap-5 lg:grid-cols-2`}>
          <article className="relative overflow-hidden rounded-[2rem] bg-[#2b0813] p-8 text-white sm:p-12">
            <img src={home.tryImage} loading="lazy" alt="" aria-hidden="true" className="absolute inset-y-0 right-0 hidden h-full w-40 object-cover opacity-70 [mask-image:linear-gradient(90deg,transparent,#000_55%)] sm:block" />
            {home.tryBadge && <span className="inline-flex rounded-full bg-[#E8C995] px-3.5 py-1.5 text-xs font-bold text-[#421523]">{home.tryBadge}</span>}
            <h3 className={`${heading} mt-6 text-4xl font-semibold text-white sm:text-5xl`}>{home.tryHeading}</h3>
            <p className="mt-4 max-w-sm text-[15px] leading-7 text-white/75">
              {home.tryText}
            </p>
            <a href={createStudio} className={`${pill} mt-8 bg-white text-[#650019] hover:bg-[#F8E9EC]`}>
              {home.tryCta} <ArrowRight className="size-4" />
            </a>
          </article>

          <article className={`${motion.editorialCard} relative overflow-hidden border border-[#EADDE0] bg-white`}>
            <EditorialPhoto name="academy" className="aspect-[2/1] sm:aspect-[16/9]" />
            <div className="relative p-6 sm:p-9">
            <RulerRule className="absolute inset-x-6 top-0 text-[#C79A45]/60 sm:inset-x-9" />
            {home.academyBadge && <span className="inline-flex rounded-full bg-[#F7EDF0] px-3.5 py-1.5 text-xs font-bold text-[#800020]">{home.academyBadge}</span>}
            <h3 className={`${heading} mt-6 text-4xl font-semibold text-[#35121d] sm:text-5xl`}>{home.academyHeading}</h3>
            <p className="mt-4 max-w-sm text-[15px] leading-7 text-[#6F565D]">
              {home.academyText}
            </p>
            {courses===null?<p role="status" className="mt-4 text-sm text-[#6F565D]">The course list is temporarily unavailable. Visit the Academy to try again.</p>:courses.length > 0 && (
              <ul className="mt-6 divide-y divide-dashed divide-[#C79A45]/60 border-y border-dashed border-[#C79A45]/60">
                {courses.map((c) => <li key={c.id}><Link href={`/academy/${c.slug}`} className="flex min-h-11 min-w-0 items-center justify-between gap-3 py-3 text-sm font-semibold text-[#35121d] hover:text-[#800020]"><span className="min-w-0 break-words">{c.title}</span><span className="shrink-0 text-xs font-normal text-[#6F565D]">{c.lessonCount} {c.lessonCount===1?"lesson":"lessons"}</span></Link></li>)}
              </ul>
            )}
            <Link href="/academy#courses" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#800020]">View Academy courses <ArrowRight className="size-4"/></Link>
            <div className="mt-4"><ContinueLearning /></div>
            {content.site.webinarFormUrl && (
              <a href="/academy#register-interest" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#800020]">Register training interest <ArrowRight className="size-4" /></a>
            )}
            {content.site.webinarFormUrl ? (
              <a href={content.site.webinarFormUrl} target="_blank" rel="noopener noreferrer" className={`${pill} mt-8 border border-[#D9BDC4] text-[#800020] hover:bg-[#FBF3F5]`}>
                {home.academyCta} <ArrowUpRight className="size-4" />
              </a>
            ) : (
              <a href="/academy#register-interest" className={`${pill} mt-8 border border-[#D9BDC4] text-[#800020] hover:bg-[#FBF3F5]`}>Register training interest <ArrowRight className="size-4" /></a>
            )}
            </div>
          </article>
        </div>

        {upcoming.length > 0 && (
          <div className={`${wrap} mt-14`}>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <h3 className={`${heading} text-3xl font-semibold text-[#35121d]`}>Coming up</h3>
              <Link href="/academy#live" className="text-sm font-bold text-[#800020] underline">All live classes</Link>
            </div>
            <Link href="/academy#register-interest" className="mb-5 inline-flex min-h-12 items-center rounded-full bg-[#800020] px-6 text-sm font-bold text-white">Register interest in free, staff or dressmaker training</Link>
            <TrainingSessions sessions={upcoming} />
          </div>
        )}

        </div>
      </HomeDisclosure>

      {/* ───────── Products ───────── */}
      <HomeDisclosure id="products" title={home.productsHeading} description="Browse the original guides, workbooks, templates and prices.">
        <div className="bg-[#F5ECE8] py-9 sm:py-20">
        <div className={wrap}>
          <div className="grid items-center gap-5 lg:grid-cols-[1.05fr_.95fr] lg:gap-10">
            <div>
              <h2 className={`${h2} max-w-2xl`}>{home.productsHeading}</h2>
              <a href="/#products" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#800020] underline">{home.heroSecondaryCta}</a>
              {home.productsIntro && <p className="mt-4 text-base text-[#6F565D]">{home.productsIntro}</p>}
              <Link href="/products/studio-systems" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-lg bg-[#800020] px-5 py-3 text-sm font-semibold text-white">Compare studio systems <ArrowRight className="size-4" /></Link>
            </div>
            <EditorialPhoto name="resources" className="aspect-[2/1] lg:aspect-[16/7]" />
          </div>

          <div className="mt-8 divide-y divide-[#EADDE0] border-t border-[#EADDE0]">
            {home.productGroups.map((g) => (
              <div key={g.title} className="grid gap-4 py-6 lg:grid-cols-[13rem_1fr] lg:gap-8">
                <h3 className={`${heading} text-3xl font-semibold text-[#35121d]`}>{g.title}</h3>
                <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
                  {g.products.map((p) => {
                    const Icon = PRODUCT_ICONS[p.name] ?? Package;
                    const free = p.price === "Free";
                    return (
                      <li key={p.name}>
                        <a
                          href={p.href} target="_blank" rel="noopener noreferrer"
                          className={`group flex h-full min-h-[6.75rem] flex-col justify-between rounded-lg p-4 sm:min-h-[7.5rem] transition-colors motion-safe:hover:-translate-y-1 motion-reduce:transition-none ${free ? "bg-[#800020] text-white" : "border border-[#E3D3D3] bg-white text-[#35121d] hover:border-[#C98C96]"}`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className={`grid size-10 place-items-center rounded-full ${free ? "bg-white/15" : "bg-[#F5ECE8] text-[#800020]"}`}><Icon className="size-[18px]" /></span>
                            <span className={`rounded-full px-3 py-1 text-xs font-bold ${free ? "bg-[#E8C995] text-[#421523]" : "bg-[#F7EDF0] text-[#800020]"}`}>{p.price}</span>
                          </div>
                          <span className={`${heading} mt-4 flex items-end justify-between gap-3 text-[1.35rem] font-semibold leading-[1.1]`}>
                            {p.name}
                            <ArrowUpRight className="size-4 shrink-0 opacity-60 transition group-hover:opacity-100" aria-hidden="true" />
                            <span className="sr-only">(opens in a new tab)</span>
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>

        </div>
      </HomeDisclosure>

      {/* ───────── Contact ───────── */}
      <HomeDisclosure id="contact" title={"Contact and support"} description="Get in touch, find help and join the community.">
        <div className="py-9 sm:py-20">
        <div className={`${wrap} grid gap-6 lg:grid-cols-[.9fr_1.1fr]`}>
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[.18em] text-[#800020]">Contact and support</p><h2 className={h2}>{home.contactHeading}</h2>
            {home.contactText && <p className="mt-5 max-w-md text-base leading-8 text-[#6F565D]">{home.contactText}</p>}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {contact.whatsappLink && <a href={contact.whatsappLink} className={`${pill} bg-[#800020] text-white hover:bg-[#650019]`}>
                <MessageCircle className="size-5" /> {home.contactWhatsappCta}
              </a>}
              {contact.community && <a href={contact.community} className={`${pill} border border-[#D9BDC4] text-[#800020] hover:bg-[#FBF3F5]`}>
                {home.contactCommunityCta}
              </a>}
            </div>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              ["General", contact.generalEmail, `mailto:${contact.generalEmail}`],
              ["Help and support", contact.supportEmail, `mailto:${contact.supportEmail}`],
              ["WhatsApp", contact.whatsappDisplay, contact.whatsappLink],
              ["TikTok", contact.tiktokHandle || contact.tiktok, contact.tiktok],
            ].filter(([, v, href]) => v && href).map(([k, v, href]) => (
              <div key={k} className="group flex min-w-0 flex-col gap-2 rounded-xl border border-[#EADDE0] bg-white p-4 shadow-sm">
                <dt className="text-sm text-[#6F565D]">{k}</dt>
                <dd className="min-w-0">
                  <a href={href} className="inline-flex items-center gap-2 break-all text-sm font-bold text-[#35121d] hover:text-[#800020]">
                    {v} <ArrowUpRight className="size-4 shrink-0 opacity-50" aria-hidden="true" />
                  </a>
                </dd>
              </div>
            ))}
          </dl>
        </div>

        </div>
      </HomeDisclosure>

      {/* ───────── Closing ───────── */}
      <HomeDisclosure id="get-started" title={home.closingHeading} description={home.closingCta}>
        <div className={`${wrap} pb-6 pt-5`}>
        <div className="relative overflow-hidden rounded-[2rem] bg-[#800020] px-7 py-16 text-white sm:px-14 sm:py-20">
          <img src={home.closingImage} loading="lazy" alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-luminosity" />
          <RulerRule className="absolute inset-x-8 bottom-0 text-white/35" />
          <div className="relative max-w-2xl">
            <h2 className={`${heading} text-4xl font-semibold leading-[1.02] text-white sm:text-6xl`}>{home.closingHeading}</h2>
            <a href={createStudio} className={`${pill} mt-9 bg-[#F4E8D5] text-[#4b1424] hover:bg-white`}>
              {home.closingCta} <ArrowRight className="size-4" />
            </a>
          </div>
        </div>
      </div>
      </HomeDisclosure>
    </SiteShell>
  );
}
