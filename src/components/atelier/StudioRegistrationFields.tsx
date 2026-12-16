"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { apiGet, apiPatch, apiErrorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { BUSINESS_STRUCTURES, STUDIO_TYPES, emptyStudioDetails, studioDetailLimits, validateStudioDetails, type StudioRegistrationDetails } from "@/lib/studio-registration";

export function StudioRegistrationFields({details,onChange,section="all",auth=false,disabled=false}:{
  details:StudioRegistrationDetails;onChange:(details:StudioRegistrationDetails)=>void;
  section?:"business"|"location"|"team"|"all";auth?:boolean;disabled?:boolean;
}){
  const update=(key:keyof StudioRegistrationDetails,value:string)=>onChange({...details,[key]:value});
  const style="w-full min-h-12 rounded-xl bg-white border border-[#ECDEE1] px-3 py-2 text-base text-[#2F151B] outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/20 sm:text-sm";
  const labelStyle=cn("block space-y-1.5 text-[13px] font-semibold text-[#4F3138]",auth&&"max-sm:text-white!");
  const titleStyle=cn("text-sm font-semibold text-[#2F151B]",auth&&"max-sm:text-white!");
  const field=(key:keyof StudioRegistrationDetails,label:string,type="text")=>(
    <label className={labelStyle}><span>{label}</span>
      <input type={type} className={style} value={details[key]} onChange={e=>update(key,e.target.value)}
        maxLength={studioDetailLimits[key]} {...(type==="number"?{min:key==="establishedYear"?1900:0,max:key==="establishedYear"?new Date().getUTCFullYear():10000,step:1}:{})}/>
    </label>
  );
  const select=(key:keyof StudioRegistrationDetails,label:string,options:readonly string[])=>(
    <label className={labelStyle}><span>{label}</span>
      <select className={style} value={details[key]} onChange={e=>update(key,e.target.value)}><option value="">Select (optional)</option>{options.map(option=><option key={option}>{option}</option>)}</select>
    </label>
  );
  return <fieldset disabled={disabled} className="min-w-0 space-y-4">
    {(section==="business"||section==="all")&&<section className="space-y-3">
      {section==="all"&&<h3 className={titleStyle}>Business profile</h3>}
      {select("businessType","Studio type",STUDIO_TYPES)}
      <div className="grid gap-3 sm:grid-cols-2">
        {select("businessStructure","Business structure",BUSINESS_STRUCTURES)}
        {field("establishedYear","Year established","number")}
      </div>
      <label className={labelStyle}><span>Services & specialities</span><textarea className={cn(style,"min-h-20")} value={details.specialities} maxLength={500} onChange={e=>update("specialities",e.target.value)} placeholder="e.g. bridal, bespoke, ready-to-wear"/></label>
    </section>}
    {(section==="location"||section==="all")&&<section className="space-y-3">
      <h3 className={titleStyle}>Studio location</h3>
      {field("country","Country")}
      <div className="grid gap-3 sm:grid-cols-2">{field("region","Region / state")}{field("town","Town / city")}</div>
    </section>}
    {(section==="team"||section==="all")&&<section className="space-y-3">
      <h3 className={titleStyle}>Studio team</h3>
      <div className="grid gap-3 sm:grid-cols-2">{field("staffCount","Number of staff","number")}{field("apprenticeCount","Number of trainees / apprentices","number")}</div>
      <p className={cn("text-xs text-stone-600",auth&&"max-sm:text-white/85!")}>These counts describe your studio; they do not create team accounts or change your plan.</p>
    </section>}
  </fieldset>;
}

/** Details are loaded only inside an owner-requested dialog, not the shared settings cache. */
export function StudioRegistrationDialog({onClose}:{onClose:()=>void}){
  const [details,setDetails]=useState<StudioRegistrationDetails|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const savingRef=useRef(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;setLoading(true);setError("");
    apiGet<{details:StudioRegistrationDetails}>("/api/settings/registration").then(res=>{
      if(active){setDetails({...emptyStudioDetails,...res.details});setLoading(false);}
    }).catch(err=>{if(active){setError(apiErrorMessage(err,"Could not load studio registration."));setLoading(false);}});
    return()=>{active=false;};
  },[retry]);
  async function save(){
    if(!details||savingRef.current)return;
    const result=validateStudioDetails(details);
    if(result.error){setError(result.error);return;}
    savingRef.current=true;setSaving(true);setError("");
    try{await apiPatch("/api/settings/registration",{details:result.details});onClose();}
    catch(err){setError(apiErrorMessage(err,"Could not save studio registration."));}
    finally{savingRef.current=false;setSaving(false);}
  }
  return <Dialog open onOpenChange={v=>{if(!v&&!savingRef.current)onClose();}}>
    <DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Studio registration</DialogTitle><DialogDescription>Business profile, location and team information.</DialogDescription></DialogHeader>
      {loading?<p role="status" className="text-sm p-4">Loading registration…</p>:details?<div className="space-y-4">
        <StudioRegistrationFields details={details} onChange={setDetails} disabled={saving}/>
        {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <DialogFooter><PremiumButton type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</PremiumButton><PremiumButton type="button" loading={saving} onClick={()=>void save()}>Save registration</PremiumButton></DialogFooter>
      </div>:<div className="space-y-3"><p role="alert" className="text-sm text-red-800">{error}</p><PremiumButton type="button" variant="outline" onClick={()=>setRetry(n=>n+1)}>Retry</PremiumButton></div>}
    </DialogContent>
  </Dialog>;
}
