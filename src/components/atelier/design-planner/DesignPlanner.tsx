"use client";
import { useEffect, useState, useRef, type ChangeEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pen,MousePointer2,Spline,Square,Circle,Minus,PaintBucket,Eraser,Undo2,Redo2,Plus,ArrowLeft,Search,Upload,Check,Copy,ExternalLink } from "lucide-react";
import { api,apiGet,apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { useMenuSettings } from "@/stores/menu-settings";
import { useRoleAccess } from "@/stores/role-access";
import { getPlanEntitlements } from "@/lib/plans";
import { takeDesignConcept,markDesignReturn } from "@/lib/design-planner-handoff";
import { DesignStageNav,DesignPlanningStages } from "./DesignPlanningStages";
import { useNav } from "@/stores/nav";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { blankDocument,blankPlanning,outlineFactory,DESIGN_COLOURS,GARMENTS,DESIGN_STATUSES,STATUS_LABEL,TEMPLATE_KEYS,TEMPLATE_LABEL,designDocumentSchema,type DesignDocument,type DesignElement,type SavedDesign,type DesignSummary,type DesignWrite,type TemplateKey } from "@/lib/design-planner";
import { SketchCanvas,type Tool,type Side } from "./SketchCanvas";
import { DesignMeasurementPanel } from "./DesignMeasurementPanel";
import { CustomerMeasurementPicker } from "./CustomerMeasurementPicker";
import { blankDesignMeasurements } from "@/lib/design-measurements";
import type { Order } from "@/lib/types";

const field="min-h-11 w-full rounded-md border border-[#e5d9dd] bg-white px-3 py-2 text-sm text-[#35121d] outline-none focus:ring-2 focus:ring-[#800020]/25";
const label="block space-y-1 text-xs font-semibold text-[#624650]";
const toolItems=[["select","Select",MousePointer2],["pen","Pen",Pen],["curve","Curve",Spline],["line","Line",Minus],["rectangle","Rectangle",Square],["ellipse","Ellipse",Circle],["fill","Fill",PaintBucket],["erase","Erase",Eraser]] as const;

function Badge({status}:{status:DesignDocument["status"]}){
 return <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-semibold ${status==="approved"?"bg-emerald-50 text-emerald-800":status==="review"?"bg-amber-50 text-amber-800":"bg-[#f4eef0] text-[#715d65]"}`}>{STATUS_LABEL[status]}</span>;
}
async function picture(file:File):Promise<string>{
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8*1024*1024)throw Error("Choose a JPEG, PNG or WebP under 8 MB.");
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>30_000_000)throw Error("Choose a smaller photograph.");
  const scale=Math.min(1,650/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processing is unavailable.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(let q=.85;q>=.45;q-=.1){const data=canvas.toDataURL("image/jpeg",q);if(data.length<220000)return data;}
  throw Error("The image is too detailed. Try a smaller crop.");
 }finally{URL.revokeObjectURL(url);}
}
type PracticeMeta={kind?:"exercise"|"practice";state?:"draft"|"published"|"submitted"|"changes"|"reviewed";access?:"own"|"exercise"|"submission";feedback?:string;sourceExerciseId?:string|null;authorName?:string|null};
type ListResult={studioId:string;designs:(DesignSummary&PracticeMeta)[];hasMore:boolean;counts:{status:string;count:number}[];writable?:boolean};
type DetailResponse={studioId:string;design:SavedDesign&PracticeMeta;writable?:boolean};
type Draft={id:string;revision:string|null;linkedOrderId:string|null;document:DesignDocument}&PracticeMeta;
const practiceLabels={draft:"Draft",published:"Published exercise",submitted:"Submitted",changes:"Changes requested",reviewed:"Reviewed"};
function PracticeBadge({state}:{state?:PracticeMeta["state"]}){return <span className="rounded-full bg-[#f4eef0] px-2 py-1 text-[11px] font-semibold text-[#715d65]">{practiceLabels[state??"draft"]}</span>;}
const createDraft=(practice=false):Draft=>({id:crypto.randomUUID(),revision:null,linkedOrderId:null,document:practice?blankDocument():{...blankDocument(),planning:blankPlanning()}});

export default function DesignPlanner({studioId,ownerId,onBack,practiceRole}:{studioId:string;ownerId:string;onBack:()=>void;practiceRole?:"trainer"|"trainee"}){
 const practice=!!practiceRole,endpoint=practice?"/api/academy/practice-designs":"/api/design-plans";
 const qc=useQueryClient(),go=useNav(s=>s.go),params=useNav(s=>s.params);
 const user=useAuth(s=>s.user),enabled=useMenuSettings(s=>s.enabled),menuError=useMenuSettings(s=>s.error),academyPaidUntil=useMenuSettings(s=>s.academyPaidUntil),access=useRoleAccess(s=>s.data);
 const canStyle=!practice&&!!user?.shop&&user.role==="madam"&&enabled?.["style-assist"]===true&&!menuError&&access?.access["style-assist"]?.view===true;
 const canEdit=!practice&&!!user?.shop&&user.role==="madam"&&enabled?.orders===true&&!menuError&&access?.access.orders?.edit===true&&getPlanEntitlements(user.shop.plan,user.shop.trial_ends_at,new Date(),academyPaidUntil).canWrite("orders");
 const [stage,setStage]=useState(0),[outlineChoice,setOutlineChoice]=useState<TemplateKey|"">(""),[outlineDismissed,setOutlineDismissed]=useState(false);
 const imported=useRef(false);
 const scope={ownerId,studioId};
 const [draft,setDraft]=useState<Draft|null>(null),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [feedback,setFeedback]=useState(""),[showCustomerMeasurements,setShowCustomerMeasurements]=useState(false);
 const [search,setSearch]=useState(""),[status,setStatus]=useState("all"),[garment,setGarment]=useState("all"),[page,setPage]=useState(0);
 const [side,setSide]=useState<Side>("front"),[tool,setTool]=useState<Tool>("pen"),[selected,setSelected]=useState<{side:Side;id:string}|null>(null),[ink,setInk]=useState("#800020"),[width,setWidth]=useState(2),[fillType,setFillType]=useState<"solid"|"fabric">("solid");
 const [history,setHistory]=useState<Draft[]>([]),[redo,setRedo]=useState<Draft[]>([]),[showReference,setShowReference]=useState(false),[zoom,setZoom]=useState(100);
 const fabricPicker=useRef<HTMLInputElement>(null),refPicker=useRef<HTMLInputElement>(null);
 const listKey=["design-plans",studioId,ownerId,endpoint,search,status,garment,page];
 const list=useQuery({queryKey:listKey,queryFn:()=>apiGet<ListResult>(`${endpoint}?q=${encodeURIComponent(search)}&${practice?"filter":"status"}=${status}&garment=${encodeURIComponent(garment)}&page=${page}`),enabled:!draft});
 const orders=useQuery({queryKey:["design-planner-orders",studioId,ownerId],queryFn:()=>apiGet<Order[]>("/api/orders"),enabled:!!draft&&!practice});
 const matching=list.data?.studioId===studioId?list.data:null;
 const filtersActive=!!search.trim()||status!=="all"||garment!=="all";
 function resetFilters(){setSearch("");setStatus("all");setGarment("all");setPage(0);}
 const writable=!practice?canEdit:matching?.writable===true;
 const readOnly=!!draft&&(!writable||practice&&(draft.access&&draft.access!=="own"||draft.state&&["published","submitted","reviewed"].includes(draft.state)));
 useEffect(()=>{if(!dirty)return;const listener=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",listener);return()=>window.removeEventListener("beforeunload",listener);},[dirty]);
 function openDraft(value:Draft,saved:boolean){setStage(practice||saved?4:0);setOutlineDismissed(saved);setOutlineChoice("");setDraft(value);setDirty(!saved);setHistory([]);setRedo([]);setSelected(null);setSide("front");setTool("pen");setInk(value.document.colour);setWidth(2);setFillType(value.document.fabric?"fabric":"solid");setShowReference(false);setZoom(100);setMessage("");setFeedback(value.feedback??"");}
 useEffect(()=>{
  if(practice||imported.current||params.designPlanner!=="1"||!canEdit)return;
  imported.current=true;
  const transfer=takeDesignConcept(scope);if(!transfer)return;
  let cancelled=false;setBusy(true);
  void (async()=>{
   try{
    let base=createDraft(false);
    if(transfer.targetId){
     const r=await apiGet<DetailResponse>(endpoint+"?id="+encodeURIComponent(transfer.targetId));
     if(r.studioId!==studioId||r.design.id!==transfer.targetId)throw Error("Design unavailable.");
     base=r.design;
    }
    const d=base.document,v=transfer.payload,old=d.planning??blankPlanning();
    let reference=d.reference;
    if(!reference&&v.image){
     try{const [mime,encoded]=v.image.split(";base64,");const b=Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));reference=await picture(new File([b], "style-reference", {type:mime.replace("data:","")}));}catch{/* keep description; never fetch an external URL */}
    }
    if(cancelled||useAuth.getState().user?.id!==ownerId||useAuth.getState().user?.shopId!==studioId||useAuth.getState().user?.role!=="madam")return;
    const planning={...old,conceptName:v.planning.conceptName,audience:old.audience==="unspecified"?v.planning.audience:old.audience,occasion:old.occasion||v.planning.occasion,silhouette:old.silhouette||v.planning.silhouette,fit:old.fit||v.planning.fit,detailing:old.detailing||v.planning.detailing,material:old.material||v.planning.material,trims:old.trims||v.planning.trims,colourNotes:old.colourNotes||v.planning.colourNotes,inspiration:[old.inspiration,v.planning.inspiration].filter(Boolean).join("\n").slice(0,1200)};
    const merged={...d,title:base.revision?d.title:v.title,garment:base.revision?d.garment:v.garment,neckline:d.neckline||v.neckline,sleeve:d.sleeve||v.sleeve,length:d.length||v.length,reference,planning};
    openDraft({...base,document:merged},!!base.revision);setDirty(true);setStage(1);setMessage("Style Assist concept added as inspiration. Review it before saving.");
   }catch{if(!cancelled)setMessage("Could not open the selected design; your saved designs are unchanged.");}
   finally{if(!cancelled)setBusy(false);}
  })();
  return()=>{cancelled=true;};
 },[practice,params.designPlanner,canEdit,studioId,ownerId]);
 function openStyle(){if(!draft||!canStyle||busy)return;if(!draft.revision||dirty){setMessage("Save the design draft before opening Style Assist. Your work will be retained.");return;}markDesignReturn(scope,draft.id);go("style-assist",{id:draft.document.planning?.customerId??null});}
 function changePlanning(patch:Partial<NonNullable<DesignDocument["planning"]>>){if(draft)changeDoc({planning:{...(draft.document.planning??blankPlanning()),...patch}});}
 function suggestedOutline():TemplateKey|""{if(!draft)return "";const d=draft.document,detail=(d.planning?.silhouette??"").toLowerCase();if(d.garment==="Dress")return detail.includes("wrap")?"wrap":"gown";if(d.garment==="Trousers")return "trousers";if(d.garment==="Top")return "blouse";if(d.garment==="Jacket")return "blazer";if(d.garment==="Skirt")return "skirt";if(/kaftan|tunic|agbada/i.test(d.title))return "kaftan";return "";}
 function advance(stageNext:number){if(stageNext===4){setOutlineChoice(suggestedOutline());setShowReference(false);}setStage(stageNext);}
 function applyInitialOutline(){if(!draft||!outlineChoice||readOnly||busy||draft.document.front.length||draft.document.back.length)return;const d=draft.document;changeDoc({front:[outlineFactory(outlineChoice,d.colour,!!d.fabric)],back:[outlineFactory(outlineChoice,d.colour,!!d.fabric)]});setOutlineDismissed(true);setShowReference(false);setMessage("Editable front and back outlines created. Refine them using the drawing tools.");}
 function edit(next:Draft){if(!draft||readOnly)return;setHistory(h=>[...h.slice(-19),draft]);setRedo([]);setDraft(next);setDirty(true);setMessage("");}
 function changeDoc(patch:Partial<DesignDocument>){if(draft)edit({...draft,document:{...draft.document,...patch}});}
 function applyColour(value:string){setInk(value);setFillType("solid");if(!draft)return;const next={...draft.document,colour:value};for(const side of ["front","back"] as const){next[side]=next[side].map(x=>x.closed&&(selected?selected.side===side&&selected.id===x.id:x.kind==="outline")?{...x,colour:value,fill:"solid"}:x);}edit({...draft,document:next});}
 function editFace(which:Side,shapes:DesignElement[]){if(!draft)return;if(shapes.length>100||shapes.reduce((sum,s)=>sum+s.points.length,0)+draft.document[which==="front"?"back":"front"].reduce((sum,s)=>sum+s.points.length,0)>12000){setMessage("This sketch is full. Save a simpler version.");return;}changeDoc({[which]:shapes});}
 function chooseOutline(key:TemplateKey){
  if(!draft)return;
  if((draft.document.front.length||draft.document.back.length)&&!window.confirm("Replace both sketch sides with this outline? You can undo this."))return;
  changeDoc({front:[outlineFactory(key,ink,!!draft.document.fabric)],back:[outlineFactory(key,ink,!!draft.document.fabric)],garment:key==="trousers"?"Trousers":key==="blouse"?"Top":key==="blazer"?"Jacket":key==="skirt"?"Skirt":"Dress"});
  setSelected(null);
 }
 function clearCanvas(){if(!draft)return;if((draft.document.front.length||draft.document.back.length)&&!window.confirm("Clear the drawing? You can undo this."))return;changeDoc({front:[],back:[]});setSelected(null);setTool("pen");}
 function undo(){if(!draft||!history.length)return;setRedo(r=>[...r,draft]);setDraft(history.at(-1)!);setHistory(h=>h.slice(0,-1));setSelected(null);setDirty(true);}
 function redoEdit(){if(!draft||!redo.length)return;setHistory(h=>[...h.slice(-19),draft]);setDraft(redo.at(-1)!);setRedo(r=>r.slice(0,-1));setSelected(null);setDirty(true);}
 async function load(id:string){if(busy)return;setBusy(true);setMessage("");try{const r=await apiGet<DetailResponse>(endpoint+"?id="+encodeURIComponent(id));if(r.studioId!==studioId)throw Error("Studio changed.");openDraft(r.design,true);}catch(e){setMessage(apiErrorMessage(e,"Could not open that design."));}finally{setBusy(false);}}
 async function save(){if(!draft||busy||readOnly)return;const doc=designDocumentSchema.safeParse(draft.document);if(!doc.success){setMessage("Enter a design name and simplify oversized drawings if needed.");return;}setBusy(true);setMessage("");try{
   const body:DesignWrite={studioId,id:draft.id,revision:draft.revision,linkedOrderId:draft.linkedOrderId,document:doc.data};
   const r=await api<DetailResponse>(endpoint,{method:"PUT",body:JSON.stringify(body)});
   if(r.studioId!==studioId)throw Error("Studio changed.");
   setDraft(r.design);setHistory([]);setRedo([]);setDirty(false);setMessage(practice?"Practice design saved.":"Design saved.");
   await qc.invalidateQueries({queryKey:["design-plans",studioId,ownerId,endpoint]});
 }catch(e){setMessage(apiErrorMessage(e,"Could not save the design."));}finally{setBusy(false);}}
 function back(){if(busy||dirty&&!window.confirm("Leave without saving your draft?"))return;setDraft(null);setDirty(false);setHistory([]);setRedo([]);setMessage("");}
 function leave(){if(busy||dirty&&!window.confirm("Leave the planner without saving your changes?"))return;onBack();}
 async function upload(e:ChangeEvent<HTMLInputElement>,kind:"fabric"|"reference"){
  const f=e.target.files?.[0];e.target.value="";if(!f||!draft||busy)return;
  setBusy(true);setMessage("");try{const data=await picture(f);
   if(kind==="fabric"){
    const withFabric=(items:DesignElement[])=>items.map(x=>x.closed?{...x,fill:"fabric" as const}:x);
    changeDoc({fabric:data,front:withFabric(draft.document.front),back:withFabric(draft.document.back)});setFillType("fabric");setMessage(draft.document.front.some(x=>x.closed)||draft.document.back.some(x=>x.closed)?"Fabric pattern applied to closed garment shapes.":"Fabric swatch added. New outlines can use the pattern.");
   }else{changeDoc({reference:data});setShowReference(true);setMessage("Reference added. Drawing remains editable.");}
  }catch(e){setMessage(e instanceof Error?e.message:"Image could not be loaded.");}finally{setBusy(false);}
 }
 function removeFabric(){if(!draft)return;const solid=(a:DesignElement[])=>a.map(s=>s.fill==="fabric"?{...s,fill:"solid" as const}:s);changeDoc({fabric:null,tintStrength:0,front:solid(draft.document.front),back:solid(draft.document.back)});setFillType("solid");}
 const showSetup=!!draft&&!practice&&!readOnly&&stage===4&&!outlineDismissed&&!draft.document.front.length&&!draft.document.back.length;
 const activeShape=draft&&selected?draft.document[selected.side].find(x=>x.id===selected.id):null;
 function applyPatternToSelected(){if(!draft||!selected||!activeShape?.closed||!draft.document.fabric)return;editFace(selected.side,draft.document[selected.side].map(x=>x.id===selected.id?{...x,fill:"fabric"}:x));setFillType("fabric");}
 function closeSelected(){if(!draft||!selected||!activeShape||activeShape.kind!=="pen"||activeShape.closed)return;editFace(selected.side,draft.document[selected.side].map(x=>x.id===selected.id?{...x,closed:true,colour:ink,fill:fillType==="fabric"&&draft.document.fabric?"fabric":"solid"}:x));}
 function copyDraft(){if(!draft||busy||!writable)return;const copy={...draft.document,...(draft.document.planning?{planning:{...draft.document.planning,customerId:null}}:{}),title:(draft.document.title+" (copy)").slice(0,100),status:"draft" as const,front:draft.document.front.map(s=>({...s,id:crypto.randomUUID()})),back:draft.document.back.map(s=>({...s,id:crypto.randomUUID()}))};openDraft({id:crypto.randomUUID(),revision:null,linkedOrderId:null,document:copy},false);}
 function useCustomerMeasurements(result:{bodyCm:Record<string,number>;finishedCm:Record<string,number>;dateTaken:string}){
  if(!draft||practice||busy||readOnly)return false;
  const v=draft.document.measurements??blankDesignMeasurements();
  if((Object.keys(v.bodyCm).length||Object.keys(v.finishedCm).length)&&!window.confirm("Replace body measurements and matching garment dimensions in this design draft? The original saved customer measurements will not change."))return false;
  changeDoc({measurements:{...v,bodyCm:result.bodyCm,finishedCm:{...v.finishedCm,...result.finishedCm}}});
  setMessage("Original confirmed measurements copied into your draft. Customer record unchanged.");
  return true;
 }
 async function practiceAction(action:string){
  if(!draft?.revision||!practice||busy||dirty||!writable)return;
  if((action==="submit"||action==="publish")&&!window.confirm(action==="submit"?"Submit this practice design to your assigned trainer?":"Publish this exercise for your assigned apprentices?"))return;
  setBusy(true);setMessage("");
  try{await api(endpoint,{method:"PATCH",body:JSON.stringify({id:draft.id,revision:draft.revision,action,feedback})});
   const r=await apiGet<DetailResponse>(endpoint+"?id="+encodeURIComponent(draft.id));if(r.studioId!==studioId)throw Error("Studio changed.");
   openDraft(r.design,true);setMessage("Practice design updated.");await qc.invalidateQueries({queryKey:["design-plans",studioId,ownerId,endpoint]});
  }catch(e){setMessage(apiErrorMessage(e,"Could not complete that action."));}finally{setBusy(false);}
 }
 async function startExercise(){
  if(!draft||draft.access!=="exercise"||busy||!writable)return;
  setBusy(true);setMessage("");
  try{const r=await api<DetailResponse>(endpoint,{method:"POST",body:JSON.stringify({exerciseId:draft.id})});if(r.studioId!==studioId)throw Error("Studio changed.");
   openDraft(r.design,true);setMessage("Exercise copied into your own practice draft.");await qc.invalidateQueries({queryKey:["design-plans",studioId,ownerId,endpoint]});
  }catch(e){setMessage(apiErrorMessage(e,"Could not start this exercise."));}finally{setBusy(false);}
 }
 const frame=(which:Side)=>draft?<div className={`min-w-0 ${side===which?"block":"hidden xl:block"}`}><span className="block p-2 text-center text-[10px] font-semibold uppercase tracking-widest text-stone-500">{which}</span><div className="overflow-auto border-t border-[#e7dedb]"><div style={{width:`${zoom}%`}}><SketchCanvas side={which} shapes={draft.document[which]} document={draft.document} fabricSrc={draft.document.fabric} interactive tool={busy?"select":tool} ink={ink} width={width} fillType={fillType} selected={selected?.side===which?selected.id:null} onSelect={id=>{setSide(which);setSelected(id?{side:which,id}:null);}} onCommit={shapes=>{if(!busy)editFace(which,shapes);}}/></div></div></div>:null;

 return <div data-design-planner className="mx-auto w-full max-w-[1440px] px-3 pt-2 pb-7 sm:px-5 sm:pt-4">
   <nav className="mb-2 flex gap-6 border-b border-[#EEDFE3] sm:mb-4" aria-label={practice?"Learning sections":"Orders sections"}>
    <button type="button" className="min-h-11 px-1 text-sm text-stone-600" onClick={leave}>{practice?"Back to learning":"Order list"}</button>
    <span className="flex min-h-11 items-center border-b-2 border-[#800020] px-1 text-sm font-semibold text-[#800020]">{practice?"Practice design planner":"Design planner"}</span>
   </nav>
   {draft?<><div className="mb-3 flex flex-wrap items-start justify-between gap-2 sm:mb-4 sm:gap-3">
    <div className="min-w-0"><button onClick={back} aria-label={practice?"Practice designs":"Design planner"} className="inline-flex min-h-11 items-center gap-2 text-sm text-[#800020]"><ArrowLeft className="size-4"/> {practice?"Practice designs":"All designs"}</button>
    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#946c40]">{practice?"Academy practice":"Design draft"} {practice?<PracticeBadge state={draft.state}/>:<Badge status={draft.document.status}/>}{dirty&&<span className="text-[#800020]">Unsaved changes</span>}</div>
    <h1 className="break-words text-2xl font-semibold text-[#35121d] sm:text-3xl">{draft.document.title||"Untitled design"}</h1><p className={practice?"text-sm text-stone-600":"hidden text-sm text-stone-600 sm:block"}>{practice?draft.access==="submission"?("Apprentice: "+(draft.authorName??"Assigned apprentice")):draft.access==="exercise"?("Trainer: "+(draft.authorName??"Your trainer")):"Learning workspace · use sample designs and measurements.":"Plan the garment, develop a technical drawing and review."}</p></div>
    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
      {(practice||stage===4&&!showSetup)&&<PremiumButton type="button" variant="outline" className="lg:hidden" onClick={()=>document.getElementById("design-measurement-panel")?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})}>Measurements</PremiumButton>}
      {!readOnly&&<><PremiumButton variant="outline" disabled={busy} onClick={copyDraft}><Copy className="size-4"/> Copy</PremiumButton><PremiumButton disabled={busy} className="flex-1" onClick={()=>void save()}>{busy?"Working…":<><Check className="size-4"/> Save draft</>}</PremiumButton></>}
      {practice&&writable&&draft.revision&&!dirty&&(!draft.access||draft.access==="own")&&practiceRole==="trainer"&&<PremiumButton disabled={busy} variant="outline" onClick={()=>void practiceAction(draft.state==="published"?"retract":"publish")}>{draft.state==="published"?"Return to draft":"Publish exercise"}</PremiumButton>}
      {practice&&writable&&draft.revision&&!dirty&&(!draft.access||draft.access==="own")&&practiceRole==="trainee"&&(!draft.state||["draft","changes"].includes(draft.state))&&<PremiumButton disabled={busy} variant="outline" onClick={()=>void practiceAction("submit")}>Submit to trainer</PremiumButton>}
      {practice&&draft.access==="exercise"&&writable&&<PremiumButton disabled={busy} onClick={()=>void startExercise()}>Start exercise</PremiumButton>}
    </div>
   </div>
   {message&&<p role="status" className="mb-3 rounded-md border border-[#eadde2] px-3 py-2 text-sm text-[#624650]">{message}</p>}
   {practice&&draft.feedback&&<div className="mb-3 rounded-md border border-[#EADDE0] bg-white p-3"><p className="text-xs font-semibold text-[#800020]">Trainer feedback</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{draft.feedback}</p></div>}
   {!practice&&<DesignStageNav stage={stage} onStage={advance} disabled={busy}/>}
   {!practice&&stage!==4&&<DesignPlanningStages stage={stage} document={draft.document} studioId={studioId} ownerId={ownerId} currency={user?.shop?.currency??"GHS"} disabled={busy||!!readOnly} canStyle={canStyle} onDoc={changeDoc} onPlanning={changePlanning} onColour={applyColour} onUpload={kind=>(kind==="fabric"?fabricPicker:refPicker).current?.click()} onRemoveFabric={removeFabric} onStyle={openStyle} onStage={advance} onHandoff={()=>{if(draft.linkedOrderId&&(!dirty||window.confirm("Leave without saving changes?")))go("order",{id:draft.linkedOrderId});}} linkedOrderId={draft.linkedOrderId} canOpenOrder={canEdit}/>}
   {showSetup&&<section className="mb-3 rounded-lg border border-[#eadde0] bg-white p-4 lg:p-3.5" aria-label="Create drawing from plan"><div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><div className="space-y-2"><p className="text-xs font-semibold uppercase tracking-wider text-[#946c40]">Drawing setup</p><h2 className="text-lg font-semibold text-[#35121d]">Create editable front &amp; back outlines</h2><p className="text-sm text-stone-600">Based on garment category, selected colour and fabric. The planned silhouette, neckline and sleeve remain specifications to refine manually; this is not AI vector conversion.</p><label className={label}>Initial garment outline<select className={field} value={outlineChoice} onChange={e=>setOutlineChoice(e.target.value as TemplateKey|"")}><option value="">No outline / custom manual sketch</option>{TEMPLATE_KEYS.map(k=><option key={k} value={k}>{TEMPLATE_LABEL[k]}</option>)}</select></label>{!outlineChoice&&<p className="text-xs text-stone-600">No suitable template selected. Begin with your own drawing or choose another outline.</p>}<div className="flex flex-wrap gap-2"><PremiumButton disabled={!outlineChoice||busy} onClick={applyInitialOutline}>Create drawing</PremiumButton><PremiumButton variant="outline" onClick={()=>setOutlineDismissed(true)}>Start blank canvas</PremiumButton></div></div><div className="grid grid-cols-2 gap-1 overflow-hidden rounded-md border border-[#eadde0] bg-[#faf5f7]">{(["front","back"] as const).map(side=><div key={side}><p className="p-2 text-center text-xs capitalize">{side} · preview</p><SketchCanvas side={side} document={draft.document} shapes={outlineChoice?[{...outlineFactory(outlineChoice,draft.document.colour,!!draft.document.fabric),id:"preview-"+side}]:[]} fabricSrc={draft.document.fabric}/></div>)}</div></div><p className="mt-2 break-words text-xs text-stone-600">{[draft.document.planning?.silhouette,draft.document.planning?.fit,draft.document.neckline,draft.document.sleeve].filter(Boolean).join(" · ")}</p></section>}
   {!practice&&stage===4&&!showSetup&&!readOnly&&draft.document.planning&&<details className="mb-3 rounded-lg border border-[#eadde0] bg-white px-3"><summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 py-2 text-sm font-semibold text-[#800020]"><span>Planned design specification</span><span className="text-xs font-normal text-stone-600">{[draft.document.planning.silhouette,draft.document.neckline,draft.document.sleeve,draft.document.planning.material].filter(Boolean).join(" · ")}</span></summary><dl className="grid gap-3 border-t border-[#eadde0] py-3 text-xs sm:grid-cols-2 lg:grid-cols-3">{[["Fit / ease",draft.document.planning.fit],["Front",draft.document.planning.frontDirection],["Back",draft.document.planning.backDirection],["Detailing",draft.document.planning.detailing],["Colourway",draft.document.planning.colourNotes],["Trims",draft.document.planning.trims]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt className="font-semibold text-[#624650]">{k}</dt><dd className="mt-1 break-words text-stone-700">{v}</dd></div>)}</dl></details>}
   {(practice||stage===4&&!showSetup)&&(readOnly?<div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)]">
    <section className="self-start min-w-0 overflow-hidden rounded-lg border border-[#EADDE0] bg-white"><h2 className="p-3 font-semibold">Illustration</h2><div className="grid grid-cols-2 gap-px bg-[#eee5e5]">{(["front","back"] as const).map(s=><div key={s} className="min-w-0"><p className="p-2 text-center text-xs capitalize">{s}</p><SketchCanvas side={s} shapes={draft.document[s]} document={draft.document} fabricSrc={draft.document.fabric}/></div>)}</div><p className="p-3 text-sm whitespace-pre-wrap break-words">{draft.document.notes||"No design notes."}</p></section>
    <section className="rounded-lg border border-[#EADDE0] bg-white p-4"><DesignMeasurementPanel value={draft.document.measurements} onChange={()=>{}} disabled practice={practice}/>
      {practiceRole==="trainer"&&draft.access==="submission"&&draft.state==="submitted"&&writable&&<div className="space-y-3 pt-3"><h2 className="font-semibold">Review submission</h2><label className={label}>Feedback<textarea value={feedback} onChange={e=>setFeedback(e.target.value)} maxLength={3000} className={field+" min-h-24"}/></label><div className="flex flex-wrap gap-2"><PremiumButton disabled={busy||!feedback.trim()} onClick={()=>void practiceAction("reviewed")}>Mark reviewed</PremiumButton><PremiumButton variant="outline" disabled={busy||!feedback.trim()} onClick={()=>void practiceAction("changes")}>Request changes</PremiumButton></div></div>}
      {draft.access==="own"&&writable&&practiceRole==="trainee"&&<PremiumButton variant="outline" className="mt-3" onClick={copyDraft}>Copy to new draft</PremiumButton>}
    </section>
   </div>:   <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)]">
    <section className="self-start min-w-0 overflow-hidden rounded-lg border border-[#EADDE0] bg-white">
     <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EADDE0] px-3 py-2"><h2 className="font-semibold text-[#35121d]">Drawing workspace</h2><div className="flex rounded-md bg-[#f6eef1] p-1">
      <button aria-pressed={!showReference} className={`min-h-11 rounded px-3 text-sm ${!showReference?"bg-white text-[#800020] font-semibold":"text-[#6F565D]"}`} onClick={()=>setShowReference(false)}>Draw</button>
      <button aria-pressed={showReference} className={`min-h-11 rounded px-3 text-sm ${showReference?"bg-white text-[#800020] font-semibold":"text-[#6F565D]"}`} onClick={()=>setShowReference(true)}>Reference</button></div></div>
     {!showReference?<><div className="flex min-w-0 gap-1 overflow-x-auto border-b border-[#EADDE0] p-2" aria-label="Drawing tools">
      {toolItems.map(([key,name,Icon])=><button key={key} aria-label={name} aria-pressed={tool===key} disabled={busy} onClick={()=>setTool(key)} className={`flex min-h-12 min-w-12 flex-1 flex-col items-center justify-center gap-1 rounded-md px-1 text-[10px] ${tool===key?"border border-[#e2c5cf] bg-[#f9edf0] text-[#800020] font-semibold":"text-stone-600"}`}><Icon className="size-5"/>{name}</button>)}
      <button aria-label="Undo" disabled={!history.length||busy} onClick={undo} className="flex min-h-12 min-w-12 flex-col items-center justify-center gap-1 text-[10px] text-stone-600 disabled:opacity-40"><Undo2 className="size-5"/>Undo</button>
      <button aria-label="Redo" disabled={!redo.length||busy} onClick={redoEdit} className="flex min-h-12 min-w-12 flex-col items-center justify-center gap-1 text-[10px] text-stone-600 disabled:opacity-40"><Redo2 className="size-5"/>Redo</button>
     </div>
     <div className="flex flex-wrap items-center gap-2 border-b border-[#eadde0] bg-[#fdf8fa] p-2">
      <PremiumButton size="sm" variant="outline" disabled={busy} onClick={clearCanvas}>＋ Blank canvas</PremiumButton>
      <select aria-label="Choose garment outline" className="min-h-11 min-w-0 rounded border border-[#e2cdd4] bg-white px-2 text-xs text-[#800020]" value="" disabled={busy} onChange={e=>chooseOutline(e.target.value as TemplateKey)}><option value="" disabled>Choose outline</option>{TEMPLATE_KEYS.map(key=><option key={key} value={key}>{TEMPLATE_LABEL[key]}</option>)}</select>
      <label className="flex items-center gap-2 text-xs text-stone-600">Stroke <input type="range" aria-label="Stroke width" min="1" max="12" value={width} onChange={e=>setWidth(+e.target.value)} className="w-16"/><span>{width}px</span></label>
      <label className="flex items-center gap-2 text-xs text-stone-600"><input type="color" aria-label="Drawing colour" value={ink} onChange={e=>setInk(e.target.value)} className="size-9"/>Ink</label>
      {activeShape?.kind==="pen"&&!activeShape.closed&&<PremiumButton variant="outline" size="sm" onClick={closeSelected} disabled={busy}>Close selected shape</PremiumButton>}
      {activeShape?.closed&&draft.document.fabric&&<PremiumButton variant="outline" size="sm" onClick={applyPatternToSelected} disabled={busy}>Fill selected with fabric</PremiumButton>}
     </div>
     <div className="flex border-b border-[#eadde0] xl:hidden">{(["front","back"] as const).map(which=><button key={which} aria-pressed={side===which} onClick={()=>{setSide(which);setSelected(null);}} className={`min-h-11 flex-1 text-sm capitalize ${side===which?"border-b-2 border-[#800020] font-semibold text-[#800020]":"text-stone-500"}`}>{which}</button>)}</div>
     <div className="grid min-w-0 grid-cols-1 gap-px bg-[#e7dedb] xl:grid-cols-2">{frame("front")}{frame("back")}</div>
     <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-stone-600"><span>Editable 2D sketch · {tool} tool</span><div className="flex items-center gap-2"><button aria-label="Zoom out" onClick={()=>setZoom(z=>Math.max(100,z-25))} className="grid size-11 place-items-center rounded border">−</button><span>{zoom}%</span><button aria-label="Zoom in" onClick={()=>setZoom(z=>Math.min(200,z+25))} className="grid size-11 place-items-center rounded border">＋</button></div></div>
     </>:<div className="p-4 text-center">{draft.document.reference?<img src={draft.document.reference} alt="Optional design reference" className="mx-auto max-h-96 max-w-full rounded-md object-contain"/>:<p className="py-10 text-sm text-stone-600">No reference uploaded. You can draw independently.</p>}</div>}
     <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eadde0] p-3"><div className="flex min-w-0 items-center gap-3">{draft.document.fabric?<img src={draft.document.fabric} className="size-12 rounded object-cover" alt="Uploaded fabric pattern"/>:<span className="size-12 rounded border border-dashed bg-[#f9f3f4]"/>}<div><b className="text-sm">Fabric pattern</b><p className="text-xs text-stone-600">Apply actual texture to closed shapes</p></div></div><div className="flex flex-wrap gap-2"><PremiumButton size="sm" variant="outline" disabled={busy} onClick={()=>fabricPicker.current?.click()}><Upload className="size-4"/>{draft.document.fabric?"Change fabric":"Upload fabric"}</PremiumButton>{draft.document.fabric&&<button disabled={busy} onClick={removeFabric} className="min-h-11 px-2 text-xs text-[#800020] underline">Remove</button>}</div></div>
     <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eadde0] p-3"><span className="text-xs text-stone-600">Reference image is optional.</span><PremiumButton size="sm" variant="outline" disabled={busy} onClick={()=>refPicker.current?.click()}><Upload className="size-4"/> Upload reference</PremiumButton>{draft.document.reference&&<button disabled={busy} className="min-h-11 text-xs text-[#800020] underline" onClick={()=>changeDoc({reference:null})}>Remove reference</button>}</div>

    </section>
    <section className="self-start space-y-4 rounded-lg border border-[#EADDE0] bg-white p-4"><DesignMeasurementPanel value={draft.document.measurements} disabled={busy} onChange={measurements=>changeDoc({measurements})} onCopy={!practice?()=>setShowCustomerMeasurements(true):undefined} practice={practice}/><h2 className="font-semibold text-[#35121d]">Design details</h2><div className="grid gap-3">
     <label className={label}>Design name<input className={field} maxLength={100} value={draft.document.title} disabled={busy} onChange={e=>changeDoc({title:e.target.value})}/></label>
     <div className="grid gap-3 sm:grid-cols-2"><label className={label}>Garment type<select className={field} value={draft.document.garment} disabled={busy} onChange={e=>changeDoc({garment:e.target.value as DesignDocument["garment"]})}>{GARMENTS.map(g=><option key={g}>{g}</option>)}</select></label>{!practice&&<label className={label}>Studio design status<select className={field} disabled={busy} value={draft.document.status} onChange={e=>changeDoc({status:e.target.value as DesignDocument["status"]})}>{DESIGN_STATUSES.map(s=><option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>}</div>
     <div className="grid grid-cols-2 gap-3"><label className={label}>Neckline<input className={field} value={draft.document.neckline} maxLength={50} disabled={busy} onChange={e=>changeDoc({neckline:e.target.value})}/></label><label className={label}>Sleeves<input className={field} value={draft.document.sleeve} maxLength={50} disabled={busy} onChange={e=>changeDoc({sleeve:e.target.value})}/></label></div>
     <div><p className="mb-2 text-xs font-semibold text-[#624650]">Solid colour / new stroke</p><div className="flex flex-wrap items-center gap-2">{DESIGN_COLOURS.map(c=><button key={c} aria-label={"Choose "+c} aria-pressed={ink===c} disabled={busy} onClick={()=>applyColour(c)} className="grid size-11 place-items-center rounded-full border border-[#e5d9dd]" style={{outline:ink===c?"2px solid #800020":"none",outlineOffset:1}}><span className="size-7 rounded-full" style={{background:c}}/></button>)}<label className="grid size-11 place-items-center rounded-full border"><input type="color" aria-label="Custom solid colour" value={ink} disabled={busy} onChange={e=>applyColour(e.target.value)} className="size-8"/></label></div></div>
     {draft.document.fabric&&<><div className="rounded-md border border-[#EADDE0] p-3"><p className="text-xs font-semibold text-[#624650]">Fabric colourway</p><p className="mt-1 text-xs text-stone-600">Original pattern stays unchanged. Tint affects only the preview.</p><label className="mt-3 flex items-center gap-3 text-xs text-stone-600">Tint<input type="color" aria-label="Fabric tint" value={draft.document.tint} disabled={busy} onChange={e=>changeDoc({tint:e.target.value})} className="size-11"/></label><label className="mt-2 block text-xs text-stone-600">Tint intensity {Math.round(draft.document.tintStrength*100)}%<input className="block w-full" type="range" min="0" max="70" value={Math.round(draft.document.tintStrength*100)} disabled={busy} onChange={e=>changeDoc({tintStrength:+e.target.value/100})}/></label><button disabled={busy} onClick={()=>changeDoc({tintStrength:0})} className="min-h-11 text-xs font-semibold text-[#800020]">Restore original fabric colour</button></div>
     <label className={label}>Fill tool<select className={field} value={fillType} onChange={e=>setFillType(e.target.value as "solid"|"fabric")}><option value="fabric">Fabric pattern</option><option value="solid">Solid colour</option></select></label></>}
     <div className="grid grid-cols-2 gap-3"><label className={label}>Fabric needed<input className={field} value={draft.document.fabricNeeded} maxLength={50} placeholder="e.g. 3 yards" disabled={busy} onChange={e=>changeDoc({fabricNeeded:e.target.value})}/></label><label className={label}>Length<input className={field} value={draft.document.length} maxLength={50} placeholder="e.g. Midi" disabled={busy} onChange={e=>changeDoc({length:e.target.value})}/></label></div>
     <label className={label}>Design notes<textarea className={field+" min-h-24 resize-y"} value={draft.document.notes} maxLength={2000} disabled={busy} onChange={e=>changeDoc({notes:e.target.value})}/></label>
     {!practice&&<div className="border-t border-[#EADDE0] pt-3"><label className={label}>Linked order<select className={field} value={draft.linkedOrderId??""} disabled={busy||orders.isLoading||orders.isError} onChange={e=>edit({...draft,linkedOrderId:e.target.value||null})}><option value="">No order linked</option>{orders.data?.map(o=><option key={o.id} value={o.id}>{o.garmentDesign} · {o.id.slice(0,8)}</option>)}</select></label>
      {orders.isError&&<p role="alert" className="text-xs text-red-700">Could not load orders. <button onClick={()=>void orders.refetch()} className="min-h-11 underline">Retry</button></p>}
      {draft.linkedOrderId&&<button onClick={()=>{if(!dirty||window.confirm("Leave without saving changes?"))go("order",{id:draft.linkedOrderId});}} className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[#800020]"><ExternalLink className="size-4"/> Open linked order</button>}
      <p className="mt-2 text-xs leading-5 text-stone-600">Linking is a reference only. It does not change the order, finance, production stage or customer approval. Customer design decisions remain recorded on the order.</p>
     </div>}
    </div></section>
   </div>)}<p className="mt-3 text-xs text-stone-600">{practice?"Practice only. No customer, order, production or finance record is accessed.":"Private studio draft. Illustrations are not automatic sewing patterns or 3D fitting simulations."}</p>
   <input ref={fabricPicker} aria-label="Fabric picture file" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e=>void upload(e,"fabric")}/><input ref={refPicker} aria-label="Reference picture file" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e=>void upload(e,"reference")}/>
   {!practice&&<CustomerMeasurementPicker open={showCustomerMeasurements} onClose={()=>setShowCustomerMeasurements(false)} studioId={studioId} ownerId={ownerId} initialCustomer={draft.document.planning?.customerId??orders.data?.find(order=>order.id===draft.linkedOrderId)?.customerId} onApply={useCustomerMeasurements}/>}
   </>:<><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold text-[#35121d] sm:text-3xl">{practice?"Practice design planner":"Design planner"}</h1><p className="mt-1 text-sm text-stone-600">{practiceRole==="trainer"?"Create exercises and review your assigned apprentices’ submitted designs.":practice?"Practise using sample fabric and measurements. Submit designs to your assigned trainer.":"Draw and organise designs before production."}</p></div><PremiumButton disabled={busy||!matching||!writable} className="w-full sm:w-auto" onClick={()=>openDraft(createDraft(practice),false)}><Plus className="size-4"/> {practiceRole==="trainer"?"New exercise":"New design"}</PremiumButton></div>
   {message&&<p role="alert" className="mb-3 text-sm text-[#800020]">{message}</p>}
   <div className="mb-4 grid min-w-0 gap-3 border-b border-[#EADDE0] pb-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,390px)] xl:items-center">
    <div className="flex max-w-full overflow-x-auto gap-3">{(practice?["all","own",practiceRole==="trainer"?"submission":"exercise"]:["all",...DESIGN_STATUSES]).map(s=>{const count=s==="all"?matching?.counts.reduce((n,c)=>n+c.count,0):matching?.counts.find(c=>c.status===s)?.count??0;return <button key={s} aria-pressed={status===s} className={`flex min-h-11 min-w-0 flex-1 flex-col items-center justify-between gap-1 px-1 py-1 text-center text-sm ${status===s?"border-b-2 border-[#800020] text-[#800020] font-semibold":"text-stone-600"}`} onClick={()=>{setStatus(s);setPage(0);}}><span>{practice?({all:"All",own:practiceRole==="trainer"?"My exercises":"My practice",exercise:"Trainer exercises",submission:"Submissions"}[s]):s==="all"?"All designs":STATUS_LABEL[s as DesignDocument["status"]]}</span>{!practice&&matching&&<small className="block tabular-nums">{count}</small>}</button>;})}</div>
    <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]" aria-label="Design filters"><div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-4 text-stone-400"/><input type="search" aria-label="Search designs" placeholder="Search designs" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} className={field+" min-w-0 pl-9"}/></div><select aria-label="Filter garment types" className={field+" min-w-0"} value={garment} onChange={e=>{setGarment(e.target.value);setPage(0);}}><option value="all">All garments</option>{GARMENTS.map(g=><option key={g}>{g}</option>)}</select></div>
   </div>
   {list.isLoading?<p role="status" className="py-16 text-center text-stone-500">Loading designs…</p>:list.isError||!matching?<div role="alert" className="rounded-md border border-[#EADDE0] p-5 text-sm">Unable to load private designs. <button className="min-h-11 underline text-[#800020]" onClick={()=>void list.refetch()}>Retry</button></div>:matching.designs.length===0?<div className="rounded-md border border-[#EADDE0] px-4 py-6 text-center"><h2 className="font-semibold">{filtersActive?"No matching designs":practiceRole==="trainer"?"No exercises yet":"No designs yet"}</h2><p className="mt-2 text-sm text-stone-600">{filtersActive?"Try another search or clear the filters.":writable?"Start with a blank sketch or select a garment outline.":"No designs are available here yet."}</p>{filtersActive&&<PremiumButton variant="outline" className="mt-3" onClick={resetFilters}>Clear filters</PremiumButton>}</div>:<><div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">{matching.designs.map(d=><button type="button" key={d.id} disabled={busy} onClick={()=>void load(d.id)} className="min-w-0 overflow-hidden rounded-lg border border-[#EADDE0] bg-white text-left hover:border-[#800020]">
    <div className="relative aspect-[4/5] overflow-hidden bg-[#f8f5f3]"><SketchCanvas side="front" shapes={d.document.front} document={d.document} fabricSrc={d.hasFabric?`${endpoint}?id=${d.id}&asset=fabric&revision=${d.revision}`:null}/></div>
    <div className="p-3"><div className="break-words text-sm font-semibold text-[#35121d]">{d.document.title}</div><div className="mt-1 flex flex-wrap items-center gap-2">{practice?<PracticeBadge state={d.state}/>:<Badge status={d.document.status}/>} <span className="text-xs text-stone-600">{d.document.garment}</span></div><span className="mt-2 block text-xs text-stone-500">{practice&&d.access==="submission"&&d.authorName?d.authorName+" · ":""}{new Date(d.updatedAt).toLocaleDateString()}</span></div>
   </button>)}</div><div className="mt-4 flex justify-between"><PremiumButton variant="outline" disabled={!page} onClick={()=>setPage(p=>Math.max(0,p-1))}>Previous</PremiumButton><PremiumButton variant="outline" disabled={!matching.hasMore} onClick={()=>setPage(p=>p+1)}>Next</PremiumButton></div></>}
   </>}
  </div>;
}
