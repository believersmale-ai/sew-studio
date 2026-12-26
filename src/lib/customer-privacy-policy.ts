import { z } from "zod";

export const CUSTOMER_NOTICE_VERSION = "2026-12-26.1";
// This is a record of the studio's notice/service-authority discussion, not
// the studio's legally approved notice or a substituted data-subject signature.
export const marketingPurposes = ["email_marketing", "sms_marketing", "whatsapp_marketing"] as const;
export type MarketingPurpose = typeof marketingPurposes[number];
export const marketingLabels: Record<MarketingPurpose,string> = {
  email_marketing:"Email", sms_marketing:"SMS", whatsapp_marketing:"WhatsApp",
};
export const customerPrivacyPurposes = ["notice",...marketingPurposes] as const;
export type CustomerPrivacyPurpose = typeof customerPrivacyPurposes[number];
const common = {
  scope: z.string().regex(/^[a-f0-9]{64}$/),
  expectedRevision: z.string().uuid().nullable(),
  confirmed: z.literal(true),
};
export const customerPrivacySubmission = z.discriminatedUnion("action", [
  z.object({...common, action:z.literal("record-notice"), noticeVersion:z.literal(CUSTOMER_NOTICE_VERSION),
    authority:z.enum(["customer_service_request","guardian_service_request"])}).strict(),
  z.object({...common, action:z.literal("grant-marketing"), purpose:z.enum(marketingPurposes),
    noticeVersion:z.literal(CUSTOMER_NOTICE_VERSION), noticeRevision:z.string().uuid(),
    evidence:z.enum(["customer_verbal","customer_written"]), adultCustomerConfirmed:z.literal(true)}).strict(),
  // An opt-out never requires the customer to accept a new notice.
  z.object({...common, action:z.literal("withdraw-marketing"), purpose:z.enum(marketingPurposes)}).strict(),
]);
export type CustomerPrivacySubmission = z.infer<typeof customerPrivacySubmission>;
export type CustomerPrivacyReceipt = {
  revision: string;
  decision:"recorded"|"granted"|"withdrawn"|"invalidated";
  evidence:string;
  noticeVersion:string;
  recordedAt:string;
};
export type CustomerPrivacyState = {
  scope:string;
  noticeVersion:string;
  notice:CustomerPrivacyReceipt|null;
  contacts:Record<MarketingPurpose,boolean>;
  marketing:Record<MarketingPurpose,CustomerPrivacyReceipt|null>;
};
export function currentNoticeAllowsMarketing(notice:CustomerPrivacyReceipt|null):boolean {
  return notice?.decision==="recorded" && notice.noticeVersion===CUSTOMER_NOTICE_VERSION && notice.evidence==="customer_service_request";
}
export function currentMarketingDecision(receipt:CustomerPrivacyReceipt|null, notice:CustomerPrivacyReceipt|null, hasContact:boolean) {
  return currentNoticeAllowsMarketing(notice) && hasContact && receipt?.decision==="granted" && receipt.noticeVersion===CUSTOMER_NOTICE_VERSION;
}
