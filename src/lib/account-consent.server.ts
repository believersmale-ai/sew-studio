import type {PoolClient} from "pg";
import {createHash} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import type {TenantContext} from "@/lib/db/session";
import {CONSENT_VERSIONS,choiceSchema,currentConsent,standingPermission,validatePersonalConsent,type ConsentRecord,type ConsentSubmission,type ConsentPurpose} from "@/lib/account-consent-policy";
type Actor={userId:string;shopId:string;role:string};
const fields="revision,terms_version,privacy_version,ai_version,adult_confirmed,ai_text,ai_design,cloud_audio,automatic_turns,private_memory,recorded_at",columns="user_id,shop_id,"+fields;
const allowed=`select m.user_id,m.shop_id from public.studio_memberships m join public.profiles p on p.id=m.user_id and p.shop_id=m.shop_id and p.is_active and p.role=m.role join public.shops s on s.id=m.shop_id and s.suspended_at is null join auth.users u on u.id=m.user_id and (u.banned_until is null or u.banned_until<=now()) where m.user_id=$1 and m.shop_id=$2 and m.role=$3 and m.status='active'`;
const decode=(row:Record<string,unknown>|undefined):ConsentRecord|null=>row?{revision:String(row.revision),termsVersion:String(row.terms_version),privacyVersion:String(row.privacy_version),aiVersion:String(row.ai_version),adultConfirmed:row.adult_confirmed===true,choices:choiceSchema.parse({aiText:row.ai_text,aiDesign:row.ai_design,cloudAudio:row.cloud_audio,automaticTurns:row.automatic_turns,privateMemory:row.private_memory}),recordedAt:new Date(String(row.recorded_at)).toISOString()}:null;
export const accountConsentScope=(ctx:Actor)=>createHash("sha256").update(`account-ai-consent:${ctx.userId}:${ctx.shopId}`).digest("hex");
const input=(ctx:Actor,c:ConsentSubmission)=>[ctx.userId,ctx.shopId,ctx.role,c.versions.terms,c.versions.privacy,c.versions.ai,c.adultConfirmed,c.choices.aiText,c.choices.aiDesign,c.choices.cloudAudio,c.choices.automaticTurns,c.choices.privateMemory];
const receipt=(source:"registration"|"settings"|"withdrawal")=>`receipt as (insert into private.account_ai_consent_receipts(${columns},source) select ${columns},'${source}' from changed returning revision)`;
export async function readAccountConsent(ctx:Actor){const {rows}=await getPool().query(`select ${fields} from private.account_ai_consent c where c.user_id=$1 and c.shop_id=$2 and exists(${allowed})`,[ctx.userId,ctx.shopId,ctx.role]);return decode(rows[0]);}
export async function accountConsentState(ctx:Actor){const record=await readAccountConsent(ctx);return {scope:accountConsentScope(ctx),versions:CONSENT_VERSIONS,record,...currentConsent(record,ctx.role)};}
export async function recordRegistrationConsent(client:PoolClient,userId:string,shopId:string,value:ConsentSubmission){
 const actor={userId,shopId,role:"madam"},consent=validatePersonalConsent(value,actor.role);if(!consent)throw Error("Invalid registration consent");
 const {rows}=await client.query(`with permitted as (${allowed} for share of m,p,s,u), changed as (insert into private.account_ai_consent(user_id,shop_id,terms_version,privacy_version,ai_version,adult_confirmed,ai_text,ai_design,cloud_audio,automatic_turns,private_memory) select user_id,shop_id,$4,$5,$6,$7,$8,$9,$10,$11,$12 from permitted returning ${columns}), ${receipt("registration")} select ${fields} from changed join receipt using(revision)`,input(actor,consent));if(!rows[0])throw Error("Consent receipt not recorded");
}
export async function saveAccountConsent(ctx:Actor,expectedRevision:string|null,value:ConsentSubmission){
 const consent=validatePersonalConsent(value,ctx.role);if(!consent)return null;
 const changed=expectedRevision===null?`insert into private.account_ai_consent(user_id,shop_id,terms_version,privacy_version,ai_version,adult_confirmed,ai_text,ai_design,cloud_audio,automatic_turns,private_memory) select user_id,shop_id,$4,$5,$6,$7,$8,$9,$10,$11,$12 from permitted where $13::uuid is null on conflict(user_id,shop_id) do nothing returning ${columns}`:`update private.account_ai_consent c set revision=gen_random_uuid(),terms_version=$4,privacy_version=$5,ai_version=$6,adult_confirmed=$7,ai_text=$8,ai_design=$9,cloud_audio=$10,automatic_turns=$11,private_memory=$12,recorded_at=now() where c.user_id=$1 and c.shop_id=$2 and c.revision=$13::uuid and exists(select 1 from permitted) returning ${columns}`;
 const {rows}=await getPool().query(`with permitted as (${allowed} for share of m,p,s,u),changed as (${changed}),${receipt("settings")} select ${fields} from changed join receipt using(revision)`,[...input(ctx,consent),expectedRevision]);return decode(rows[0]);
}
export async function withdrawAccountConsent(ctx:Actor,expectedRevision:string){
 const {rows}=await getPool().query(`with permitted as (${allowed} for share of m,p,s,u),changed as (update private.account_ai_consent c set revision=gen_random_uuid(),adult_confirmed=false,ai_text=false,ai_design=false,cloud_audio=false,automatic_turns=false,private_memory=false,recorded_at=now() where c.user_id=$1 and c.shop_id=$2 and c.revision=$4::uuid and exists(select 1 from permitted) returning ${columns}),${receipt("withdrawal")} select ${fields} from changed join receipt using(revision)`,[ctx.userId,ctx.shopId,ctx.role,expectedRevision]);return decode(rows[0]);
}
// Integration must call fresh immediately before dispatch AFTER existing auth,
// quota, payload, customer and action controls; no entitlement is granted here.
export async function hasCurrentStandingConsent(ctx:TenantContext,purpose:ConsentPurpose,provider:string,expectedRevision:string){try{return standingPermission(await readAccountConsent(ctx),ctx.role,purpose,provider,expectedRevision);}catch{return false;}}
