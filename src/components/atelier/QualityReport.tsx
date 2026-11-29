"use client";
import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {apiGet} from "@/lib/api";
import {SectionCard} from "@/components/atelier/SectionCard";
type Row={staff_id:string|null;staff_name:string;inspected_orders:number;passed_orders:number;rework_orders:number;inspections:number;passed_inspections:number;repeat_inspections:number};
export function QualityReport(){
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const q=useQuery({queryKey:["quality-report",month],queryFn:()=>apiGet<Row[]>("/api/quality-report?month="+month),staleTime:0});
 const rows=q.data||[];
 const sum=(k:"inspected_orders"|"passed_orders"|"rework_orders"|"inspections"|"passed_inspections"|"repeat_inspections")=>rows.reduce((n,r)=>n+r[k],0);
 const rate=sum("inspections")?Math.round(100*sum("passed_inspections")/sum("inspections"))+"%":"—";
 return <SectionCard title="Production quality report" description="Monthly inspection activity (UTC). Assignment reflects the current order assignee, not proven responsibility for defects." className="mb-5">
 <label className="block text-sm">Reporting month <input type="month" className="rounded-lg border bg-white p-2" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}}/></label>
 {q.isLoading?<p>Loading quality report…</p>:q.isError?<p role="alert">Unable to load report. <button onClick={()=>void q.refetch()} className="underline">Retry</button></p>:<>
 <div className="my-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Orders inspected",sum("inspected_orders")],["Inspection pass rate",rate],["Latest result: rework",sum("rework_orders")],["Repeat inspections",sum("repeat_inspections")]].map(([label,value])=><div key={label} className="rounded-lg border p-3"><p className="text-xs text-stone-600">{label}</p><p className="text-xl font-semibold text-[#800020]">{value}</p></div>)}</div>
 {rows.length===0?<p className="text-sm text-stone-500">No inspections recorded this month.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Current assignee","Orders","Latest passed","Latest rework","Inspections","Repeats"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.staff_id||"unassigned"} className="border-t"><td className="p-2">{r.staff_name}</td><td className="p-2">{r.inspected_orders}</td><td className="p-2">{r.passed_orders}</td><td className="p-2">{r.rework_orders}</td><td className="p-2">{r.inspections}</td><td className="p-2">{r.repeat_inspections}</td></tr>)}</tbody></table></div>}
 <p className="mt-3 text-xs text-stone-500">Latest results are the last inspection within the selected month, not the current release status. Repeat inspections include earlier attempts from previous months. This is not an employee rating.</p></>}
 </SectionCard>
}
