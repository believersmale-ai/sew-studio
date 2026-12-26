import {adminHasArea} from "@/lib/admin-access";
import {getSystemAdminSession} from "@/lib/db/session";
import {reviewPrivacyRequestSchema} from "@/lib/privacy-rights-policy";
import {privacyReviewerQueue,reviewPrivacyRequest} from "@/lib/privacy-rights.server";
import {privateResponse as out,validPrivacyMutation,boundedPrivacyBody,privacyFailure} from "@/lib/privacy-request-http";
export const dynamic="force-dynamic";
export async function GET(req:Request){try{if(req.headers.get("sec-fetch-site")==="cross-site")return out({error:"Invalid request origin."},403);const ctx=await getSystemAdminSession();if(!ctx)return out({error:"Unauthorized"},401);if(!adminHasArea(ctx,"compliance"))return out({error:"Privacy review area access required."},403);return out(await privacyReviewerQueue(ctx));}catch(e){return privacyFailure(e);}}
export async function PATCH(req:Request){try{if(!validPrivacyMutation(req))return out({error:"Invalid request origin."},403);const ctx=await getSystemAdminSession();if(!ctx)return out({error:"Unauthorized"},401);if(!adminHasArea(ctx,"compliance"))return out({error:"Privacy review area access required."},403);const p=reviewPrivacyRequestSchema.safeParse(await boundedPrivacyBody(req));if(!p.success)return out({error:"Choose an allowed review step and confirm."},400);return out(await reviewPrivacyRequest(ctx,p.data));}catch(e){return privacyFailure(e);}}
