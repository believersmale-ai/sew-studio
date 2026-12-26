import type {PoolClient} from "pg";
import {createHash} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import type {TenantContext,SystemAdminContext} from "@/lib/db/session";
import {allowedPrivacySubject,isOpenPrivacyRequest,privacyCaseSchema,reviewTransition,type NewPrivacyRequest,type ReviewPrivacyRequest,type PrivacyCase} from "@/lib/privacy-rights-policy";
import {retentionInventory,isExpiryCategory,type RetentionCategory,type RetentionAction} from "@/lib/privacy-retention-policy";
export class PrivacyWorkflowError extends Error {constructor(public status:number,message:string){super(message);}}
export const privacyRightsScope=(ctx:{userId:string;shopId:string})=>createHash("sha256").update(`privacy-rights:${ctx.userId}:${ctx.shopId}`).digest("hex");
const explicitColumns='id,revision,subject,type,category,status,created_at as "createdAt",updated_at as "updatedAt"';
const decode=(row:Record<string,unknown>):PrivacyCase=>privacyCaseSchema.parse({...row,createdAt:new Date(String(row.createdAt)).toISOString(),updatedAt:new Date(String(row.updatedAt)).toISOString()});
async function tx<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{const c=await getPool().connect();try{await c.query("begin");await c.query("set local statement_timeout = '8000ms'");const result=await fn(c);await c.query("commit");return result;}catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{c.release();}}
/** Recheck active account, role, studio and membership under a share lock. */
async function requireMember(c:PoolClient,ctx:TenantContext){
 const {rowCount}=await c.query(`select m.user_id from public.studio_memberships m join public.profiles p on p.id=m.user_id and p.shop_id=m.shop_id and p.is_active and p.role=m.role join public.shops s on s.id=m.shop_id and s.suspended_at is null join auth.users u on u.id=m.user_id and (u.banned_until is null or u.banned_until<=now()) where m.user_id=$1 and m.shop_id=$2 and m.role=$3 and m.status='active' for share of m,p,s,u`,[ctx.userId,ctx.shopId,ctx.role]);
 if(!rowCount)throw new PrivacyWorkflowError(403,"Your current studio membership could not be verified.");
}
/** Platform identity alone, even a super admin, does not confer DPO access. */
async function requireGrant(c:PoolClient,ctx:SystemAdminContext,area:"review_requests"|"review_retention"){
 const {rowCount}=await c.query(`select g.admin_id from private.data_protection_reviewer_grants g join public.system_admins a on a.id=g.admin_id and a.disabled_at is null join auth.users u on u.id=a.id and (u.banned_until is null or u.banned_until<=now()) where g.admin_id=$1 and g.revoked_at is null and ${area==="review_requests"?"g.review_requests":"g.review_retention"} for share of g,a,u`,[ctx.adminId]);
 if(!rowCount)throw new PrivacyWorkflowError(403,"A designated data-protection reviewer grant is required.");
}
async function event(c:PoolClient,requestId:string,actor:string,actorKind:"requester"|"reviewer",action:string,status:string,basis:string|null=null){await c.query("insert into private.privacy_rights_events(request_id,actor_id,actor_kind,action,status,basis) values($1,$2,$3,$4,$5,$6)",[requestId,actor,actorKind,action,status,basis]);}
async function adminAudit(c:PoolClient,adminId:string,action:string,category:string|null=null,objectId:string|null=null){await c.query("insert into private.privacy_governance_audit(admin_id,action,category,object_id) values($1,$2,$3,$4)",[adminId,action,category,objectId]);}
export async function privacyUserState(ctx:TenantContext){return tx(async c=>{await requireMember(c,ctx);const {rows}=await c.query(`select ${explicitColumns} from private.privacy_rights_requests where requester_id=$1 and shop_id=$2 order by created_at desc limit 100`,[ctx.userId,ctx.shopId]);return {scope:privacyRightsScope(ctx),canRequestCustomerGuidance:ctx.role==="madam",requests:rows.map(decode)};});}
export async function submitPrivacyRequest(ctx:TenantContext,p:NewPrivacyRequest){return tx(async c=>{
 await requireMember(c,ctx);if(p.scope!==privacyRightsScope(ctx)||!allowedPrivacySubject(ctx.role,p.subject))throw new PrivacyWorkflowError(403,"That request is not available to your account.");
 await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))",[`privacy-rights:${ctx.userId}:${ctx.shopId}`]);
 const {rows:existing}=await c.query(`select ${explicitColumns} from private.privacy_rights_requests where requester_id=$1 and shop_id=$2 and subject=$3 and type=$4 and category=$5 and status not in ('review_closed','withdrawn')`,[ctx.userId,ctx.shopId,p.subject,p.type,p.category]);if(existing[0])return {request:decode(existing[0]),created:false};
 const {rows:counts}=await c.query("select count(*) filter(where status not in ('review_closed','withdrawn'))::int as open,count(*) filter(where created_at>now()-interval '1 day')::int as recent from private.privacy_rights_requests where requester_id=$1 and shop_id=$2",[ctx.userId,ctx.shopId]);
 if(counts[0].open>=20||counts[0].recent>=30)throw new PrivacyWorkflowError(429,"Too many requests are open or were submitted recently. Review the existing requests or contact support.");
 const {rows}=await c.query(`insert into private.privacy_rights_requests(requester_id,shop_id,requester_role,subject,type,category) values($1,$2,$3,$4,$5,$6) returning ${explicitColumns}`,[ctx.userId,ctx.shopId,ctx.role,p.subject,p.type,p.category]);const result=decode(rows[0]);await event(c,result.id,ctx.userId,"requester","submit",result.status);return {request:result,created:true};
 });}
