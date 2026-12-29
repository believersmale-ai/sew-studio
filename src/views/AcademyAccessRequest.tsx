"use client";
import { CleanError, CleanLoading } from "@/components/atelier/clean/WorkspaceUI";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useState} from "react";
import {apiGet,apiPost,apiErrorMessage} from "@/lib/api";
export function AcademyAccessRequest(){
 const q=useQuery<{enabled:boolean;status:string|null}>({queryKey:["academy-access"],queryFn:()=>apiGet("/api/plan/academy-request"),retry:false});
 const client=useQueryClient();const [busy,setBusy]=useState(false),[error,setError]=useState("");
 if(q.isLoading)return <CleanLoading label="Loading Academy access…"/>;
 if(q.isError)return <CleanError title="Could not load Academy access" retry={()=>void q.refetch()}/>;
 if(!q.data)return null;
 return <section className="rounded-xl border bg-white p-4 space-y-2 clean-surface"><h3 className="font-semibold text-[#800020]">Academy access</h3><p className="text-sm">{q.data.enabled?"Academy enabled. Your plan and role permissions still apply.":q.data.status==="pending"?"Your request is awaiting administrator review.":"Add apprenticeship management when your studio needs it."}</p>{!q.data.enabled&&q.data.status!=="pending"&&<button type="button" disabled={busy} className="rounded-lg bg-[#800020] px-4 py-2 text-sm text-white" onClick={async()=>{setBusy(true);setError("");try{await apiPost("/api/plan/academy-request",{});await client.invalidateQueries({queryKey:["academy-access"]})}catch(e){setError(apiErrorMessage(e,"Could not request Academy access."))}finally{setBusy(false)}}}>Request Academy access</button>}{error&&<p role="alert">{error}</p>}</section>
}
