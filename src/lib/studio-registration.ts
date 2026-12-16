/** Shared, serializable registration fields and validation.
 * Business contact details deliberately differ from the owner's login identity.
 */
export const STUDIO_CURRENCIES = [
  ["GHS","Ghanaian Cedi"],["NGN","Nigerian Naira"],["KES","Kenyan Shilling"],["UGX","Ugandan Shilling"],
  ["TZS","Tanzanian Shilling"],["RWF","Rwandan Franc"],["ZAR","South African Rand"],["XOF","West African CFA Franc"],
  ["XAF","Central African CFA Franc"],["EGP","Egyptian Pound"],["MAD","Moroccan Dirham"],["USD","US Dollar"],
  ["EUR","Euro"],["GBP","British Pound"],["CAD","Canadian Dollar"],["AUD","Australian Dollar"],["AED","UAE Dirham"],["INR","Indian Rupee"],
] as const;
export const STUDIO_TYPES = ["Dressmaking / tailoring","Fashion design atelier","Ready-to-wear brand","Alterations studio","Training / apprenticeship studio","Other"] as const;
export type StudioActivity = (typeof STUDIO_TYPES)[number];
export const ACTIVITY_DESCRIPTIONS: Record<StudioActivity,string> = {
  "Dressmaking / tailoring": "Client orders, measurements, fittings, production and quotes",
  "Fashion design atelier": "Bespoke design, style assistance, costing and production",
  "Ready-to-wear brand": "Online shop, product stock, sales and fulfilment",
  "Alterations studio": "Client jobs, measurements, fittings and payments",
  "Training / apprenticeship studio": "Team, curriculum, training progress and certificates (subject to Academy access)",
  "Other": "General workspace — all permitted tools",
};
export function normalizeStudioActivities(raw: unknown): StudioActivity[] | null {
  if (!Array.isArray(raw) || raw.length > STUDIO_TYPES.length || !raw.every(v => STUDIO_TYPES.some(t => t === v))) return null;
  const values = [...new Set(raw as StudioActivity[])];
  return values.includes("Other") && values.length > 1 ? null : values;
}
export function hasPersonalizedWorkspace(activities: readonly StudioActivity[]): boolean {
  return activities.length > 0 && !activities.includes("Other");
}
const bespokeActivities: readonly StudioActivity[] = ["Dressmaking / tailoring","Fashion design atelier","Alterations studio"];
export function hasBespokeWorkflow(activities: readonly StudioActivity[]): boolean {
  return !hasPersonalizedWorkspace(activities) || activities.some(a => bespokeActivities.includes(a));
}
const customerTools = ["customers","customer","orders","order","new-order","board","fittings","quote","costing","messages","payments","projection","accra-runs"];
const alwaysTools = ["dashboard","team","settings","tasks","contacts","community","assets","asset-register","staff-workspaces","profile","studio-sop","about-studio"];
const activityTools: Record<StudioActivity, readonly string[]> = {
  "Dressmaking / tailoring": customerTools,
  "Fashion design atelier": [...customerTools,"style-assist"],
  "Ready-to-wear brand": ["ready-to-wear","customers","messages","projection","accra-runs","payments"],
  "Alterations studio": customerTools,
  "Training / apprenticeship studio": ["curriculum","webinars","progress","portfolio","certificate"],
  "Other": [],
};
/** Presentation preference only; callers must still enforce role, plan and menu access. */
export function workspaceIncludesView(activities: readonly StudioActivity[], view: string): boolean {
  return !hasPersonalizedWorkspace(activities) || alwaysTools.includes(view) ||
    activities.some(activity => activityTools[activity].includes(view));
}
export function workspacePriority(activities: readonly StudioActivity[]): string[] {
  if (hasBespokeWorkflow(activities)) return ["dashboard","orders","customers","board","ready-to-wear","team","tasks"];
  return ["dashboard",...(activities.includes("Ready-to-wear brand") ? ["ready-to-wear"] : []),
    ...(activities.includes("Training / apprenticeship studio") ? ["team","curriculum","progress"] : []),
    "assets","tasks","customers","settings"];
}
export const BUSINESS_STRUCTURES = ["Sole proprietor","Partnership","Registered company","Informal / not yet registered","Other"] as const;
export const studioDetailLimits = {
  businessType:80, businessStructure:80, establishedYear:4, specialities:500,
  country:100, region:100, town:100, staffCount:5, apprenticeCount:5,
} as const;
export type StudioRegistrationDetails = Record<keyof typeof studioDetailLimits, string> & { businessActivities: StudioActivity[] };
export const emptyStudioDetails = { ...Object.fromEntries(Object.keys(studioDetailLimits).map(k=>[k,""])), businessActivities: [] } as StudioRegistrationDetails;
export type StudioContact = { contactPhone: string; contactEmail: string; address: string; taxId: string; currency: string };
export const emptyStudioContact: StudioContact = { contactPhone:"",contactEmail:"",address:"",taxId:"",currency:"GHS" };
export type StudioSignup = {
  shopName: string; fullName: string; email: string; password: string; gender?: string; phone?: string;
  registration?: StudioRegistrationDetails; contactPhone?: string; contactEmail?: string; address?: string; taxId?: string; currency?: string;
};

