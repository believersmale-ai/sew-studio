import Link from "next/link";
import { EditorialPhoto } from "@/components/site/EditorialPhoto";
import { SiteShell, heading } from "@/components/site/SiteShell";
import { loadWebsiteContent } from "@/lib/website-content.server";
export const dynamic = "force-dynamic";
export const metadata = { title: "Studio templates and guides" };
const packages = [
 {name:"Madam’s Studio Starter",match:"Madam's Studio Starter",price:"Free",href:"https://selar.com/4vq13ws36g",audience:"Growing studios",description:"A 14-section introduction to organised studio operations.",items:["Studio self-assessment","Studio setup and equipment register","Daily tasks and production tracking","Stock-taking and reorder watchlist","Apprentice learning snapshot","Rent and overhead snapshot","Monthly review"]},
 {name:"Madam’s Studio System",match:"Madam's Studio System",price:"GHS 500",href:"https://selar.com/x6ler446t6",audience:"Established studios with staff and apprentices",description:"16 connected templates for day-to-day studio management.",items:["Studio setup","Apprenticeship system","Measurement record","Production and quality","Team and delegation","Consumables and supplies","Stock-taking","Work and pay","Market runs (Accra Run)","Freelance tailor management","Tailor and freelancer assessment","Supplier book","Repairer and technician book","Client follow-up","Overheads and provision planner","Monthly review and plan"]},
 {name:"Sewsiness Pro Bundle",match:"Sewsiness Pro Bundle",price:"See Selar for price",href:"https://selar.com/x83b1t6680",audience:"Established fashion businesses seeking deeper financial visibility",description:"Seven advanced systems for pricing, financial management and growth.",items:["True cost and pricing","Tiered price list and pricing guide","Financial House","Make-It-Happen 12-month planner","Fashion waste-to-value","Diaspora and remote client system","Production measurement and specification"]}
];
export default async function StudioSystems(){
 const {home}=await loadWebsiteContent();
 const configured=home.productGroups.flatMap(g=>g.products);
 return <SiteShell><section aria-labelledby="studio-templates-title" className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-16">
 <Link href="/#products" className="text-sm font-semibold text-[#800020]">← All products</Link>
 <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_.85fr] lg:items-center lg:gap-10">
 <div>
 <h1 id="studio-templates-title" className={heading+" text-4xl text-[#35121d] sm:text-6xl"}>Downloadable studio templates and guides</h1>
 <p className="mt-4 max-w-2xl text-[#6F565D]">Compare downloadable business templates and choose the collection that fits your studio. These are separate from your Sewsiness software subscription.</p>
 </div>
 <EditorialPhoto name="costing" className="aspect-[2/1] rounded-xl lg:aspect-[16/9]" />
 </div>
 <div className="mt-8 grid gap-4 lg:grid-cols-3">{packages.map(p=>{
 const saved=configured.find(x=>x.name===p.match || x.href===p.href);
 const href=saved?.href && /^https:\/\/selar\.com\//i.test(saved.href) ? saved.href:p.href;
 return <article key={p.match} className="flex min-w-0 flex-col rounded-2xl border border-[#EADDE0] bg-white p-5 sm:p-7">
 <p className="text-xs font-bold uppercase tracking-wider text-[#800020]">{p.audience}</p>
 <h2 className={heading+" mt-3 text-3xl text-[#35121d]"}>{saved?.name || p.name}</h2>
 <p className="mt-3 text-xl font-semibold text-[#800020]">{saved?.price || p.price}</p>
 <p className="mt-3 text-sm leading-6 text-[#6F565D]">{p.description}</p>
 <ul className="my-5 list-disc space-y-2 pl-5 text-sm leading-6 text-[#35121d]">{p.items.map(item=><li key={item}>{item}</li>)}</ul>
 <a href={href} target="_blank" rel="noopener noreferrer" className="mt-auto rounded-lg bg-[#800020] px-4 py-3 text-center font-semibold text-white">View on Selar ↗</a>
 </article>})}</div>
 <p className="mt-5 text-sm text-[#6F565D]">Confirm current prices and package contents on Selar before checkout.</p>
 <Link href="/#app" className="mt-8 inline-block rounded-lg border border-[#800020] px-4 py-3 font-semibold text-[#800020]">Explore the studio software</Link>
 </section></SiteShell>
}
