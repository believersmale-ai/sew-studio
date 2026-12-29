"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { RegistrationField, RegistrationSection, RegistrationError, registrationControl, registrationTextarea, registrationGrid, registrationDialog, registrationDialogHeader, registrationDialogBody, registrationDialogFooter, registrationButtons } from "@/components/atelier/RegistrationForm";
import { apiGet, apiPatch, apiErrorMessage } from "@/lib/api";
import { emptyRegistration, registrationFields, validateRegistration, type RegistrationDetails } from "@/lib/trainee-registration-details";
import type { User } from "@/lib/types";

export function RegistrationFields({details,onChange,disabled=false,section="all"}: {
  details:RegistrationDetails;onChange:(details:RegistrationDetails)=>void;disabled?:boolean;
  section?:"personal"|"emergency"|"background"|"all";
}){
  const id=useId();
  const set=(key:keyof RegistrationDetails,value:string)=>onChange({...details,[key]:value});
  const field=(key:keyof RegistrationDetails,label:string,type="text")=>(
    <RegistrationField label={label} htmlFor={`${id}-${key}`}>
      <input id={`${id}-${key}`} type={type} className={registrationControl} value={details[key]} maxLength={registrationFields[key]}
        onChange={e=>set(key,e.target.value)} {...(type==="date"?{max:new Date().toISOString().slice(0,10),min:"1900-01-01"}:{})}/>
    </RegistrationField>
  );
  const note=(key:"previousTraining"|"registrationNotes",label:string)=>(
    <RegistrationField label={label} htmlFor={`${id}-${key}`}>
      <textarea id={`${id}-${key}`} className={registrationTextarea} value={details[key]} maxLength={registrationFields[key]} onChange={e=>set(key,e.target.value)}/>
    </RegistrationField>
  );
  return <fieldset disabled={disabled} className="min-w-0 space-y-5">
    {(section==="personal"||section==="all")&&<details className="rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] px-3 py-2 text-sm text-stone-700">
      <summary className="cursor-pointer font-semibold text-[#580F2B]">Registration privacy</summary>
      <p className="mt-2">These fields are optional: record only what is necessary for training or safety. Explain the studio privacy notice and who can access this private registration. If a trainee is under age or their age is uncertain, use the approved guardian and safeguarding process; do not assume permission for external AI or publicity. Collect emergency contact information only when needed and the contact knows why.</p>
    </details>}
    {(section==="personal"||section==="all")&&<RegistrationSection title={section==="all"?"Personal details":undefined}>
      <div className={registrationGrid}>{field("dateOfBirth","Date of birth","date")}{field("town","Town / city")}</div>
      {field("residentialAddress","Residential address")}
    </RegistrationSection>}
    {(section==="emergency"||section==="all")&&<RegistrationSection title="Emergency contact / guardian">
      {field("emergencyName","Contact name")}
      <div className={registrationGrid}>{field("emergencyPhone","Phone number","tel")}{field("emergencyRelationship","Relationship")}</div>
    </RegistrationSection>}
    {(section==="background"||section==="all")&&<RegistrationSection title="Education & experience">
      {field("educationLevel","Highest education level")}
      {note("previousTraining","Previous sewing / fashion training")}
      {note("registrationNotes","Registration notes")}
    </RegistrationSection>}
  </fieldset>;
}

/** Private registration information stays out of the shared query cache. */
export function TraineeRegistrationDialog({trainee,onClose}: {trainee:User;onClose:()=>void}) {
  const [details,setDetails]=useState<RegistrationDetails|null>(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const savingRef=useRef(false);
  const [attempt,setAttempt]=useState(0);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{
    let active=true;setLoaded(false);setError("");
    apiGet<{details:RegistrationDetails}>(`/api/users/${trainee.id}/registration`).then(r=>{
      if(active){setDetails({...emptyRegistration,...r.details});setLoaded(true);}
    }).catch(e=>{if(active){setError(apiErrorMessage(e,"Could not load registration."));setLoaded(true);}});
    return ()=>{active=false;};
  },[trainee.id,attempt]);
  async function save(e:React.FormEvent){
    e.preventDefault();if(!details||savingRef.current)return;
    const result=validateRegistration(details);
    if(result.error){setError(result.error);return;}
    savingRef.current=true;setSaving(true);setError("");
    try{await apiPatch(`/api/users/${trainee.id}/registration`,{details:result.details});onClose();}
    catch(e){setError(apiErrorMessage(e,"Could not save registration."));}
    finally{savingRef.current=false;setSaving(false);}
  }
  return <Dialog open onOpenChange={v=>{if(!v&&!savingRef.current)onClose();}}>
    <DialogContent className={registrationDialog}>
      <DialogHeader className={registrationDialogHeader}><DialogTitle>Registration details</DialogTitle><DialogDescription>{trainee.fullName}</DialogDescription></DialogHeader>
      {!loaded?<p role="status" className={registrationDialogBody}>Loading registration…</p>:
        details?<form onSubmit={save} className="flex min-h-0 flex-col">
          <div className={registrationDialogBody}><RegistrationFields details={details} onChange={setDetails} disabled={saving}/></div>
          <div className={registrationDialogFooter}>
            <RegistrationError message={error}/>
            <div className={registrationButtons}><PremiumButton type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</PremiumButton><PremiumButton type="submit" loading={saving} className="flex-1 sm:flex-none">Save registration</PremiumButton></div>
          </div>
        </form>:<div className={registrationDialogBody}><RegistrationError message={error}/><PremiumButton type="button" variant="outline" className="mt-3" onClick={()=>setAttempt(n=>n+1)}>Retry</PremiumButton></div>}
    </DialogContent>
  </Dialog>;
}