function plainObject(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw);
}
export function validStudioPhone(text: string): boolean {
  if(!text) return true;
  const digits=text.replace(/\D/g,"").replace(/^00/,"");
  return /^\+?[0-9 ()-]+$/.test(text)&&digits.length>=7&&digits.length<=15&&text.length<=40;
}

export function validateStudioDetails(raw: unknown, year = new Date().getUTCFullYear()):
  {details:StudioRegistrationDetails;error?:never}|{error:string;details?:never} {
  if (!plainObject(raw)) return {error:"Invalid studio registration details."};
  const details={...emptyStudioDetails};
  for(const k of Object.keys(studioDetailLimits) as (keyof typeof studioDetailLimits)[]){
    const v=raw[k]??"";
    if(typeof v!=="string"||v.trim().length>studioDetailLimits[k])return {error:"A studio detail is invalid or too long."};
    details[k]=v.trim();
  }
  const activities = raw.businessActivities === undefined ? [] : normalizeStudioActivities(raw.businessActivities);
  if (activities === null) return {error:"Choose valid business activities. Other must be selected on its own."};
  details.businessActivities = activities;
  if (activities.length) details.businessType = activities[0];
  if(details.businessType && !STUDIO_TYPES.some(t=>t===details.businessType))return {error:"Choose a valid studio type."};
  if(details.businessStructure && !BUSINESS_STRUCTURES.some(t=>t===details.businessStructure))return {error:"Choose a valid business structure."};
  if(details.establishedYear && (!/^\d{4}$/.test(details.establishedYear)||Number(details.establishedYear)<1900||Number(details.establishedYear)>year))return {error:"Enter a valid year established."};
  for(const key of ["staffCount","apprenticeCount"] as const){
    if(details[key] && (!/^\d+$/.test(details[key])||Number(details[key])>10000))return {error:"Enter a whole number of staff or apprentices between 0 and 10,000."};
    if(details[key])details[key]=String(Number(details[key]));
  }
  return {details};
}

export function validateStudioContact(raw:unknown):
  {contact:StudioContact;error?:never}|{error:string;contact?:never} {
  if(!plainObject(raw))return {error:"Invalid studio contact information."};
  const contact={...emptyStudioContact};
  const limits={contactPhone:40,contactEmail:254,address:300,taxId:100,currency:3} as const;
  for(const key of Object.keys(limits) as (keyof StudioContact)[]){
    const v=raw[key]??emptyStudioContact[key];
    if(typeof v!=="string"||v.trim().length>limits[key])return {error:"A studio contact field is invalid or too long."};
    contact[key]=v.trim();
  }
  contact.currency=contact.currency.toUpperCase();
  if(!STUDIO_CURRENCIES.some(([code])=>code===contact.currency))return {error:"Select a supported studio currency."};
  if(!validStudioPhone(contact.contactPhone))return {error:"Enter a valid studio phone number."};
  if(contact.contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.contactEmail))return {error:"Enter a valid studio email address."};
  return {contact};
}
