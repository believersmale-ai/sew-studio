"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CleanButton, CleanDialog, CleanEmpty, CleanError, CleanField, CleanListRow, CleanLoading, CleanSection,
} from "@/components/atelier/clean/WorkspaceUI";
import { type CurriculumInput, type CurriculumUnit, publicationProblem, validateCurriculum } from "@/lib/academy/curriculum";

type Programme = {
  id: string; name: string; level: string; duration_weeks: number | null; description: string | null;
  shop_id: string | null; studio: string; units: CurriculumUnit[]; revision?: number; withdrawn_at?: string | null; kind?: "template";
};
type Data = {
  shops: { id: string; name: string }[];
  drafts: Programme[];
  programmes: Programme[];
  templates: Programme[];
  recommendations: { id: string; programme: string; studio: string; recommendation: string; created_at: string }[];
};
type Editor = Omit<CurriculumInput,"weeks"> & { id?: string; revision?: number; weeks: string };
const blank = (): Editor => ({ scope:"academy",shopId:null,name:"",level:"",weeks:"",description:"",units:[] });
const field = "block mt-1 w-full min-w-0 min-h-11 rounded-lg border border-stone-300 bg-white p-3 text-sm text-stone-900 focus-visible:outline-[#800020]";
const fromRow = (p: Programme): Editor => ({ id:p.id,revision:p.revision,scope:p.shop_id?"studio":"academy",shopId:p.shop_id,name:p.name,level:p.level,weeks:p.duration_weeks===null?"":String(p.duration_weeks),description:p.description??"",units:p.units });
const scopeLabel = (p: Programme) => p.kind==="template" ? "Suggested template" : p.shop_id ? p.studio : "Academy-wide";
const unitCount = (n: number) => `${n} ${n===1?"unit":"units"}`;

