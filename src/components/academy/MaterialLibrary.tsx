"use client";
import {useEffect,useState} from "react";
import {CleanSection,CleanEmpty,CleanError,CleanLoading,CleanListRow} from "@/components/atelier/clean/WorkspaceUI";
import {BookOpen,FileText,Search,Scissors,ClipboardList,PlayCircle} from "lucide-react";
import { materialFailure, materialEmptyState, type MaterialFailure, type MaterialScope } from "@/lib/academy/resource-presentation";
type Material={id:string;title:string;mime:string;program_id:string|null;training_id:string|null;audience:string;programme:string;created_at:string};
const labels:Record<string,string>={trainer:"Trainer documents",training:"Training materials",assignment:"Assignments",pattern:"Sewing patterns",booklet:"Learning booklets",session:"Registered training"};
export function MaterialLibrary({scope}:{scope:MaterialScope}){
 const [items,setItems]=useState<Material[]|null>(null),[error,setError]=useState<MaterialFailure|null>(null),[query,setQuery]=useState(""),[category,setCategory]=useState("all"),[programme,setProgramme]=useState("all"),[refresh,setRefresh]=useState(0);
 useEffect(() => {
   let active = true;
   const controller = new AbortController();
   setItems(null);
   setError(null);
   setCategory("all");
   setProgramme("all");
   setQuery("");
   void fetch(`/api/academy/materials?scope=${scope}`, { cache: "no-store", signal: controller.signal })
     .then(async response => {
       if (!response.ok) {
         if (active) setError(materialFailure(response.status));
         return;
       }
       const data: unknown = await response.json();
       if (!Array.isArray(data)) throw new Error("Invalid materials response");
       if (active) setItems(data);
     })
     .catch(() => { if (active) setError("unavailable"); });
   return () => { active = false; controller.abort(); };
 }, [scope, refresh]);
 const categories=scope==="studio"?["trainer","training","assignment","pattern","booklet"]:scope==="apprentice"?["training","assignment","pattern","booklet"]:["session"];
 const allowed=(items??[]).filter(m=>categories.includes(m.audience));
 const programmes=Array.from(new Set(allowed.map(m=>m.programme).filter(Boolean))).sort();
 const shown=allowed.filter(m=>(category==="all"||m.audience===category)&&(programme==="all"||m.programme===programme)&&(m.title+" "+m.programme).toLowerCase().includes(query.trim().toLowerCase()));
 const emptyState = materialEmptyState(scope, allowed.length > 0);
 const unavailable = error === "restricted"
   ? <CleanEmpty title="You do not have access to this resource library" description="Check that you are signed into the correct Academy or studio account. If you still need access, ask your studio owner or the Academy team."/>
   : <CleanError title="Unable to load materials" retry={() => setRefresh(n => n + 1)}/>;
 // The LMS uses the same protected resource query, with plain rows and no
 // duplicate Academy masthead or redundant session-only category filter.
 if(scope==="session") return <CleanSection title="Registered training session materials">
 {error ? unavailable : !items ? <CleanLoading label="Loading materials…"/> : !allowed.length ? <CleanEmpty {...emptyState}/> : <>
 <div className="flex flex-wrap gap-2"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-3"><Search size={16} aria-hidden="true"/><input aria-label="Search learning resources" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search resources" className="min-h-11 w-full min-w-0 bg-transparent"/></label>{programmes.length>1&&<select aria-label="Filter programme" value={programme} onChange={e=>setProgramme(e.target.value)} className="min-h-11 max-w-full rounded-lg border px-2"><option value="all">All programmes</option>{programmes.map(p=><option key={p}>{p}</option>)}</select>}</div>
 <p role="status" className="mt-2 text-xs text-stone-600">{shown.length} {shown.length===1?"resource":"resources"}</p>
 {!shown.length?<CleanEmpty {...emptyState}/>:shown.map(m=>m.mime==="video/mp4"?<div key={m.id} className="border-b border-[#E4DEDD] py-3"><p className="break-words font-semibold">{m.title}</p><p className="text-sm text-stone-600">{m.programme}</p><video controls preload="none" className="mt-3 w-full rounded-lg" src={"/api/academy/materials/"+m.id}/></div>:<CleanListRow key={m.id} title={m.title} subtitle={m.programme} trailing={<a className="inline-flex min-h-11 items-center rounded-lg border border-[#800020] px-3 text-sm font-semibold text-[#800020]" href={"/api/academy/materials/"+m.id} target="_blank" rel="noopener noreferrer">Open PDF</a>}/>)}
 </>}
 </CleanSection>;
 return <section className="my-6 space-y-4 rounded-2xl border border-[#E6D6D8] bg-white p-4 sm:p-6 clean-surface"><header className="rounded-xl bg-[#4C0920] p-3 sm:p-4 text-white"><p className="text-xs font-semibold uppercase tracking-widest text-[#E5C488]">Sewsiness Academy</p><h2 className="mt-2 text-xl font-semibold">{scope==="studio"?"Trainer resource centre":scope==="apprentice"?"My learning resources":"My registered training library"}</h2></header>
 {error ? unavailable : !items ? <CleanLoading label="Loading materials…"/> : !allowed.length ? <CleanEmpty {...emptyState}/> : <>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{["all",...categories].map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)} className={"rounded-xl border p-3 text-left "+(category===c?"border-[#800020] bg-[#FAF0F3]":"border-[#E6D6D8]")}><span className="block text-xl font-semibold text-[#800020]">{allowed.filter(m=>c==="all"||m.audience===c).length}</span><span className="text-xs">{c==="all"?"All resources":labels[c]}</span></button>)}</div>
 <div className="flex flex-wrap gap-2"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-3"><Search size={16}/><input aria-label="Search learning resources" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search resources" className="min-h-11 w-full min-w-0 bg-transparent"/></label>{programmes.length>1&&<select aria-label="Filter programme" value={programme} onChange={e=>setProgramme(e.target.value)} className="min-h-11 max-w-full rounded-lg border px-2"><option value="all">All programmes</option>{programmes.map(p=><option key={p}>{p}</option>)}</select>}</div>
 <p role="status" className="text-xs text-stone-600">{shown.length} resources</p>
 <div className="grid gap-3 sm:grid-cols-2">{shown.map(m=>{const Icon=m.mime==="video/mp4"?PlayCircle:m.audience==="pattern"?Scissors:m.audience==="assignment"?ClipboardList:m.audience==="booklet"?BookOpen:FileText;return <article key={m.id} className="min-w-0 rounded-xl border p-4"><Icon className="mb-2 text-[#800020]" size={24}/><h3 className="break-words font-semibold">{m.title}</h3><p className="text-xs text-stone-600">{labels[m.audience]} · {m.programme}</p>{m.mime==="video/mp4"?<video controls preload="none" className="mt-3 w-full rounded-lg" src={"/api/academy/materials/"+m.id}/>:<a className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-[#800020] px-3 text-sm font-semibold text-white" href={"/api/academy/materials/"+m.id} target="_blank" rel="noopener noreferrer">Open PDF</a>}</article>})}</div>{!shown.length&&<CleanEmpty {...emptyState}/>}</>}
 </section>
}