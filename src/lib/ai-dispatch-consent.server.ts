import type {TenantContext} from "@/lib/db/session";
import {accountConsentState,hasCurrentStandingConsent} from "@/lib/account-consent.server";
import type {ConsentPurpose} from "@/lib/account-consent-policy";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const aiConsentMessage="Confirm adult eligibility and current terms/privacy in your own profile's AI & privacy settings. The existing local tools remain available.";
export async function aiAdultEligible(ctx:TenantContext){try{return (await accountConsentState(ctx)).adultEligible;}catch{return false;}}
export async function validateAIDispatchConsent(ctx:TenantContext,req:Request,purpose:ConsentPurpose,provider:string,automatic=false,revisionHeader="x-sewsiness-standing-revision"){
 const revision=req.headers.get(revisionHeader);
 if(!revision)return aiAdultEligible(ctx);
 if(!UUID.test(revision)||!await hasCurrentStandingConsent(ctx,purpose,provider,revision))return false;
 return !automatic||await hasCurrentStandingConsent(ctx,"automaticTurns","local",revision);
}
