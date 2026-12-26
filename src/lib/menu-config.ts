import type { ViewKey } from "@/stores/nav";

export const MENU_DEFINITIONS = [
  { key: "dashboard", label: "Dashboard", section: "Overview" },
  { key: "customers", label: "Customers", section: "Clients" },
  { key: "orders", label: "Orders", section: "Studio" },
  { key: "board", label: "Production Board", section: "Studio" },
  { key: "fittings", label: "Fittings", section: "Studio" },
  { key: "tasks", label: "Tasks", section: "Studio" },
  { key: "quote", label: "Quotes", section: "Studio" },
  { key: "payments", label: "Finance", section: "Money" },
  { key: "costing", label: "True cost", section: "Money" },
  { key: "projection", label: "Business Projection", section: "Money" },
  { key: "accra-runs", label: "Accra Runs", section: "Studio" },
  { key: "assets", label: "Inventory", section: "Studio" },
  { key: "contacts", label: "Contacts", section: "Studio" },
  { key: "asset-register", label: "Asset Register", section: "Studio" },
  { key: "style-assist", label: "Style Assist", section: "Studio" },
  { key: "team", label: "Team", section: "People" },
  { key: "community", label: "Community", section: "People" },
  { key: "curriculum", label: "Curriculum", section: "Learning" },
  { key: "webinars", label: "Webinars & Training", section: "Learning" },
  { key: "progress", label: "Progress", section: "Learning" },
  { key: "portfolio", label: "Portfolio", section: "Learning" },
  { key: "certificate", label: "Certificates", section: "Learning" },
  { key: "messages", label: "Messages", section: "Clients" },
  { key: "my-jobs", label: "My Jobs", section: "Work" },
  { key: "settings", label: "Settings", section: "Admin" },
] as const;

export type MenuKey = (typeof MENU_DEFINITIONS)[number]["key"];

const VIEW_MENU: Partial<Record<ViewKey, MenuKey>> = {
  dashboard: "dashboard",
  customers: "customers",
  customer: "customers",
  orders: "orders",
  order: "orders",
  "new-order": "orders",
  board: "board",
  fittings: "fittings",
  tasks: "tasks",
  "style-assist": "style-assist",
  quote: "quote",
  costing: "costing",
  team: "team",
  community: "community",
  progress: "progress",
  curriculum: "curriculum",
  webinars: "webinars",
  portfolio: "portfolio",
  certificate: "certificate",
  messages: "messages",
  "my-jobs": "my-jobs",
  settings: "settings",
  payments: "payments",
  projection: "projection",
  "accra-runs": "accra-runs",
  assets: "assets",
  contacts: "contacts",
  "asset-register": "asset-register",
};

export function menuForView(view: ViewKey): MenuKey | undefined {
  return VIEW_MENU[view];
}

const API_MENU_PREFIXES: readonly [string, MenuKey][] = [
  ["/api/dashboard", "dashboard"],
  ["/api/insights", "dashboard"],
  ["/api/customers", "customers"],
  ["/api/measurements", "customers"],
  ["/api/orders", "orders"],
  ["/api/accra-runs", "accra-runs"],
  ["/api/assets", "assets"],
  ["/api/contacts", "contacts"],
  ["/api/asset-register", "asset-register"],
  ["/api/fittings", "fittings"],
  ["/api/tasks", "tasks"],
  ["/api/style-assist", "style-assist"],
  ["/api/style-concepts", "style-assist"],
  ["/api/users", "team"],
  ["/api/manual-staff", "team"],
  ["/api/freelancers", "team"],
  ["/api/community", "community"],
  ["/api/training-programs", "curriculum"],
  ["/api/webinars", "webinars"],
  ["/api/competency-units", "curriculum"],
  ["/api/training-logs", "progress"],
  ["/api/certificates", "certificate"],
  ["/api/portfolio", "portfolio"],
  ["/api/messages", "messages"],
  ["/api/freelance-jobs", "team"],
  ["/api/freelancer/jobs", "my-jobs"],
  ["/api/settings", "settings"],
];

/** Additional write classification for routes not exposed in the menu itself. */
export function additionalWriteMenu(pathname: string): MenuKey | undefined {
  const mappings: readonly [string, MenuKey][] = [
    ["/api/quotes", "quote"], ["/api/design-plans", "orders"],
    ["/api/financial-house", "payments"], ["/api/inventory", "assets"],
    ["/api/market-run-suppliers", "accra-runs"], ["/api/resource-register", "asset-register"],
    ["/api/uploads", "orders"], ["/api/studio-invitations", "team"],
    ["/api/studio-sops", "settings"], ["/api/studio-handbook", "settings"],
    ["/api/freelance-job-posts", "team"],
  ];
  return mappings.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + "/"))?.[1];
}

export function menuForApiPath(pathname: string): MenuKey | undefined {
  if (/^\/api\/customers\/[^/]+\/send-message(?:\/|$)/.test(pathname)) {
    return "messages";
  }
  if (/^\/api\/orders\/[^/]+\/fittings(?:\/|$)/.test(pathname)) {
    return "fittings";
  }
  return API_MENU_PREFIXES.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )?.[1];
}

export function menuForPagePath(pathname: string): MenuKey | undefined {
  if (pathname === "/freelancer" || pathname.startsWith("/freelancer/")) {
    return "my-jobs";
  }
  return undefined;
}

export const ACADEMY_MENU_KEYS: readonly MenuKey[] = ["curriculum","progress","portfolio","certificate"];


export type MenuMode = "available" | "platform-disabled" | "academy-disabled" | "academy-outline";
export type MenuAvailability = {
  enabled: Record<MenuKey, boolean>;
  modes: Record<MenuKey, MenuMode>;
  academyPaidUntil: string | null;
};

/** Platform switches and studio Academy eligibility are independent of business type. */
export function resolveMenuAvailability(
  switches: ReadonlyMap<string, boolean>, academyEnabled: boolean, academyPaidUntil: string | null = null
): MenuAvailability {
  const enabled = {} as Record<MenuKey, boolean>;
  const modes = {} as Record<MenuKey, MenuMode>;
  for (const { key } of MENU_DEFINITIONS) {
    const mode: MenuMode = switches.get(key) === false ? "platform-disabled"
      : !academyEnabled && ACADEMY_MENU_KEYS.includes(key)
        ? key === "curriculum" ? "academy-outline" : "academy-disabled"
        : "available";
    modes[key] = mode;
    enabled[key] = mode === "available" || mode === "academy-outline";
  }
  return { enabled, modes, academyPaidUntil };
}
