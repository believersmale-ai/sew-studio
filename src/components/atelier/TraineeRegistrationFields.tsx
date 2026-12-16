"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { apiGet, apiPatch, apiErrorMessage } from "@/lib/api";
import { emptyRegistration, registrationFields, validateRegistration, type RegistrationDetails } from "@/lib/trainee-registration-details";
import type { User } from "@/lib/types";

const inputClass="min-h-11 bg-white border-[#EEDFE3]";
export function RegistrationFields({details,onChange,disabled=false}: {details: RegistrationDetails; onChange:(details:RegistrationDetails)=>void; disabled?:boolean}) {
  const set=(key:keyof RegistrationDetails,value:string)=>onChange({...details,[key]:value});
  const field=(key:keyof RegistrationDetails,label:string,type="text")=>(
    <label className="block space-y-1.5 text-sm font-medium text-stone-700">
      <span>{label}</span>
      <Input type={type} className={inputClass} value={details[key]} maxLength={registrationFields[key]}
        onChange={e=>set(key,e.target.value)} {...(type==="date"?{max:new Date().toISOString().slice(0,10),min:"1900-01-01"}:{})}/>
    </label>
  );
  const note=(key:"previousTraining"|"registrationNotes",label:string)=>(
    <label className="block space-y-1.5 text-sm font-medium text-stone-700">
      <span>{label}</span>
      <Textarea className="min-h-20 border-[#EEDFE3]" value={details[key]} maxLength={registrationFields[key]} onChange={e=>set(key,e.target.value)}/>
    </label>
  );
  return <fieldset disabled={disabled} className="space-y-5 min-w-0">
    <section className="space-y-3 rounded-xl border border-[#EEDFE3] p-4">
      <h3 className="font-semibold text-[#2F151B]">Personal details</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("dateOfBirth","Date of birth","date")}
        {field("town","Town / city")}
      </div>
      {field("residentialAddress","Residential address")}
    </section>
    <section className="space-y-3 rounded-xl border border-[#EEDFE3] p-4">
      <h3 className="font-semibold text-[#2F151B]">Emergency contact / guardian</h3>
      {field("emergencyName","Full name")}
      <div className="grid gap-3 sm:grid-cols-2">
        {field("emergencyPhone","Phone number","tel")}
        {field("emergencyRelationship","Relationship")}
      </div>
    </section>
    <section className="space-y-3 rounded-xl border border-[#EEDFE3] p-4">
      <h3 className="font-semibold text-[#2F151B]">Education & training background</h3>
      {field("educationLevel","Highest education level")}
      {note("previousTraining","Previous sewing / fashion training and experience")}
      {note("registrationNotes","Additional registration notes")}
    </section>
  </fieldset>;
}

/** Fetch private details only when the owner or assigned mentor opens the record.
 * Never include them in the general team query cache.
 */
export function TraineeRegistrationDialog({trainee,onClose}: {trainee:User;onClose:()=>void}) {
  const [details,setDetails]=useState<RegistrationDetails|null>(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{
    let active=true;
    setLoaded(false);setError("");
    apiGet<{details:RegistrationDetails}>(`/api/users/${trainee.id}/registration`).then(r=>{
      if(active){setDetails({...emptyRegistration,...r.details});setLoaded(true);}
    }).catch(e=>{if(active){setError(apiErrorMessage(e,"Could not load registration."));setLoaded(true);}});
    return ()=>{active=false;};
  },[trainee.id,attempt]);
  async function save(e:React.FormEvent){
    e.preventDefault();if(!details||saving)return;
    const result=validateRegistration(details);
    if(result.error){setError(result.error);return;}
    setSaving(true);setError("");
    try{await apiPatch(`/api/users/${trainee.id}/registration`,{details:result.details});onClose();}
    catch(e){setError(apiErrorMessage(e,"Could not save registration."));}
    finally{setSaving(false);}
  }
  return <Dialog open onOpenChange={v=>{if(!v&&!saving)onClose();}}>
    <DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Registration details</DialogTitle><DialogDescription>{trainee.fullName}</DialogDescription></DialogHeader>
      {!loaded ? <p role="status" className="p-4 text-sm">Loading registration…</p> :
        details ? <form onSubmit={save} className="space-y-4">
          <RegistrationFields details={details} onChange={setDetails} disabled={saving}/>
          {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <DialogFooter><PremiumButton type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</PremiumButton><PremiumButton type="submit" loading={saving}>Save registration</PremiumButton></DialogFooter>
        </form> : <div className="space-y-3"><p role="alert" className="text-sm text-red-800">{error}</p><PremiumButton variant="outline" onClick={()=>setAttempt(n=>n+1)}>Retry</PremiumButton></div>}
    </DialogContent>
  </Dialog>;
}
