"use client";
import { NewYearGreeting } from "@/components/SeasonalTheme";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SkipLink } from "@/components/atelier/clean/SkipLink";
import {usePage,PageControls} from "@/components/atelier/PageControls";
import { ADMIN_AREAS, adminHasArea, type AdminArea } from "@/lib/admin-access";
import StudioHandbook from "@/views/StudioHandbook";
import { MemberLimits, StudioMemberLimit } from "./MemberLimits";
import { SubscriptionReport } from "./SubscriptionReport";
import { SubscriptionPricing } from "./SubscriptionPricing";
import { AcademyRequests } from "./AcademyRequests";
import { BulkTrialExtension } from "./BulkTrialExtension";
import { TrialAlignment } from "./TrialAlignment";
import { SubscriptionPayments } from "./SubscriptionPayments";
import { AdminQuickLinks } from "./AdminQuickLinks";
import {
  CreditCard, GraduationCap, Globe, KeyRound, Megaphone, BookOpen, MessageCircle,
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  Download,
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  Loader2,
  LogOut,
  Menu,
  Package,
  Power,
  PowerOff,
  RefreshCw,
  Search,
  ShieldCheck,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Sparkles,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { PageHeader, SectionCard } from "@/components/atelier/_portal";
import { apiGet, apiPost, apiPatch, apiErrorMessage } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { CleanButton, CleanDialog } from "@/components/atelier/clean/WorkspaceUI";
import { coreFeatures } from "@/lib/plans";
import { MENU_DEFINITIONS, type MenuKey } from "@/lib/menu-config";

interface AdminProfile {
  id: string;
  email: string;
  fullName: string;
  isSuper?: boolean;
  areas?: string[];
}

interface ShopSummary {
  id: string;
  referenceId?: string | null;
  name: string;
  slug: string;
  plan: string;
  trialEndsAt: string | null;
  pendingUpgrade?: string | null;
  currency: string;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
  userCount: number;
  orderCount: number;
  ownerName: string | null;
  ownerEmail: string | null;
}

type TrialExtension = { id: string; adminEmail: string; previousExpiry: string | null; newExpiry: string; days: number; reason: string; createdAt: string };
interface ShopDetail extends Omit<ShopSummary, "userCount" | "orderCount"> {
  trialHistory?: TrialExtension[];
  academyEnabled?: boolean | null;
  memberLimitOverride?: number | null;
  academyPaidUntil?: string | null;
  customerCount: number;
  trialStartedAt: string;
  trialEndsAt: string;
  latestPlanRequest: {
    id: string;
    requestedPlan: "starter" | "pro" | "enterprise";
    status: "pending" | "approved" | "declined";
    message: string;
    createdAt: string;
    updatedAt: string;
  } | null;
  members: {
    id: string;
    referenceId?: string | null;
    fullName: string;
    email: string;
    role: string;
    phone: string | null;
    createdAt: string;
  }[];
  recentOrders: {
    id: string;
    garmentDesign: string;
    status: string;
    sellingPrice: number | null;
    orderDate: string;
    customerName: string | null;
  }[];
}

export function AdminPortalClient() {
  const [checking, setChecking] = useState(true);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);

  useEffect(() => {
    apiGet<AdminProfile>("/api/admin-auth/me")
      .then(setAdmin)
      .catch(() => setAdmin(null))
      .finally(() => setChecking(false));
  }, []);

  if (checking) {
    return (
      <div className="min-h-dvh grid place-items-center bg-[#FAF4F5]">
        <Loader2 className="size-6 animate-spin text-[#416A59]" aria-label="Loading admin portal" />
      </div>
    );
  }
  if (!admin) return <AdminLogin onLoggedIn={setAdmin} />;
  // Delegated admins without the Studios area get a simple home instead of the studios dashboard.
  if (admin.isSuper === false && !(admin.areas ?? []).includes("studios")) {
    return <><DelegateHome admin={admin} onLogout={() => setAdmin(null)} /><AdminQuickLinks /></>;
  }
  return <><AdminDashboard admin={admin} onLogout={() => setAdmin(null)} /><AdminQuickLinks /></>;
}

