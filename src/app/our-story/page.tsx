import type { Metadata } from "next";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { EditorialPhoto } from "@/components/site/EditorialPhoto";
import { SiteShell, eyebrow } from "@/components/site/SiteShell";
import { loadWebsiteContent } from "@/lib/website-content.server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Our story",
  description: "Why Sewsiness exists: the brand behind the business of sewing.",
};

export default async function OurStoryPage() {
  const { story, site } = await loadWebsiteContent();
  return (
    <SiteShell>
      <section className="relative isolate overflow-hidden bg-[#35121D] px-5 py-12 text-white sm:py-20"><div className="mx-auto max-w-7xl"><Link href="/" className="text-sm font-semibold text-[#E6C58D]">Home / Our story</Link><h1 className="mt-4 font-serif text-4xl font-semibold sm:text-6xl">Our story</h1></div></section>
      <article className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
        {story.image && (
          <img src={story.image} fetchPriority="high" alt={story.imageAlt} className="mb-6 aspect-[4/3] w-full rounded-xl object-cover sm:aspect-[16/10]" />
        )}
        <p className={eyebrow}>Our story</p>
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,.58fr)] lg:gap-10">
          <div className="min-w-0 space-y-5 text-[1.05rem] leading-8 text-[#5f4b50] [&_h2]:font-[family-name:var(--font-serif)] [&_h2]:tracking-tight [&_h2]:text-4xl [&_h2]:font-semibold [&_h2]:leading-tight [&_h2]:text-[#35121d] sm:[&_h2]:text-5xl [&_strong]:text-[#800020] [&_a]:font-semibold [&_a]:text-[#800020] [&_a]:underline">
            <ReactMarkdown>{story.body}</ReactMarkdown>
          </div>
          <figure className="m-0 self-start lg:sticky lg:top-28">
            <EditorialPhoto name="story" className="aspect-[2/1] lg:aspect-[4/5]" />
            <figcaption className="mt-2 text-xs italic text-[#6F565D]">Illustrative atelier photography.</figcaption>
          </figure>
        </div>
        {story.gallery.length > 0 && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {story.gallery.map((g, i) => <img key={`${g.src}-${i}`} src={g.src} alt={g.alt} loading="lazy" className="aspect-[4/3] w-full rounded-2xl object-cover" />)}
          </div>
        )}
        <div className="mt-8 flex flex-wrap gap-3 rounded-xl bg-[#F5ECE8] p-5"><Link href="/#products" className="inline-flex min-h-12 items-center rounded-lg bg-[#800020] px-5 text-sm font-bold text-white">See what {site.name} offers</Link><Link href="/#contact" className="inline-flex min-h-12 items-center rounded-lg border border-[#800020] px-5 text-sm font-bold text-[#800020]">Contact us</Link></div>
      </article>
    </SiteShell>
  );
}
