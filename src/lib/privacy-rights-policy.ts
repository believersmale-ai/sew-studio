import {z} from "zod";
export const requestTypes=["access","correction","export","withdraw_processing","close_account","delete_data"] as const;
export const requestSubjects=["self","studio_customer_guidance"] as const;
export const requestCategories=["account_profile","studio_records_about_me","consent_preferences","account_activity","other_personal_data","studio_customer_records"] as const;
export const requestStatuses=["received","awaiting_identity","under_review","manual_followup","review_closed","withdrawn"] as const;
export type RequestType=typeof requestTypes[number];export type RequestSubject=typeof requestSubjects[number];export type RequestCategory=typeof requestCategories[number];export type RequestStatus=typeof requestStatuses[number];
export const typeLabel:Record<RequestType,string>={access:"Access information",correction:"Correct personal information",export:"Request a copy / export",withdraw_processing:"Withdraw or object to processing",close_account:"Request account closure",delete_data:"Request deletion of personal data"};
export const categoryLabel:Record<RequestCategory,string>={account_profile:"My account/profile",studio_records_about_me:"Studio records about me",consent_preferences:"Consent and preferences",account_activity:"Account activity",other_personal_data:"Other personal data",studio_customer_records:"Studio customer records (guidance)"};
export const statusLabel:Record<RequestStatus,string>={received:"Received",awaiting_identity:"Identity review needed",under_review:"Under review",manual_followup:"Separate handling required",review_closed:"Review closed",withdrawn:"Withdrawn"};
export const reviewReasons=["duplicate","unable_to_verify","outside_scope","separate_handling_recorded"] as const;
const subject=z.enum(requestSubjects),kind=z.enum(requestTypes),category=z.enum(requestCategories),uuid=z.string().uuid(),scope=z.string().regex(/^[a-f0-9]{64}$/);
export const newPrivacyRequestSchema=z.object({scope,subject,type:kind,category,confirm:z.literal(true)}).strict().refine(p=>p.subject==="self"?p.category!=="studio_customer_records":p.category==="studio_customer_records"&&p.type!=="close_account");
export const withdrawPrivacyRequestSchema=z.object({scope,id:uuid,revision:uuid,confirm:z.literal(true)}).strict();
export const reviewPrivacyRequestSchema=z.discriminatedUnion("action",[
 z.object({id:uuid,revision:uuid,action:z.literal("start_identity_review"),confirm:z.literal(true)}).strict(),
 z.object({id:uuid,revision:uuid,action:z.literal("confirm_identity"),method:z.enum(["secure_self_identity","verified_customer_authority"]),confirm:z.literal(true)}).strict(),
 z.object({id:uuid,revision:uuid,action:z.literal("manual_followup"),confirm:z.literal(true)}).strict(),
 z.object({id:uuid,revision:uuid,action:z.literal("close_review"),reason:z.enum(reviewReasons),confirm:z.literal(true)}).strict(),
]);
export type NewPrivacyRequest=z.infer<typeof newPrivacyRequestSchema>;export type ReviewPrivacyRequest=z.infer<typeof reviewPrivacyRequestSchema>;
export function allowedPrivacySubject(role:string,subject:RequestSubject){return subject==="self"||role==="madam";}
export function isOpenPrivacyRequest(status:RequestStatus){return status!=="review_closed"&&status!=="withdrawn";}
export function reviewTransition(status:RequestStatus,subject:RequestSubject,req:ReviewPrivacyRequest):RequestStatus|null{
 if(req.action==="start_identity_review")return status==="received"?"awaiting_identity":null;
 if(req.action==="confirm_identity")return status==="awaiting_identity"&&req.method===(subject==="self"?"secure_self_identity":"verified_customer_authority")?"under_review":null;
 if(req.action==="manual_followup")return status==="under_review"?"manual_followup":null;
 if(req.action==="close_review"){
  if(req.reason==="separate_handling_recorded")return status==="manual_followup"?"review_closed":null;
  if(req.reason==="unable_to_verify")return status==="awaiting_identity"?"review_closed":null;
  return ["awaiting_identity","under_review","manual_followup"].includes(status)?"review_closed":null;
 }
 return null;
}
export const privacyCaseSchema=z.object({id:uuid,revision:uuid,subject,type:kind,category,status:z.enum(requestStatuses),createdAt:z.string(),updatedAt:z.string()}).strict();
export type PrivacyCase=z.infer<typeof privacyCaseSchema>;
export const privacyUserStateSchema=z.object({scope,canRequestCustomerGuidance:z.boolean(),requests:z.array(privacyCaseSchema)}).strict();
export async function validatePrivacyUserState(raw:unknown,userId:string,shopId:string){
 const p=privacyUserStateSchema.safeParse(raw);if(!p.success||!globalThis.crypto?.subtle)throw Error("Privacy request scope could not be verified.");
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(`privacy-rights:${userId}:${shopId}`));
 const expected=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
 if(p.data.scope!==expected)throw Error("Your account or studio changed.");return p.data;
}
