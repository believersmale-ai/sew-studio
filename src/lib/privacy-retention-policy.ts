import {z} from "zod";
// Inventory is a proposed review aid, not an approved retention schedule or a
// statutory deadline. Only explicitly expired-token collections support counts.
export const retentionInventory=[
 {key:"studio_sessions",label:"Expired studio sign-in sessions",purpose:"Authentication security",mode:"expiry-count",suggestedDays:30},
 {key:"password_reset_tokens",label:"Expired password reset tokens",purpose:"Account recovery security",mode:"expiry-count",suggestedDays:30},
 {key:"admin_reset_tokens",label:"Expired administrator reset tokens",purpose:"Privileged recovery security",mode:"expiry-count",suggestedDays:30},
 {key:"customer_portal_sessions",label:"Expired customer portal sessions",purpose:"Private order portal security",mode:"expiry-count",suggestedDays:30},
 {key:"customer_verifications",label:"Expired customer verification tokens",purpose:"Verification security",mode:"expiry-count",suggestedDays:30},
 {key:"academy_codes",label:"Expired Academy authentication codes",purpose:"Learner sign-in security",mode:"expiry-count",suggestedDays:30},
 {key:"academy_sessions",label:"Expired Academy learner sessions",purpose:"Learner sign-in security",mode:"expiry-count",suggestedDays:30},
 {key:"accounts_membership",label:"Accounts and membership records",purpose:"Identity, access and recovery",mode:"review-only",suggestedDays:null},
 {key:"customer_studio_records",label:"Customers, measurements, orders, files",purpose:"Atelier operations and customer rights",mode:"review-only",suggestedDays:null},
 {key:"finance",label:"Payments, receipts, invoices and ledgers",purpose:"Finance, tax and dispute records",mode:"review-only",suggestedDays:null},
 {key:"academy_learning",label:"Academy admissions, learning and certificates",purpose:"Training and certification; age policy pending",mode:"review-only",suggestedDays:null},
 {key:"consent_preferences",label:"Consent receipts, privacy rights and preferences",purpose:"Permission proof, rights and personalization",mode:"review-only",suggestedDays:null},
 {key:"notifications_audit",label:"Notifications, admin and security records",purpose:"Delivery and accountability",mode:"review-only",suggestedDays:null},
 {key:"media_backups",label:"Media, exports, backups and external processors",purpose:"Recovery, service and legal review",mode:"review-only",suggestedDays:null},
] as const;
export type RetentionCategory=typeof retentionInventory[number]["key"];
export const retentionCategories=retentionInventory.map(x=>x.key) as [RetentionCategory,...RetentionCategory[]];
const category=z.enum(retentionCategories),days=z.number().int().min(1).max(3650);
export const holdReasons=["legal_dispute","statutory_retention","investigation","subject_request","other_review"] as const;
export const retentionDryRunSchema=z.object({category,days}).strict().refine(v=>retentionInventory.some(x=>x.key===v.category&&x.mode==="expiry-count"));
export const retentionActionSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("propose"),category,days,confirm:z.literal(true)}).strict(),
 z.object({action:z.literal("hold"),category,reason:z.enum(holdReasons),confirm:z.literal(true)}).strict(),
 z.object({action:z.literal("release"),id:z.string().uuid(),revision:z.string().uuid(),confirm:z.literal(true)}).strict(),
]);
export type RetentionAction=z.infer<typeof retentionActionSchema>;
export function isExpiryCategory(key:RetentionCategory){return retentionInventory.some(x=>x.key===key&&x.mode==="expiry-count");}
