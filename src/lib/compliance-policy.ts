import {z} from "zod";
const label=z.string().trim().min(1).max(120).regex(/^[\p{L}\p{N} .,&()'/-]+$/u,"Use a short organisation or business label.");
// Evidence references are non-secret opaque internal labels, never URLs, uploads,
// raw incident notes, TINs, customer names or authentication credentials.
const ref=z.string().trim().max(80).regex(/^[A-Za-z0-9_.-]*$/);
const optionalLabel=z.union([z.literal(""),label]);
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;});
const dayOrEmpty=z.union([z.literal(""),day]);
const reviewed=z.boolean();
export const registrationSchema=z.object({
 status:z.enum(["unknown","not_registered","application_pending","registered","expired"]),
 entity:optionalLabel, contactRole:optionalLabel,
 businessEmail:z.union([z.literal(""),z.string().trim().email().max(160)]),
 registrationRef:ref, evidenceRef:ref, registeredOn:dayOrEmpty, renewBy:dayOrEmpty,
 reviewed
}).strict().superRefine((v,c)=>{
 if((v.status!=="unknown"||v.entity||v.contactRole||v.businessEmail||v.registrationRef||v.registeredOn||v.renewBy)&&(!v.reviewed||!v.evidenceRef))c.addIssue({code:"custom",message:"Authorised review and internal evidence are required before recording registration details."});
 if(v.status==="registered"||v.status==="expired"){
  if(!v.reviewed||!v.entity||!v.contactRole||!v.businessEmail||!v.registrationRef||!v.evidenceRef||!v.registeredOn||!v.renewBy||v.renewBy<=v.registeredOn)
   c.addIssue({code:"custom",message:"A reviewed certificate reference, entity, business contact and valid dates are required."});
 }
 if(v.status==="application_pending"&&(!v.reviewed||!v.entity||!v.evidenceRef))c.addIssue({code:"custom",message:"Record reviewed application evidence before marking pending."});
 if(v.status==="expired"&&v.renewBy>=new Date().toISOString().slice(0,10))c.addIssue({code:"custom",message:"An expired registration must have a past renewal date."});
 if(v.status==="registered"&&(v.registeredOn>new Date().toISOString().slice(0,10)||v.renewBy<new Date().toISOString().slice(0,10)))c.addIssue({code:"custom",message:"Registration dates are not current."});
});
export const vendors=[
 {key:"railway",name:"Railway",purpose:"Application, database and storage hosting"},
 {key:"cloudflare",name:"Cloudflare",purpose:"DNS, site protection and approved AI"},
 {key:"google",name:"Google",purpose:"Official emails and notifications"},
 {key:"paystack",name:"Paystack",purpose:"Payment processing"},
 {key:"meta-izap",name:"Meta / iZap",purpose:"Proposed WhatsApp notifications"}
] as const;
export const vendorSchema=z.object({name:label,purpose:label,region:optionalLabel,contract:z.enum(["unknown","pending","reviewed"]),retention:optionalLabel,status:z.enum(["unverified","reviewed","not_in_use"]),evidenceRef:ref,reviewed}).strict().superRefine((v,c)=>{
 if(v.status!=="unverified"&&(!v.reviewed||!v.evidenceRef))c.addIssue({code:"custom",message:"Reviewed evidence required."});
 if(v.status==="reviewed"&&(!v.region||v.contract!=="reviewed"||!v.retention))c.addIssue({code:"custom",message:"Confirm region, written agreement and retention before marking reviewed."});
});
export const checklist=[
 {key:"registration",label:"Controller/processor registration and responsibilities"},
 {key:"privacy-notice",label:"Privacy notice, lawful purpose and data minimisation"},
 {key:"consent",label:"AI, communications and withdrawal choices"},
 {key:"vendor-contracts",label:"Processor contracts, locations and onward transfers"},
 {key:"retention-rights",label:"Retention, legal holds and data rights procedures"},
 {key:"security",label:"Access controls, security, encryption and logging"},
 {key:"recovery",label:"Backup and isolated restore evidence"},
 {key:"impact",label:"Impact assessment, risks, mitigations and residual risk review"},
 {key:"incident",label:"Breach response and notification procedure"},
] as const;
export const checklistSchema=z.object({status:z.enum(["unverified","in_progress","reviewed"]),evidenceRef:ref,reviewed}).strict().refine(v=>v.status!=="reviewed"||(v.reviewed&&!!v.evidenceRef),{message:"Review evidence is required."});
export const incidentSchema=z.object({
 category:z.enum(["suspected_access","loss","disclosure","availability","other"]),
 observedOn:day, severity:z.enum(["unknown","low","medium","high","critical"]),
 status:z.enum(["suspected","assessing","contained","closed"]),
 notification:z.enum(["not_assessed","review_required","not_required_after_review","recorded_external"]),
 evidenceRef:ref,reviewed
}).strict().superRefine((v,c)=>{
 if(v.observedOn>new Date().toISOString().slice(0,10))c.addIssue({code:"custom",message:"Incident date cannot be in the future."});
 if((v.status==="closed"||["recorded_external","not_required_after_review"].includes(v.notification))&&(!v.reviewed||!v.evidenceRef))c.addIssue({code:"custom",message:"Reviewed evidence is required."});
 if(v.status==="closed"&&["not_assessed","review_required"].includes(v.notification))c.addIssue({code:"custom",message:"Notification review must be completed before closure."});
});
export const mutationSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("registration"),key:z.literal("registration"),revision:z.number().int().nonnegative(),value:registrationSchema}).strict(),
 z.object({kind:z.literal("vendor"),key:z.string().regex(/^[a-z0-9_-]{1,64}$/),revision:z.number().int().nonnegative(),value:vendorSchema}).strict(),
 z.object({kind:z.literal("checklist"),key:z.enum(checklist.map(c=>c.key) as [string,...string[]]),revision:z.number().int().nonnegative(),value:checklistSchema}).strict(),
 z.object({kind:z.literal("incident"),key:z.string().uuid(),revision:z.number().int().nonnegative(),value:incidentSchema}).strict()
]);
export type ComplianceMutation=z.infer<typeof mutationSchema>;
export type ComplianceRecord={kind:ComplianceMutation["kind"];key:string;revision:number;value:ComplianceMutation["value"];updated_at:string};
export function allowsIncidentTransition(from:string|undefined,to:string){
 return from===undefined?to==="suspected":from===to||({suspected:["assessing"],assessing:["contained"],contained:["assessing","closed"],closed:["assessing"]}[from]??[]).includes(to);
}
