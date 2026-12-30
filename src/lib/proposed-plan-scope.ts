/**
 * Commercial review catalogue only. Never import this into live entitlement,
 * upgrade-request, payment, quota, menu, or authorization code. The active
 * trial/pro/enterprise model in plans.ts remains the source of truth.
 */
export type ProposedTier = "free" | "starter" | "pro" | "enterprise";
type ScopeCell = { text: string; kind: "included" | "limited" | "view" | "excluded" };
const included = (text = "Included"): ScopeCell => ({text,kind:"included"});
const limited = (text: string): ScopeCell => ({text,kind:"limited"});
const view = (text = "View / export existing"): ScopeCell => ({text,kind:"view"});
const excluded = (text = "Not included"): ScopeCell => ({text,kind:"excluded"});
type ScopeRow = { title: string; description: string; tiers: Record<ProposedTier, ScopeCell> };
const row = (title: string, description: string, free: ScopeCell, starter: ScopeCell, pro: ScopeCell = starter, enterprise: ScopeCell = pro): ScopeRow => ({title,description,tiers:{free,starter,pro,enterprise}});

export const PROPOSED_TIERS = [
  {key:"free",label:"Free",subtitle:"Keep your studio records",seats:"1 owner",detail:"Limited new records; existing records retained."},
  {key:"starter",label:"Starter",subtitle:"Everyday studio work",seats:"5 staff seats",detail:"Owner + 4 active staff seats; apprentices separate."},
  {key:"pro",label:"Pro",subtitle:"Grow and design",seats:"10 staff seats",detail:"Owner + 9 active staff seats; apprentices separate."},
  {key:"enterprise",label:"Enterprise",subtitle:"Scale and train",seats:"Unlimited staff*",detail:"Active staff seats, subject to fair use; apprentices separate."},
] as const satisfies readonly {key:ProposedTier;label:string;subtitle:string;seats:string;detail:string}[];

// Display only. These values do not grant access, change assignments, count
// membership, enforce usage/storage quotas, or make a feature available.
export const PROPOSED_SCOPE = [
  {name:"Studio essentials",rows:[
    row("Dashboard & records", "Studio overview, existing records and exports",view("Owner only; existing records / exports"),included()),
    row("Customers & measurements", "Customer records and measurement workflows",limited("5 new customers / month; existing records viewable"),included()),
    row("Orders & fittings", "Order handling and fitting schedules",limited("5 new orders / month; essential updates to active orders only"),included()),
    row("Production & tasks", "Production board, task management and authorized quality checks",view(),included()),
    row("Quotes & True Costing", "Materials, trims, labour, running costs, estimated and actual costs, selling price and profit/loss",view(),included()),
    row("Finance & invoices", "Manual finance and payments, invoices and receipts",view(),included()),
    row("Market Run", "Purchasing trips, supplier and expense records",view(),included()),
    row("Inventory & asset register", "Basic stock and asset records, movement history and low-stock alerts",view(),included("Basic inventory and asset register"),included("Basic + advanced controls*")),
    row("Contacts & communications", "Contacts, in-app messages, notifications and daily email reminders",view("Existing records only"),included()),
    row("Team, SOPs & settings", "Studio members, operating procedures and studio controls",limited("Owner only; no additional members"),included()),
    row("Community & freelancers", "Community, freelancer discovery and job posting",view("Existing authorized records only"),included()),
  ]},
  {name:"Design & business growth",rows:[
    row("Design Planner", "Manual drawing, design stages and saved projects",excluded("No new projects"),excluded(),included("Included; limits to approve")),
    row("Style Assist", "AI design concepts, subject to shared free capacity",excluded("No AI generation"),excluded(),limited("Within approved free capacity")),
    row("Advanced operations & projections", "Advanced inventory, asset and finance analytics; production coordination and projections",excluded(),excluded(),included("Advanced features*")),
    row("Advanced reports", "Larger-studio management and operational reporting",excluded(),excluded(),excluded(),included("Advanced reports*")),
    row("Ready-to-wear shop", "Studio-managed online catalogue, orders and shop controls",excluded("No new shop activity"),excluded(),excluded(),included("Subject to release and payment approvals")),
  ]},
  {name:"Academy & learning",rows:[
    row("Free Academy courses", "START, RUN, GROW and designated free learning tools; independently enrolled learner access",included("Separate learner access"),included("Separate learner access")),
    row("Apprentice enrollment", "Basic studio apprentice enrollment, separately counted from staff seats",view("Existing authorized records only"),limited("Enrollment included; separate limit pending"),limited("Enrollment included; separate limit pending"),limited("Enrollment included; separate limit pending")),
    row("Studio-managed learning", "Apprenticeship curricula, trainers, competencies, assessment, learner records, progress, portfolio and internal certificates",view("Existing authorized records only"),excluded("Free Academy courses remain"),excluded("Free Academy courses remain"),included("Studio-managed; accreditation separate*")),
  ]},
  {name:"Storage & retention",rows:[
    row("New media & structured storage", "Existing authorized records and photos remain accessible; no retrospective deletion",limited("25 MB new structured records; no new photos or attachments"),limited("Storage limits pending"),limited("Storage limits pending"),limited("Storage / fair-use limits pending")),
  ]},
] as const satisfies readonly {name:string;rows:ScopeRow[]}[];

export const PROPOSED_SCOPE_NOTES = [
  "This is a draft catalogue for CEO review, not an existing or approved subscription policy. Current trial, Pro and Enterprise entitlements, assignments and prices continue unchanged.",
  "Active staff seats include owners, employees and staff trainers. Studio apprentices are enrolled separately from staff seats; their separate limit is pending. Customers, independent Academy learners and freelancer marketplace accounts are not staff seats merely because they have accounts. Existing role-based permissions and platform access switches still apply.",
  "The proposed Free plan, monthly allowances, storage cap, fair-use terms, retention and enforcement need CEO approval and a separate release. Existing data is preserved; no deletion, account migration or entitlement reduction is part of this preview.",
  "Design Planner and Style Assist quotas, shared AI capacity, advanced-feature enforcement and accreditation readiness remain subject to verification. No paid AI, payment activation or automatic billing. Designated pilot studios and trial dates are untouched.",
] as const;

/** Review visibility only. Not an entitlement, nor a capability flag. */
export function proposedScopePreviewEnabled(value: string | undefined): boolean {
  return value === "1";
}
