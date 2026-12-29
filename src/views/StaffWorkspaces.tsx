"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { apiErrorMessage, apiGet, apiPatch } from "@/lib/api";
import { WORK_STATUSES, type StaffWorkspaceResponse, type WorkStatus } from "@/lib/staff-workspaces";
import { useAuth } from "@/stores/auth";
import { useNav } from "@/stores/nav";
import { PageHeader } from "@/components/atelier/PageHeader";

export default function StaffWorkspaces(){
  const user=useAuth(s=>s.user), go=useNav(s=>s.go), qc=useQueryClient();
  const [shop,setShop]=useState(""), [filter,setFilter]=useState("all");
  const key=["staff-workspaces",user?.id] as const;
  const query=useQuery<StaffWorkspaceResponse>({queryKey:key,queryFn:()=>apiGet<StaffWorkspaceResponse>("/api/staff-workspaces"),enabled:!!user?.id,refetchInterval:15000,staleTime:0,gcTime:0,retry:false});
  const mutation=useMutation({mutationFn:(input:{id:string;status:WorkStatus})=>apiPatch<{ok:boolean}>("/api/staff-workspaces",input),onSuccess:()=>{void qc.invalidateQueries({queryKey:key});toast.success("Task status updated.");},onError:(error)=>{void qc.invalidateQueries({queryKey:key});toast.error(apiErrorMessage(error,"Unable to update task."));}});
  const studios=query.isError?[]:query.data?.studios??[];
  const studio=studios.find(s=>s.id===shop)??studios[0];
  const tasks=(query.data?.tasks??[]).filter(t=>t.studioId===studio?.id&&(filter==="all"||t.status===filter));
  return <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-4 sm:px-6 lg:px-8">
    <PageHeader title="Other studios" eyebrow="Staff workspace" eyebrowIcon={Briefcase} actions={<button type="button" onClick={()=>go("dashboard")} className="min-h-11 rounded-md border bg-white px-3 text-sm font-medium text-[#800020]">My studio</button>}/>
    {query.isLoading?<p role="status" className="rounded-lg border bg-white p-4 text-sm">Loading assigned work…</p>:query.isError?<div role="alert" className="rounded-lg border bg-white p-4 text-sm clean-surface">Could not load your other studios. <button type="button" onClick={()=>void query.refetch()} className="font-semibold text-[#800020] underline">Retry</button></div>:!studio?<div className="rounded-lg border bg-white p-5 text-sm clean-surface">No other studios have linked you as staff or trainer.</div>:<>
      <div className="rounded-xl border border-[#EEDFE3] bg-white p-4 clean-surface">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-sm font-medium">Studio<select aria-label="Other studio" value={studio.id} onChange={e=>{setShop(e.target.value);setFilter("all");}} className="mt-1 block min-h-11 w-full rounded-md border bg-white px-2">{studios.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <button type="button" onClick={()=>void query.refetch()} aria-label="Refresh assigned tasks" className="grid size-11 place-items-center rounded-md border text-[#800020]"><RefreshCw size={18}/></button>
        </div>
        <p className="mt-2 text-xs text-stone-600">{studio.role==="trainer"?"Trainer":"Staff"} · assigned tasks only{studio.canEdit?"":" · view-only"}</p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Task status filter">{["all",...WORK_STATUSES].map(s=><button key={s} type="button" aria-pressed={filter===s} onClick={()=>setFilter(s)} className={"min-h-11 rounded-md border px-3 text-sm "+(filter===s?"bg-[#800020] text-white border-[#800020]":"bg-white text-stone-700")}>{s==="all"?"All tasks":s}</button>)}</div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{tasks.length===0?<p className="rounded-lg border bg-white p-4 text-sm text-stone-600">No matching tasks.</p>:tasks.map(t=><article key={t.id} className="min-w-0 rounded-xl border border-[#EEDFE3] bg-white p-4 clean-surface">
        <div className="flex flex-wrap justify-between gap-2"><h2 className="min-w-0 break-words font-semibold text-[#2F151B]">{t.title}</h2><span className="rounded bg-[#FAF0F2] px-2 py-1 text-xs">{t.priority}</span></div>
        {t.garment&&<p className="mt-1 text-sm break-words text-stone-600">{t.garment}</p>}
        {t.dueDate&&<p className="mt-1 text-xs text-stone-600">Due {new Date(t.dueDate).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"})}</p>}
        {t.notes&&<p className="mt-3 whitespace-pre-wrap break-words text-sm text-stone-700">{t.notes}</p>}
        <label className="mt-4 block text-xs font-medium text-stone-600">Status<select value={t.status} disabled={!studio.canEdit||mutation.isPending} onChange={e=>mutation.mutate({id:t.id,status:e.target.value as WorkStatus})} className="mt-1 block min-h-11 w-full rounded-md border bg-white px-2 text-sm text-[#2F151B]">{WORK_STATUSES.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
      </article>)}</div>
    </>}
  </div>;
}
