"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { CleanLoading, CleanError } from "@/components/atelier/clean/WorkspaceUI";
import { Providers } from "@/components/Providers";
import { PlatformExperience } from "@/components/atelier/PlatformExperience";
import { useAuth } from "@/stores/auth";
import { useNav } from "@/stores/nav";
import { setOnSessionExpired } from "@/lib/api";
import { getStudioEntry } from "@/lib/studio-entry";
import { parseAttentionLink } from "@/lib/digest-attention-link";
import { useIdleLogout } from "@/hooks/useIdleLogout";
import { Lock, Crown, Eye } from "lucide-react";
import { toast } from "sonner";
import { FullScreenLoader, StudioIntro } from "./StudioStartup";
import { menuForView, MENU_DEFINITIONS } from "@/lib/menu-config";
import { useMenuSettings } from "@/stores/menu-settings";
import { useRoleAccess } from "@/stores/role-access";
import { getPlanEntitlements, requiredPlanForFeature } from "@/lib/plans";
import { ExportButtons } from "@/components/atelier/ExportButtons";

// Load only the shell required by the verified session state.
const StudioVoiceNavigation = dynamic(() => import("@/components/atelier/StudioVoiceNavigation").then(m => m.StudioVoiceNavigation), {ssr:false});
const AppShell = dynamic(() => import("@/components/atelier/AppShell").then((m) => m.AppShell), { ssr: false, loading: FullScreenLoader });
const PlatformLogin = dynamic(() => import("@/components/atelier/PlatformLogin").then((m) => m.PlatformLogin), { ssr: false, loading: FullScreenLoader });

// Load all views lazily so each is a separate client bundle.
function ViewLoading(){return <div className="p-5"><CleanLoading label="Loading page…"/></div>}

