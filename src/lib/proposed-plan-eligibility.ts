/** Isolated future-policy candidate. No live route may import this evaluator.
 * Legacy access remains authoritative unless a separately reviewed integration
 * supplies verified approval, assignment and tenant context. Never use this
 * as the sole authorization check. */
export const POLICY_VERSION = "scope-review-2026-12";
export const FREE_MONTHLY_LIMITS = { customers: 5, orders: 5, structuredBytes: 25_000_000 } as const;
export const SEAT_LIMITS = { free: 1, starter: 5, pro: 10, enterprise: null } as const;
export type Tier = keyof typeof SEAT_LIMITS;
export type Feature = "dashboard"|"customers"|"measurements"|"orders"|"fittings"|"production"|"tasks"|"quotes"|"true_costing"|"finance"|"manual_payments"|"invoices"|"receipts"|"market_run"|"inventory_basic"|"assets_basic"|"contacts"|"messages"|"notifications"|"email_reminders"|"team"|"sop"|"settings"|"community"|"freelancer_discovery"|"freelancer_jobs"|"planner"|"style_assist"|"inventory_advanced"|"assets_advanced"|"finance_advanced"|"production_reports"|"projections"|"coordination"|"ready_to_wear"|"advanced_reports"|"apprentice_enrollment"|"studio_learning"|"studio_curriculum"|"studio_trainers"|"competencies"|"assessments"|"learning_records"|"portfolio"|"internal_certificates"|"media";
export type Action = "view"|"export"|"create"|"edit"|"invite"|"generate"|"upload"|"delete";
const STARTER: readonly Feature[] = ["dashboard","customers","measurements","orders","fittings","production","tasks","quotes","true_costing","finance","manual_payments","invoices","receipts","market_run","inventory_basic","assets_basic","contacts","messages","notifications","email_reminders","team","sop","settings","community","freelancer_discovery","freelancer_jobs","media","apprentice_enrollment"];
const PRO: readonly Feature[] = [...STARTER,"planner","style_assist","inventory_advanced","assets_advanced","finance_advanced","production_reports","projections","coordination"];
const ENTERPRISE: readonly Feature[] = [...PRO,"ready_to_wear","advanced_reports","studio_learning","studio_curriculum","studio_trainers","competencies","assessments","learning_records","portfolio","internal_certificates"];
const ACTIONS: readonly Action[] = ["view","export","create","edit","invite","generate","upload","delete"];
type Input = {
 flag?: string; approvedVersion?: string; verifiedDecision: boolean; verifiedAssignment: boolean;
 pilotOrLegacyTrial: boolean; tier: unknown; studioId: string; actorStudioId: string;
 role: "madam"|"staff"|"trainer"|"trainee"; existingRoleAllows: boolean; platformAllows: boolean;
 feature: string; action: string; existingRecord: boolean;
 verifiedUsage?: { newCustomers: number; newOrders: number; newStructuredBytes: number; addedStructuredBytes: number; activeStaffSeats: number };
 activeOrder?: boolean; essentialOrderUpdateVerified?: boolean; freeAiCapacityVerified?: boolean;
};
export type Decision = {mode:"legacy";allowed:null;reason:string}|{mode:"candidate";allowed:boolean;reason:string};
const allow = (reason: string): Decision => ({mode:"candidate",allowed:true,reason});
const deny = (reason: string): Decision => ({mode:"candidate",allowed:false,reason});
function validTier(tier: unknown): tier is Tier { return typeof tier === "string" && Object.hasOwn(SEAT_LIMITS,tier); }
function safeCount(value: number) { return Number.isSafeInteger(value) && value >= 0; }
export function evaluateProposedEligibility(x: Input): Decision {
 if (x.flag !== "1" || x.approvedVersion !== POLICY_VERSION || x.verifiedDecision !== true || x.pilotOrLegacyTrial) return {mode:"legacy",allowed:null,reason:"Existing entitlement policy remains authoritative"};
 if (x.verifiedAssignment !== true || !validTier(x.tier) || !x.studioId || x.studioId !== x.actorStudioId || !x.existingRoleAllows || !x.platformAllows) return deny("Verified assignment, tenant, role and platform access required");
 if (!ENTERPRISE.includes(x.feature as Feature) || !ACTIONS.includes(x.action as Action)) return deny("Unknown feature or action");
 if (!["madam","staff","trainer","trainee"].includes(x.role)) return deny("Unknown role");
 const feature = x.feature as Feature;
 if (x.tier === "free") {
  if (x.role !== "madam") return deny("Free is owner only");
  if (["view","export"].includes(x.action) && x.existingRecord) return allow("Existing authorized records retained");
  if (x.action === "view" && feature === "dashboard") return allow("Owner dashboard");
  const u = x.verifiedUsage;
  if (!u || !Object.values(u).every(safeCount)) return deny("Trusted quota counters required");
  if (u.newStructuredBytes > FREE_MONTHLY_LIMITS.structuredBytes || u.addedStructuredBytes > FREE_MONTHLY_LIMITS.structuredBytes-u.newStructuredBytes) return deny("Structured storage limit");
  if (x.action === "create" && feature === "customers" && u.newCustomers < FREE_MONTHLY_LIMITS.customers) return allow("Within customer quota");
  if (x.action === "create" && feature === "orders" && u.newOrders < FREE_MONTHLY_LIMITS.orders) return allow("Within order quota");
  if (x.action === "edit" && feature === "orders" && x.existingRecord && x.activeOrder === true && x.essentialOrderUpdateVerified === true) return allow("Essential active-order update");
  return deny("Not included in Free");
 }
 const features = x.tier === "starter" ? STARTER : x.tier === "pro" ? PRO : ENTERPRISE;
 if (!features.includes(feature)) return deny("Not included in selected scope");
 if (feature === "apprentice_enrollment" && (x.action === "create" || x.action === "invite")) {
  if (x.role !== "madam") return deny("Owner-managed apprentice enrollment only");
  return allow("Basic apprentice enrollment; separate limit pending, no staff seat consumption");
 }
 if (x.action === "invite") {
  if (feature !== "team" || x.role !== "madam") return deny("Owner-managed team invitation only");
  const limit = SEAT_LIMITS[x.tier];
  if (!x.verifiedUsage || !safeCount(x.verifiedUsage.activeStaffSeats)) return deny("Trusted active-staff-seat count required");
  if (limit !== null && x.verifiedUsage.activeStaffSeats >= limit) return deny("Active-staff-seat limit");
 }
 if (feature === "style_assist" && x.action === "generate" && !x.freeAiCapacityVerified) return deny("Verified free capacity required");
 return allow("Scope included; operational permission remains required");
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function studioScopePreviewAllowed(flag: string|undefined, allowedId: string|undefined, tenant: {shopId:string;role:string}|null): boolean {
 return flag === "1" && typeof allowedId === "string" && UUID.test(allowedId) && tenant?.role === "madam" && tenant.shopId === allowedId;
}
