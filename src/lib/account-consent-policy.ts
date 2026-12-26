import {z} from "zod";
export const CONSENT_VERSIONS={terms:"2026-12-26.1",privacy:"2026-12-26.1",ai:"cloudflare-local-2026-12-26.1"} as const;
export const consentPurposes=["aiText","aiDesign","cloudAudio","automaticTurns","privateMemory"] as const;
export type ConsentPurpose=typeof consentPurposes[number];
export const emptyAIChoices:Record<ConsentPurpose,boolean>={aiText:false,aiDesign:false,cloudAudio:false,automaticTurns:false,privateMemory:false};
export const choiceSchema=z.object({aiText:z.boolean(),aiDesign:z.boolean(),cloudAudio:z.boolean(),automaticTurns:z.boolean(),privateMemory:z.boolean()}).strict();
export type AIChoices=z.infer<typeof choiceSchema>;
const versionSchema=z.object({terms:z.literal(CONSENT_VERSIONS.terms),privacy:z.literal(CONSENT_VERSIONS.privacy),ai:z.literal(CONSENT_VERSIONS.ai)}).strict();
export const consentSubmissionSchema=z.object({versions:versionSchema,termsAccepted:z.literal(true),privacyAcknowledged:z.literal(true),adultConfirmed:z.boolean(),choices:choiceSchema}).strict().refine(v=>v.adultConfirmed||!Object.values(v.choices).some(Boolean),{message:"AI choices require your own adult eligibility confirmation."});
export type ConsentSubmission=z.infer<typeof consentSubmissionSchema>;
const scope=z.string().regex(/^[a-f0-9]{64}$/),revision=z.string().uuid().nullable();
export const updateConsentSchema=z.object({scope,expectedRevision:revision,consent:consentSubmissionSchema}).strict();
export const withdrawConsentSchema=z.object({scope,expectedRevision:z.string().uuid()}).strict();
export function eligibleRole(role:string){return ["madam","staff","trainer"].includes(role);}
export function validatePersonalConsent(raw:unknown,role:string):ConsentSubmission|null {
 const p=consentSubmissionSchema.safeParse(raw);
 if(!p.success||(!eligibleRole(role)&&(p.data.adultConfirmed||Object.values(p.data.choices).some(Boolean))))return null;return p.data;
}
export type ConsentRecord={revision:string;termsVersion:string;privacyVersion:string;aiVersion:string;adultConfirmed:boolean;choices:AIChoices;recordedAt:string};
export function currentConsent(record:ConsentRecord|null,role:string){
 const policiesCurrent=Boolean(record&&record.termsVersion===CONSENT_VERSIONS.terms&&record.privacyVersion===CONSENT_VERSIONS.privacy),aiCurrent=Boolean(record&&policiesCurrent&&record.aiVersion===CONSENT_VERSIONS.ai),adultEligible=Boolean(aiCurrent&&record?.adultConfirmed&&eligibleRole(role));
 return {policiesCurrent,aiCurrent,adultEligible,choices:adultEligible&&record?{...record.choices}:{...emptyAIChoices}};
}
export const consentDescriptions:Record<ConsentPurpose,{title:string;detail:string}>={
 aiText:{title:"AI text and garment advice",detail:"Send only non-identifying garment descriptions or reviewed messages to Cloudflare Workers AI for a response."},
 aiDesign:{title:"AI garment illustrations",detail:"Send garment-only design descriptions to Cloudflare Workers AI for an illustration. Do not include personal images or customer measurements."},
 cloudAudio:{title:"Cloud microphone",detail:"When you choose to record, send your own short audio clip to Cloudflare Workers AI for transcription. Browser microphone permission still applies."},
 automaticTurns:{title:"Automatic voice replies during a session",detail:"When you explicitly start a voice session, allow future recognized turns to be handled without pressing Send each time. Cloud audio and AI text require their own permissions. Record changes and payments always require separate confirmation."},
 privateMemory:{title:"Private personalization",detail:"Allow personal preference suggestions in your own account. Each selected preference still needs your explicit Save; no conversation is stored or used to train a model."},
};
export const purposeProvider:Record<ConsentPurpose,"cloudflare"|"local">={aiText:"cloudflare",aiDesign:"cloudflare",cloudAudio:"cloudflare",automaticTurns:"local",privateMemory:"local"};
export function standingPermission(record:ConsentRecord|null,role:string,purpose:ConsentPurpose,provider:string,expectedRevision:string){
 return !!record&&record.revision===expectedRevision&&purposeProvider[purpose]===provider&&currentConsent(record,role).choices[purpose]===true;
}
export const accountConsentStateSchema=z.object({scope:z.string().regex(/^[a-f0-9]{64}$/),versions:versionSchema,record:z.object({revision:z.string().uuid(),termsVersion:z.string(),privacyVersion:z.string(),aiVersion:z.string(),adultConfirmed:z.boolean(),choices:choiceSchema,recordedAt:z.string()}).strict().nullable(),policiesCurrent:z.boolean(),aiCurrent:z.boolean(),adultEligible:z.boolean(),choices:choiceSchema,eligibleRole:z.boolean()}).strict();
export type AccountConsentState=z.infer<typeof accountConsentStateSchema>;
export async function validateAccountConsentState(raw:unknown,userId:string,shopId:string,role:string):Promise<AccountConsentState>{
 const parsed=accountConsentStateSchema.safeParse(raw);if(!parsed.success||!globalThis.crypto?.subtle)throw Error("Privacy choices could not be verified.");
 const bytes=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(`account-ai-consent:${userId}:${shopId}`));
 const scope=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
 if(scope!==parsed.data.scope)throw Error("Your account or studio changed.");
 return {...parsed.data,...currentConsent(parsed.data.record,role),eligibleRole:eligibleRole(role)};
}