export async function withdrawPrivacyRequest(ctx:TenantContext,id:string,revision:string,scope:string){return tx(async c=>{
 await requireMember(c,ctx);if(scope!==privacyRightsScope(ctx))throw new PrivacyWorkflowError(409,"Your account or studio changed.");
 const {rows}=await c.query(`update private.privacy_rights_requests set status='withdrawn',revision=gen_random_uuid(),updated_at=now() where id=$1 and revision=$2 and requester_id=$3 and shop_id=$4 and status not in ('review_closed','withdrawn') returning ${explicitColumns}`,[id,revision,ctx.userId,ctx.shopId]);if(!rows[0])throw new PrivacyWorkflowError(409,"Request not available or changed. Refresh before retrying.");const result=decode(rows[0]);await event(c,result.id,ctx.userId,"requester","withdraw",result.status);return result;
 });}
export async function privacyReviewerQueue(ctx:SystemAdminContext){return tx(async c=>{
 await requireGrant(c,ctx,"review_requests");
 const {rows}=await c.query(`select ${explicitColumns} from private.privacy_rights_requests order by (status in ('review_closed','withdrawn')) asc,created_at asc limit 100`);
 const count=await c.query("select status,count(*)::int count from private.privacy_rights_requests group by status");
 await adminAudit(c,ctx.adminId,"queue_read");return {requests:rows.map(decode),counts:count.rows,limit:100};
 });}
export async function reviewPrivacyRequest(ctx:SystemAdminContext,p:ReviewPrivacyRequest){return tx(async c=>{
 await requireGrant(c,ctx,"review_requests");
 const {rows}=await c.query(`select ${explicitColumns} from private.privacy_rights_requests where id=$1 and revision=$2 for update`,[p.id,p.revision]);if(!rows[0])throw new PrivacyWorkflowError(409,"Request changed or not found. Reload the queue.");const current=decode(rows[0]);const next=reviewTransition(current.status,current.subject,p);if(!next||!isOpenPrivacyRequest(current.status))throw new PrivacyWorkflowError(409,"This review step is not available for the current request.");
 const changed=await c.query(`update private.privacy_rights_requests set revision=gen_random_uuid(),status=$2,updated_at=now() where id=$1 and revision=$3 returning ${explicitColumns}`,[p.id,next,p.revision]);if(!changed.rows[0])throw new PrivacyWorkflowError(409,"Request changed.");const result=decode(changed.rows[0]);await event(c,p.id,ctx.adminId,"reviewer",p.action,next,p.action==="confirm_identity"?p.method:p.action==="close_review"?p.reason:null);return result;
 });}
