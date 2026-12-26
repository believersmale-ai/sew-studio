import Link from "next/link";
import { cache } from "react";
import { ArrowRight } from "lucide-react";
import { heading } from "@/components/site/SiteShell";
import { listPublicAteliers } from "@/lib/public-ateliers";

const loadFeaturedAteliers = cache(() => listPublicAteliers(3, "recent").catch(error => {
    console.error("[home ready-to-wear] collections unavailable", error);
    return [];
  }));

export async function ShopGatewayPhoto() {
  const ateliers = await loadFeaturedAteliers();
  const preview = ateliers.find(atelier => atelier.preview);
  return <div className="aspect-[16/9] overflow-hidden bg-[#F1E4DB]"><img src={preview?.preview || "/site/gown.webp"} alt={preview ? `Featured garment from ${preview.name}` : "Sewsiness atelier garment"} loading="lazy" decoding="async" className="size-full object-cover object-[center_35%]" /></div>;
}

export async function FeaturedAteliers() {
  const ateliers = await loadFeaturedAteliers();
  if (!ateliers.length) return null;
  return (
    <section aria-labelledby="featured-ateliers" className="border-b border-[#E7D8CE] bg-[#FAF6EF] py-7 sm:py-12">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1 sm:mb-5">
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-[.18em] text-[#800020]">Ready to wear</p>
            <h2 id="featured-ateliers" className={`${heading} text-3xl font-semibold leading-tight text-[#35121D] sm:text-5xl`}>Shop by atelier</h2>
          </div>
          <Link href="/ready-to-wear#collections" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#800020] underline-offset-4 hover:underline">All collections <ArrowRight aria-hidden="true" className="size-4 shrink-0" /></Link>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {ateliers.map(atelier => (
            <li key={atelier.id} className="min-w-0">
              <div className="group grid items-center gap-x-3 overflow-hidden border border-[#E5D5CB] bg-white [grid-template-columns:minmax(90px,36%)_minmax(0,1fr)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] sm:block">
                {atelier.preview
                  ? <Link href={atelier.preview_product_id ? `/ready-to-wear/${atelier.id}?product=${atelier.preview_product_id}` : `/ready-to-wear/${atelier.id}`} aria-label={atelier.preview_product_id ? `Order ${atelier.preview_title || "featured garment"} from ${atelier.name}` : `Shop ${atelier.name}`} className="block self-stretch focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]"><img src={atelier.preview} alt="" loading="lazy" className="aspect-[5/4] h-full w-full bg-[#F1E4DB] object-cover sm:aspect-[5/3] sm:h-auto" /></Link>
                  : <span aria-hidden="true" className={`${heading} grid h-full min-h-24 place-items-center bg-[#3A1120] p-2 text-center text-lg text-[#EDD098] sm:aspect-[5/3] sm:h-auto sm:text-2xl`}>Ready to wear</span>}
                <Link href={`/ready-to-wear/${atelier.id}`} className="block min-w-0 break-words py-2 pr-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] sm:p-4">
                  <span className={`${heading} block text-xl font-semibold leading-tight text-[#35121D] sm:text-2xl`}>{atelier.name}</span>
                  <span className="mt-1 block text-xs text-[#6F565D]">{atelier.items} {atelier.items === 1 ? "piece" : "pieces"} available</span>
                  <span className="mt-1 inline-flex items-center gap-2 text-sm font-semibold text-[#800020] group-hover:underline">Shop collection <ArrowRight aria-hidden="true" className="size-4 shrink-0" /></span>
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
