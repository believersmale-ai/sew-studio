"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { RegistrationError, RegistrationField, RegistrationSection, registrationControl, registrationTextarea, registrationGrid, registrationDialog, registrationDialogHeader, registrationDialogBody, registrationDialogFooter, registrationButtons } from "@/components/atelier/RegistrationForm";
import { apiGet, apiPatch, apiErrorMessage } from "@/lib/api";
import { ACTIVITY_DESCRIPTIONS, BUSINESS_STRUCTURES, STUDIO_TYPES, emptyStudioDetails, studioDetailLimits, validateStudioDetails, type StudioRegistrationDetails } from "@/lib/studio-registration";

export function StudioRegistrationFields({details,onChange,section="all",disabled=false}:{
  details:StudioRegistrationDetails;onChange:(details:StudioRegistrationDetails)=>void;
  section?:"business"|"location"|"team"|"all";disabled?:boolean;
}){
  const id=useId();
  const update=(key:keyof typeof studioDetailLimits,value:string)=>onChange({...details,[key]:value});
  const field=(key:keyof typeof studioDetailLimits,label:string,type="text")=>(
    <RegistrationField label={label} htmlFor={`${id}-${key}`}>
      <input id={`${id}-${key}`} type={type} className={registrationControl} value={details[key]} onChange={e=>update(key,e.target.value)}
        maxLength={studioDetailLimits[key]} {...(type==="number"?{inputMode:"numeric" as const,min:key==="establishedYear"?1900:0,max:key==="establishedYear"?new Date().getUTCFullYear():10000,step:1}:{})}/>
    </RegistrationField>
  );
  const select=(key:keyof typeof studioDetailLimits,label:string,options:readonly string[])=>(
    <RegistrationField label={label} htmlFor={`${id}-${key}`}>
      <select id={`${id}-${key}`} className={registrationControl} value={details[key]} onChange={e=>update(key,e.target.value)}>
        <option value="">Select</option>{options.map(option=><option key={option}>{option}</option>)}
      </select>
    </RegistrationField>
  );
  return <fieldset disabled={disabled} className="min-w-0 space-y-5">
    {(section==="business"||section==="all")&&<RegistrationSection title={section==="all"?"Business profile":undefined}>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-[#3B0010]">Business activities</legend>
        <p className="text-xs text-stone-600">Choose all that apply. This prioritizes shortcuts and dashboard information; all permitted tools remain available.</p>
        {!details.businessActivities.length && details.businessType && <p className="text-xs text-stone-600">Previous studio type: {details.businessType}</p>}
        {STUDIO_TYPES.map(activity => {
          const checked = details.businessActivities.includes(activity);
          return <label key={activity} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${checked?"border-[#800020] bg-[#FCF5F7]":"border-[#EADDE0] bg-white"}`}>
            <input type="checkbox" checked={checked} className="mt-0.5 size-5 shrink-0 accent-[#800020]" onChange={()=>{
              const current = details.businessActivities;
              const next = checked ? current.filter(a=>a!==activity) : activity==="Other" ? [activity] : [...current.filter(a=>a!=="Other"),activity];
              onChange({...details,businessActivities:next,businessType:next[0]??""});
            }}/>
            <span className="min-w-0"><span className="block text-sm font-semibold text-[#3B0010]">{activity==="Other"?"Other / general business":activity}</span><span className="block text-xs leading-relaxed text-stone-600">{ACTIVITY_DESCRIPTIONS[activity]}</span></span>
          </label>;
        })}
      </fieldset>
      <div className={registrationGrid}>{select("businessStructure","Business structure",BUSINESS_STRUCTURES)}{field("establishedYear","Year established","number")}</div>
      <RegistrationField label="Services & specialities" htmlFor={`${id}-specialities`}>
        <textarea id={`${id}-specialities`} className={registrationTextarea} value={details.specialities} maxLength={500} onChange={e=>update("specialities",e.target.value)} placeholder="e.g. bridal, bespoke, ready-to-wear"/>
      </RegistrationField>
    </RegistrationSection>}
    {(section==="location"||section==="all")&&<RegistrationSection title={section==="all"?"Location":undefined}>
      {field("country","Country")}
      <div className={registrationGrid}>{field("region","Region / state")}{field("town","Town / city")}</div>
    </RegistrationSection>}
    {(section==="team"||section==="all")&&<RegistrationSection title="Studio team">
      <div className={registrationGrid}>{field("staffCount","Staff","number")}{field("apprenticeCount","Trainees / apprentices","number")}</div>
      <p className="text-xs text-stone-600">Headcounts only; no accounts or plan changes.</p>
    </RegistrationSection>}
  </fieldset>;
}

/** Owner-only details are loaded inside this dialog, not the shared settings cache. */
export function StudioRegistrationDialog({onClose}:{onClose:()=>void}){
  const queryClient=useQueryClient();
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
    try{await apiPatch("/api/settings/registration",{details:result.details});await queryClient.invalidateQueries({queryKey:["workspace-activities"]});onClose();}
    catch(err){setError(apiErrorMessage(err,"Could not save studio registration."));}
    finally{savingRef.current=false;setSaving(false);}
  }
  return <Dialog open onOpenChange={v=>{if(!v&&!savingRef.current)onClose();}}>
    <DialogContent className={registrationDialog}>
      <DialogHeader className={registrationDialogHeader}><DialogTitle>Studio registration</DialogTitle><DialogDescription>Business profile, location and team.</DialogDescription></DialogHeader>
      {loading?<p role="status" className={registrationDialogBody}>Loading registration…</p>:details?<div className="flex min-h-0 flex-col">
        <div className={registrationDialogBody}><StudioRegistrationFields details={details} onChange={setDetails} disabled={saving}/></div>
        <div className={registrationDialogFooter}>
          <RegistrationError message={error}/>
          <div className={registrationButtons}><PremiumButton type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</PremiumButton><PremiumButton type="button" loading={saving} className="flex-1 sm:flex-none" onClick={()=>void save()}>Save registration</PremiumButton></div>
        </div>
      </div>:<div className={registrationDialogBody}><RegistrationError message={error}/><PremiumButton type="button" variant="outline" className="mt-3" onClick={()=>setRetry(n=>n+1)}>Retry</PremiumButton></div>}
    </DialogContent>
  </Dialog>;
}
