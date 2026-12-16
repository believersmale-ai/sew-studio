"use client";

import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { useAuth } from "@/stores/auth";
import { useNav, type ViewKey } from "@/stores/nav";
import { useMenuSettings } from "@/stores/menu-settings";
import { useRoleAccess } from "@/stores/role-access";
import { ACADEMY_MENU_KEYS, menuForView } from "@/lib/menu-config";
import type { User } from "@/lib/types";
import type { StudioActivity } from "@/lib/studio-registration";
import { ChevronRight, GraduationCap, ShoppingBag } from "lucide-react";

type Analytics = { summary:{paid_orders:number;revenue:string|number;units:string|number}; inventory:{units:string|number;low_variants:number} };
export function ActivityOverview({ activities, users }:{activities:StudioActivity[];users:User[]}) {
  const user=useAuth(s=>s.user);
  const go=useNav(s=>s.go);
  const enabled=useMenuSettings(s=>s.enabled);
  const roleAccess=useRoleAccess(s=>s.data);
  const retail=activities.includes("Ready-to-wear brand");
  const training=activities.includes("Training / apprenticeship studio");
  const q=useQuery<Analytics>({
    queryKey:["workspace-rtw-overview",user?.shopId,user?.id],
    queryFn:()=>apiGet<Analytics>("/api/ready-to-wear/analytics"),
    enabled:retail && user?.role==="madam" && !!user?.shopId,
    staleTime:30000,gcTime:0,retry:false,
  });

  function allowed(view:ViewKey){
    const key=menuForView(view);
    return user?.role==="madam" && (!key || (enabled!==null && enabled[key]!==false && roleAccess?.access[key]?.view!==false &&
      (!ACADEMY_MENU_KEYS.includes(key) || enabled[key]===true)));
  }
  function link(view:ViewKey,label:string){
    return allowed(view)?<button key={view} type="button" onClick={()=>go(view)} className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-[#EADDE0] bg-[#FCF8F9] px-3 text-left text-sm font-semibold text-[#800020] hover:border-[#800020]">{label}<ChevronRight className="size-4 shrink-0"/></button>:null;
  }
  function metric(label:string,value:string|number){
    return <div className="min-w-0 rounded-lg border border-[#EADDE0] bg-white p-3"><p className="text-xs text-stone-600">{label}</p><p className="mt-1 break-words text-lg font-semibold text-[#3B0010] tabular-nums">{value}</p></div>;
  }
  if(!retail&&!training)return null;
  return <div className="mb-5 grid gap-4 xl:grid-cols-2">
    {retail && <section aria-label="Ready-to-wear overview" className="rounded-xl border border-[#EADDE0] bg-white p-4 shadow-sm">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[#3B0010]"><ShoppingBag className="size-5 text-[#800020]"/>Ready-to-wear</h2>
      {q.isError?<p className="mb-3 text-sm text-stone-600">Sales overview unavailable. <button type="button" onClick={()=>void q.refetch()} className="font-semibold text-[#800020]">Retry</button></p>:
        q.data?<div className="mb-3 grid grid-cols-2 gap-2">
          {metric("Sales this month",formatCurrency(Number(q.data.summary.revenue)))}
          {metric("Paid orders this month",q.data.summary.paid_orders)}
          {metric("Units in stock",q.data.inventory.units)}
          {metric("Low-stock variants",q.data.inventory.low_variants)}
        </div>:<p role="status" className="mb-3 text-sm text-stone-600">Loading sales overview…</p>}
      {link("ready-to-wear","Manage products, sales & delivery")}
    </section>}
    {training && <section aria-label="Training overview" className="rounded-xl border border-[#EADDE0] bg-white p-4 shadow-sm">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[#3B0010]"><GraduationCap className="size-5 text-[#800020]"/>Training & apprenticeship</h2>
      {allowed("team") && <div className="mb-3 grid grid-cols-2 gap-2">
        {metric("Trainee accounts",users.filter(u=>u.role==="trainee").length)}
        {metric("Trainer accounts",users.filter(u=>u.role==="trainer").length)}
      </div>}
      {enabled && !allowed("curriculum") && !allowed("progress") && <p className="mb-3 text-sm text-stone-600">Academy tools are not currently available. Manage your team or contact the administrator about Academy access.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {link("team","Manage team")}
        {link("curriculum","Curriculum")}
        {link("progress","Training progress")}
        {link("certificate","Certificates")}
        {link("webinars","Webinars & training")}
      </div>
    </section>}
  </div>
}
