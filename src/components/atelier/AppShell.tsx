"use client";
import { SkipLink } from "@/components/atelier/clean/SkipLink";
import {StudioNotificationCentre} from "@/components/atelier/StudioInvitations";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  LayoutDashboard,
  Users,
  ShoppingBag,
  CheckSquare,
  LayoutGrid,
  CalendarDays,
  Zap,
  Sparkles,
  LogOut,
  UsersRound,
  MessageSquare,
  GraduationCap,
  Image as ImageIcon,
  Award,
  Send,
  Briefcase,
  ChevronRight,
  X,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings as SettingsIcon,
  BookOpen,
  UserRound,
  AlertCircle,
  Crown,
  Clock3,
  Calculator,
  Radio,
  Wallet,
  Truck,
  Package,
  Contact,
  Wrench,
  LineChart,
  ChevronDown,
  Search,
  Store,
} from "lucide-react";
import { useRole, type Role } from "@/stores/role";
import { useNav, type ViewKey } from "@/stores/nav";
import { useAuth } from "@/stores/auth";
import { useMenuSettings } from "@/stores/menu-settings";
import { useRoleAccess } from "@/stores/role-access";
import { menuForView } from "@/lib/menu-config";
import { useWorkspaceActivities } from "@/hooks/useWorkspaceActivities";
import { hasPersonalizedWorkspace } from "@/lib/studio-registration";
import { canShowNavigationItem, filterNavigationSections, navigationItemKey, primaryNavigation } from "@/lib/workspace-navigation";
import { WorkspaceNavigationContext, type NavItem, type NavSection } from "@/components/atelier/clean/WorkspaceNavigationContext";
import { cn } from "@/lib/utils";
import { StudioReleaseNotice } from "@/components/atelier/StudioReleaseNotice";
import { WorkspaceHeader } from "@/components/atelier/clean/WorkspaceUI";
import { BrandMark } from "@/components/atelier/BrandMark";
import { ForcePasswordChange } from "@/components/atelier/ForcePasswordChange";
import { getPlanEntitlements } from "@/lib/plans";
import { ExportButtons } from "@/components/atelier/ExportButtons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number }>;

// ─── Role-scoped navigation ───────────────────────────────────────
// Each role sees a curated set of sections + items based on their privileges.