// Fixed allowlist; no SQL identifier from a request. Only expires_at counts,
// never row contents or identifiers and no DELETE/UPDATE of the subject data.
const expiryTables:Partial<Record<RetentionCategory,string>>={studio_sessions:"private.sessions",password_reset_tokens:"private.password_resets",admin_reset_tokens:"private.admin_password_reset_tokens",customer_portal_sessions:"private.customer_portal_sessions",customer_verifications:"private.customer_portal_verification",academy_codes:"public.academy_auth_codes",academy_sessions:"public.academy_learner_sessions"};
const holdColumns='id,revision,category,reason,created_at as "createdAt",released_at as "releasedAt"';
export async function privacyRetentionInventory(ctx:SystemAdminContext){return tx(async c=>{
 await requireGrant(c,ctx,"review_retention");
 const holds=await c.query(`select ${holdColumns} from private.privacy_retention_holds where released_at is null order by created_at desc limit 200`);
 const proposals=await c.query('select id,category,days_after_expiry as "days",state,proposed_at as "proposedAt" from private.privacy_retention_proposals order by proposed_at desc limit 50');
 await adminAudit(c,ctx.adminId,"retention_inventory_read");return {inventory:retentionInventory,holds:holds.rows,proposals:proposals.rows,mode:"proposal_only"};
 });}
export async function privacyRetentionDryRun(ctx:SystemAdminContext,category:RetentionCategory,days:number){return tx(async c=>{
 await requireGrant(c,ctx,"review_retention");const table=expiryTables[category];if(!table||!Number.isInteger(days)||days<1||days>3650)throw new PrivacyWorkflowError(400,"Choose an expiry-based category and review interval.");
 // An active category hold blocks the entire count conservatively. It never
 // purports to identify which subjects are held, and no job executes.
 const held=await c.query("select exists(select 1 from private.privacy_retention_holds where category=$1 and released_at is null) as held",[category]);
 const {rows}=await c.query(`select count(*)::text count from ${table} where expires_at<now()-($1::int*interval '1 day')`,[days]);
 const count=Number(rows[0].count);if(!Number.isSafeInteger(count)||count<0)throw Error("Count unavailable");
 await adminAudit(c,ctx.adminId,"retention_dry_run",category);
 return {category,days,candidateCount:count,blockedByHold:held.rows[0].held,reviewableCount:held.rows[0].held?0:count,mode:"counts_only_no_deletion"};
 });}
export async function privacyRetentionAction(ctx:SystemAdminContext,p:RetentionAction){return tx(async c=>{
 await requireGrant(c,ctx,"review_retention");
 if(p.action==="propose"){if(!isExpiryCategory(p.category))throw new PrivacyWorkflowError(400,"This category needs a manual retention review.");const {rows}=await c.query("insert into private.privacy_retention_proposals(category,days_after_expiry,proposed_by) values($1,$2,$3) returning id",[p.category,p.days,ctx.adminId]);await adminAudit(c,ctx.adminId,"retention_propose",p.category,rows[0].id);return {ok:true};}
 if(p.action==="hold"){const {rows}=await c.query("insert into private.privacy_retention_holds(category,reason,created_by) values($1,$2,$3) returning id",[p.category,p.reason,ctx.adminId]);await adminAudit(c,ctx.adminId,"hold_create",p.category,rows[0].id);return {ok:true};}
 const {rows}=await c.query("update private.privacy_retention_holds set revision=gen_random_uuid(),released_by=$3,released_at=now() where id=$1 and revision=$2 and released_at is null returning id,category",[p.id,p.revision,ctx.adminId]);if(!rows[0])throw new PrivacyWorkflowError(409,"Hold changed or already released. Reload first.");await adminAudit(c,ctx.adminId,"hold_release",rows[0].category,rows[0].id);return {ok:true};
 });}