const Dashboard = dynamic(() => import("@/views/Dashboard").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Customers = dynamic(() => import("@/views/Customers").then((m) => m.default), { ssr: false, loading: ViewLoading });
const CustomerProfile = dynamic(() => import("@/views/CustomerProfile").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Orders = dynamic(() => import("@/views/Orders").then((m) => m.default), { ssr: false, loading: ViewLoading });
const OrderDetail = dynamic(() => import("@/views/OrderDetail").then((m) => m.default), { ssr: false, loading: ViewLoading });
const NewOrder = dynamic(() => import("@/views/NewOrder").then((m) => m.default), { ssr: false, loading: ViewLoading });
const ProductionBoard = dynamic(() => import("@/views/ProductionBoard").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Fittings = dynamic(() => import("@/views/Fittings").then((m) => m.default), { ssr: false, loading: ViewLoading });
const StaffWorkspaces = dynamic(() => import("@/views/StaffWorkspaces"), { ssr: false, loading: ViewLoading });
const Tasks = dynamic(() => import("@/views/Tasks").then((m) => m.default), { ssr: false, loading: ViewLoading });
const StyleAssist = dynamic(() => import("@/views/StyleAssist").then((m) => m.default), { ssr: false, loading: ViewLoading });
const QuickQuote = dynamic(() => import("@/views/QuickQuote").then((m) => m.default), { ssr: false, loading: ViewLoading });
const TrueCosting = dynamic(() => import("@/views/TrueCosting").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Team = dynamic(() => import("@/views/Team").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Community = dynamic(() => import("@/views/Community").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Progress = dynamic(() => import("@/views/Progress").then((m) => m.default), { ssr: false, loading: ViewLoading });
const AcademyCurriculumOutlines = dynamic(() => import("@/components/atelier/AcademyCurriculumOutlines").then(m => m.AcademyCurriculumOutlines), { ssr: false, loading: ViewLoading });
const Curriculum = dynamic(() => import("@/views/Curriculum").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Portfolio = dynamic(() => import("@/views/Portfolio").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Certificate = dynamic(() => import("@/views/Certificate").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Messages = dynamic(() => import("@/views/Messages").then((m) => m.default), { ssr: false, loading: ViewLoading });
const MyJobs = dynamic(() => import("@/views/MyJobs").then((m) => m.default), { ssr: false, loading: ViewLoading });
const StudioHandbook = dynamic(() => import("@/views/StudioHandbook"), { ssr: false, loading: ViewLoading });
const Settings = dynamic(() => import("@/views/Settings").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Webinars = dynamic(() => import("@/views/Webinars").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Payments = dynamic(() => import("@/views/Payments").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Projection = dynamic(() => import("@/views/Projection").then((m) => m.default), { ssr: false, loading: ViewLoading });
const AccraRuns = dynamic(() => import("@/views/AccraRuns").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Assets = dynamic(() => import("@/views/Assets").then((m) => m.default), { ssr: false, loading: ViewLoading });
const Contacts = dynamic(() => import("@/views/Contacts").then((m) => m.default), { ssr: false, loading: ViewLoading });
const AssetRegister = dynamic(() => import("@/views/AssetRegister").then((m) => m.default), { ssr: false, loading: ViewLoading });
const UserProfile = dynamic(() => import("@/views/UserProfile").then((m) => m.default), { ssr: false, loading: ViewLoading });

const ReadyToWearManager = dynamic(() => import("@/components/shop/ReadyToWearManager"), { ssr: false, loading: ViewLoading });
function StudioShop(){const user=useAuth(s=>s.user);return user?.role==="madam" && user.shopId ? <ReadyToWearManager shopId={user.shopId} embedded/> : <p className="p-6">Only the studio owner can manage products.</p>;}

function CurrentView() {
  const { view } = useNav();
  const { enabled: enabledMenus, modes, error: menuError, load } = useMenuSettings();
  const roleAccess = useRoleAccess((state) => state.data);
  const menuKey = menuForView(view);
  const roleCell = menuKey ? roleAccess?.access[menuKey] : undefined;
  const menu = menuKey ? MENU_DEFINITIONS.find((item) => item.key === menuKey) : undefined;
  if (menuKey && enabledMenus?.[menuKey] === false) {
    return (
      <div className="mx-auto w-full max-w-lg p-5 md:p-8">
        <div className="rounded-2xl border border-[#E6D4D8] bg-white p-7 text-center shadow-sm sm:p-9 clean-surface">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#650019]/10 text-[#650019]">
            <Lock className="size-5" />
          </span>
          <h2 className="mt-5 font-sans text-2xl font-semibold text-[#3B0010]">
            {menu?.label ?? "This feature"} is unavailable
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-stone-500">
            {modes?.[menuKey] === "platform-disabled" ? "This feature is disabled by the platform administrator." : modes?.[menuKey] === "academy-disabled" ? "Academy access is not enabled for this studio. Ask your studio owner about access." : "This feature is not currently available for your studio. Refresh access or contact your administrator."}
          </p>
        </div>
      </div>
    );
  }
  if (menuKey && roleCell && !roleCell.view) {
    return (
      <div className="mx-auto w-full max-w-lg p-5 md:p-8">
        <div className="rounded-2xl border border-[#E6D4D8] bg-white p-7 text-center shadow-sm sm:p-9 clean-surface">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#650019]/10 text-[#650019]"><Lock className="size-5" /></span>
          <h2 className="mt-5 font-sans text-2xl font-semibold text-[#3B0010]">You do not have access to {menu?.label ?? "this page"}</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-stone-500">Your role cannot open this page. If you need it, ask the studio owner.</p>
        </div>
      </div>
    );
  }
  if (menuKey === "curriculum" && !enabledMenus) {
    return <div className="p-5">{menuError ? <CleanError title="Could not check Academy access" retry={() => void load()}/> : <CleanLoading label="Checking Academy access…"/>}</div>;
  }
  if (menuKey === "curriculum" && modes?.curriculum === "academy-outline") return <AcademyCurriculumOutlines />;
  return (
    <>
      {menuKey && roleCell && !roleCell.edit && (
        <div role="status" className="border-b border-[#E6D4D8] bg-[#FBF1F3] px-4 py-3 text-sm text-[#650019] md:px-8">
          <div className="mx-auto flex max-w-[1400px] items-center gap-3"><Eye className="size-4 shrink-0" /><p>Your role can view this page but not change it.</p></div>
        </div>
      )}
      <ViewOnlyBanner menuKey={menuKey} />
      <ViewSwitch view={view} />
    </>
  );
}

/** Shown above any tool that is view-only for this studio (unpaid trial, or outside its plan). */
function ViewOnlyBanner({ menuKey }: { menuKey: ReturnType<typeof menuForView> }) {
  const { go } = useNav();
  const user = useAuth((state) => state.user);
  const academyPaidUntil = useMenuSettings(s => s.academyPaidUntil);
  if (!menuKey || !user?.shop) return null;
  const access = getPlanEntitlements(user.shop.plan, user.shop.trial_ends_at, new Date(), academyPaidUntil);
  if (access.canWrite(menuKey)) return null;
  const plan = requiredPlanForFeature(menuKey) === "pro" ? "Pro" : "Enterprise";
  return (
    <div role="status" className="border-b border-[#E6D4D8] bg-[#FBF1F3] px-4 py-3 md:px-8">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#650019]">
        <Eye className="size-4 shrink-0" />
        <p className="min-w-0 flex-1">
          {access.trialExpired
            ? "Your trial has ended, so this studio is view-only. Everything you entered is kept."
            : `This tool is on the ${plan} plan. You can view what you entered; new entries are paused.`}
        </p>
        <ExportButtons compact />
        {user.role === "madam" && (
          <button type="button" onClick={() => go("settings")} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#650019] px-3 text-xs font-semibold text-white hover:bg-[#4A0010]">
            <Crown className="size-3.5" /> Choose a plan
          </button>
        )}
      </div>
    </div>
  );
}

function ViewSwitch({ view }: { view: ReturnType<typeof useNav.getState>["view"] }) {
  switch (view) {
    case "ready-to-wear": return <StudioShop />;
    case "dashboard": return <Dashboard />;
    case "customers": return <Customers />;
    case "customer": return <CustomerProfile />;
    case "orders": return <GuardView view="orders"><Orders /></GuardView>;
    case "order": return <GuardView view="orders"><OrderDetail /></GuardView>;
    case "new-order": return <GuardView view="orders"><NewOrder /></GuardView>;
    case "board": return <GuardView view="board"><ProductionBoard /></GuardView>;
    case "fittings": return <Fittings />;
    case "tasks": return <Tasks />;
    case "staff-workspaces": return <StaffWorkspaces />;
    case "style-assist": return <StyleAssist />;
    case "quote": return <QuickQuote />;
    case "costing": return <TrueCosting />;
    case "payments": return <Payments />;
    case "webinars": return <Webinars />;
    case "projection": return <Projection />;
    case "accra-runs": return <AccraRuns />;
    case "assets": return <Assets />;
    case "contacts": return <Contacts />;
    case "asset-register": return <AssetRegister />;
    case "team": return <Team />;
    case "community": return <Community />;
    case "progress": return <Progress />;
    case "curriculum": return <Curriculum />;
    case "portfolio": return <Portfolio />;
    case "certificate": return <Certificate />;
    case "messages": return <Messages />;
    case "my-jobs": return <MyJobs />;
    case "about-studio": return <StudioHandbook key="about" section="about" />;
    case "studio-sop": return <StudioHandbook key="sop" section="sop" />;
    case "settings": return <Settings />;
    case "profile": return <UserProfile />;
    default: return <Dashboard />;
  }
}

function GuardView({ view, children }: { view: "orders" | "board"; children: React.ReactNode }) {
  const { user } = useAuth();
  const { go } = useNav();
  const isTrainee = user?.role === "trainee";
  const access=useRoleAccess(s=>s.data);
  const permitted=access ? access.access[view]?.view===true : view==="orders" ? user?.canAccessOrders : user?.canAccessBoard;
  if (isTrainee && !permitted) {
    return (
      <div className="p-5 md:p-8 max-w-md mx-auto w-full">
        <div className="surface-premium border border-[#EADDE0] rounded-lg elevate-sm p-8 text-center">
          <div className="w-14 h-14 rounded-full bg-[#800020]/8 flex items-center justify-center mx-auto mb-4"><Lock className="w-6 h-6 text-[#800020]" /></div>
          <h2 className="font-sans text-xl font-semibold text-[#2F151B]">Access not yet granted</h2>
          <p className="text-sm text-stone-500 mt-2 leading-relaxed">Your trainer hasn&apos;t granted you access to {view === "orders" ? "Orders" : "the Production Board"} yet. Once they feel you&apos;re ready, they&apos;ll unlock it for you.</p>
          <button onClick={() => go("dashboard")} className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-[#800020] text-white text-sm font-medium rounded-md hover:bg-[#650019] transition">Back to dashboard</button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

function AuthGate({ release, voiceNavigationEnabled }: { release: string | null; voiceNavigationEnabled: boolean }) {
  const { status, hydrate, user } = useAuth();
  const [introDismissed, setIntroDismissed] = useState(false);
  const [entry, setEntry] = useState<ReturnType<typeof getStudioEntry> | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const nextEntry = getStudioEntry(url.pathname, url.search);
    if (nextEntry.mode === "register" && url.pathname.replace(/\/$/, "") !== "/studio/register") {
      url.pathname = "/studio/register";
      url.searchParams.delete("mode");
      window.location.replace(url.pathname + url.search + url.hash);
      return;
    }
    setEntry(nextEntry);
  }, []);
  useEffect(() => {
    if (status === "authenticated") {
      setIntroDismissed(true);
      if (entry?.mode === "register") window.location.replace("/app");
    }
  }, [status, entry]);
  useEffect(() => {
    if (status === "loading") return;
    const url = new URL(window.location.href);
    const result = url.searchParams.get("signin");
    if (!result || !["linked", "signed-in", "failed", "mfa-required"].includes(result)) return;
    url.searchParams.delete("signin");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    setIntroDismissed(true);
    if (result === "linked" && status === "authenticated") {
      useNav.getState().go("profile");
      toast.success("Google connected.");
    } else if (result === "failed") {
      toast.error("Google sign-in could not be completed. Use your password or try again.");
    }
  }, [status]);
  // Resolve email fragments only after authentication, and never change
  // studios or grant permissions. Existing API and view guards remain in force.
  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    const openAttention = () => {
      const target = parseAttentionLink(window.location.hash);
      if (!target) return;
      if (user.role !== "madam" || user.shopId !== target.shopId) {
        toast.info("Switch to the studio that received this alert, then reopen the link.");
        return;
      }
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      useNav.getState().go(target.kind === "order" ? "order" : target.kind === "fitting" ? "fittings" : "tasks",
        { id: target.id, params: { attention: "1" } });
    };
    openAttention();
    window.addEventListener("hashchange", openAttention);
    return () => window.removeEventListener("hashchange", openAttention);
  }, [status, user]);
  // QR labels never carry credentials or public data; a signed-in user may
  // only resolve the inventory record through the existing scoped API.
  useEffect(()=>{
    if(status!=="authenticated"||!user)return;
    const openStock=()=>{
      const match=window.location.hash.match(/^#stock=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
      if(!match)return;
      window.history.replaceState(null,"",window.location.pathname+window.location.search);
      useNav.getState().go("assets",{id:match[1]});
    };
    openStock();window.addEventListener("hashchange",openStock);return()=>window.removeEventListener("hashchange",openStock);
  },[status,user]);
  useIdleLogout(status === "authenticated");

  useEffect(() => {
    if (status === "loading") hydrate();
  }, [status, hydrate]);

  useEffect(() => {
    setOnSessionExpired(() => {
      const current = useAuth.getState();
      if (current.status !== "authenticated") return;
      // A protected API rejected the session. Hide protected views immediately.
      useAuth.setState({ user: null, status: "unauthenticated" });
    });
  }, [hydrate]);

  // Load only the active view. Background module downloads compete with the
  // dashboard on mobile connections; navigation retains its lazy imports.

  if (!entry || status === "loading" || (status === "authenticated" && entry.mode === "register")) return <FullScreenLoader />;
  if (status === "unauthenticated") return entry.showIntro && !introDismissed
    ? <StudioIntro onContinue={() => setIntroDismissed(true)} />
    : <PlatformLogin initialMode={entry.mode} />;
  return <AppShell release={release} assistant={voiceNavigationEnabled ? <StudioVoiceNavigation /> : undefined}><CurrentView /></AppShell>;
}

export default function StudioEntry({ release, voiceNavigationEnabled }: { release: string | null; voiceNavigationEnabled: boolean }) {
  return (
    <PlatformExperience>
      <Providers><AuthGate release={release} voiceNavigationEnabled={voiceNavigationEnabled} /></Providers>
    </PlatformExperience>
  );
}