function AdminLogin({ onLoggedIn }: { onLoggedIn: (admin: AdminProfile) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mfaRequired,setMfaRequired]=useState(false);
  const [factorCode,setFactorCode]=useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const result = await apiPost<{ admin?: AdminProfile; mfaRequired?:boolean }>("/api/admin-auth/login", {
        email: email.trim().toLowerCase(),
        password,
        ...(mfaRequired?{factorCode}:{}),
      });
      if(result.mfaRequired){setMfaRequired(true);return;}
      if(!result.admin)throw Error("Sign-in unavailable");
      setPassword("");setFactorCode("");
      onLoggedIn(result.admin);
    } catch (err) {
      setError(apiErrorMessage(err, "Unable to sign in. Check your credentials and try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-x-hidden bg-[#FCF9F8] text-[#251F22] lg:h-dvh lg:min-h-0 lg:flex-row lg:overflow-hidden clean-route">
      <section className="relative hidden h-full w-[48%] flex-col justify-between overflow-hidden bg-[#570D29] p-8 text-white lg:flex xl:p-12 2xl:p-16" aria-label="Sewsiness platform administration">
        <div className="pointer-events-none absolute -right-32 -top-40 size-[540px] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-12 -top-20 size-[370px] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -bottom-52 -left-40 size-[620px] rounded-full bg-[#7E2844]/40" />
        <div className="relative z-10 flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl border border-white/20 bg-white/10"><ShieldCheck className="size-6 text-[#E9C68D]" /></span>
          <div><p className="text-lg font-bold tracking-[.14em]">SEWSINESS</p><p className="text-xs tracking-[.13em] text-white/65">FASHION ATELIER MANAGEMENT</p></div>
        </div>
        <div className="relative z-10 max-w-lg">
          <span className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#E9C68D]/40 px-4 py-2 text-xs font-semibold tracking-[.14em] text-[#E9C68D]"> PLATFORM OPERATIONS</span>
          <h1 className="font-sans text-4xl font-semibold leading-[1.12] tracking-tight text-white xl:text-5xl 2xl:text-6xl"><span className="text-white">A clearer view.</span><br /><span className="text-[#E9C68D]">Better control.</span></h1>
          <p className="mt-7 max-w-md text-base leading-8 text-white/75">A dedicated workspace for overseeing your studios, teams and the Sewsiness experience.</p>
          <div className="mt-7 xl:mt-10 h-px w-20 bg-[#E9C68D]/70" />
          <p className="mt-5 text-sm tracking-wide text-white/65">Design · Manage · Grow</p>
        </div>
        <div className="relative z-10 flex items-center gap-2 text-xs text-white/60"><LockKeyhole className="size-4 text-[#E9C68D]" /> Restricted platform access</div>
      </section>

      <section className="flex min-h-dvh w-full min-w-0 flex-1 flex-col px-5 py-5 sm:px-10 lg:h-full lg:min-h-0 lg:px-10 lg:py-5 xl:px-14 2xl:px-20">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="grid size-10 place-items-center rounded-xl bg-[#650D2C] text-[#E9C68D]"><ShieldCheck className="size-5" /></span>
            <div><p className="text-sm font-bold tracking-[.16em] text-[#650D2C]">SEWSINESS</p><p className="text-[10px] tracking-wide text-slate-500">Platform operations</p></div>
          </div>
          <span className="ml-auto inline-flex items-center gap-2 rounded-full border border-[#EADDE1] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#764457]"><span className="size-1.5 rounded-full bg-[#C7A56A]" /> SECURE ADMIN ACCESS</span>
        </header>

        <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-7 sm:py-10 lg:min-h-0 lg:py-3">
          <div className="mb-6 xl:mb-8">
            <NewYearGreeting variant="login" />
            <span className="mb-4 inline-block text-xs font-semibold text-[#946C49]">Administration portal</span>
            <h2 className="font-sans text-4xl font-semibold tracking-tight text-[#351322] sm:text-[44px]">Welcome back.</h2>
            <p className="mt-3 text-sm leading-6 text-[#7E7479]">Sign in with your authorised administrator credentials to continue.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="mb-2 block text-sm font-semibold text-[#493A40]">Email address</label>
              <div className="relative">
                <Mail aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-[#9E8C93]" />
                <input id="admin-email" type="email" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@sewsiness.com" className="h-12 w-full rounded-xl border border-[#E6DCE0] bg-white pl-12 pr-4 text-sm text-[#351322] outline-none transition placeholder:text-[#B6A9AF] focus:border-[#800020] focus:ring-4 focus:ring-[#800020]/10" />
              </div>
            </div>
            <div>
              <label htmlFor="admin-password" className="mb-2 block text-sm font-semibold text-[#493A40]">Password</label>
              <div className="relative">
                <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-[#9E8C93]" />
                <input id="admin-password" type={showPassword ? "text" : "password"} required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" className="h-[54px] w-full rounded-xl border border-[#E6DCE0] bg-white pl-12 pr-12 text-sm text-[#351322] outline-none transition placeholder:text-[#B6A9AF] focus:border-[#800020] focus:ring-4 focus:ring-[#800020]/10" />
                <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute right-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-[#85757D] transition hover:bg-[#F7EFF2] hover:text-[#650D2C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">{showPassword ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}</button>
              </div>
            </div>
            {mfaRequired && <div><label htmlFor="admin-factor-code" className="mb-2 block text-sm font-semibold text-[#493A40]">Authenticator or recovery code</label><input id="admin-factor-code" required type="text" maxLength={80} autoComplete="one-time-code" value={factorCode} onChange={event=>setFactorCode(event.target.value)} className="h-12 w-full rounded-xl border border-[#E6DCE0] bg-white px-4 text-sm text-[#351322]"/><p className="mt-2 text-xs text-[#7E7479]">Enter the six-digit code from your authenticator, or an unused recovery code.</p></div>}
            <div className="flex justify-end"><a href="/admin/forgot-password" className="text-sm font-semibold text-[#720D31] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#720D31]">Forgot password?</a></div>
            {error && <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</div>}
            <button type="submit" disabled={loading} className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#720D31] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-14px_rgba(114,13,49,.7)] transition hover:bg-[#570D29] focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#E9C68D] disabled:cursor-wait disabled:opacity-60">{loading ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-[18px]" />}{loading ? "Signing in securely…" : "Sign in to platform"}{!loading && <ArrowRight className="ml-auto size-4" />}</button>
          </form>

          <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#EDE3E5] bg-[#F8F3F3] p-4">
            <ShieldCheck className="mt-0.5 size-[18px] shrink-0 text-[#800020]" />
            <p className="text-xs leading-5 text-[#77696F]"><span className="font-semibold text-[#51313D]">Authorised personnel only.</span> Access is restricted to designated Sewsiness platform administrators.</p>
          </div>
        </div>

        <footer className="mx-auto flex w-full max-w-[440px] flex-wrap items-center justify-between gap-2 border-t border-[#EDE5E6] pt-3 text-xs text-[#968A90]"><span>© {new Date().getFullYear()} Sewsiness</span><span>Design · Manage · Grow</span></footer>
      </section>
    </main>
  );
}

type AdminSection = "overview" | "studios" | "features" | "handbook" | "billing" | "academy-requests";
type TrialFilter = "all" | "active-trial" | "expiring" | "expired" | "assigned-paid" | "unknown";
function trialStatus(shop: ShopSummary, now: number): Exclude<TrialFilter, "all"> {
  if (shop.plan === "pro" || shop.plan === "enterprise") return "assigned-paid";
  if (shop.plan !== "trial") return "unknown";
  const expiry = Date.parse(shop.trialEndsAt ?? "");
  if (!Number.isFinite(expiry) || expiry <= now) return "expired";
  return expiry - now <= 7 * 86400000 ? "expiring" : "active-trial";
}
const TRIAL_FILTERS = [{key:"active-trial",label:"Trials: over 7 days"},{key:"expiring",label:"Expiring in 7 days"},{key:"expired",label:"Expired trials"},{key:"assigned-paid",label:"Pro / Enterprise assigned"},{key:"unknown",label:"Unassigned plan"}] as const;
type StudioFilter = "all" | "active" | "suspended" | "setup";

function AdminDashboard({ admin, onLogout }: { admin: AdminProfile; onLogout: () => void }) {
  const [shops, setShops] = useState<ShopSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [planFilter,setPlanFilter]=useState("all");
  const [trialFilter,setTrialFilter]=useState<TrialFilter>("all");
  const [pendingOnly,setPendingOnly]=useState(false);
  const [filter, setFilter] = useState<StudioFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<AdminSection>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [navQuery,setNavQuery]=useState("");
  const [billingTab,setBillingTab]=useState<"receipts"|"pricing"|"capacity"|"trials">("receipts");
  useEffect(()=>{if(!mobileNavOpen)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setMobileNavOpen(false)};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close)},[mobileNavOpen]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await apiGet<ShopSummary[]>("/api/admin/shops");
      setShops(data);
      setLastUpdated(new Date());
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Could not load studio data."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  async function handleLogout() {
    try { await apiPost("/api/admin-auth/logout", {}); } finally { onLogout(); }
  }

  const now = Date.now();
  const day = 86_400_000;
  const active = shops.filter((shop) => !shop.suspendedAt);
  const suspended = shops.filter((shop) => Boolean(shop.suspendedAt));
  const totalMembers = shops.reduce((sum, shop) => sum + shop.userCount, 0);
  const totalOrders = shops.reduce((sum, shop) => sum + shop.orderCount, 0);
  const recent = shops.filter((shop) => {
    const created = Date.parse(shop.createdAt);
    return Number.isFinite(created) && now - created >= 0 && now - created < 30 * day;
  });
  const onboarding = active.filter((shop) => shop.orderCount === 0 && now - Date.parse(shop.createdAt) > 14 * day);
  const incompleteOwners = shops.filter((shop) => !shop.ownerName || !shop.ownerEmail);
  const plans = shops.reduce<Record<string, number>>((acc, shop) => {
    const plan = shop.plan?.toLowerCase() || "unassigned";
    acc[plan] = (acc[plan] || 0) + 1;
    return acc;
  }, {});
  const filtered = useMemo(() => shops.filter((shop) => {
    const needle = query.trim().toLowerCase();
    const matchesQuery = !needle || [shop.name, shop.slug, shop.referenceId, shop.ownerName, shop.ownerEmail].some((value) => value?.toLowerCase().includes(needle));
    const matchesFilter = filter === "all" || (filter === "active" && !shop.suspendedAt) || (filter === "suspended" && Boolean(shop.suspendedAt)) || (filter === "setup" && !shop.suspendedAt && shop.orderCount === 0 && now - Date.parse(shop.createdAt) > 14 * day);
    return (!pendingOnly || Boolean(shop.pendingUpgrade)) && matchesQuery && matchesFilter && (trialFilter === "all" || trialStatus(shop, now) === trialFilter) && (planFilter==="all"||(shop.plan?.toLowerCase()||"unassigned")===planFilter);
  }), [shops, query, filter, now, planFilter, trialFilter, pendingOnly]);

  function openSection(next: AdminSection) {
    setSection(next);
    setSelectedId(null);
    setMobileNavOpen(false);
    setNavQuery("");
  }

  function exportStudios() {
    const includeReferenceIds = filtered.some(shop => !!shop.referenceId);
    const columns = ["Studio", ...(includeReferenceIds?["Studio ID"]:[]), "Slug", "Plan", "Currency", "Status", "Owner", "Owner email", "Members", "Orders", "Created"];
    const rows = filtered.map((shop) => [shop.name, ...(includeReferenceIds?[shop.referenceId || ""]:[]), shop.slug, shop.plan, shop.currency, shop.suspendedAt ? "Suspended" : "Active", shop.ownerName || "", shop.ownerEmail || "", shop.userCount, shop.orderCount, shop.createdAt]);
    const csv = [columns, ...rows].map((row) => row.map((cell) => `"${(typeof cell==="string"&&/^\s*[=+@-]/.test(cell)?"\u0027"+cell:String(cell ?? "")).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `madam-studio-studios-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const nav = [
    { id: "overview" as const, label: "Overview", icon: LayoutDashboard },
    { id: "studios" as const, label: "Studios", icon: Building2, count: shops.length },
    ...(admin.isSuper === true ? [{id:"billing" as const,label:"Subscriptions & billing",icon:CreditCard,count:undefined},{id:"academy-requests" as const,label:"Academy access",icon:GraduationCap,count:undefined}] : []),
    { id: "features" as const, label: "Feature controls", icon: SlidersHorizontal },
    ...(admin.isSuper === true ? [{id:"handbook" as const,label:"Sewsiness handbook",icon:ListChecks,count:undefined}] : []),
  ];

  return (
    <div className="admin-shell min-h-dvh bg-[#FAF4F5] text-slate-900">
      <SkipLink target="admin-main" />
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col overflow-y-auto border-r border-slate-200 bg-white px-4 py-5 transition-transform motion-reduce:transition-none lg:visible lg:translate-x-0 ${mobileNavOpen ? "visible translate-x-0" : "invisible -translate-x-full"}`}>
        <div className="flex items-center gap-3 px-2 pb-8">
          <div className="grid size-10 place-items-center rounded-xl bg-[#800020] text-white"><ShieldCheck className="size-5" /></div>
          <div className="min-w-0"><p className="font-sans text-lg font-semibold leading-tight">Sewsiness</p><p className="text-xs text-slate-500">System administration</p></div>
          <button onClick={() => setMobileNavOpen(false)} aria-label="Close navigation" className="ml-auto grid size-11 place-items-center rounded-md text-slate-600 hover:bg-slate-100 lg:hidden"><X className="size-4" /></button>
        </div>
        <label className="mb-4 flex items-center gap-2 rounded-lg border border-[#EADDE0] px-3 py-2"><Search className="size-4 shrink-0 text-slate-500"/><input aria-label="Find admin tools" placeholder="Find a tool" value={navQuery} onChange={e=>setNavQuery(e.target.value)} className="min-w-0 w-full bg-transparent text-sm outline-none"/></label>
        <p className="mb-2 px-3 text-[11px] font-semibold text-slate-500">Workspace</p>
        <nav className="space-y-1" aria-label="Admin sections">
          {nav.filter(item=>item.label.toLowerCase().includes(navQuery.trim().toLowerCase())).map(({ id, label, icon: Icon, count }) => <button key={id} aria-current={section===id?"page":undefined} onClick={() => openSection(id)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${section === id ? "bg-[#F8E9EE] font-medium text-[#800020]" : "text-slate-600 hover:bg-slate-50"}`}><Icon className="size-4" />{label}{count !== undefined && <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs text-slate-500">{count}</span>}</button>)}
        </nav>
        <nav aria-label="Platform management" className="mt-5 space-y-1 pb-4">
          {([{heading:"Content & learning",items:[{href:"/admin/website",label:"Website content",icon:Globe,area:"website"},{href:"/admin/academy",label:"Academy programmes",icon:BookOpen,area:"academy"},{href:"/admin/academy/staff",label:"Academy staff",icon:Users,area:"super"},{href:"/admin/academy/assessments/moderation",label:"Assessment moderation",icon:BookOpen,area:"academy_assessor"},{href:"/admin/trainings/interest",label:"Training interest",icon:Users,area:"trainings"},{href:"/admin/trainings",label:"Public trainings",icon:Megaphone,area:"trainings"}]},{heading:"System & security",items:[{href:"/admin/integrations",label:"Integrations & keys",icon:KeyRound,area:"integrations"},{href:"/admin/integrations/whatsapp",label:"WhatsApp connection",icon:MessageCircle,area:"integrations"},{href:"/admin/roles",label:"Role permissions",icon:ShieldCheck,area:"roles"},{href:"/admin/experience",label:"Experience & releases",icon:SlidersHorizontal,area:"experience"},{href:"/admin/team",label:"Admin team",icon:Users,area:"super"}]}] as const).map(group=>{
            const items=group.items.filter(item=>item.label.toLowerCase().includes(navQuery.trim().toLowerCase())&&(item.area==="super"?admin.isSuper===true:adminHasArea({isSuper:admin.isSuper===true,areas:admin.areas??[]},item.area as AdminArea)));
            return items.length>0&&<div key={group.heading} className="mb-4"><p className="mb-2 px-3 text-[11px] font-semibold text-slate-500">{group.heading}</p>{items.map(({href,label,icon:Icon})=><a key={href} href={href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-[#FCF1F4]"><Icon className="size-4 shrink-0"/>{label}</a>)}</div>
          })}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="rounded-xl border border-[#E1EAE4] bg-[#F5F8F5] p-3.5"><div className="flex items-center gap-2 text-xs font-semibold text-[#315B4A]"><ShieldCheck className="size-4" />Admin access</div><p className="mt-1.5 break-all text-xs leading-relaxed text-slate-500">Signed in as {admin.email}</p></div>
          <button onClick={handleLogout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-slate-500 transition hover:bg-red-50 hover:text-red-700"><LogOut className="size-4" />Sign out</button>
        </div>
      </aside>
      {mobileNavOpen && <button aria-label="Close navigation overlay" onClick={() => setMobileNavOpen(false)} className="fixed inset-0 z-30 bg-slate-950/30 lg:hidden" />}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-7">
          <div className="flex items-center gap-3"><button onClick={() => setMobileNavOpen(true)} aria-label="Open navigation" className="grid size-11 place-items-center rounded-md text-slate-600 hover:bg-slate-100 lg:hidden"><Menu className="size-5" /></button><div className="hidden text-xs text-slate-500 sm:block">Platform <ChevronRight className="mx-1 inline size-3" /> <span className="font-medium text-slate-700">{nav.find((item) => item.id === section)?.label}</span></div><div className="text-xs font-medium text-slate-700 sm:hidden">{nav.find((item) => item.id === section)?.label}</div></div>
          <div className="flex items-center gap-2 sm:gap-4"><span className="hidden text-xs text-slate-500 md:block">{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}</span><button onClick={() => void reload()} disabled={loading} aria-label="Refresh platform data" className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button><div className="grid size-9 place-items-center rounded-full bg-[#F8E9EE] text-xs font-semibold text-[#800020]" title={admin.email}>{initials(admin.fullName)}</div></div>
        </header>

        {section === "overview" && <NewYearGreeting variant="workspace" />}
        <main id="admin-main" tabIndex={-1} className="mx-auto w-full min-w-0 scroll-mt-20 max-w-[1800px] px-3 py-5 sm:px-5 xl:px-8 clean-route">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <PageHeader eyebrow="SYSTEM ADMIN" title={section === "overview" ? "Overview" : nav.find((item) => item.id === section)?.label || "Admin"} subtitle={section === "overview" ? "A clear view of studio activity and platform health." : section === "studios" ? "Review studio accounts, ownership, activity, and access." : section==="billing" ? "Manage pricing, capacity, trials and upgrade requests." : section==="academy-requests" ? "Review studio apprenticeship access requests." : "Manage platform-wide feature availability."} />
            {section === "studios" && <button onClick={exportStudios} disabled={loading||!!loadError} className="mb-6 inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"><Download className="size-4" />Export CSV</button>}
          </div>
          {loadError && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span className="flex items-center gap-2"><AlertCircle className="size-4 shrink-0" />{loadError}</span><button onClick={() => void reload()} className="font-medium underline underline-offset-2">Try again</button></div>}
          {section==="academy-requests"&&admin.isSuper===true&&<AcademyRequests/>}
          {section==="billing"&&admin.isSuper===true&&<nav aria-label="Billing sections" className="mb-4 flex flex-wrap gap-2">{([{id:"receipts",label:"Receipts"},{id:"pricing",label:"Pricing"},{id:"capacity",label:"Member limits"},{id:"trials",label:"Trials & upgrades"}] as const).map(tab=><button key={tab.id} type="button" aria-pressed={billingTab===tab.id} onClick={()=>setBillingTab(tab.id)} className={`min-h-11 rounded-lg border px-3 text-sm font-medium ${billingTab===tab.id?"border-[#800020] bg-[#800020] text-white":"border-[#EADDE0] bg-white text-slate-700"}`}>{tab.label}</button>)}</nav>}
          {section==="billing"&&admin.isSuper===true&&billingTab==="capacity"&&<MemberLimits/>}
          {section==="billing"&&admin.isSuper===true&&billingTab==="receipts"&&<SubscriptionReport/>}
          {section==="billing"&&admin.isSuper===true&&billingTab==="pricing"&&<SubscriptionPricing/>}
          {section==="overview"&&!loading&&!loadError&&<section className="mb-6 rounded-xl border border-[#EADDE0] bg-white p-4 sm:p-5 clean-surface" aria-label="Platform command centre">
            <h2 className="text-base font-semibold text-[#580F2B]">Studio activity</h2>
            <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,130px),1fr))] gap-2">{([{key:"all",label:"All studios",count:shops.length},{key:"active",label:"Not suspended",count:active.length},{key:"suspended",label:"Suspended",count:suspended.length},{key:"setup",label:"Onboarding review",count:onboarding.length}] as const).map(item=><button key={item.key} type="button" onClick={()=>{setPendingOnly(false);setQuery("");setPlanFilter("all");setTrialFilter("all");setFilter(item.key);openSection("studios")}} className="rounded-lg border border-[#EADDE0] p-3 text-left hover:bg-[#FCF8F9]"><span className="block text-xs text-slate-600">{item.label}</span><span className="block text-xl font-semibold text-[#800020]">{item.count}</span></button>)}</div>
            <h3 className="mt-4 text-sm font-semibold">Studios by assigned plan</h3><div className="mt-2 flex flex-wrap gap-2">{Object.entries(plans).sort(([a],[b])=>a.localeCompare(b)).map(([plan,count])=><button key={plan} type="button" onClick={()=>{setPendingOnly(false);setQuery("");setFilter("all");setPlanFilter(plan);setTrialFilter("all");openSection("studios")}} className="rounded-md border border-[#EADDE0] px-3 py-2 text-sm capitalize text-[#800020]">{plan} · {count}</button>)}</div><p className="mt-2 text-xs text-slate-500">Assigned plans do not establish paid subscription status or revenue.</p>
          </section>}
          {((section==="billing"&&billingTab==="trials")||section==="studios")&&admin.isSuper===true&&!loading&&!loadError&&<><BulkTrialExtension count={shops.filter(s=>s.plan==="trial").length} onChanged={()=>void reload()}/><TrialAlignment onChanged={()=>void reload()}/></>}
          {(section==="overview"||section==="studios"||(section==="billing"&&billingTab==="trials"))&&!loading&&!loadError&&<section className="mb-4 rounded-xl border border-[#EADDE0] bg-white p-4 clean-surface"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Trial and plan management</h2><button type="button" aria-pressed={pendingOnly} onClick={()=>{setQuery("");setFilter("all");setPlanFilter("all");setTrialFilter("all");setPendingOnly(true);openSection("studios")}} className="rounded-lg border border-[#800020] px-3 py-2 text-sm font-semibold text-[#800020]">Pending upgrades · {shops.filter(shop=>shop.pendingUpgrade).length}</button></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">{TRIAL_FILTERS.map(item=><button type="button" key={item.key} aria-pressed={trialFilter===item.key} onClick={()=>{setPendingOnly(false);setQuery("");setFilter("all");setPlanFilter("all");setTrialFilter(item.key);openSection("studios")}} className={`rounded-lg border p-3 text-left ${trialFilter===item.key?"border-[#800020] bg-[#FCF4F6]":"border-slate-200"}`}><span className="block text-xs text-slate-600">{item.label}</span><span className="text-xl font-semibold text-[#800020]">{shops.filter(shop=>trialStatus(shop,now)===item.key).length}</span></button>)}</div><p className="mt-2 text-xs text-slate-500">Plan assignments do not confirm payment. Suspension is tracked separately.</p></section>}
          {section==="studios"&&<div className="mb-4 flex flex-wrap items-center gap-3"><label className="text-sm">Assigned plan <select value={planFilter} onChange={e=>setPlanFilter(e.target.value)} className="ml-2 min-h-10 rounded-md border bg-white px-3"><option value="all">All plans</option>{Object.keys(plans).sort().map(plan=><option key={plan} value={plan}>{plan}</option>)}</select></label><button type="button" onClick={()=>{setPendingOnly(false);setPlanFilter("all");setTrialFilter("all");setFilter("all");setQuery("")}} className="text-sm text-[#800020] underline">Reset filters</button><span role="status" className="text-xs text-slate-600">{loading||loadError?"Results unavailable":filtered.length+" matching studios"}</span></div>}
          {section === "overview" && <Overview shops={shops} activeCount={active.length} suspendedCount={suspended.length} members={totalMembers} orders={totalOrders} recent={recent} onboarding={onboarding} incompleteOwners={incompleteOwners} plans={plans} loading={loading} onStudios={() => openSection("studios")} onFeatures={() => openSection("features")} onSelectStudio={setSelectedId} />}
          {section === "studios" && <StudioDirectory shops={filtered} allCount={shops.length} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} loading={loading} onSelect={setSelectedId} canExtendTrial={admin.isSuper===true} />}
          {section === "features" && <MenuManagement />}
          {section === "handbook" && admin.isSuper === true && <><h2 className="font-semibold">About Sewsiness</h2><StudioHandbook section="about" adminMode/><h2 className="font-semibold">Official SOPs</h2><StudioHandbook section="sop" adminMode/><h2 className="font-semibold">Privacy Policy draft</h2><StudioHandbook section="privacy" adminMode/></>}
        </main>
      </div>
      {selectedId && <ShopDetailPanel canExtendTrial={admin.isSuper === true} shopId={selectedId} onClose={() => setSelectedId(null)} onChanged={() => void reload()} />}
    </div>
  );
}

function Overview({ shops, activeCount, suspendedCount, members, orders, recent, onboarding, incompleteOwners, plans, loading, onStudios, onFeatures, onSelectStudio }: {
  shops: ShopSummary[]; activeCount: number; suspendedCount: number; members: number; orders: number; recent: ShopSummary[]; onboarding: ShopSummary[]; incompleteOwners: ShopSummary[]; plans: Record<string, number>; loading: boolean; onStudios: () => void; onFeatures: () => void; onSelectStudio: (id: string) => void;
}) {
  const months = useMemo(() => {
    const today = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth() - (5 - index), 1);
      const count = shops.filter((shop) => {
        const created = new Date(shop.createdAt);
        return created.getFullYear() === date.getFullYear() && created.getMonth() === date.getMonth();
      }).length;
      return { label: date.toLocaleDateString("en", { month: "short" }), count };
    });
  }, [shops]);
  const maxMonth = Math.max(1, ...months.map((month) => month.count));
  const alerts = [
    ...shops.filter((shop) => shop.suspendedAt).slice(0, 3).map((shop) => ({ id: shop.id, title: `${shop.name} is suspended`, detail: shop.suspendedReason || "Review access and suspension status.", tone: "red" as const, label: "Review" })),
    ...incompleteOwners.slice(0, 2).map((shop) => ({ id: shop.id, title: `${shop.name} needs owner details`, detail: "Owner name or email is missing from this studio profile.", tone: "amber" as const, label: "Complete" })),
    ...onboarding.slice(0, 2).map((shop) => ({ id: shop.id, title: `${shop.name} may need onboarding`, detail: "No orders recorded and the studio has been active for over two weeks.", tone: "blue" as const, label: "Check in" })),
  ].slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3">
        <MetricTile label="Total studios" value={shops.length} icon={Building2} foot={`${recent.length} joined in the last 30 days`} loading={loading} accent="green" />
        <MetricTile label="Active studios" value={activeCount} icon={CheckCircle2} foot={shops.length ? `${Math.round((activeCount / shops.length) * 100)}% of all accounts` : "No studios yet"} loading={loading} accent="blue" />
        <MetricTile label="Studio members" value={members} icon={Users} foot="Across all workspaces" loading={loading} accent="violet" />
        <MetricTile label="Orders created" value={orders} icon={Package} foot="Platform-wide total" loading={loading} accent="amber" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <SectionCard className="!p-0 overflow-hidden">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-slate-900">Studio growth</h2><p className="mt-1 text-xs text-slate-500">New studio registrations · last 6 months</p></div><button onClick={onStudios} className="inline-flex items-center gap-1 text-xs font-medium text-[#416A59] hover:underline">View studios<ArrowRight className="size-3.5" /></button></div>
          <div className="px-5 pb-5 pt-4">
            <div className="mb-3 flex items-end justify-between"><span className="font-sans text-2xl font-semibold text-slate-900">{shops.length}</span><span className="inline-flex items-center gap-1 rounded-full bg-[#EEF4F0] px-2 py-1 text-xs font-medium text-[#416A59]"><ArrowUpRight className="size-3" />{recent.length} this month</span></div>
            <div className="grid h-[150px] grid-cols-6 items-end gap-3 border-b border-slate-100 pb-2">
              {months.map((month) => <div key={month.label} className="flex h-full flex-col items-center justify-end gap-2"><span className="text-[11px] tabular-nums text-slate-500">{month.count || ""}</span><div className="w-full max-w-12 rounded-t-md bg-[#8EAB9A] transition-all" style={{ height: `${Math.max(4, (month.count / maxMonth) * 104)}px` }} /><span className="text-[11px] text-slate-500">{month.label}</span></div>)}
            </div>
            <p className="mt-3 text-xs text-slate-500">Based on account creation dates. This chart reflects studio sign-ups, not subscription revenue.</p>
          </div>
        </SectionCard>

        <SectionCard className="!p-0 overflow-hidden" title="Platform snapshot">
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg bg-[#F6F8F6] px-3.5 py-3"><div className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-white text-[#416A59]"><CheckCircle2 className="size-4" /></span><span className="text-sm text-slate-700">Active access</span></div><span className="text-lg font-semibold tabular-nums">{activeCount}</span></div>
            <div className="flex items-center justify-between rounded-lg bg-red-50/70 px-3.5 py-3"><div className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-white text-red-600"><Ban className="size-4" /></span><span className="text-sm text-slate-700">Suspended access</span></div><span className="text-lg font-semibold tabular-nums">{suspendedCount}</span></div>
            <div className="border-t border-slate-100 pt-3"><p className="mb-3 text-xs font-semibold text-slate-500">Plan distribution</p><div className="space-y-3">{Object.entries(plans).length ? Object.entries(plans).sort((a, b) => b[1] - a[1]).map(([plan, count]) => <div key={plan}><div className="mb-1.5 flex justify-between text-xs"><span className="capitalize text-slate-600">{plan}</span><span className="tabular-nums text-slate-500">{count}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#8EAB9A]" style={{ width: `${shops.length ? (count / shops.length) * 100 : 0}%` }} /></div></div>) : <p className="text-xs text-slate-500">No plan data available.</p>}</div></div>
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <SectionCard className="!p-0 overflow-hidden">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-slate-900">Needs attention</h2></div><span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-500">{suspendedCount + incompleteOwners.length + onboarding.length} signals</span></div>
          <div className="divide-y divide-slate-100">
            {alerts.length ? alerts.map((alert) => <div key={`${alert.id}-${alert.title}`} className="flex items-center gap-3 px-5 py-3.5"><span className={`size-2 shrink-0 rounded-full ${alert.tone === "red" ? "bg-red-500" : alert.tone === "amber" ? "bg-amber-500" : "bg-blue-500"}`} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{alert.title}</p><p className="mt-0.5 truncate text-xs text-slate-500">{alert.detail}</p></div><button onClick={() => onSelectStudio(alert.id)} className="shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#416A59] hover:bg-[#EEF4F0]">{alert.label}</button></div>) : <div className="px-5 py-8 text-center"><span className="mx-auto grid size-10 place-items-center rounded-full bg-[#EEF4F0] text-[#416A59]"><Check className="size-5" /></span><p className="mt-3 text-sm font-medium text-slate-700">All clear</p><p className="mt-1 text-xs text-slate-500">No studio follow-ups based on current records.</p></div>}
          </div>
          <button onClick={onStudios} className="flex w-full items-center justify-center gap-1.5 border-t border-slate-100 px-4 py-3 text-xs font-medium text-[#416A59] hover:bg-slate-50">Open studio directory<ArrowRight className="size-3.5" /></button>
        </SectionCard>

        <SectionCard className="!p-0 overflow-hidden">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-slate-900">Recently joined</h2></div><button onClick={onStudios} className="text-xs font-medium text-[#416A59] hover:underline">All studios</button></div>
          <div className="divide-y divide-slate-100">{shops.slice(0, 5).map((shop) => <button key={shop.id} onClick={() => onSelectStudio(shop.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EEF4F0] text-[#416A59]"><Building2 className="size-4" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-800">{shop.name}</span><span className="mt-0.5 block truncate text-xs text-slate-500">{shop.ownerName || "Owner details missing"} · {formatDate(shop.createdAt)}</span></span><ChevronRight className="size-4 shrink-0 text-slate-300" /></button>)}{shops.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">No studio accounts yet.</p>}</div>
          <button onClick={onFeatures} className="flex w-full items-center justify-between border-t border-slate-100 px-5 py-3.5 text-left hover:bg-slate-50"><span><span className="block text-xs font-medium text-slate-700">Feature availability</span><span className="mt-0.5 block text-xs text-slate-500">Configure menus across the platform</span></span><ArrowRight className="size-4 text-[#416A59]" /></button>
        </SectionCard>
      </div>
      <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500"><CircleHelp className="size-3.5" />Platform metrics are live counts from studio records; no billing or usage estimates are inferred.</p>
    </div>
  );
}

function MetricTile({ label, value, icon: Icon, foot, loading, accent }: { label: string; value: number; icon: React.ComponentType<{ className?: string }>; foot: string; loading: boolean; accent: string }) {
  const iconTone: Record<string, string> = { green: "bg-[#EEF4F0] text-[#416A59]", blue: "bg-blue-50 text-blue-700", violet: "bg-violet-50 text-violet-700", amber: "bg-amber-50 text-amber-700" };
  return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 clean-surface"><div className="flex items-start justify-between gap-3"><p className="text-xs font-medium text-slate-500 sm:text-sm">{label}</p><span className={`grid size-9 place-items-center rounded-lg ${iconTone[accent]}`}><Icon className="size-4" /></span></div><p className="mt-3 font-sans text-2xl font-semibold tabular-nums text-slate-900">{loading && value === 0 ? <span className="inline-block h-8 w-10 animate-pulse rounded bg-slate-100" /> : value.toLocaleString()}</p><p className="mt-2 truncate text-xs text-slate-500 sm:text-xs">{foot}</p></div>;
}

function StudioDirectory({ shops, allCount, query, setQuery, filter, setFilter, loading, onSelect, canExtendTrial }: { canExtendTrial: boolean; shops: ShopSummary[]; allCount: number; query: string; setQuery: (query: string) => void; filter: StudioFilter; setFilter: (filter: StudioFilter) => void; loading: boolean; onSelect: (id: string) => void }) {
  const directoryPage=usePage(shops,3,JSON.stringify([query,filter]));
  const filters: { id: StudioFilter; label: string }[] = [{ id: "all", label: "All studios" }, { id: "active", label: "Active" }, { id: "suspended", label: "Suspended" }, { id: "setup", label: "Onboarding follow-up" }];
  return <SectionCard className="!p-0 overflow-hidden">
    <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-slate-900">Studio directory</h2><p className="mt-1 text-xs text-slate-500">{shops.length} shown · {allCount} total studios</p></div><span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4F0] px-2.5 py-1 text-xs font-medium text-[#416A59]"><Activity className="size-3.5" />Live account data</span></div><div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><div className="relative w-full md:max-w-sm"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={shops.some(shop=>!!shop.referenceId) || query ? "Search studio, ID, owner or email…" : "Search studio, owner or email…"} aria-label="Search studios" className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-[#527564] focus:ring-2 focus:ring-[#527564]/30" /></div><div className="flex flex-wrap gap-1 rounded-md bg-slate-100 p-1">{filters.map((item) => <button key={item.id} onClick={() => setFilter(item.id)} className={`shrink-0 rounded-md px-3 py-1.5 text-xs transition ${filter === item.id ? "bg-white font-medium text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{item.label}</button>)}</div></div></div>
    <div className="hidden grid-cols-[minmax(220px,1.6fr)_minmax(150px,1fr)_90px_90px_100px_100px] gap-3 bg-slate-50/70 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[.12em] text-slate-500 2xl:grid"><span>Studio / owner</span><span>Plan</span><span>Members</span><span>Orders</span><span>Created</span><span>Status</span></div>
    {loading && shops.length === 0 ? <div className="grid min-h-48 place-items-center"><Loader2 className="size-5 animate-spin text-[#416A59]" /></div> : shops.length === 0 ? <div className="px-5 py-14 text-center"><span className="mx-auto grid size-11 place-items-center rounded-full bg-slate-100 text-slate-500"><SlidersHorizontal className="size-5" /></span><p className="mt-3 text-sm font-medium text-slate-700">No studios found</p><p className="mt-1 text-xs text-slate-500">Try another search or account filter.</p></div> : <div className="divide-y divide-slate-100">{directoryPage.items.map((shop) => <button key={shop.id} onClick={() => onSelect(shop.id)} className="grid w-full grid-cols-1 items-center gap-2 px-4 py-3.5 text-left transition hover:bg-[#FAFBFA] sm:px-5 2xl:grid-cols-[minmax(220px,1.6fr)_minmax(150px,1fr)_90px_90px_100px_100px] 2xl:gap-3">
      <span className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EEF4F0] text-[#416A59]"><Building2 className="size-4" /></span><span className="min-w-0"><span className="flex items-center gap-2"><span className="truncate text-sm font-medium text-slate-800">{shop.name}</span><span className="2xl:hidden"><StatusPill suspended={Boolean(shop.suspendedAt)} /></span></span><span className="mt-0.5 block truncate text-xs text-slate-500">{shop.ownerName || "Owner not set"} · {shop.ownerEmail || shop.slug}</span>{shop.referenceId && <span className="mt-1 block break-all font-mono text-xs font-medium text-[#800020]">{shop.referenceId}</span>}</span></span>
      <span className="flex items-center justify-between text-xs text-slate-600 2xl:block"><span className="text-slate-500 2xl:hidden">Plan</span><span className="capitalize">{shop.plan || "Unassigned"}</span>{shop.pendingUpgrade&&<span className="block text-xs font-semibold text-amber-800">Requested: {shop.pendingUpgrade}</span>}{shop.plan==="trial"&&<span className="block text-xs text-slate-600">{trialStatus(shop,Date.now())==="expired"?"Expired":`${Math.max(0,Math.ceil((Date.parse(shop.trialEndsAt??"")-Date.now())/86400000))} days left`}{shop.trialEndsAt?` · ${formatDate(shop.trialEndsAt)}`:""}{canExtendTrial&&<span className="block font-semibold text-[#800020]">Manage trial →</span>}</span>}</span><span className="flex items-center justify-between text-xs tabular-nums text-slate-600 2xl:block"><span className="text-slate-500 2xl:hidden">Members</span>{shop.userCount}</span><span className="flex items-center justify-between text-xs tabular-nums text-slate-600 2xl:block"><span className="text-slate-500 2xl:hidden">Orders</span>{shop.orderCount}</span><span className="flex items-center justify-between text-xs text-slate-600 2xl:block"><span className="text-slate-500 2xl:hidden">Created</span>{formatDate(shop.createdAt)}</span><span className="hidden 2xl:block"><StatusPill suspended={Boolean(shop.suspendedAt)} /></span>
    </button>)}</div>}
    {!loading&&<PageControls {...directoryPage}/>}
  </SectionCard>;
}

function StatusPill({ suspended }: { suspended: boolean }) { return <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium ${suspended ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}><span className={`size-1.5 rounded-full ${suspended ? "bg-red-500" : "bg-emerald-500"}`} />{suspended ? "Suspended" : "Active"}</span>; }

interface MenuSetting { key: MenuKey; label: string; section: string; enabled: boolean }
function MenuManagement() {
  const [menus, setMenus] = useState<MenuSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<MenuKey | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setLoading(true); setError("");
    apiGet<MenuSetting[]>("/api/admin/menus").then(setMenus).catch((err) => setError(apiErrorMessage(err, "Could not load feature settings."))).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function toggleMenu(menu: MenuSetting) {
    setSavingKey(menu.key); setError("");
    try {
      const updated = await apiPatch<{ key: MenuKey; enabled: boolean }>("/api/admin/menus", { key: menu.key, enabled: !menu.enabled });
      setMenus((items) => items.map((item) => item.key === updated.key ? { ...item, enabled: updated.enabled } : item));
    } catch (err) { setError(apiErrorMessage(err, "Could not update this feature.")); }
    finally { setSavingKey(null); }
  }
  const ordered = MENU_DEFINITIONS.map((definition) => menus.find((menu) => menu.key === definition.key)).filter((menu): menu is MenuSetting => Boolean(menu));
  const disabledCore = menus.filter(menu => !menu.enabled && (coreFeatures as readonly MenuKey[]).includes(menu.key));
  const enabledCount = menus.filter((menu) => menu.enabled).length;
  async function restoreCore() {
    setRestoring(true); setError(""); setNotice("");
    try {
      const result = await apiPatch<{restored: MenuKey[]}>("/api/admin/menus", { action: "restore-core", confirm: true });
      setMenus(items=>items.map(item=>result.restored.includes(item.key) ? {...item,enabled:true}:item));
      setNotice(result.restored.length ? "Core features restored." : "All core features are already enabled.");
      setRestoreOpen(false);
      load();
    } catch (err) { setError(apiErrorMessage(err,"Could not restore core features.")); setRestoreOpen(false); }
    finally { setRestoring(false); }
  }
  const sections = [...new Set(ordered.map((menu) => menu.section))];

  return <div className="space-y-5">
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-4"><div className="rounded-xl border border-slate-200 bg-white p-4 clean-surface"><p className="text-xs text-slate-500">Features available</p><p className="mt-2 font-sans text-2xl font-semibold">{loading ? "—" : enabledCount}<span className="ml-1 text-sm font-normal text-slate-500">/ {menus.length}</span></p></div><div className="rounded-xl border border-slate-200 bg-white p-4 clean-surface"><p className="text-xs text-slate-500">Currently disabled</p><p className="mt-2 font-sans text-2xl font-semibold">{loading ? "—" : menus.length - enabledCount}</p></div><div className="rounded-xl border border-slate-200 bg-white p-4 clean-surface"><p className="text-xs text-slate-500">Scope</p><p className="mt-2 text-sm font-semibold text-slate-800">All studios</p><p className="mt-1 text-xs text-slate-500">Changes apply platform-wide.</p></div></div>
    <div className="space-y-2 border-b border-[#E4DEDD] pb-4">
      <p className="text-sm font-semibold">{loading ? "Checking core features…" : disabledCore.length ? disabledCore.length + (disabledCore.length === 1 ? " core feature disabled" : " core features disabled") : "Core features enabled"}</p>
      <p className="text-sm text-stone-600">Restore core tools for normal studio operations without changing plans, roles or Academy eligibility.</p>
      {disabledCore.length > 0 && <CleanButton disabled={loading || restoring || savingKey !== null} onClick={()=>setRestoreOpen(true)}>Restore core features</CleanButton>}
      {notice && <p role="status" className="text-sm text-[#800020]">{notice}</p>}
    </div>
    <CleanDialog open={restoreOpen} onOpenChange={open=>{if(!restoring)setRestoreOpen(open);}} title="Restore core features?" description="This enables the disabled core feature switches across all studios. Other feature switches, roles and subscriptions are unchanged.">
      <ul className="list-disc pl-5 text-sm">{disabledCore.map(menu=><li key={menu.key}>{menu.label}</li>)}</ul>
      <div className="flex gap-2"><CleanButton variant="outline" disabled={restoring} onClick={()=>setRestoreOpen(false)}>Cancel</CleanButton><CleanButton disabled={restoring} onClick={()=>void restoreCore()}>{restoring?"Restoring…":"Restore core features"}</CleanButton></div>
    </CleanDialog>
    <SectionCard className="!p-0 overflow-hidden" title="Platform features" description="Control which workspace menus are available to every studio. Changes apply immediately.">
      {error && <div role="alert" className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"><span className="flex items-center gap-2"><AlertCircle className="size-4 shrink-0" />{error}</span><button onClick={load} className="font-medium underline">Retry</button></div>}
      {loading ? <div className="grid min-h-48 place-items-center"><Loader2 className="size-5 animate-spin text-[#416A59]" /></div> : <div>{sections.map((section) => <div key={section}><div className="border-y border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] font-semibold uppercase tracking-[.14em] text-slate-500 first:border-t-0">{section}</div>{ordered.filter((menu) => menu.section === section).map((menu) => <div key={menu.key} className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5 last:border-0"><div className={`grid size-9 shrink-0 place-items-center rounded-lg ${menu.enabled ? "bg-[#EEF4F0] text-[#416A59]" : "bg-slate-100 text-slate-500"}`}><ListChecks className="size-4" /></div><div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-800">{menu.label}</p><p className="mt-0.5 text-xs text-slate-500">{menu.enabled ? "Available in studio workspaces" : "Hidden from studio workspaces"}</p></div><button type="button" role="switch" aria-checked={menu.enabled} aria-label={`${menu.enabled ? "Disable" : "Enable"} ${menu.label}`} disabled={savingKey !== null || restoring} onClick={() => void toggleMenu(menu)} className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${menu.enabled ? "bg-[#416A59]" : "bg-slate-300"}`}><span className={`absolute top-0.5 grid size-5 place-items-center rounded-full bg-white shadow-sm transition-all ${menu.enabled ? "left-[22px]" : "left-0.5"}`}>{savingKey === menu.key ? <Loader2 className="size-3 animate-spin text-slate-500" /> : menu.enabled ? <Check className="size-3 text-[#416A59]" /> : null}</span></button><span className={`hidden w-[62px] text-right text-xs sm:block ${menu.enabled ? "text-[#416A59]" : "text-slate-500"}`}>{savingKey === menu.key ? "Saving…" : menu.enabled ? "Enabled" : "Disabled"}</span></div>)}</div>)}</div>}
      <div className="flex items-start gap-2.5 border-t border-slate-100 bg-[#FAFBFA] px-5 py-3.5 text-xs leading-relaxed text-slate-500"><CircleHelp className="mt-0.5 size-3.5 shrink-0 text-slate-500" />Disabling a feature hides its workspace navigation and blocks its associated APIs. Existing records remain stored.</div>
    </SectionCard>
  </div>;
}

function ShopDetailPanel({ shopId, onClose, onChanged, canExtendTrial }: { canExtendTrial: boolean; shopId: string; onClose: () => void; onChanged: () => void }) {
  const [detailTab,setDetailTab]=useState<"overview"|"account"|"members"|"subscription"|"payments"|"academy"|"history">("overview");
  const [memberQuery,setMemberQuery]=useState("");
  const [recovery, setRecovery] = useState<{id:string; email:string} | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [recoveryError, setRecoveryError] = useState("");
  useEffect(() => { if (detailTab === "members" && recovery) document.getElementById("studio-recovery-confirm")?.focus(); }, [detailTab, recovery]);
  useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose()};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close)},[onClose]);
  const [shop, setShop] = useState<ShopDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [plan, setPlan] = useState("");
  const [currency, setCurrency] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [extensionDays, setExtensionDays] = useState(30);
  const [extensionReason, setExtensionReason] = useState("");
  const [extensionMessage, setExtensionMessage] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  async function extendTrial(event: React.FormEvent) {
    event.preventDefault(); if (saving) return; setSaving(true); setError(""); setExtensionMessage("");
    try { const updated = await apiPatch<{ trialEndsAt: string; trialExtension: TrialExtension }>(`/api/admin/shops/${shopId}`, { extendTrialDays: extensionDays, reason: extensionReason }); setShop(current => current ? {...current, trialEndsAt: updated.trialEndsAt, trialHistory: [updated.trialExtension, ...(current.trialHistory ?? [])].slice(0,100)} : current); setExtensionReason(""); setExtensionMessage("Trial extended successfully."); onChanged(); }
    catch(err) { setError(apiErrorMessage(err, "Could not extend trial.")); } finally { setSaving(false); }
  }
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true); setError("");
    apiGet<ShopDetail>(`/api/admin/shops/${shopId}`).then((detail) => { setShop(detail); setName(detail.name); setPlan(detail.plan); setCurrency(detail.currency); }).catch((err) => setError(apiErrorMessage(err, "Could not load studio details."))).finally(() => setLoading(false));
  }, [shopId]);
  useEffect(() => { load(); }, [load]);

  async function saveDetails(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try { const updated = await apiPatch<Partial<ShopDetail>>(`/api/admin/shops/${shopId}`, { name, plan, currency }); setShop((current) => current ? { ...current, ...updated } : current); onChanged(); }
    catch (err) { setError(apiErrorMessage(err, "Could not save studio changes.")); }
    finally { setSaving(false); }
  }
  async function sendRecovery() {
    if (!recovery || recovering) return;
    setRecovering(true); setRecoveryError(""); setRecoveryNotice("");
    try {
      await apiPost(`/api/admin/shops/${shopId}/password-recovery`, { memberId: recovery.id, expectedEmail: recovery.email });
      setRecoveryNotice("The email provider accepted the one-time reset link. The password has not changed.");
      setRecovery(null);
    } catch (err) {
      setRecoveryError(apiErrorMessage(err, "Could not confirm delivery of the reset link."));
    } finally {
      setRecovering(false);
    }
  }

  async function toggleSuspend(suspend: boolean) {
    setSaving(true); setError("");
    try { const updated = await apiPatch<Partial<ShopDetail>>(`/api/admin/shops/${shopId}`, { suspended: suspend, suspendedReason: suspend ? suspendReason.trim() || undefined : undefined }); setShop((current) => current ? { ...current, ...updated } : current); setSuspendReason(""); onChanged(); }
    catch (err) { setError(apiErrorMessage(err, "Could not update studio access.")); }
    finally { setSaving(false); }
  }

  return <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label={shop?.name || "Studio details"} className="flex h-full w-full max-w-[760px] flex-col bg-[#FAF4F5] shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4"><div className="min-w-0"><p className="text-[11px] font-semibold text-[#800020]">Studio account</p><h2 className="mt-0.5 truncate font-sans text-xl font-semibold text-slate-900">{shop?.name || (loading ? "Loading studio…" : "Studio details")}</h2>{shop?.referenceId && <p className="mt-1 select-all break-all font-mono text-xs text-[#800020]">Studio ID: {shop.referenceId}</p>}</div><button onClick={onClose} aria-label="Close studio details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="size-4" /></button></div>
      {loading ? <div className="grid flex-1 place-items-center"><Loader2 className="size-5 animate-spin text-[#416A59]" /></div> : !shop ? <div className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error || "Studio not found."}<button onClick={load} className="ml-2 underline">Retry</button></div> : <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {error && <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"><AlertCircle className="size-4 shrink-0" />{error}</div>}
        <div className="rounded-xl bg-[#580F2B] p-4 text-white"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs capitalize">{shop.plan}</span><span className="text-xs">{shop.suspendedAt?"Suspended":"Not suspended"}</span></div><p className="mt-2 text-sm break-words">{shop.ownerName||"Owner not set"}</p><p className="text-xs text-white/80 break-all">{shop.ownerEmail||""}</p></div>
        <nav aria-label="Studio management sections" className="sticky top-0 z-10 flex flex-wrap gap-2 bg-[#FAF4F5] py-2">{([{id:"overview",label:"Overview"},{id:"account",label:"Account"},{id:"members",label:"Members"},{id:"subscription",label:"Subscription"},...(canExtendTrial?[{id:"payments",label:"Payments"},{id:"academy",label:"Academy"},{id:"history",label:"History"}] as const:[])] as const).map(tab=><button type="button" key={tab.id} aria-pressed={detailTab===tab.id} onClick={()=>setDetailTab(tab.id)} className={`min-h-11 rounded-lg border px-3 text-sm ${detailTab===tab.id?"bg-[#800020] text-white border-[#800020]":"bg-white border-[#EADDE0] text-slate-700"}`}>{tab.label}</button>)}</nav>
        {detailTab==="overview"&&<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,110px),1fr))] gap-2"><MiniMetric label="Members" value={shop.members.length} icon={Users} /><MiniMetric label="Customers" value={shop.customerCount} icon={Users} /><MiniMetric label="Recent orders" value={shop.recentOrders.length} icon={Package} /></div>}
        {detailTab==="account"&&(shop.suspendedAt ? <div className="rounded-xl border border-red-200 bg-red-50 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-red-800"><Ban className="size-4" />Access suspended</div><p className="mt-1 text-xs text-red-700">Since {formatDate(shop.suspendedAt)}{shop.suspendedReason ? ` · ${shop.suspendedReason}` : ""}</p><button disabled={saving} onClick={() => void toggleSuspend(false)} className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50">Reinstate studio</button></div> : <div className="rounded-xl border border-slate-200 bg-white p-4 clean-surface"><p className="text-sm font-semibold text-slate-800">Suspend studio access</p><p className="mt-1 text-xs leading-relaxed text-slate-500">Members will be signed out and unable to sign back in until the studio is reinstated.</p><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={suspendReason} onChange={(event) => setSuspendReason(event.target.value)} placeholder="Reason (shown to the owner)" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs outline-none focus:border-red-300" /><button disabled={saving} onClick={() => void toggleSuspend(true)} className="h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50">Suspend studio</button></div></div>)}
        {detailTab==="subscription"&&shop.plan === "trial" && <section className="rounded-xl border border-[#EADDE0] bg-white p-4 clean-surface"><h3 className="flex items-center gap-2 text-sm font-semibold text-[#800020]"><Clock3 className="size-4"/>Trial period</h3><p className="mt-2 text-sm">Current expiry: {shop.trialEndsAt ? formatDate(shop.trialEndsAt) : "Not set"}</p>{canExtendTrial && <form onSubmit={extendTrial} className="mt-3 space-y-3"><label className="block text-sm">Extend by (days)<input type="number" min={1} max={365} required value={extensionDays} onChange={e=>setExtensionDays(Number(e.target.value))} className="mt-1 w-full rounded-lg border p-2"/></label><label className="block text-sm">Reason<textarea required maxLength={500} value={extensionReason} onChange={e=>setExtensionReason(e.target.value)} className="mt-1 w-full rounded-lg border p-2"/></label><p className="text-xs text-slate-600">Days are added from the current expiry or today, whichever is later.</p><button disabled={saving} className="rounded-lg bg-[#800020] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Extend trial</button>{extensionMessage && <p role="status" className="text-sm text-emerald-700">{extensionMessage}</p>}</form>}</section>}
        {detailTab==="history"&&canExtendTrial && <details className="rounded-xl border border-slate-200 bg-white p-4 clean-disclosure"><summary className="cursor-pointer text-sm font-semibold text-slate-800">Trial extension history ({shop.trialHistory?.length ?? 0})</summary><label className="mt-3 block text-xs text-slate-600">Search recent extensions<input value={historySearch} onChange={e=>setHistorySearch(e.target.value)} placeholder="Administrator or reason" className="mt-1 w-full rounded-lg border p-2 text-sm"/></label><div className="mt-3 divide-y divide-slate-100">{(shop.trialHistory ?? []).filter(item=>[item.adminEmail,item.reason,String(item.days)].join(" ").toLowerCase().includes(historySearch.trim().toLowerCase())).map(item=><article key={item.id} className="space-y-1 py-3 text-xs"><p className="font-semibold text-[#800020]">+{item.days} days · {formatDate(item.createdAt)}</p><p>{item.previousExpiry ? formatDate(item.previousExpiry) : "Not set"} → {formatDate(item.newExpiry)}</p><p className="break-words text-slate-600">{item.adminEmail}</p><p className="break-words text-slate-700">{item.reason}</p></article>)}{!(shop.trialHistory ?? []).some(item=>[item.adminEmail,item.reason,String(item.days)].join(" ").toLowerCase().includes(historySearch.trim().toLowerCase())) && <p className="py-3 text-xs text-slate-500">No matching extensions.</p>}</div><p className="text-xs text-slate-500">Showing up to 100 most recent recorded extensions.</p></details>}
        {detailTab==="academy"&&canExtendTrial && <section className="rounded-xl border bg-white p-4 space-y-2 clean-surface"><h3 className="font-semibold text-[#800020]">Academy access</h3><p className="text-xs">Automatic mode enables apprenticeship tools when active trainers or trainees exist. Existing plan and role limits still apply.</p><label className="block text-sm">Access mode<select disabled={saving} value={shop.academyEnabled===null||shop.academyEnabled===undefined?"auto":shop.academyEnabled?"enabled":"disabled"} onChange={async e=>{const value=e.target.value;if(!window.confirm("Change academy access for this studio?"))return;setSaving(true);setError("");try{await apiPatch(`/api/admin/shops/${shopId}`,{academyEnabled:value==="auto"?null:value==="enabled"});setShop(await apiGet<ShopDetail>(`/api/admin/shops/${shopId}`));onChanged()}catch(err){setError(apiErrorMessage(err,"Could not change academy access."))}finally{setSaving(false)}}} className="block w-full rounded border p-2"><option value="auto">Automatic</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></label></section>}
        {detailTab==="academy"&&canExtendTrial && shop.plan==="pro" && <section className="rounded-xl border bg-white p-4 space-y-2 clean-surface"><h3 className="font-semibold text-[#800020]">Academy add-on coverage</h3><p className="text-sm">Coverage end: {shop.academyPaidUntil?formatDate(shop.academyPaidUntil):"Not assigned"}</p><form onSubmit={async e=>{e.preventDefault();const date=new FormData(e.currentTarget).get("coverage");if(typeof date!=="string"||!window.confirm("Activate verified Academy coverage through the selected expiry?"))return;setSaving(true);setError("");try{await apiPatch(`/api/admin/shops/${shopId}`,{academyPaidUntil:new Date(date+"T00:00:00Z").toISOString()});setShop(await apiGet<ShopDetail>(`/api/admin/shops/${shopId}`));onChanged()}catch(err){setError(apiErrorMessage(err,"Could not activate coverage."))}finally{setSaving(false)}}}><label className="block text-sm">Coverage expiry (exclusive)<input name="coverage" type="date" required className="block rounded border p-2"/></label><button disabled={saving} className="mt-2 rounded bg-[#800020] px-3 py-2 text-white text-sm">Activate verified coverage</button></form></section>}
        {detailTab==="members" && canExtendTrial && recovery && <section id="studio-recovery-confirm" tabIndex={-1} aria-label="Confirm password recovery" className="space-y-2 rounded-xl border bg-white p-4">
          <p className="text-sm">Send a one-time reset link to <strong className="break-all">{recovery.email}</strong>? Only the account holder can choose a replacement password, and the link expires in 30 minutes.</p>
          {recoveryError && <p role="alert" className="text-sm text-red-700">{recoveryError}</p>}
          <div className="flex flex-wrap gap-2"><CleanButton variant="outline" disabled={recovering} onClick={() => setRecovery(null)}>Cancel</CleanButton><CleanButton disabled={recovering} onClick={() => void sendRecovery()}>{recovering ? "Sending…" : "Send link"}</CleanButton></div>
        </section>}
        {detailTab==="members" && canExtendTrial && recoveryNotice && <p role="status" className="text-sm text-emerald-800">{recoveryNotice}</p>}
        {detailTab==="members"&&canExtendTrial && <StudioMemberLimit key={shopId} shopId={shopId} initial={shop.memberLimitOverride??null}/>}
        {detailTab==="payments"&&canExtendTrial && <SubscriptionPayments key={shopId} shopId={shopId}/>}
        {detailTab==="subscription"&&shop.latestPlanRequest && (
          <div className={`rounded-xl border p-4 ${shop.latestPlanRequest.status === "pending" ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold capitalize text-slate-800">
                {shop.latestPlanRequest.requestedPlan} upgrade request
              </p>
              <span className={`rounded-full px-2 py-1 text-[11px] font-semibold capitalize ${shop.latestPlanRequest.status === "pending" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                {shop.latestPlanRequest.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Submitted {formatDate(shop.latestPlanRequest.createdAt)}. {shop.latestPlanRequest.requestedPlan==="starter" ? "This plan proposal is paused. Decline this request to let the owner choose an available plan." : "Plan approval does not verify payment."}
            </p>
            {canExtendTrial && shop.latestPlanRequest.status==="pending" && <div className="mt-3 flex flex-wrap gap-2">{(["approve","decline"] as const).filter(action=>action!=="approve" || shop.latestPlanRequest?.requestedPlan!=="starter").map(action=><button key={action} type="button" disabled={saving} onClick={async()=>{if(saving||!window.confirm(action==="approve"?"Approve this request and activate the requested plan? Payment must be verified separately.":"Decline this request without changing the current plan?"))return;setSaving(true);setError("");try{await apiPatch(`/api/admin/shops/${shopId}`,{reviewUpgrade:action,requestId:shop.latestPlanRequest?.id});const refreshed=await apiGet<ShopDetail>(`/api/admin/shops/${shopId}`);setShop(refreshed);setPlan(refreshed.plan);onChanged();}catch(err){setError(apiErrorMessage(err,"Could not review request. Refresh before retrying."));}finally{setSaving(false);}}} className={`rounded-lg border px-3 py-2 text-sm font-semibold capitalize disabled:opacity-50 ${action==="approve"?"bg-[#800020] text-white":"bg-white text-slate-700"}`}>{action}</button>)}</div>}
            {shop.latestPlanRequest.message && (
              <p className="mt-2 rounded-lg bg-white/70 p-2 text-xs leading-relaxed text-slate-600">{shop.latestPlanRequest.message}</p>
            )}
          </div>
        )}
        {detailTab==="subscription"&&<p className="rounded-xl border bg-white p-4 text-sm">Assigned plan: <strong className="capitalize">{shop.plan}</strong>. To change the assigned plan, open Account.</p>}
        {detailTab==="account"&&<form onSubmit={saveDetails} className="rounded-xl border border-slate-200 bg-white p-4"><h3 className="text-sm font-semibold text-slate-800">Studio settings</h3><div className="mt-3 space-y-3"><label className="block text-xs font-medium text-slate-500">Studio name<input required value={name} onChange={(event) => setName(event.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-[#527564]" /></label><div className="grid grid-cols-2 gap-3"><label className="block text-xs font-medium text-slate-500">Plan<select value={plan} onChange={(event) => setPlan(event.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800"><option value="trial">Trial</option><option value="pro">Pro</option><option value="enterprise">Enterprise</option></select></label><label className="block text-xs font-medium text-slate-500">Currency<input value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} maxLength={3} pattern="[A-Za-z]{3}" title="Use a 3-letter currency code" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm uppercase text-slate-800" /></label></div><div className="flex items-center justify-between border-t border-slate-100 pt-3"><span className="text-xs text-slate-500">Created {formatDate(shop.createdAt)} · /{shop.slug}</span><button type="submit" disabled={saving} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#315B4A] px-3.5 text-xs font-medium text-white hover:bg-[#244638] disabled:opacity-50">{saving && <Loader2 className="size-3.5 animate-spin" />}Save changes</button></div></div></form>}
        {detailTab==="members"&&<SectionCard className="!p-0 overflow-hidden"><div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-semibold text-slate-800">Studio members <span className="ml-1 font-normal text-slate-500">{shop.members.length}</span></h3><input aria-label="Search studio members" placeholder={shop.members.some(member=>!!member.referenceId)?"Search name, ID, email or role":"Search name, email or role"} value={memberQuery} onChange={e=>setMemberQuery(e.target.value)} className="mt-3 w-full rounded-lg border p-2 text-sm"/></div>{shop.members.length ? <div className="divide-y divide-slate-100">{shop.members.filter(m=>[m.fullName,m.email,m.role,m.referenceId].join(" ").toLowerCase().includes(memberQuery.trim().toLowerCase())).map((member) => <div key={member.id} className="flex items-center gap-3 px-4 py-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{initials(member.fullName)}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{member.fullName || "Unnamed member"}</p><p className="truncate text-xs text-slate-500">{member.email}</p>{member.referenceId && <p className="mt-1 select-all break-all font-mono text-xs text-[#800020]">{member.referenceId}</p>}</div><span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] uppercase tracking-wide text-slate-500">{member.role}</span>{canExtendTrial && !shop.suspendedAt && member.email && <button type="button" disabled={recovering} onClick={() => {setRecovery({id:member.id,email:member.email!});setRecoveryNotice("");setRecoveryError("");}} className="min-h-11 shrink-0 rounded-lg border px-2 text-xs font-medium text-[#800020]">Reset by email</button>}</div>)}</div> : <p className="px-4 py-6 text-center text-xs text-slate-500">No members found.</p>}</SectionCard>}
        {detailTab==="overview"&&<SectionCard className="!p-0 overflow-hidden"><div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-semibold text-slate-800">Recent orders <span className="ml-1 font-normal text-slate-500">· {shop.customerCount} customers</span></h3></div>{shop.recentOrders.length ? <div className="divide-y divide-slate-100">{shop.recentOrders.map((order) => <div key={order.id} className="flex items-center gap-3 px-4 py-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{order.garmentDesign || "Untitled order"}</p><p className="truncate text-xs text-slate-500">{order.customerName || "Customer not set"} · {formatDate(order.orderDate)}</p></div><div className="text-right"><p className="text-xs text-slate-500">{order.status}</p>{order.sellingPrice != null && <p className="mt-0.5 text-xs font-medium tabular-nums text-slate-700">{formatCurrency(order.sellingPrice, shop.currency)}</p>}</div></div>)}</div> : <p className="px-4 py-6 text-center text-xs text-slate-500">No orders recorded yet.</p>}</SectionCard>}
      </div>}
    </section>
  </div>;
}

function MiniMetric({ label, value, icon: Icon }: { label: string; value: number; icon: React.ComponentType<{ className?: string }> }) { return <div className="rounded-xl border border-slate-200 bg-white p-3 clean-surface"><div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Icon className="size-3.5" />{label}</div><p className="mt-1.5 font-sans text-xl font-semibold tabular-nums text-slate-800">{value}</p></div>; }
function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("") || "SA"; }

function DelegateHome({ admin, onLogout }: { admin: AdminProfile; onLogout: () => void }) {
  const areas = ADMIN_AREAS.filter((a) => (admin.areas ?? []).includes(a.key) && a.href !== "/admin");
  async function signOut() {
    await fetch("/api/admin-auth/logout", { method: "POST" }).catch(() => undefined);
    onLogout();
  }
  return (
    <main className="min-h-dvh bg-[#FAF4F5] px-4 py-10 sm:px-8 clean-route">
      <div className="mx-auto max-w-2xl">
        <p className="text-xs font-semibold text-[#85563A]">Platform admin</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Welcome, {admin.fullName}</h1>
        <p className="mt-2 text-sm text-slate-500">These are the areas the main administrator has given you.</p>
        <ul className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3">
          {areas.map((a) => (
            <li key={a.key}><a href={a.href} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-[#800020]/40 hover:shadow-md"><span className="block font-semibold text-slate-900">{a.label}</span><span className="mt-1 block text-sm text-slate-500">{a.hint}</span></a></li>
          ))}
          <li><a href="/admin/security" className="block rounded-2xl border border-slate-200 bg-white p-4"><span className="block font-semibold text-slate-900">Account security</span><span className="mt-1 block text-sm text-slate-500">Manage optional two-step verification</span></a></li><li><a href="/admin/team" className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-[#800020]/40 hover:shadow-md"><span className="block font-semibold text-slate-900">My password</span><span className="mt-1 block text-sm text-slate-500">Change your sign-in password</span></a></li>
        </ul>
        {areas.length === 0 && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">No areas have been given to you yet. Ask the main administrator.</p>}
        <button type="button" onClick={signOut} className="mt-8 text-sm font-medium text-[#800020] hover:underline">Sign out</button>
      </div>
    </main>
  );
}
