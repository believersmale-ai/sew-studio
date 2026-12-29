"use client";

import { AcademyCard, AcademyCardGrid, AcademyCover } from "@/components/atelier/AcademyCards";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch, apiPost, apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import type { TrainingProgram } from "@/lib/types";
import type { CurriculumUnit } from "@/lib/academy/curriculum";
import { CleanButton, CleanDialog, CleanEmpty, CleanError, CleanField, CleanLoading, CleanSection } from "@/components/atelier/clean/WorkspaceUI";

type Template={id:string;name:string;level:string;durationWeeks:number;description:string;units:CurriculumUnit[]};
type Editor={templateId?:string;id?:string;revision?:number;unitIds:string[];name:string;level:string;weeks:string;description:string;units:CurriculumUnit[]};
const input="w-full min-w-0 min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus-visible:outline-[#800020]";

export function CurriculumTemplateEditor({editor,onClose}:{editor:Editor;onClose:()=>void}){
  const [form,setForm]=useState(editor);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const qc=useQueryClient();
  const [saved,setSaved]=useState(false);
  function update<K extends keyof Editor>(k:K,v:Editor[K]){setForm(f=>({...f,[k]:v}));}
  function unit(i:number,k:keyof CurriculumUnit,v:string){setForm(f=>({...f,units:f.units.map((u,j)=>i===j?{...u,[k]:v}:u)}));}
  async function save(){
    setBusy(true);setError("");
    try{
      const body={...form,weeks:Number(form.weeks)};
      if(form.id)await apiPatch("/api/academy/curriculum-templates",body);
      else await apiPost("/api/academy/curriculum-templates",body);
      await qc.invalidateQueries({queryKey:["training-programs"]});
      setSaved(true);
    }catch(e){setError(apiErrorMessage(e,"Could not save the studio curriculum."));}
    finally{setBusy(false);}
  }
  return <CleanDialog open onOpenChange={v=>{if(!v&&!busy)onClose()}} title={editor.id?"Edit studio curriculum":"Copy and customize"} description={editor.id?"Training records already in use are protected. Make a new copy for changes to an active programme.":"Change the suggested content before saving an independent programme for your studio."}>
    {saved?<div className="space-y-3"><p role="status" className="text-sm">Studio curriculum saved. You can assign it to trainees from Team members.</p><CleanButton onClick={onClose}>Done</CleanButton></div>:<form className="min-w-0 space-y-4" onSubmit={e=>{e.preventDefault();void save()}}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <CleanField label="Programme name" htmlFor="copy-name"><input id="copy-name" required maxLength={150} className={input} value={form.name} onChange={e=>update("name",e.target.value)}/></CleanField>
        <CleanField label="Level" htmlFor="copy-level"><input id="copy-level" required maxLength={80} className={input} value={form.level} onChange={e=>update("level",e.target.value)}/></CleanField>
        <CleanField label="Duration in weeks" htmlFor="copy-weeks"><input id="copy-weeks" required type="number" min={1} max={520} className={input} value={form.weeks} onChange={e=>update("weeks",e.target.value)}/></CleanField>
        <CleanField label="Description" htmlFor="copy-description"><textarea id="copy-description" rows={3} maxLength={3000} className={input} value={form.description} onChange={e=>update("description",e.target.value)}/></CleanField>
        <CleanSection title={`Competency units (${form.units.length})`}>
          {form.units.map((u,i)=><div key={i} className="space-y-3 border-b border-[#E4DEDD] py-3">
            <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Unit {i+1}</h3>{i>=form.unitIds.length&&<CleanButton variant="link" onClick={()=>update("units",form.units.filter((_,j)=>i!==j))}>Remove</CleanButton>}</div>
            <CleanField label="Unit title" htmlFor={`copy-title-${i}`}><input id={`copy-title-${i}`} required maxLength={150} className={input} value={u.title} onChange={e=>unit(i,"title",e.target.value)}/></CleanField>
            <CleanField label="Learning outcomes" htmlFor={`copy-outcomes-${i}`}><textarea id={`copy-outcomes-${i}`} maxLength={3000} rows={2} className={input} value={u.outcomes} onChange={e=>unit(i,"outcomes",e.target.value)}/></CleanField>
            <CleanField label="Assessment criteria" htmlFor={`copy-criteria-${i}`}><textarea id={`copy-criteria-${i}`} maxLength={3000} rows={2} className={input} value={u.criteria} onChange={e=>unit(i,"criteria",e.target.value)}/></CleanField>
          </div>)}
          <CleanButton className="mt-3" variant="outline" disabled={form.units.length>=100} onClick={()=>update("units",[...form.units,{title:"",outcomes:"",criteria:""}])}>Add unit</CleanButton>
        </CleanSection>
      </fieldset>
      {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2"><CleanButton type="submit" disabled={busy||!form.units.length}>{busy?"Saving…":"Save studio curriculum"}</CleanButton><CleanButton variant="outline" disabled={busy} onClick={onClose}>Cancel</CleanButton></div>
    </form>}
  </CleanDialog>;
}

export function StudioCurriculumTemplates(){
  const user=useAuth(s=>s.user);
  const q=useQuery({queryKey:["curriculum-templates",user?.id,user?.shopId],queryFn:()=>apiGet<Template[]>("/api/academy/curriculum-templates")});
  const [selected,setSelected]=useState<Template|null>(null);
  return <CleanSection title="Suggested curriculum templates" className="mb-6">
    <p className="mb-2 text-sm text-stone-600">Copy a template, adapt it to your studio and assign your own trainees. The Academy suggestion stays unchanged.</p>
    {q.isPending?<CleanLoading label="Loading templates…"/>:q.isError?<CleanError title="Could not load templates" retry={()=>void q.refetch()}/>:!q.data?.length?<CleanEmpty title="No suggested templates yet" description="Check back when the Academy publishes a template."/>:<AcademyCardGrid>{q.data.map(t=><AcademyCard key={t.id} kind="template" title={t.name}
      description={t.description} meta={[t.level, `${t.durationWeeks} ${t.durationWeeks===1?"week":"weeks"}`, `${t.units.length} ${t.units.length===1?"unit":"units"}`]}
      action="Customize" onClick={()=>setSelected(t)}/>)}</AcademyCardGrid>}
    {selected&&<CurriculumTemplateEditor key={selected.id} editor={{templateId:selected.id,unitIds:[],name:selected.name,level:selected.level,weeks:String(selected.durationWeeks),description:selected.description,units:selected.units}} onClose={()=>setSelected(null)}/>}
  </CleanSection>;
}
export function EditStudioCurriculum({program,onClose}:{program:TrainingProgram;onClose:()=>void}){
  const units=[...program.units].sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
  return <CurriculumTemplateEditor editor={{id:program.id,revision:program.templateRevision,unitIds:units.map(u=>u.id),name:program.name,level:program.level,weeks:String(program.durationWeeks),description:program.description??"",units:units.map(u=>({title:u.title,outcomes:u.learningOutcomes??"",criteria:u.assessmentCriteria??""}))}} onClose={onClose}/>;
}

/** Staff and apprentices can browse the suggestions without trainer criteria. */
export function SuggestedTemplateOutlines(){
  const user=useAuth(s=>s.user);
  const q=useQuery({queryKey:["academy-outlines",user?.id,user?.shopId,user?.role],queryFn:()=>apiGet<(Omit<Template,"units">&{kind:string;units:{title:string;outcomes:string}[]})[]>("/api/academy/curriculum-outlines")});
  const templates=q.data?.filter(t=>t.kind==="template")??[];
  return <CleanSection title="Suggested curriculum templates" className="mt-6">
    {q.isPending?<CleanLoading label="Loading suggestions…"/>:q.isError?<CleanError retry={()=>void q.refetch()}/>:!templates.length?<CleanEmpty title="No suggested templates yet" description="Check back when the Academy publishes a suggestion."/>:templates.map(t=><details key={t.id} className="my-3 min-w-0 overflow-hidden rounded-xl border border-[#E6D4D8] bg-white"><summary className="min-h-11 cursor-pointer break-words p-3 font-semibold text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">{t.name}</summary><div className="space-y-2 px-3 pb-3 text-sm"><AcademyCover compact kind="template" topic={t.name}/><p className="text-stone-600">{t.level} · {t.durationWeeks} {t.durationWeeks===1?"week":"weeks"}</p><p className="whitespace-pre-wrap break-words">{t.description}</p>{t.units.map((u,i)=><div key={i} className="border-t border-[#E4DEDD] pt-2"><h3 className="break-words font-semibold">{u.title}</h3><p className="whitespace-pre-wrap break-words">{u.outcomes}</p></div>)}<p className="text-stone-600">Your studio owner or trainer can customize this suggested curriculum.</p></div></details>)}
  </CleanSection>;
}
