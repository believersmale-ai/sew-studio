import type { ViewKey } from "../stores/nav";
import type { MenuKey } from "./menu-config";

/** Pure presentation helpers. The existing route/API checks remain authoritative. */
export type NavigationItem = {
  to: ViewKey;
  label: string;
  params?: Record<string, string>;
  aliases?: readonly string[];
};
export type NavigationSection<T extends NavigationItem = NavigationItem> = { label: string; items: T[] };
type Access = Partial<Record<MenuKey, { view: boolean; edit: boolean }>>;
type Enabled = Partial<Record<MenuKey, boolean>>;

export function canShowNavigationItem(item: NavigationItem, menuForView: (view: ViewKey) => MenuKey | undefined, enabled: Enabled | null | undefined, access: Access | null | undefined, role: string, trainee: { orders?: boolean; board?: boolean } = {}): boolean {
  if (role === "trainee" && ((item.to === "orders" && !trainee.orders) || (item.to === "board" && !trainee.board))) return false;
  const key = menuForView(item.to);
  return !key || (enabled?.[key] !== false && access?.[key]?.view !== false);
}

const aliases: Partial<Record<ViewKey, readonly string[]>> = {
  dashboard: ["home", "overview"],
  customers: ["customer profile", "measurements", "take measurement", "record measurement", "consultations", "shipment", "diaspora", "remote customers"],
  orders: ["new order", "invoice", "receipt", "delivery", "alterations"],
  board: ["production", "quality control", "sewing", "garment tracking"],
  fittings: ["appointment", "consultation", "calendar", "fitting"],
  tasks: ["assignments", "work", "deadlines"],
  "style-assist": ["design", "style concepts"],
  quote: ["quick quote", "estimate", "pricing"],
  payments: ["finance", "payments", "money", "record payment", "balances", "receipts"],
  costing: ["true cost", "true costing", "pricing", "profit", "overhead", "cost calculation"],
  projection: ["forecasts", "business projection", "sales"],
  "accra-runs": ["market runs", "purchasing", "fabric", "shopping"],
  assets: ["inventory", "stock", "materials"],
  "asset-register": ["machines", "equipment", "maintenance"],
  "ready-to-wear": ["ready to wear", "shop", "products", "retail", "sales"],
  team: ["staff", "trainee", "trainer", "apprentice", "members", "reset password"],
  curriculum: ["academy", "programmes", "courses", "training materials", "lessons"],
  webinars: ["academy", "training", "sessions", "recorded videos"],
  progress: ["academy", "training progress", "trainee", "assessments", "grades"],
  portfolio: ["academy", "showcase", "work samples"],
  certificate: ["academy", "certification", "certificates"],
  messages: ["customer communication"],
  "my-jobs": ["jobs", "freelance work"],
  "staff-workspaces": ["other studios", "workspace switch", "assigned work"],
  profile: ["my account", "password", "personal information"],
  settings: ["studio settings", "running costs", "overhead", "plans", "registration", "academy access"],
  "studio-sop": ["sop", "standard operating procedures", "policies"],
  "about-studio": ["help", "about"],
};
const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function navigationItemKey(item: NavigationItem): string {
  return item.params?.dashboardPanel ? `${item.to}:${item.params.dashboardPanel}` : item.to;
}

export function matchesNavigationItem(item: NavigationItem, section: string, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const haystack = normalize([item.label, section, ...(item.params ? [] : aliases[item.to] ?? []), ...(item.aliases ?? [])].join(" "));
  return words.every(word => haystack.includes(word));
}

export function filterNavigationSections<T extends NavigationItem>(sections: readonly NavigationSection<T>[], query = "", onlySection = ""): NavigationSection<T>[] {
  return sections.filter(section => !onlySection || section.label === onlySection)
    .map(section => ({ ...section, items: section.items.filter(item => matchesNavigationItem(item, section.label, query)) }))
    .filter(section => section.items.length > 0);
}

/** Use up to five authorized daily shortcuts; the complete menu is in the masthead. Do not invent unauthorized shortcuts. */
export function primaryNavigation<T extends NavigationItem>(items: readonly T[], priority: readonly ViewKey[]): T[] {
  const available = new Map(items.map(item => [item.to, item]));
  return [...new Set(priority)].filter(key => available.has(key)).slice(0, 5).map(key => available.get(key)!);
}

/** Promote shortcuts without duplicating destinations or collapsing distinct dashboard panels. */
export function uniqueNavigationSections<T extends NavigationItem>(sections: readonly NavigationSection<T>[]): NavigationSection<T>[] {
  const seen = new Set<string>();
  return sections.map(section => ({ ...section, items: section.items.filter(item => {
    const key = navigationItemKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }) })).filter(section => section.items.length > 0);
}