export default function CurriculumAdmin() {
  const [data,setData] = useState<Data|null>(null);
  const [loadError,setLoadError] = useState(false);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [tab,setTab] = useState<"drafts"|"programmes"|"templates"|"withdrawn"|"recommendations">("drafts");
  const [editor,setEditor] = useState<Editor|null>(null);
  const [preview,setPreview] = useState<{p:Programme;draft:boolean}|null>(null);
  const [confirm,setConfirm] = useState(false);
  const [availability,setAvailability] = useState<"withdraw"|"restore"|null>(null);
  const reload = useCallback(async () => {
    setLoadError(false);
    try {
      const r=await fetch("/api/admin/academy/curriculum",{cache:"no-store"});
      if (!r.ok) throw Error("Could not load curriculum");
      const next:Data=await r.json();
      setData(next);
      return next;
    } catch { setLoadError(true); return null; }
  },[]);
  useEffect(()=>{void reload()},[reload]);

  function update<K extends keyof Editor>(key:K,value:Editor[K]) { setEditor(e=>e?{...e,[key]:value}:e); }
  function changeUnit(i:number,key:keyof CurriculumUnit,value:string) {
    setEditor(e=>e?{...e,units:e.units.map((u,j)=>i===j?{...u,[key]:value}:u)}:e);
  }
  function openEditor(p?:Programme) {
    setError("");setNotice("");setPreview(null);setEditor(p?fromRow(p):blank());
  }
  async function save() {
    if (!editor||busy) return;
    const input=validateCurriculum({...editor,weeks:editor.weeks===""?null:Number(editor.weeks)});
    if (!input) {setError("Check the programme name, scope, duration and units.");return;}
    setBusy(true);setError("");setNotice("");
    try {
      const r=await fetch("/api/admin/academy/curriculum",{method:editor.id?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...input,...(editor.id?{id:editor.id,revision:editor.revision,action:"save"}:{})})});
      const j=await r.json();
      if(!r.ok)throw Error(j.error||"Unable to save draft");
      const next=await reload();
      const p=next?.drafts.find(d=>d.id===j.id);
      setEditor(null);setTab("drafts");
      if(p)setPreview({p,draft:true});
      setNotice("Draft saved. Review it before publishing.");
    }catch(e){setError(e instanceof Error?e.message:"Unable to save draft.");}
    finally{setBusy(false);}
  }
  async function publish() {
    if(!preview?.draft||busy)return;
    setBusy(true);setError("");setNotice("");
    try {
      const {p}=preview;
      const r=await fetch("/api/admin/academy/curriculum",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:p.id,revision:p.revision,action:"publish",confirm:true})});
      const j=await r.json();
      if(!r.ok)throw Error(j.error||"Unable to publish programme.");
      setConfirm(false);setPreview(null);setTab(p.shop_id?"programmes":"templates");
      setNotice(p.shop_id?`Programme published to ${p.studio}.`:"Suggested template published for all studios.");
      await reload();
    }catch(e){setConfirm(false);setError(e instanceof Error?e.message:"Unable to publish programme.");}
    finally{setBusy(false);}
  }

  async function changeAvailability() {
    if(!preview||!availability||busy)return;
    setBusy(true);setError("");
    try{
      const p=preview.p;
      const r=await fetch("/api/admin/academy/curriculum",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:p.id,target:p.kind==="template"?"template":"programme",action:availability,confirm:true})});
      const j=await r.json();if(!r.ok)throw Error(j.error||"Could not update availability.");
      setTab(availability==="withdraw"?"withdrawn":p.kind==="template"?"templates":"programmes");
      setNotice(availability==="withdraw"?"Withdrawn. Existing studio copies and learner history are preserved.":"Restored.");
      setAvailability(null);setPreview(null);await reload();
    }catch(e){setAvailability(null);setError(e instanceof Error?e.message:"Could not update availability.");}
    finally{setBusy(false);}
  }
  const activeProgrammes=data?.programmes.filter(p=>!p.withdrawn_at)??[];
  const activeTemplates=data?.templates.filter(p=>!p.withdrawn_at)??[];
  const archived=[...(data?.programmes??[]),...(data?.templates??[])].filter(p=>p.withdrawn_at);
  const listed=tab==="drafts"?data?.drafts??[]:tab==="programmes"?activeProgrammes:tab==="templates"?activeTemplates:archived;
  const p=preview?.p;
  const saved=p?validateCurriculum({...fromRow(p),weeks:p.duration_weeks}):null;
  const problem=preview?.draft?(saved?publicationProblem(saved):"Check the saved draft details."):null;

  return <main className="clean-route mx-auto w-full max-w-4xl min-h-screen min-w-0 space-y-6 bg-white px-4 py-5 text-[#30272A] sm:px-8">
    <a href="/admin/academy" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#800020] underline">Back to Academy</a>
    <header className="border-b border-[#E4DEDD] pb-4">
      <p className="text-sm text-[#800020]">Sewsiness Academy</p>
      <h1 className="text-2xl font-semibold text-[#30272A]">Official curriculum</h1>
    </header>
    {notice&&<p role="status" className="border-l-4 border-[#800020] bg-[#FAF5F6] p-3 text-sm">{notice}</p>}
    {error&&<p role="alert" className="border-l-4 border-red-700 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    {loadError?<CleanError title="Could not load the curriculum" retry={()=>void reload()}/>:!data?<CleanLoading label="Loading programmes…"/>:editor?
      <form className="space-y-5" onSubmit={e=>{e.preventDefault();void save()}}>
        <h2 className="text-lg font-semibold">{editor.id?"Edit draft":"New programme"}</h2>
        <fieldset disabled={busy} className="space-y-4">
          <CleanField label="Programme scope" htmlFor="scope">
            <select id="scope" className={field} value={editor.scope} onChange={e=>setEditor({...editor,scope:e.target.value as Editor["scope"],shopId:null})}>
              <option value="academy">Academy-wide suggested template (all studios)</option><option value="studio">Specific studio</option>
            </select>
          </CleanField>
          <p className="text-sm text-stone-600">{editor.scope==="academy"?"Published as a suggestion for all studios. Eligible studios can copy and customize it; no trainee is enrolled automatically.":"Only the selected studio can access this programme after publishing."}</p>
          {editor.scope==="studio"&&<CleanField label="Studio" htmlFor="studio"><select id="studio" className={field} required value={editor.shopId??""} onChange={e=>update("shopId",e.target.value||null)}>
            <option value="">Choose studio</option>{data.shops.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select></CleanField>}
          <CleanField label="Programme name" htmlFor="name"><input id="name" className={field} required maxLength={150} value={editor.name} onChange={e=>update("name",e.target.value)} placeholder="e.g. Sewing apprenticeship"/></CleanField>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <CleanField label="Level" htmlFor="level"><input id="level" className={field} maxLength={80} value={editor.level} onChange={e=>update("level",e.target.value)} placeholder="e.g. Foundation"/></CleanField>
            <CleanField label="Duration in weeks" htmlFor="weeks"><input id="weeks" className={field} type="number" min={1} max={520} value={editor.weeks} onChange={e=>update("weeks",e.target.value)}/></CleanField>
          </div>
          <CleanField label="Description" htmlFor="description"><textarea id="description" className={field} maxLength={3000} rows={3} value={editor.description} onChange={e=>update("description",e.target.value)}/></CleanField>
          <CleanSection title={`Competency units (${editor.units.length})`}>
            {!editor.units.length&&<p className="text-sm text-stone-600">Add a unit now or continue building this draft later.</p>}
            {editor.units.map((u,i)=><div className="space-y-3 border-b border-[#E4DEDD] py-4" key={i}>
              <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Unit {i+1}</h3><CleanButton variant="link" onClick={()=>update("units",editor.units.filter((_,j)=>j!==i))}>Remove</CleanButton></div>
              <CleanField label="Unit title" htmlFor={`unit-${i}`}><input id={`unit-${i}`} className={field} required maxLength={150} value={u.title} onChange={e=>changeUnit(i,"title",e.target.value)}/></CleanField>
              <CleanField label="Learning outcomes" htmlFor={`outcomes-${i}`}><textarea id={`outcomes-${i}`} className={field} rows={2} maxLength={3000} value={u.outcomes} onChange={e=>changeUnit(i,"outcomes",e.target.value)}/></CleanField>
              <CleanField label="Assessment criteria" htmlFor={`criteria-${i}`}><textarea id={`criteria-${i}`} className={field} rows={2} maxLength={3000} value={u.criteria} onChange={e=>changeUnit(i,"criteria",e.target.value)}/></CleanField>
            </div>)}
            <CleanButton variant="outline" className="mt-3" disabled={editor.units.length>=100} onClick={()=>update("units",[...editor.units,{title:"",outcomes:"",criteria:""}])}>Add unit</CleanButton>
          </CleanSection>
        </fieldset>
        <div className="flex flex-wrap gap-2"><CleanButton type="submit" disabled={busy}>{busy?"Saving…":"Save draft"}</CleanButton><CleanButton variant="outline" disabled={busy} onClick={()=>{setEditor(null);setError("")}}>Cancel</CleanButton></div>
      </form>:preview&&p?
      <section className="space-y-4">
        <CleanButton variant="link" onClick={()=>{setPreview(null);setError("")}}>Back to programmes</CleanButton>
        <div><p className="text-sm font-semibold text-[#800020]">{preview.draft?"Draft":p.withdrawn_at?"Withdrawn":"Published"} · {scopeLabel(p)}</p><h2 className="mt-1 break-words text-xl font-semibold">{p.name}</h2><p className="mt-1 text-sm text-stone-600">{p.level||"Level not set"} · {p.duration_weeks?`${p.duration_weeks} ${p.duration_weeks===1?"week":"weeks"}`:"Duration not set"}</p></div>
        {p.description&&<p className="whitespace-pre-wrap break-words text-sm">{p.description}</p>}
        <CleanSection title={`Competency units (${p.units.length})`}>{p.units.length?p.units.map((u,i)=><div key={i} className="space-y-1 border-b border-[#E4DEDD] py-3 text-sm"><h3 className="break-words font-semibold">{u.title}</h3>{u.outcomes&&<p className="whitespace-pre-wrap break-words"><span className="font-medium">Learning outcomes: </span>{u.outcomes}</p>}{u.criteria&&<p className="whitespace-pre-wrap break-words"><span className="font-medium">Assessment criteria: </span>{u.criteria}</p>}</div>):<p className="text-sm text-stone-600">No units added yet.</p>}</CleanSection>
        {preview.draft&&<><p className="text-sm text-stone-600">{problem??"This draft is private until you publish it."}</p><div className="flex flex-wrap gap-2"><CleanButton disabled={!!problem||busy} onClick={()=>setConfirm(true)}>{p.shop_id?"Publish programme":"Publish template"}</CleanButton><CleanButton variant="outline" disabled={busy} onClick={()=>openEditor(p)}>Edit draft</CleanButton></div></>}
        {!preview.draft&&<CleanButton variant="outline" disabled={busy} onClick={()=>setAvailability(p.withdrawn_at?"restore":"withdraw")}>{p.withdrawn_at?"Restore":p.kind==="template"?"Withdraw template":"Withdraw programme"}</CleanButton>}
      </section>:
      <section className="space-y-4">
        <CleanButton onClick={()=>openEditor()}>New programme</CleanButton>
        <div className="flex flex-wrap gap-1 border-b border-[#E4DEDD]" aria-label="Curriculum sections">
          {([["drafts",`Drafts (${data.drafts.length})`],["programmes",`Programmes (${activeProgrammes.length})`],["templates",`Templates (${activeTemplates.length})`],["withdrawn",`Withdrawn (${archived.length})`],["recommendations",`Feedback (${data.recommendations.length})`]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={tab===id} className={`min-h-11 min-w-0 break-words border-b-2 px-1 text-xs font-semibold sm:text-sm ${tab===id?"border-[#800020] text-[#800020]":"border-transparent text-stone-600"}`} onClick={()=>setTab(id)}>{label}</button>)}
        </div>
        {tab==="recommendations"?(data.recommendations.length?data.recommendations.map(r=><article key={r.id} className="space-y-1 border-b border-[#E4DEDD] py-3"><h2 className="break-words text-sm font-semibold">{r.programme} · {r.studio}</h2><p className="whitespace-pre-wrap break-words text-sm">{r.recommendation}</p></article>):<CleanEmpty title="No trainer feedback yet" description="Recommendations submitted by trainers will appear here."/>):
          listed.length?listed.map(row=><CleanListRow key={row.id} title={row.name} subtitle={`${scopeLabel(row)} · ${unitCount(row.units.length)}`} trailing="View" onClick={()=>{setError("");setNotice("");setPreview({p:row,draft:tab==="drafts"})}}/>):<CleanEmpty title={tab==="drafts"?"No drafts yet":tab==="withdrawn"?"Nothing withdrawn":tab==="templates"?"No suggested templates yet":"No published programmes yet"} description={tab==="drafts"?"Choose New programme to start building the curriculum.":"Review a saved draft and publish it when ready."}/>}
      </section>}
    <CleanDialog open={confirm} onOpenChange={v=>{if(!busy)setConfirm(v)}} title={p?.shop_id?"Publish programme?":"Publish suggested template?"} description={p?.shop_id?`The programme will become available to eligible members of ${p.studio}.`:"This suggestion will appear across studios. Eligible studios can make their own independent copies."}>
      <p className="text-sm font-semibold break-words">{p?.name}</p>
      <div className="flex flex-wrap justify-end gap-2"><CleanButton variant="outline" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</CleanButton><CleanButton disabled={busy} onClick={()=>void publish()}>{busy?"Publishing…":"Publish"}</CleanButton></div>
    </CleanDialog>
    <CleanDialog open={!!availability} onOpenChange={v=>{if(!busy&&!v)setAvailability(null)}} title={availability==="restore"?"Restore curriculum?":"Withdraw curriculum?"} description={availability==="restore"?"Make this available again.":"Hide from new enrolments and shared browsing. Existing enrolments, records and studio copies will remain intact."}>
      <p className="text-sm font-semibold break-words">{p?.name}</p>
      <div className="flex flex-wrap justify-end gap-2"><CleanButton variant="outline" disabled={busy} onClick={()=>setAvailability(null)}>Cancel</CleanButton><CleanButton disabled={busy} onClick={()=>void changeAvailability()}>{busy?"Saving…":availability==="restore"?"Restore":"Withdraw"}</CleanButton></div>
    </CleanDialog>
  </main>;
}

