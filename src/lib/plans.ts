import { MENU_DEFINITIONS, ACADEMY_MENU_KEYS, type MenuKey } from "@/lib/menu-config";

import { TRIAL_DURATION, TRIAL_MONTHS } from "@/lib/studio-trial";

export type PlanKey = "trial" | "starter" | "pro" | "enterprise";

export interface PlanDefinition {
  key: PlanKey;
  name: string;
  summary: string;
  maxMembers: number | null;
  features: readonly MenuKey[];
  highlights: readonly string[];
}

export const coreFeatures = [
  "dashboard",
  "customers",
  "orders",
  "payments",
  "costing",
  "board",
  "fittings",
  "tasks",
  "team",
  "settings",
] as const satisfies readonly MenuKey[];

const proFeatures = [
  ...coreFeatures,
  "quote",
  "style-assist",
  "messages",
  "projection",
] as const satisfies readonly MenuKey[];

export { TRIAL_MONTHS, trialEndDate } from "@/lib/studio-trial";

const allFeatures = MENU_DEFINITIONS.map(({ key }) => key) as readonly MenuKey[];

export const PLANS: Record<PlanKey, PlanDefinition> = {
  trial: {
    key: "trial",
    name: "Trial",
    summary: `${TRIAL_DURATION[0].toUpperCase() + TRIAL_DURATION.slice(1)} with every feature of Pro and Enterprise, so you see the whole app.`,
    maxMembers: null,
    // The trial opens everything. Pro and Enterprise are what you choose,
    // and pay for, once the trial ends.
    features: allFeatures,
    highlights: [
      `${TRIAL_MONTHS} months, starting the day you sign up`,
      "Every Pro and Enterprise feature included",
      "Unlimited studio members while you try",
    ],
  },
  starter: {
    key: "starter",
    name: "Starter",
    summary: "Core studio operations for a small atelier.",
    maxMembers: 5,
    features: coreFeatures,
    highlights: ["Customers, measurements, orders, production and fittings", "Finance, true cost and team management", "Owner plus four team members (five total)"],
  },
  pro: {
    key: "pro",
    name: "Pro",
    summary: "The complete toolkit for a growing atelier.",
    maxMembers: 10,
    features: proFeatures,
    highlights: [
      "Customers, orders, board, fittings and tasks",
      "Finance, true cost, quotes, Style Assist and Business Projection",
      "Up to 10 studio members",
    ],
  },
  enterprise: {
    key: "enterprise",
    name: "Enterprise",
    summary: "Every workspace feature for a larger studio or academy.",
    maxMembers: null,
    features: allFeatures,
    highlights: [
      "Every studio and learning workspace",
      "Accra Runs, Inventory, webinars and training, community, curriculum and certificates",
      "Unlimited studio members",
    ],
  },
};

export function normalizePlan(value: string | null | undefined): PlanKey {
  if (value === "starter" || value === "pro" || value === "enterprise") return value;
  return "trial";
}

export function getPlanEntitlements(
  value: string | null | undefined,
  trialEndsAt: string | Date | null | undefined,
  now = new Date(),
  academyPaidUntil?: string | Date | null,
  subscriptionEndsAt?: string | Date | null
) {
  const plan = normalizePlan(value);
  const time = (date?: string | Date | null) => date instanceof Date ? date.getTime() : date ? Date.parse(date) : Number.NaN;
  const expiry = time(trialEndsAt);
  const trialExpired =
    plan === "trial" && (!Number.isFinite(expiry) || expiry <= now.getTime());
  const daysRemaining =
    plan === "trial" && Number.isFinite(expiry)
      ? Math.max(0, Math.ceil((expiry - now.getTime()) / 86_400_000))
      : null;

  // Existing Pro and Enterprise assignments are grandfathered until an explicit
  // verified coverage period is assigned. Starter has no legacy assignments.
  const subscriptionExpired = plan !== "trial" && (
    plan === "starter" || subscriptionEndsAt != null
  ) && (!subscriptionEndsAt || !Number.isFinite(time(subscriptionEndsAt)) || time(subscriptionEndsAt) <= now.getTime());
  const readOnly = trialExpired || subscriptionExpired;
  const academyAddonActive = plan === "pro" && !!academyPaidUntil && time(academyPaidUntil) > now.getTime();
  const writable = academyAddonActive ? [...new Set([...PLANS[plan].features,...ACADEMY_MENU_KEYS])] : PLANS[plan].features;
  return {
    academyAddonActive,
    plan,
    trialExpired,
    subscriptionExpired,
    subscriptionEndsAt: subscriptionEndsAt ?? null,
    readOnly,
    trialEndsAt: trialEndsAt ?? null,
    daysRemaining,
    maxMembers: PLANS[plan].maxMembers,
    // `features` are the tools that still accept NEW entries. Every tool stays
    // open to view: after an unpaid trial nothing accepts new entries, and a
    // smaller plan keeps the tools outside it readable but paused.
    features: (readOnly ? [] : writable) as readonly MenuKey[],
    viewableFeatures: allFeatures,
    canWrite: (feature: MenuKey) =>
      !readOnly && writable.includes(feature),
  };
}

/** The cheapest paid plan that includes a feature. The trial includes
 *  everything, so it is never the answer here. */
export function requiredPlanForFeature(feature: MenuKey): Exclude<PlanKey, "trial"> {
  if (PLANS.starter.features.includes(feature)) return "starter";
  if ((PLANS.pro.features as readonly MenuKey[]).includes(feature)) return "pro";
  return "enterprise";
}
