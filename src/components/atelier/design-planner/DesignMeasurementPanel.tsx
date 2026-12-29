"use client";
import { useState } from "react";
import { DESIGN_BODY_FIELDS, DESIGN_FINISHED_FIELDS, blankDesignMeasurements, type DesignMeasurements } from "@/lib/design-measurements";
import { fromCm, inputToCm } from "@/lib/measurements";
import { PremiumButton } from "@/components/atelier/PremiumButton";

const core=new Set(["bust","waist","hip","shoulder"]);
const inputClass="min-h-11 w-full rounded-md border border-[#E8DADD] bg-white px-2 text-sm text-[#35121d] outline-none focus:ring-2 focus:ring-[#800020]/25";
function Dimension({name,cm,unit,disabled,onChange}:{name:string;cm:number|undefined;unit:"in"|"cm";disabled:boolean;onChange:(cm:number|null)=>void}){
 const display=fromCm(cm,unit);
 return <label className="min-w-0 space-y-1 text-xs font-medium text-stone-600">{name}<span className="relative block">
  <input className={inputClass+" pr-8"} type="number" inputMode="decimal" min="0.1" max={unit==="in"?393.7:1000} step="0.1"
   aria-label={name+" ("+unit+")"} disabled={disabled} value={display??""} onChange={e=>{
    const text=e.target.value,converted=inputToCm(text,unit);
    if(!text)onChange(null);else if(converted!==null&&Number.isFinite(converted)&&converted>0&&converted<=1000)onChange(converted);
   }}/>
  <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-stone-500">{unit}</span>
 </span></label>;
}
export function DesignMeasurementPanel({value,onChange,disabled=false,onCopy,copyBusy=false,practice=false}:{value?:DesignMeasurements;onChange:(next:DesignMeasurements)=>void;disabled?:boolean;onCopy?:()=>void;copyBusy?:boolean;practice?:boolean}){
 const v=value??blankDesignMeasurements(),[expanded,setExpanded]=useState(false),[finishedExpanded,setFinishedExpanded]=useState(false);
 function set(group:"bodyCm"|"finishedCm",name:string,cm:number|null){
  const next={...v[group]};if(cm===null)delete next[name];else next[name]=cm;onChange({...v,[group]:next});
 }
 const fields=DESIGN_BODY_FIELDS.filter(f=>expanded||core.has(f.key)||f.key in v.bodyCm);
 const finished=DESIGN_FINISHED_FIELDS.filter(f=>finishedExpanded||f.key==="length"||f.key==="sleeve"||f.key in v.finishedCm);
 return <section id="design-measurement-panel" aria-label="Design measurements" className="scroll-mt-24 space-y-3 border-b border-[#EADDE0] pb-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-[#35121d]">Measurements</h2>
    <div className="flex rounded-md bg-[#f6eef1] p-1">{(["in","cm"] as const).map(unit=><button key={unit} type="button" disabled={disabled} aria-pressed={v.unit===unit} className={"min-h-11 rounded px-3 text-xs font-semibold "+(v.unit===unit?"bg-white text-[#800020]":"text-stone-600")} onClick={()=>onChange({...v,unit})}>{unit}</button>)}</div></div>
  <p className="text-xs leading-5 text-stone-600">{practice?"Use sample measurements for training.":"Optional measurements saved only with this draft."} They are not drawn onto the illustration.</p>
  <div><p className="mb-2 text-xs font-semibold text-[#624650]">Body measurements</p><div className="grid grid-cols-2 gap-2">{fields.map(f=><Dimension key={f.key} name={f.label} cm={v.bodyCm[f.key]} unit={v.unit} disabled={disabled} onChange={cm=>set("bodyCm",f.key,cm)}/>)}</div>
    <button type="button" className="min-h-11 text-xs font-semibold text-[#800020]" onClick={()=>setExpanded(x=>!x)}>{expanded?"Show fewer body fields":"Show all body fields"}</button></div>
  <div><p className="mb-2 text-xs font-semibold text-[#624650]">Finished garment dimensions</p><div className="grid grid-cols-2 gap-2">{finished.map(f=><Dimension key={f.key} name={f.label} cm={v.finishedCm[f.key]} unit={v.unit} disabled={disabled} onChange={cm=>set("finishedCm",f.key,cm)}/>)}</div>
    <button type="button" className="min-h-11 text-xs font-semibold text-[#800020]" onClick={()=>setFinishedExpanded(x=>!x)}>{finishedExpanded?"Show fewer garment fields":"Show all garment fields"}</button></div>
  {onCopy&&<PremiumButton variant="outline" size="sm" disabled={disabled||copyBusy} onClick={onCopy}>{copyBusy?"Loading…":"Copy confirmed customer measurements"}</PremiumButton>}
 </section>;
}
