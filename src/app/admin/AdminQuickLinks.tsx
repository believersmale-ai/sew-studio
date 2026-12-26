"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Globe, KeyRound, LayoutGrid, Megaphone, MessageCircle, ShieldCheck, SlidersHorizontal, UsersRound, X, Search, ChevronRight } from "lucide-react";
import { apiGet } from "@/lib/api";
import { adminHasArea, type AdminArea } from "@/lib/admin-access";

type LinkDef = { href: string; label: string; hint: string; icon: typeof Globe; area: AdminArea | "super" | "everyone" };
const LINKS: LinkDef[] = [
  { href: "/admin", label: "Platform overview", hint: "Studios, subscriptions and capacity", icon: LayoutGrid, area: "studios" },
  { href: "/admin/website", label: "Website content", hint: "Text, pictures and links", icon: Globe, area: "website" },
  { href: "/admin/integrations", label: "Integrations & keys", hint: "Email, notifications, AI", icon: KeyRound, area: "integrations" },
  { href: "/admin/integrations/whatsapp", label: "WhatsApp connection", hint: "Connect the official business number", icon: MessageCircle, area: "integrations" },
  { href: "/admin/compliance", label: "Data protection & compliance", hint: "DPC, processors, impacts and incidents", icon: ShieldCheck, area: "super" },
  { href: "/admin/privacy-rights", label: "Data rights review", hint: "Restricted request and retention review", icon: ShieldCheck, area: "compliance" },
  { href: "/admin/roles", label: "Role access", hint: "Who sees and changes what", icon: ShieldCheck, area: "roles" },
  { href: "/admin/experience", label: "Experience & releases", hint: "Pages on/off, updates", icon: SlidersHorizontal, area: "experience" },
  { href: "/admin/academy", label: "Academy", hint: "Courses and live classes", icon: BookOpen, area: "academy" },
  { href: "/admin/academy/staff", label: "Academy staff", hint: "Create and manage Academy accounts", icon: UsersRound, area: "super" },
  { href: "/admin/academy/assessments/moderation", label: "Assessment moderation", hint: "Review pending grades", icon: BookOpen, area: "academy_assessor" },
  { href: "/admin/trainings/interest", label: "Training interest", hint: "Review prospective trainees", icon: UsersRound, area: "trainings" },
  { href: "/admin/trainings", label: "Public trainings", hint: "Free sessions and sign-ups", icon: Megaphone, area: "trainings" },
  { href: "/admin/security", label: "Account security", hint: "Optional two-step verification", icon: ShieldCheck, area: "everyone" },
  { href: "/admin/team", label: "Admin team", hint: "Add admins, set their access", icon: UsersRound, area: "super" },
];

/** One tidy button instead of a stack of floating links; each admin only sees the areas they may use. */
export function AdminQuickLinks() {
  const [open, setOpen] = useState(false);
  const [query,setQuery]=useState("");
  const pathname=usePathname();
  const trigger=useRef<HTMLButtonElement>(null);
  const search=useRef<HTMLInputElement>(null);
  useEffect(()=>{setOpen(false);setQuery("")},[pathname]);
  useEffect(()=>{if(open)search.current?.focus()},[open]);
  const [admin, setAdmin] = useState<{ isSuper: boolean; areas: string[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiGet<{ isSuper: boolean; areas: string[] }>("/api/admin-auth/me").then(setAdmin).catch(() => setAdmin(null));
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") {setOpen(false);trigger.current?.focus();} };
    const onClick = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [open]);

  if (!admin) return null; // signed out: the sign-in form shows instead
  const links: LinkDef[] = LINKS.filter((l) => (l.area === "everyone" ? true : l.area === "super" ? admin.isSuper : adminHasArea(admin, l.area)));
  if (!admin.isSuper) links.push({ href: "/admin/team", label: "My password", hint: "Change your sign-in password", icon: KeyRound, area: "everyone" });

  const visible=links.filter(l=>(l.label+" "+l.hint).toLowerCase().includes(query.trim().toLowerCase()));
  const current=links.filter(l=>pathname===l.href|| (l.href!=="/admin"&&pathname?.startsWith(l.href+"/"))).sort((a,b)=>b.href.length-a.href.length)[0];
  const groups=[{label:"Workspace",paths:["/admin"]},{label:"Content & learning",paths:["/admin/website","/admin/academy","/admin/academy/staff","/admin/academy/assessments/moderation","/admin/trainings/interest","/admin/trainings"]},{label:"System & security",paths:["/admin/integrations","/admin/integrations/whatsapp","/admin/roles","/admin/compliance","/admin/privacy-rights","/admin/experience","/admin/security","/admin/team"]}];
  return (
    <div ref={box} className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[60]">
      {open && (
        <nav aria-label="Platform tools" className="absolute bottom-14 right-0 w-[min(20rem,calc(100vw-2rem))] max-h-[70dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl">
          <div className="sticky top-0 z-10 bg-white p-2 border-b border-[#EADDE0]"><div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold text-[#800020]">Platform tools</span><button type="button" aria-label="Close tools" onClick={()=>{setOpen(false);trigger.current?.focus()}} className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"><X className="size-4"/></button></div><label className="flex items-center gap-2 rounded-lg border px-2 py-2"><Search className="size-4 text-slate-500"/><input ref={search} aria-label="Search platform tools" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a tool" className="min-w-0 w-full text-sm outline-none"/></label></div>
          {!visible.length&&<p className="p-4 text-sm text-slate-500">No matching tools.</p>}
          {groups.map(group=>{const items=visible.filter(l=>group.paths.includes(l.href));return items.length>0&&<div key={group.label} className="py-2"><p className="px-3 py-1 text-xs font-semibold text-slate-500">{group.label}</p>{items.map(({ href, label, hint, icon: Icon }) => (
            <a key={label} href={href} aria-current={current?.href===href?"page":undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-[#FBF1F3] focus-visible:bg-[#FBF1F3] ${current?.href===href?"bg-[#F8E9EE]":""}`}>
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#800020]/10 text-[#800020]"><Icon className="size-4" aria-hidden="true" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">{label}</span><span className="block truncate text-xs text-slate-500">{hint}</span></span>
              <ChevronRight className="ml-auto size-4 shrink-0 text-slate-400"/>
            </a>
          ))}</div>})}
        </nav>
      )}
      <button ref={trigger} type="button" aria-expanded={open} onClick={() => {setQuery("");setOpen((o) => !o)}}
        className="inline-flex h-12 items-center gap-2 rounded-full bg-[#800020] px-5 text-sm font-semibold text-white shadow-xl transition hover:bg-[#650019]">
        {open ? <X className="size-4" aria-hidden="true" /> : <LayoutGrid className="size-4" aria-hidden="true" />}Manage platform
      </button>
    </div>
  );
}
