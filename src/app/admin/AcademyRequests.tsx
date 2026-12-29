"use client";
import {useEffect,useState,useCallback} from "react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
type RequestRow={id:string;name:string;plan:string;createdAt:string};
export function AcademyRequests(){
 const [rows,setRows]=useState<RequestRow[]>([]),[error,setError]=useState(""),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 const reload=useCallback(async()=>{try{setRows(await apiGet<RequestRow[]>("/api/admin/academy-requests"));setLoaded(true)}catch(e){setError(apiErrorMessage(e,"Could not load requests."))}},[]);
 useEffect(()=>{void reload()},[reload]);
 return <details className="mb-4 rounded-xl border bg-white p-4 clean-disclosure"><summary className="cursor-pointer font-semibold text-[#800020]">Academy requests {loaded?"("+rows.length+")":""}</summary>{error&&<p role="alert">{error}</p>}{loaded&&!rows.length&&<p className="mt-2 text-sm">No pending requests.</p>}{rows.map(r=><article key={r.id} className="border-t py-3 mt-2"><p className="font-semibold">{r.name}</p><p className="text-xs">{r.plan} · {r.createdAt.slice(0,10)}</p><div className="flex gap-2 mt-2">{["approve","decline"].map(action=><button key={action} disabled={busy} className="rounded border px-3 py-2 capitalize text-sm" onClick={async()=>{if(!window.confirm(action+" Academy access? Existing plan limits remain."))return;setBusy(true);setError("");try{await apiPost("/api/admin/academy-requests",{id:r.id,action});await reload()}catch(e){setError(apiErrorMessage(e,"Could not review request."))}finally{setBusy(false)}}}>{action}</button>)}</div></article>)}</details>
}