const SECTIONS: Record<Role, NavSection[]> = {
  // OWNER — full studio command center
  madam: [
    { label: "Overview", items: [{ to: "dashboard", label: "Dashboard", icon: LayoutDashboard }] },
    { label: "Customers", items: [
        { to: "customers", label: "Customers", icon: Users },
        { to: "messages", label: "Messages", icon: Send },
      ] },
    { label: "Studio operations", items: [
        { to: "orders", label: "Orders", icon: ShoppingBag },
        { to: "board", label: "Production board", icon: LayoutGrid },
        { to: "fittings", label: "Fittings", icon: CalendarDays },
        { to: "tasks", label: "Tasks", icon: CheckSquare },
        { to: "style-assist", label: "Style assist", icon: Sparkles },
] },
    { label: "Finance", items: [
        { to: "quote", label: "Quotes", icon: Zap },
        { to: "payments", label: "Payments", icon: Wallet },
        { to: "costing", label: "True cost", icon: Calculator },
        { to: "projection", label: "Business projection", icon: LineChart },
      ] },
    { label: "Resources and shop", items: [
        { to: "accra-runs", label: "Market runs", icon: Truck },
        { to: "assets", label: "Inventory", icon: Package },
        { to: "contacts", label: "Contacts", icon: Contact },
        { to: "asset-register", label: "Asset register", icon: Wrench },
      { to: "ready-to-wear", label: "Ready-to-wear shop", icon: Store },
      ] },
    { label: "People", items: [
        { to: "team", label: "Team members", icon: UsersRound },
        { to: "community", label: "Community", icon: MessageSquare },
      ] },
    { label: "Learning", items: [
        { to: "curriculum", label: "Curriculum", icon: BookOpen },
        { to: "webinars", label: "Webinars & training", icon: Radio },
        { to: "progress", label: "Progress", icon: GraduationCap },
        { to: "portfolio", label: "Portfolio", icon: ImageIcon },
        { to: "certificate", label: "Certificates", icon: Award },
      ] },
    { label: "Administration", items: [{ to: "settings", label: "Settings", icon: SettingsIcon }, { to: "studio-sop", label: "Sewsiness SOPs", icon: BookOpen }, { to: "about-studio", label: "About Sewsiness", icon: Store }] },
  ],
  // TRAINER — manages trainees, sees production
  trainer: [
    {
      label: "Overview",
      items: [{ to: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
    },
    {
      label: "Studio",
      items: [
        { to: "orders", label: "Orders", icon: ShoppingBag },
        { to: "board", label: "Production board", icon: LayoutGrid },
        { to: "fittings", label: "Fittings", icon: CalendarDays },
        { to: "tasks", label: "Tasks", icon: CheckSquare },
      ],
    },
    {
      label: "People",
      items: [{ to: "community", label: "Community", icon: MessageSquare }],
    },
    {
      label: "Learning",
      items: [
        { to: "curriculum", label: "Curriculum", icon: BookOpen },
        { to: "webinars", label: "Webinars & training", icon: Radio },
        { to: "progress", label: "Training progress", icon: GraduationCap },
        { to: "portfolio", label: "Portfolio", icon: ImageIcon },
      ],
    },
    { label: "Help and guidance", items: [{ to: "studio-sop", label: "Sewsiness SOPs", icon: BookOpen }, { to: "about-studio", label: "About Sewsiness", icon: Store }] },
  ],
  // STAFF — works on assigned orders & tasks
  staff: [
    {
      label: "Overview",
      items: [{ to: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
    },
    {
      label: "Studio",
      items: [
        { to: "orders", label: "Orders", icon: ShoppingBag },
        { to: "board", label: "Production board", icon: LayoutGrid },
        { to: "fittings", label: "Fittings", icon: CalendarDays },
        { to: "tasks", label: "Tasks", icon: CheckSquare },
      ],
    },
    {
      label: "People",
      items: [{ to: "community", label: "Community", icon: MessageSquare }],
    },
    {
      label: "Work",
      items: [
        { to: "curriculum", label: "Academy curriculum", icon: BookOpen },
        { to: "portfolio", label: "Portfolio", icon: ImageIcon },
        { to: "webinars", label: "Webinars & training", icon: Radio },
      ],
    },
    { label: "Help and guidance", items: [{ to: "studio-sop", label: "Sewsiness SOPs", icon: BookOpen }, { to: "about-studio", label: "About Sewsiness", icon: Store }] },
  ],
  // TRAINEE — focused learning journey
  trainee: [
    {
      label: "Overview",
      items: [{ to: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
    },
    {
      label: "Studio",
      items: [
        { to: "orders", label: "Orders", icon: ShoppingBag },
        { to: "board", label: "Production board", icon: LayoutGrid },
        { to: "tasks", label: "Tasks", icon: CheckSquare },
      ],
    },
    {
      label: "My learning",
      items: [
        { to: "curriculum", label: "My curriculum", icon: BookOpen },
        { to: "webinars", label: "Webinars & training", icon: Radio },
        { to: "progress", label: "My progress", icon: GraduationCap },
        { to: "portfolio", label: "Portfolio", icon: ImageIcon },
        { to: "certificate", label: "Certificate", icon: Award },
      ],
    },
    {
      label: "People",
      items: [{ to: "community", label: "Community", icon: MessageSquare }],
    },
    { label: "Help and guidance", items: [{ to: "studio-sop", label: "Sewsiness SOPs", icon: BookOpen }, { to: "about-studio", label: "About Sewsiness", icon: Store }] },
  ],
  // FREELANCER — commissioned specialist
  freelancer: [
    {
      label: "Overview",
      items: [{ to: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
    },
    {
      label: "Work",
      items: [{ to: "my-jobs", label: "My jobs", icon: Briefcase }],
    },
    {
      label: "Showcase",
      items: [{ to: "portfolio", label: "Portfolio", icon: ImageIcon }],
    },
    {
      label: "People",
      items: [{ to: "community", label: "Community", icon: MessageSquare }],
    },
  ],
};

// Short labels for the phone bottom bar so nothing is cut off.
const SHORT_LABEL: Partial<Record<ViewKey, string>> = {
  dashboard: "Home",
  "ready-to-wear": "Shop",
  customers: "Customers",
  payments: "Finance",
  "my-jobs": "Jobs",
  community: "Community",
  board: "Board",
  curriculum: "Learning",
  portfolio: "Portfolio",
  tasks: "Tasks",
  progress: "Progress",
};

// Mobile: top 5 priority items per role (rest in a "More" sheet)
const MOBILE_PRIORITY: Record<Role, ViewKey[]> = {
  // Owners start with the everyday four; every other tool is under "More".
  madam: ["dashboard", "customers", "orders", "payments"],
  trainer: ["dashboard", "orders", "progress", "board", "community", "tasks"],
  staff: ["dashboard", "orders", "board", "tasks", "community"],
  trainee: ["dashboard", "tasks", "progress", "curriculum", "orders", "board", "community"],
  freelancer: ["dashboard", "my-jobs", "portfolio", "community", "orders"],
};

// Atelier-specific dock symbols. Keep existing labels and role-specific fallbacks.
const DOCK_GLYPHS: Partial<Record<ViewKey | "more", ReactNode>> = {
  dashboard: <><path d="M3.5 11 12 4l8.5 7v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19z"/><path d="M8.2 20.5v-4.2h7.6v4.2M9 11.8h.1m2.9 0h.1m2.9 0h.1"/></>,
  customers: <><circle cx="8.5" cy="8" r="2.6"/><path d="M3.5 18.6V17a5 5 0 0 1 10 0v1.6M14.5 6a2.6 2.6 0 0 1 0 5.2m2 2.1a4.3 4.3 0 0 1 3.5 4.2v1.1M5.1 20.5h.1m3.3 0h.1m3.3 0h.1"/></>,
  orders: <><path d="M3.5 12.1 11.6 4h7.8l1.1 1.1v7.8l-8.1 8.1a1.4 1.4 0 0 1-2 0l-6.9-6.9a1.4 1.4 0 0 1 0-2Z"/><circle cx="16" cy="8.5" r="1.25"/><path d="m8.2 14.1 3 3m-1.1-5 3 3"/></>,
  payments: <><path d="M5 5.2h12.8a2 2 0 0 1 2 2v11.6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.2a2 2 0 0 1 2-2ZM3 10h16.8M7 5.2v15.6M11.3 14h5m-5 3h3"/></>,
  board: <><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M9 4v16m6-16v16M6.5 8h.1m5.2 4h.1m5.3-3h.1m0 6h.1"/></>,
  more: <><path d="M4 7h7m3 0h6M4 12h4m3 0h9M4 17h10m3 0h3"/></>,
};

function AtelierDockGlyph({ name, fallback }: { name: ViewKey | "more"; fallback: ReactNode }) {
  const glyph = DOCK_GLYPHS[name];
  return glyph ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="size-[21px]" aria-hidden="true">{glyph}</svg> : fallback;
}

const ROLE_LABELS: Record<Role, string> = {
  madam: "Owner",
  staff: "Staff",
  trainer: "Trainer",
  trainee: "Trainee",
  freelancer: "Freelancer",
};

// Role accent — a distinct hue per role (mirrors the product's role legend)
// used sparingly for the role chip + avatar ring, so at a glance you can
// tell whose seat you're sitting in without it fighting the gold brand
// accent used for every interactive/active state.
const ROLE_ACCENT: Record<Role, string> = {
  madam: "#800020",
  staff: "#0E7490", // teal — operations
  trainer: "#B87A64", // rose clay — training & assessment
  trainee: "#650019", // deep burgundy — learning & portfolio
  freelancer: "#794652", // wine — assigned jobs
};

// Page title + icon shown in the mobile header for every route — including
// ones reached by drilling in (order/customer detail) that aren't in the
// nav itself. Keeps the header meaningful ("Order details") instead of
// static branding that never changes as you move through the app.
const VIEW_META: Record<ViewKey, { label: string; icon: IconType }> = {
  dashboard: { label: "Dashboard", icon: LayoutDashboard },
  customers: { label: "Customers", icon: Users },
  customer: { label: "Customer profile", icon: UserRound },
  orders: { label: "Orders", icon: ShoppingBag },
  order: { label: "Order details", icon: ShoppingBag },
  "new-order": { label: "New order", icon: ShoppingBag },
  board: { label: "Production board", icon: LayoutGrid },
  fittings: { label: "Fittings", icon: CalendarDays },
  tasks: { label: "Tasks", icon: CheckSquare },
  "staff-workspaces": { label: "Other studios", icon: Briefcase },
  "style-assist": { label: "Style assist", icon: Sparkles },
  quote: { label: "Quotes", icon: Zap },
  costing: { label: "True cost", icon: Calculator },
  payments: { label: "Payments", icon: Wallet },
  projection: { label: "Business projection", icon: LineChart },
  "accra-runs": { label: "Market runs", icon: Truck },
  assets: { label: "Inventory", icon: Package },
  contacts: { label: "Contacts", icon: Contact },
  "asset-register": { label: "Asset register", icon: Wrench },
  team: { label: "Team members", icon: UsersRound },
  community: { label: "Community", icon: MessageSquare },
  progress: { label: "Training progress", icon: GraduationCap },
  curriculum: { label: "Curriculum", icon: BookOpen },
  webinars: { label: "Webinars & training", icon: Radio },
  portfolio: { label: "Portfolio", icon: ImageIcon },
  certificate: { label: "Certificate", icon: Award },
  messages: { label: "Messages", icon: Send },
  "my-jobs": { label: "My jobs", icon: Briefcase },
  profile: { label: "My profile", icon: UserRound },
  "ready-to-wear": { label: "Ready-to-wear shop", icon: Store },
  "about-studio": { label: "About Sewsiness", icon: Store },
  "studio-sop": { label: "Sewsiness SOPs", icon: BookOpen },
  settings: { label: "Settings", icon: SettingsIcon },
};

function AccountPhoto({url,name}:{url?:string|null;name:string}) {
  return <Avatar className="size-full"><AvatarImage src={url || undefined} alt="" className="object-cover"/><AvatarFallback className="bg-transparent text-inherit">{name.trim().charAt(0).toUpperCase() || "?"}</AvatarFallback></Avatar>;
}

export function AppShell({ children, release = null }: { children: ReactNode; release?: string | null }) {
  const { role, studioName } = useRole();
  const { view, go, selectedId, params } = useNav();
  const { user, logout } = useAuth();
  const activities = useWorkspaceActivities();
  const personalized = role==="madam" && hasPersonalizedWorkspace(activities);
  const { enabled, error: menuSettingsError, academyPaidUntil, load: loadMenuSettings } = useMenuSettings();
  const [sidebarHidden, setSidebarHidden] = useState(false);
  useEffect(() => {
    try { setSidebarHidden(localStorage.getItem("sewsiness-sidebar-hidden") === "true"); } catch { /* optional preference */ }
  }, []);
  const toggleSidebar = () => {
    const next = !sidebarHidden;
    setSidebarHidden(next);
    try { localStorage.setItem("sewsiness-sidebar-hidden", String(next)); } catch { /* optional preference */ }
  };
  const [navSearch, setNavSearch] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreSearch, setMoreSearch] = useState("");
  const [moreSection, setMoreSection] = useState("");
  useEffect(() => {
    if (!moreOpen) { setMoreSearch(""); setMoreSection(""); return; }
    const desktop = window.matchMedia("(min-width: 768px)");
    const onResize = () => { if (desktop.matches) setMoreOpen(false); };
    desktop.addEventListener("change", onResize);
    return () => desktop.removeEventListener("change", onResize);
  }, [moreOpen]);

  useEffect(() => {
    void loadMenuSettings();
    function refresh() { if (document.visibilityState === "visible") void loadMenuSettings(); }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [loadMenuSettings, user?.id, user?.shopId, user?.role]);

  // What a platform admin lets this role see and change (/admin/roles).
  const roleAccess = useRoleAccess((s) => s.data);
  const loadRoleAccess = useRoleAccess((s) => s.load);
  useEffect(() => {
    void loadRoleAccess();
  }, [loadRoleAccess, user?.id, user?.shopId, user?.role]);

  const shopDisplayName = user?.shop?.name || studioName;
  const planAccess = user?.shop
    ? getPlanEntitlements(user.shop.plan, user.shop.trial_ends_at, new Date(), academyPaidUntil)
    : null;
  const roleAccent = ROLE_ACCENT[role] || ROLE_ACCENT.staff;
  const activeMeta = VIEW_META[view] || VIEW_META.dashboard;
  const pageTitle = view==="profile" && selectedId && selectedId!==user?.id ? "Team profile" : view==="about-studio" ? "About Sewsiness" : view==="studio-sop" ? "Sewsiness SOPs" : view==="payments" ? "Finance" : activeMeta.label.charAt(0).toUpperCase()+activeMeta.label.slice(1).toLowerCase();
  const cleanOwnerDashboard=role==="madam"&&view==="dashboard";

  // Trainee access to Orders + Board is gated by trainer-granted permissions.
  // Default trainee sees only Tasks in the Studio section; permitted trainees see the granted items.
  const traineeStudioItems: NavItem[] = [{ to: "tasks", label: "Tasks", icon: CheckSquare }];
  if (user?.canAccessBoard) {
    traineeStudioItems.unshift({ to: "board", label: "Production board", icon: LayoutGrid });
  }
  if (user?.canAccessOrders) {
    traineeStudioItems.unshift({ to: "orders", label: "Orders", icon: ShoppingBag });
  }

  // Build the effective sections for the current role.
  const baseSections = SECTIONS[role] || SECTIONS.staff;
  const roleSections: NavSection[] =
    role === "trainee"
      ? baseSections.map((s) =>
          s.label === "Studio" ? { ...s, items: traineeStudioItems } : s
        )
      : baseSections;
  const permitted = (item: NavItem) => canShowNavigationItem(item, menuForView, enabled, roleAccess?.access, role, { orders: user?.canAccessOrders, board: user?.canAccessBoard });
  const visibleSections = roleSections
    .map(section => ({ ...section, items: section.items.filter(permitted) }))
    .filter(section => section.items.length > 0);
  // Explicit platform grants are visible, subject to the same feature and trainee checks.
  const shownKeys = new Set(roleSections.flatMap(section => section.items.map(item => menuForView(item.to))));
  const grantedItems: NavItem[] = (roleAccess?.granted ?? [])
    .filter(key => !shownKeys.has(key) && VIEW_META[key as ViewKey])
    .map(key => ({ to: key as ViewKey, ...VIEW_META[key as ViewKey] }))
    .filter(permitted);
  const sections: NavSection[] = [...visibleSections,
    ...(grantedItems.length ? [{ label: "Additional tools", items: grantedItems }] : []),
    // Keep this entry reachable even if the membership summary failed or is empty.
    // The existing workspace API still scopes every record to authorized memberships.
    ...(user && user.role !== "freelancer" ? [{ label: "Other studios", items: [{ to: "staff-workspaces" as const, label: "Other studios", icon: Briefcase }] }] : []),
  ];
  const allItems = sections.flatMap(section => section.items);
  const dashboardTools: NavItem[] = role === "madam" && allItems.some(item => item.to === "dashboard") ? [
    { to: "dashboard", label: "Studio overview", icon: LineChart, params: { dashboardPanel: "overview" }, aliases: ["workload", "income", "business health", "activity", "action centre", "refresh"] },
    { to: "dashboard", label: "Search studio records", icon: Search, params: { dashboardPanel: "search" }, aliases: ["search studio", "find customer", "find order"] },
    { to: "dashboard", label: "Studio setup", icon: SettingsIcon, params: { dashboardPanel: "setup" }, aliases: ["getting started"] },
    ...(personalized ? [{ to: "dashboard" as const, label: "Business activity", icon: Store, params: { dashboardPanel: "activity" }, aliases: ["ready to wear", "academy overview"] }] : []),
  ] : [];
  const menuSections: NavSection[] = [
    ...sections.slice(0, 1),
    ...(dashboardTools.length ? [{ label: "Studio tools", items: dashboardTools }] : []),
    ...sections.slice(1),
    ...(user ? [{ label: "Account", items: [{ to: "profile" as const, label: "My profile", icon: UserRound }] }] : []),
  ];
  const desktopSections = filterNavigationSections(menuSections, navSearch);
  const mobileSections = filterNavigationSections(menuSections, moreSearch, moreSection);
  const mobileItems = primaryNavigation(allItems, MOBILE_PRIORITY[role] || MOBILE_PRIORITY.staff);
  const primaryActiveIndex = mobileItems.findIndex(itemActive);
  const moreActive = moreOpen || primaryActiveIndex < 0;
  const dockIndex = moreActive ? mobileItems.length : primaryActiveIndex;
  const dockPosition = `${100 * (dockIndex + 0.5) / (mobileItems.length + 1)}%`;

  function navigate(item: NavItem) {
    setMoreOpen(false);
    go(item.to, item.params ? { params: item.params } : undefined);
  }
  function itemActive(item: NavItem) {
    if (item.params?.dashboardPanel) return view === "dashboard" && params.dashboardPanel === item.params.dashboardPanel;
    if (item.to === "dashboard" && params.dashboardPanel) return false;
    return isActive(item.to);
  }

  function isActive(to: ViewKey) {
    if (to === "dashboard") return view === "dashboard";
    if (to === "customers") return view === "customers" || view === "customer";
    if (to === "orders")
      return view === "orders" || view === "order" || view === "new-order";
    return view === to;
  }

  return (
    <div className="studio-shell clean-workspace min-h-dvh flex flex-col md:flex-row" data-ui-clean-dashboard={cleanOwnerDashboard?"true":undefined}>
      <SkipLink target="studio-main" />
      <ForcePasswordChange />
      {/* ─── Large-screen navigation ─────────────────────────────
          Phones use bottom navigation; tablets and desktops can hide the sidebar. */}
      <aside id="studio-sidebar" className={cn("hidden fixed left-0 top-0 bottom-0 w-[240px] xl:w-[272px] flex-col border-r border-sidebar-border bg-[#580F2B] z-30 pt-safe pb-safe pl-safe shadow-sm", !sidebarHidden && "md:flex")}>
        {/* Brand */}
        <div className="px-4 md:px-5 min-h-16 flex items-center border-b border-sidebar-border shrink-0">
          <button
            onClick={() => go("dashboard")}
            className="flex min-h-11 items-center gap-3 group w-full justify-start"
            title={shopDisplayName}
            aria-label={`${shopDisplayName} — dashboard`}
          >
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white shadow-sm">
              <BrandMark size={30} />
            </div>
            <span className="min-w-0 text-left">
              <span className="block truncate text-base font-semibold tracking-tight text-white">Sewsiness</span>
              <span className="block truncate text-[10px] tracking-wide text-[#E9CDA5]">Design · Manage · Grow</span>
            </span>
          </button>
        </div>

        {/* Nav sections */}
        <nav
          aria-label="Primary"
          className="flex-1 overflow-y-auto overflow-x-hidden scroll-slim px-3 md:px-3.5 py-5"
        >
          <label className="mb-4 flex min-h-11 items-center gap-2 rounded-lg border border-white/25 px-3 text-white">
            <Search className="size-4 shrink-0" aria-hidden="true"/>
            <input aria-label="Search navigation" value={navSearch} onChange={e => setNavSearch(e.target.value)} type="search" placeholder="Search pages" className="min-w-0 w-full bg-transparent text-sm outline-none placeholder:text-white/70"/>
          </label>
          {desktopSections.map(section => <section key={section.label} className="mb-4 last:mb-0">
            <h2 className="px-3 pb-1 text-xs font-medium text-[#e7cfd5]">{section.label}</h2>
            {section.items.map(item => {
              const Icon = item.icon;
              const active = itemActive(item);
              return <button key={navigationItemKey(item)} data-nav-destination={navigationItemKey(item)} type="button" onClick={() => navigate(item)} aria-current={active ? "page" : undefined} className={cn("relative flex min-h-11 w-full min-w-0 items-center gap-3 rounded-md px-3 py-2 text-left text-sm leading-snug focus-visible:outline focus-visible:outline-2 focus-visible:outline-white", active ? "bg-white/15 font-semibold text-white" : "text-white/85 hover:bg-white/10 hover:text-white")}>
                <Icon className="size-[18px] shrink-0" strokeWidth={1.7} aria-hidden="true"/><span className="min-w-0 break-words">{item.label}</span>
              </button>;
            })}
          </section>)}
          {!desktopSections.length && <p className="px-3 py-4 text-sm text-white/80">No matching pages. Try a different search.</p>}
        </nav>

      </aside>

      {/* One responsive title bar for the entire studio workspace. */}
      <main id="studio-main" tabIndex={-1} data-workspace-main className={cn("flex-1 pl-safe pr-safe pb-mobile-nav md:pb-0 flex flex-col min-w-0 overflow-x-clip bg-[#faf6f4]", !sidebarHidden && "md:pl-[240px] xl:pl-[272px]")}>
        <WorkspaceHeader showDesktopLogo={sidebarHidden} title={cleanOwnerDashboard?"Dashboard":view==="dashboard"?shopDisplayName:pageTitle} brand={cleanOwnerDashboard?shopDisplayName:view==="dashboard"?"Sewsiness":shopDisplayName} overview={cleanOwnerDashboard}
          leading={<button type="button" onClick={toggleSidebar} aria-controls="studio-sidebar" aria-expanded={!sidebarHidden} aria-label={sidebarHidden ? "Show sidebar" : "Hide sidebar"} title={sidebarHidden ? "Show sidebar" : "Hide sidebar"} className="grid size-12 shrink-0 place-items-center rounded-lg text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
            {sidebarHidden ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
          </button>}
          actions={<><StudioNotificationCentre/>
          {user && <DropdownMenu>
            <DropdownMenuTrigger
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#EEDFE3] bg-white text-left transition-colors hover:bg-[#FCF8F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C79A45] max-md:size-11 md:justify-start md:gap-2.5 md:py-1 md:pl-1 md:pr-3"
              data-workspace-account
              aria-label="Account menu"
            >
              <span
                className="flex size-8 items-center justify-center rounded-full bg-[#800020] text-xs font-semibold text-white"
                style={{ boxShadow: `0 0 0 2px #fff, 0 0 0 4px ${roleAccent}` }}
              >
                <AccountPhoto url={user?.avatarUrl} name={user?.fullName || user?.email || "?"}/>
              </span>
              <span className="hidden xl:block min-w-0">
                <span className="block max-w-[10rem] truncate text-[13px] font-medium text-[#2F151B]">{user?.fullName}</span>
                <span className="block text-[11px] text-stone-500">{ROLE_LABELS[role]}</span>
              </span>
              <ChevronDown className="hidden size-4 text-stone-400 md:block" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-56 max-w-[calc(100vw-1rem)]">
              <DropdownMenuLabel className="font-normal">
                <span className="block truncate text-sm font-medium">{user?.fullName}</span>
                <span className="block truncate text-xs text-stone-500">{user?.email}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => go("profile")}>
                <UserRound className="size-4" /> My profile
              </DropdownMenuItem>
              {role === "madam" && (
                <DropdownMenuItem onSelect={() => go("settings")}>
                  <SettingsIcon className="size-4" /> Settings
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => logout()}>
                <LogOut className="size-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
          </>}/>
        <StudioReleaseNotice release={release} />

        {planAccess?.trialExpired ? (
          <div
            role="alert"
            className="mx-4 mt-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between md:mx-8"
          >
            <span className="flex items-center gap-2">
              <Crown className="size-4 shrink-0" />
              Trial ended. Your studio is view-only. Upgrade to add or edit records.
            </span>
            {user?.role === "madam" ? (
              <span className="flex shrink-0 flex-wrap items-center gap-3">
                <ExportButtons compact />
                <button onClick={() => go("settings")} className="text-left font-semibold underline underline-offset-2">
                  View plans
                </button>
              </span>
            ) : (
              <span className="shrink-0 text-xs">Ask your studio owner to upgrade.</span>
            )}
          </div>
        ) : planAccess?.daysRemaining !== null && planAccess?.daysRemaining !== undefined && planAccess.daysRemaining <= 14 ? (
          <div className="mx-4 mt-4 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between md:mx-8">
            <span className="flex items-center gap-2">
              <Clock3 className="size-4 shrink-0" />
              {planAccess.daysRemaining === 0
                ? "Your trial ends today."
                : `${planAccess.daysRemaining} ${planAccess.daysRemaining === 1 ? "day" : "days"} left in your trial. Choose Pro or Enterprise to keep going.`}
            </span>
            {user?.role === "madam" && (
              <button onClick={() => go("settings")} className="shrink-0 text-left font-semibold underline underline-offset-2">
                Choose a plan
              </button>
            )}
          </div>
        ) : null}
        {menuSettingsError && (
          <div
            role="alert"
            className="mx-4 mt-4 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 md:mx-8"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="flex-1">Feature availability could not be refreshed.</span><button type="button" className="min-h-11 shrink-0 font-semibold underline" onClick={() => void loadMenuSettings()}>Retry</button>
          </div>
        )}
        <div key={view} className="w-full max-w-[1920px] mx-auto flex-1 flex flex-col min-w-0 animate-fade-in motion-reduce:animate-none">
          <WorkspaceNavigationContext.Provider value={menuSections}>{children}</WorkspaceNavigationContext.Provider>
        </div>
      </main>

      {/* A five-slot maximum on every phone. The complete authorized directory is always one tap away. */}
      <DialogPrimitive.Root open={moreOpen} onOpenChange={setMoreOpen}>
        <nav data-workspace-bottom-nav data-atelier-motion-dock aria-label="Primary mobile navigation" style={{ "--atelier-dock-x": dockPosition } as CSSProperties} className="fixed inset-x-0 bottom-0 z-30 pb-safe pl-safe pr-safe md:hidden">
          <div data-workspace-nav-items className="relative isolate flex h-16 items-stretch">
            <span aria-hidden="true" data-atelier-dock-cradle />
            {mobileItems.map(item => {
              const Icon = item.icon;
              const active = itemActive(item);
              return <button key={item.to} data-nav-destination={item.to} type="button" aria-label={item.label} aria-current={active ? "page" : undefined} onClick={() => navigate(item)} data-active={active && !moreOpen || undefined} className={cn("relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#800020]", active ? "font-semibold text-[#800020]" : "font-medium text-[#65595d]")}>
                <span data-atelier-dock-icon className="grid h-8 w-11 place-items-center rounded-xl"><AtelierDockGlyph name={item.to} fallback={<Icon className="size-[21px]" strokeWidth={active ? 2 : 1.7} aria-hidden="true"/>}/></span>
                <span className="block max-w-full truncate whitespace-nowrap px-0.5 text-center">{SHORT_LABEL[item.to] ?? item.label}</span>
              </button>;
            })}
            <DialogPrimitive.Trigger asChild>
              <button type="button" aria-label="Workspace menu" data-active={moreActive || undefined} className={cn("relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#800020]", moreActive ? "font-semibold text-[#800020]" : "font-medium text-[#65595d]")}>
                <span data-atelier-dock-icon className="grid h-8 w-11 place-items-center rounded-xl"><AtelierDockGlyph name="more" fallback={<Menu className="size-[21px]" strokeWidth={moreActive ? 2 : 1.7} aria-hidden="true"/>}/></span>
                <span>More</span>
              </button>
            </DialogPrimitive.Trigger>
          </div>
        </nav>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-[#28141d]/50 md:hidden"/>
          <DialogPrimitive.Content data-workspace-menu tabIndex={-1} onOpenAutoFocus={event => { event.preventDefault(); document.querySelector<HTMLElement>("[data-workspace-menu]")?.focus({ preventScroll: true }); }} className="fixed inset-x-0 top-[max(env(safe-area-inset-top),0.625rem)] z-[71] mx-auto flex h-[calc(min(100dvh,var(--mobile-visible-height,100dvh))_-_max(env(safe-area-inset-top),0.625rem))] w-full max-w-[36rem] min-w-0 flex-col overflow-hidden rounded-t-2xl bg-[#fbf8f7] font-sans text-[#30272a] shadow-xl outline-none md:hidden">
            <div data-workspace-menu-heading className="shrink-0 bg-[#800020] px-4 text-white">
              <div className="flex min-h-12 items-center justify-between gap-3">
                <DialogPrimitive.Title className="min-w-0 break-words text-xl font-semibold">Workspace menu</DialogPrimitive.Title>
                <DialogPrimitive.Close asChild><button type="button" aria-label="Close workspace menu" className="grid size-11 shrink-0 place-items-center rounded-md text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><X className="size-6" aria-hidden="true"/></button></DialogPrimitive.Close>
              </div>
            </div>
            <DialogPrimitive.Description className="sr-only">Search or choose any page available to your workspace role.</DialogPrimitive.Description>
            <div data-workspace-menu-controls className="shrink-0 space-y-1.5 border-b border-[#eee2e6] bg-white px-4 pb-2 pt-3">
              <div className="flex min-h-12 items-center gap-2 rounded-lg border border-[#D7CCCF] bg-white px-3 focus-within:border-[#800020] focus-within:ring-1 focus-within:ring-[#800020]">
                <Search className="size-5 shrink-0 text-[#65595d]" aria-hidden="true"/>
                <input aria-label="Filter menu" type="search" value={moreSearch} onChange={e => { setMoreSearch(e.target.value); setMoreSection(""); }} placeholder="Filter menu" className="min-h-11 min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-base !outline-none !ring-0 !shadow-none placeholder:text-[#65595d]"/>
                {moreSearch && <button type="button" aria-label="Clear menu filter" onClick={() => setMoreSearch("")} className="-mr-2 grid size-11 shrink-0 place-items-center text-[#65595d]"><X className="size-4" aria-hidden="true"/></button>}
              </div>
              <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-[#65595d]">
                <span>Section</span>
                <select aria-label="Menu section" value={moreSection} onChange={e => setMoreSection(e.target.value)} className="h-11 min-w-0 flex-1 rounded-md border border-[#D7CCCF] bg-white px-3 text-base font-medium text-[#30272a] focus-visible:outline focus-visible:outline-[#800020]">
                  <option value="">All sections</option>
                  {menuSections.map(section => <option key={section.label} value={section.label}>{section.label}</option>)}
                </select>
              </label>
            </div>
            <nav aria-label="Workspace destinations" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-2.5">
              {mobileSections.map(section => <section key={section.label} className="overflow-hidden rounded-xl border border-[#eee2e6] bg-white">
                <h3 className="border-b border-[#eee2e6] bg-[#f5ecee] px-3 py-2 text-xs font-semibold text-[#68162c]">{section.label}</h3>
                {section.items.map(item => {
                  const Icon = item.icon;
                  const active = itemActive(item);
                  return <button key={navigationItemKey(item)} data-nav-destination={navigationItemKey(item)} type="button" aria-current={active ? "page" : undefined} onClick={() => navigate(item)} className={cn("flex min-h-11 w-full min-w-0 items-center gap-3 border-b border-[#f2e9eb] px-3 py-2 text-left text-sm leading-snug last:border-b-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#800020]", active ? "bg-[#f5e9ed] font-semibold text-[#800020] shadow-[inset_3px_0_0_#800020]" : "font-medium text-[#30272a] hover:bg-[#faf7f8]")}>
                    <Icon className={cn("size-5 shrink-0",active ? "text-[#800020]" : "text-[#65595d]")} strokeWidth={1.7} aria-hidden="true"/>
                    <span className="min-w-0 flex-1 break-words">{item.label}</span><ChevronRight className="size-4 shrink-0 text-[#8a777e]" aria-hidden="true"/>
                  </button>;
                })}
              </section>)}
              {!mobileSections.length && <div role="status" className="py-8 text-sm"><p className="font-semibold">No matching pages</p><p className="mt-2 text-[#65595d]">Try another search or select all sections.</p><button type="button" className="mt-3 min-h-11 font-semibold text-[#800020] underline" onClick={() => { setMoreSearch(""); setMoreSection(""); }}>Show all pages</button></div>}
            </nav>
            {user && <div className="shrink-0 border-t border-[#eee2e6] bg-white px-4 pb-safe">
              <button type="button" onClick={() => { setMoreOpen(false); logout(); }} className="flex min-h-12 w-full items-center gap-3 px-2 text-sm font-semibold text-[#800020] focus-visible:outline focus-visible:outline-[#800020]"><LogOut className="size-5" aria-hidden="true"/> Sign out</button>
            </div>}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
