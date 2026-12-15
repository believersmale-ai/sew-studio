"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoleAccess } from "@/stores/role-access";
import { useMenuSettings } from "@/stores/menu-settings";
import type { MenuKey } from "@/lib/menu-config";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  Plus,
  CalendarDays,
  AlertCircle,
  ChevronRight,
  Sparkles,
  TrendingUp,
  Check,
  Wallet,
  ArrowRight,
  ClipboardList,
  PackageCheck,
  CircleDollarSign,
  Coins,
  Timer,
  UserCheck,
  GraduationCap,
  Scissors,
  MessageSquare,
  ShoppingBag,
} from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPost } from "@/lib/api";
import {
  formatCurrency,
  formatDate,
  shortDate,
  isWithinDays,
  isOverdue,
  ORDER_STATUSES,
  ACTIVE_STATUSES,
  ENTRY_SOURCES,
  orderTrueCost,
} from "@/lib/format";
import type {
  Order,
  Payment,
  Fitting,
  Task,
  User,
  Customer,
  Settings,
  StyleConcept,
  TrainingLog,
  CommunityPost,
} from "@/lib/types";
import { useNav } from "@/stores/nav";
import { useRole } from "@/stores/role";
import { useAuth } from "@/stores/auth";
import { FirstSteps } from "@/components/atelier/FirstSteps";

import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { PremiumMetric } from "@/components/atelier/PremiumMetric";
import { AnimatedNumber } from "@/components/atelier/AnimatedNumber";
import {
  EmptyState,
  SkeletonCard,
  SkeletonList,
} from "@/components/atelier/EmptyState";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { StatusBadge } from "@/components/atelier/StatusBadge";

interface DashboardData {
  orders: Order[];
  payments: Payment[];
  fittings: Fitting[];
  tasks: Task[];
  users: User[];
  customers: Customer[];
  settings: Settings | null;
  styleConcepts: StyleConcept[];
}

/* ---------- local helpers ---------- */

function paymentTotalsByOrder(payments: Payment[]) {
  const totals = new Map<string, number>();
  for (const p of payments) {
    totals.set(p.orderId, (totals.get(p.orderId) ?? 0) + (Number(p.amount) || 0));
  }
  return totals;
}

function orderCostTotal(order: Order, settings?: Settings | null) {
  return orderTrueCost(order, settings);
}

function sameDay(d: string | Date | null | undefined, ref: Date) { return !!d && new Date(d).toDateString()===ref.toDateString(); }

function sameMonth(d: string | Date | null | undefined, ref: Date) {
  if (!d) return false;
  const x = new Date(d);
  if (isNaN(x.getTime())) return false;
  return x.getMonth() === ref.getMonth() && x.getFullYear() === ref.getFullYear();
}

/** Build last `months` monthly buckets from a flat array using extractor fns. */
function monthlyBuckets<T>(
  items: T[],
  getDate: (x: T) => string | Date | null | undefined,
  getValue: (x: T) => number,
  months = 6
) {
  const now = new Date();
  const buckets: { key: string; label: string; total: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: d.toLocaleDateString("en-GB", { month: "short" }),
      total: 0,
    });
  }
  for (const item of items) {
    const dRaw = getDate(item);
    if (!dRaw) continue;
    const d = new Date(dRaw);
    if (isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const b = buckets.find((x) => x.key === key);
    if (b) b.total += Number(getValue(item)) || 0;
  }
  return buckets;
}

const ACTIVE = ACTIVE_STATUSES as readonly string[];

/** Status category → text color class for the pipeline tile count. */
const STATUS_CATEGORY_COLOR: Record<string, string> = {
  Enquiry: "text-stone-700",
  Quoted: "text-stone-700",
  Consultation: "text-stone-700",
  Confirmed: "text-[#650019]",
  "Deposit Paid": "text-[#650019]",
  "In Production": "text-[#794652]",
  Fitting: "text-[#8A5A2B]",
  Alterations: "text-[#8A5A2B]",
  Ready: "text-[#4A6B53]",
  "Collected/Delivered": "text-[#4A6B53]",
  Completed: "text-[#4A6B53]",
};

/* ---------- gradient avatar palette ---------- */
const AVATAR_GRADIENTS = [
  "from-[#800020] to-[#800020]",
  "from-[#583F45] to-[#583F45]",
  "from-[#8a5a2b] to-[#8a5a2b]",
  "from-[#4d6b4a] to-[#4d6b4a]",
  "from-[#5F464C] to-[#5F464C]",
  "from-[#6a404a] to-[#6a404a]",
];

function avatarGradient(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++)
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

/* ---------- main view ---------- */

export default function Dashboard() {
  const { user } = useAuth();
  const { isTrainee } = useRole();

  // Trainee gets a focused apprenticeship dashboard.
  if (user && isTrainee()) {
    return <TraineeDashboard userId={user.id} />;
  }
  return <MainDashboard />;
}

function MainDashboard() {
  const { go } = useNav();
  const { user } = useAuth();
  const {
    isStaff,
    isOwner,
    isTrainer,
    canCreateOrders,
  } = useRole();
  // The "workbench" view applies to staff, trainee-fallback (never reached
  // here because trainee returns early above) and trainers. Only the owner
  // (madam) sees the full atelier overview with money + business health.
  const staff = isStaff() || isTrainer();
  const owner = isOwner();
  const enabledMenus = useMenuSettings((s) => s.enabled);
  const trainer = isTrainer();
  const roleAccess = useRoleAccess(s=>s.data);
  const [assistantFilter,setAssistantFilter]=useState("all");

  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState("All");
  const [priorityFilter,setPriorityFilter]=useState("all");
  const [insights, setInsights] = useState<string[] | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);

  const { data, isLoading, isError, refetch, isFetching, dataUpdatedAt } = useQuery<DashboardData>({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<DashboardData>("/api/dashboard"),
    retry: 1,
    refetchOnMount: true,
  });

  const m = useMemo(() => {
    if (!data) return null;
    const { orders, payments, fittings, tasks, users, customers, settings } = data;
    const now = new Date();
    const configuredThreshold = Number(settings?.outstandingBalanceAlertThreshold ?? 2000);
    const outstandingAlertThreshold = Number.isFinite(configuredThreshold) && configuredThreshold >= 0 ? configuredThreshold : 2000;
    const staffCapacity = Math.max(1, Number(settings?.typicalActiveOrdersPerStaff) || 4);

    const salesThisMonth = orders
      .filter((o) => sameMonth(o.orderDate, now))
      .reduce((s, o) => s + (Number(o.sellingPrice) || 0), 0);

    const receivedThisMonth = payments
      .filter((p) => sameMonth(p.date, now))
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);

    const paidByOrder = paymentTotalsByOrder(payments);
    const outstanding = orders
      .reduce((s, o) => {
        const paid = paidByOrder.get(o.id) ?? 0;
        return s + Math.max(0, (Number(o.sellingPrice) || 0) - paid);
      }, 0);

    const profit = orders.reduce(
      (s, o) => s + (Number(o.sellingPrice) || 0) - orderCostTotal(o, settings),
      0
    );

    const activeOrders = orders.filter((o) => ACTIVE.includes(o.status));

    const statusCounts = ORDER_STATUSES.map((s) => ({
      status: s,
      count: orders.filter((o) => o.status === s).length,
    }));

    const scheduledFittings = fittings.filter(f=>f.status==="Scheduled" && !isOverdue(f.date));
    const upcomingFittings = scheduledFittings
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 5);

    const overdueTasks = tasks.filter(
      (t) => t.status !== "Done" && isOverdue(t.dueDate)
    );
    const openTasks = tasks.filter((t) => t.status !== "Done");
    const readyOrders = orders.filter((o) => o.status === "Ready");
    const overdueOrders=orders.filter(o=>o.status!=="Completed"&&o.status!=="Collected/Delivered"&&isOverdue(o.deliveryDate));
    const dueSoon = orders.filter(
      (o) =>
        o.status !== "Completed" &&
        o.status !== "Collected/Delivered" &&
        !!o.deliveryDate && !isOverdue(o.deliveryDate) && (isWithinDays(o.deliveryDate, 7) || sameDay(o.deliveryDate,now))
    );

    const ordersByStaff = new Map<string, number>();
    const tasksByStaff = new Map<string, number>();
    for (const o of activeOrders) {
      if (o.assignedStaffId) ordersByStaff.set(o.assignedStaffId, (ordersByStaff.get(o.assignedStaffId) ?? 0) + 1);
    }
    for (const t of openTasks) {
      if (t.staffId) tasksByStaff.set(t.staffId, (tasksByStaff.get(t.staffId) ?? 0) + 1);
    }
    const staffWorkload = (users || []).map((u) => {
      const activeOrders = ordersByStaff.get(u.id) ?? 0;
      return {
        user: u,
        openTasks: tasksByStaff.get(u.id) ?? 0,
        activeOrders,
        capacityPct: Math.min(100, Math.round((activeOrders / staffCapacity) * 100)),
        overCapacity: activeOrders > staffCapacity,
      };
    });

    const margins = orders.map(
      (o) => (Number(o.sellingPrice) || 0) - orderCostTotal(o, settings)
    );
    const avgMargin =
      margins.length > 0
        ? margins.reduce((a, b) => a + b, 0) / margins.length
        : 0;

    const healthStatus =
      outstanding > outstandingAlertThreshold || overdueTasks.length > 3 || overdueOrders.length > 0
        ? "At Risk"
        : outstanding > outstandingAlertThreshold * 0.4 || overdueTasks.length > 0
        ? "Needs Attention"
        : "On Track";

    const incomeSeries = monthlyBuckets(
      payments,
      (p) => p.date,
      (p) => Number(p.amount) || 0,
      6
    );
    const salesSeries = monthlyBuckets(
      orders,
      (o) => o.orderDate,
      (o) => Number(o.sellingPrice) || 0,
      6
    );
    const totalReceived6m = incomeSeries.reduce((s, x) => s + x.total, 0);

    const salesSpark = salesSeries.map((b) => b.total);
    const paymentsSpark = incomeSeries.map((b) => b.total);

    const prevMonthIdx = incomeSeries.length - 2;
    const prevReceived = prevMonthIdx >= 0 ? incomeSeries[prevMonthIdx].total : 0;
    const receivedTrend =
      receivedThisMonth > prevReceived
        ? "up"
        : receivedThisMonth < prevReceived && prevReceived > 0
        ? "down"
        : "flat";
    const receivedTrendLabel =
      prevReceived > 0
        ? `${Math.round(
            ((receivedThisMonth - prevReceived) / prevReceived) * 100
          )}% vs prior full month`
        : "No prior-month comparison";

    /* ----- Needs Attention items ----- */
    const attentionItems: string[] = [];
    if(overdueOrders.length) attentionItems.push(`${overdueOrders.length} overdue deliveries — review production deadlines.`);
    dueSoon.sort((a,b)=>new Date(a.deliveryDate!).getTime()-new Date(b.deliveryDate!).getTime()).slice(0, 3).forEach((o) => {
      attentionItems.push(
        `“${(o.garmentDesign || "Untitled garment").slice(0, 36)}” is due ${shortDate(
          o.deliveryDate
        )} — confirm progress with the customer.`
      );
    });
    if (overdueTasks.length > 0) {
      attentionItems.push(
        `${overdueTasks.length} overdue task${
          overdueTasks.length > 1 ? "s" : ""
        } need attention — review on the Production Board.`
      );
    }
    if (readyOrders.length > 0) {
      attentionItems.push(
        `${readyOrders.length} order${
          readyOrders.length > 1 ? "s are" : " is"
        } Ready and awaiting collection.`
      );
    }
    const enquiryCount = orders.filter((o) => o.status === "Enquiry").length;
    if (enquiryCount > 3) {
      attentionItems.push(
        `${enquiryCount} enquiries are still open — follow up to convert them into confirmed orders.`
      );
    }
    const quotedCount = orders.filter((o) => o.status === "Quoted").length;
    if (quotedCount > 2) {
      attentionItems.push(
        `${quotedCount} quotes sent are awaiting a deposit — nudge the clients.`
      );
    }
    if (outstanding > outstandingAlertThreshold) {
      attentionItems.unshift(
        `Outstanding balance is ${formatCurrency(outstanding)} — above your ${formatCurrency(
          outstandingAlertThreshold
        )} alert threshold. Review unpaid balances.`
      );
    }
    const overCapacityStaff = staffWorkload.filter((w) => w.overCapacity);
    if (overCapacityStaff.length > 0) {
      attentionItems.unshift(
        `${overCapacityStaff.length} staff member${
          overCapacityStaff.length > 1 ? "s are" : " is"
        } over typical capacity (${staffCapacity} active orders) — consider reassigning work.`
      );
    }
    if (attentionItems.length === 0) {
      attentionItems.push(
        "Nothing pressing — the studio is in good shape today."
      );
    }

    return {
      salesThisMonth,
      receivedThisMonth,
      outstanding,
      outstandingAlertThreshold,
      outstandingOverThreshold: outstanding > outstandingAlertThreshold,
      staffCapacity,
      profit,
      activeOrders,
      statusCounts,
      upcomingFittings,
      staffWorkload,
      avgMargin,
      healthStatus,
      overdueTaskCount: overdueTasks.length,
      openTasks,
      readyOrders,
      incomeSeries,
      salesSpark,
      paymentsSpark,
      receivedTrend,
      receivedTrendLabel,
      totalReceived6m,
      attentionItems: attentionItems.slice(0, 6),
      orders,
      customers,
      upcomingFittingsCount: scheduledFittings.length,
      overdueOrdersCount: overdueOrders.length,
      dueSoonCount: dueSoon.length,
    };
  }, [data]);

  /* ----- AI Trend Suggestions ----- */
  const generateInsights = async () => {
    if (!m || !owner || insightsLoading) return;
    setInsightsLoading(true);
    try {
      const statusBreakdown: Record<string, number> = {};
      ORDER_STATUSES.forEach((s) => {
        statusBreakdown[s] = m.orders.filter((o) => o.status === s).length;
      });
      const customerSources: Record<string, number> = {};
      ENTRY_SOURCES.forEach((s) => {
        customerSources[s] = m.customers.filter((c) => c.entrySource === s).length;
      });
      const payload = {
        orderCount: m.orders.length,
        totalSales: m.orders.reduce(
          (s, o) => s + (Number(o.sellingPrice) || 0),
          0
        ),
        outstanding: m.outstanding,
        statusBreakdown,
        paymentsThisMonth: m.receivedThisMonth,
        upcomingFittings: m.upcomingFittingsCount,
        customerSources,
      };
      const res = await apiPost<{ suggestions: string[] }>(
        "/api/insights/trends",
        payload
      );
      setInsights(res.suggestions || []);
      if (!res.suggestions || res.suggestions.length === 0) {
        toast("No suggestions returned — try again later.");
      } else {
        toast.success(`${res.suggestions.length} insights generated.`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to generate insights.";
      toast.error(msg);
    } finally {
      setInsightsLoading(false);
    }
  };

  /* ----- loading + error guards ----- */
  if (isLoading || (!m && !isError)) {
    return (
      <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:px-6 lg:pt-5 max-w-[1400px] mx-auto w-full min-w-0">
        <div className="mb-8">
          <div className="h-3 w-32 shimmer rounded mb-3" />
          <div className="h-9 w-72 shimmer rounded mb-3" />
          <div className="h-3 w-80 shimmer rounded" />
        </div>
        {owner && (
          <div className="grid grid-cols-2 gap-2 mb-4 @min-[880px]:grid-cols-4 @min-[880px]:gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-3 xl:items-start gap-4">
          <div className="xl:col-span-2 flex flex-col gap-4">
            <SkeletonCard />
            <SkeletonList rows={3} />
          </div>
          <SkeletonCard />
        </div>
      </div>
    );
  }

  if (isError || !m) {
    return (
      <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:px-6 lg:pt-5 max-w-[1400px] mx-auto w-full min-w-0">
        <SectionCard title="Could not load dashboard">
          <EmptyState
            icon={AlertCircle}
            title="Dashboard unavailable"
            description="We couldn't fetch the studio overview. Please refresh the page to try again."
            action={
              <PremiumButton
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
              >
                Retry
              </PremiumButton>
            }
          />
        </SectionCard>
      </div>
    );
  }

  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // First-steps state: derived from the studio's real data, so it ticks off
  // by itself as the owner works.
  const firstStepsProps = {
    customersCount: m.customers.length,
    ordersCount: m.orders.length,
    hasPayment: data ? data.payments.length > 0 : false,
    hasMovedOrder: m.orders.some((o) => o.status !== "Enquiry"),
    firstOrderId: m.orders[0]?.id ?? null,
    go,
  };
  const firstStepsDone =
    firstStepsProps.customersCount > 0 &&
    firstStepsProps.ordersCount > 0 &&
    firstStepsProps.hasPayment &&
    firstStepsProps.hasMovedOrder;

  // A studio with no orders yet sees only the basics. The full dashboard
  // appears as soon as the first order exists.
  if (owner && m.orders.length === 0) {
    return (
      <div className="px-4 pb-6 pt-4 sm:px-6 lg:px-8 lg:pt-5 max-w-[860px] mx-auto w-full">
        <PageHeader
          eyebrow={`Welcome · ${today}`}
          eyebrowIcon={CalendarDays}
          title={data?.settings?.studioName || user?.shop?.name || "Your Studio"}
          subtitle="Set up your studio."
        />
        <FirstSteps {...firstStepsProps} className="animate-fade-in-up motion-reduce:animate-none" />
      </div>
    );
  }

  const healthPillClass =
    m.healthStatus === "On Track"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : m.healthStatus === "Needs Attention"
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-[#800020]/10 text-[#800020] border-[#800020]/30";
  const healthDotClass =
    m.healthStatus === "On Track"
      ? "bg-emerald-500"
      : m.healthStatus === "Needs Attention"
      ? "bg-amber-500"
      : "bg-[#800020]";

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:px-6 lg:pt-5 max-w-[1400px] mx-auto w-full min-w-0">
      {/* ---------- PageHeader ---------- */}
      <PageHeader
        eyebrow={`Atelier overview · ${today}`}
        eyebrowIcon={CalendarDays}
        title={
          owner
            ? (data?.settings?.studioName || user?.shop?.name || "Your Studio")
            : trainer
            ? "Mentor's Workbench"
            : "Your Workbench"
        }
        actions={
          canCreateOrders() && !owner ? (
            <PremiumButton
              variant="primary"
              size="md"
              onClick={() => go(m.customers.length > 0 ? "new-order" : "customers")}
            >
              <Plus className="w-4 h-4" />
              {m.customers.length > 0 ? "Create an order" : "Add a customer"}
            </PremiumButton>
          ) : undefined
        }
      />

      {owner && !firstStepsDone && (
        <FirstSteps {...firstStepsProps} className="mb-4 animate-fade-in-up motion-reduce:animate-none" />
      )}

      {owner && (
        <section aria-label="Business overview" className="mb-4 rounded-3xl bg-[#580F2B] p-5 text-white shadow-lg sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#E5C488]">Payments received this month</p>
            <span className="rounded-full border border-white/25 px-3 py-1 text-xs">{m.healthStatus}</span>
          </div>
          <p className="mt-2 break-words text-3xl font-semibold tabular-nums sm:text-4xl">{formatCurrency(m.receivedThisMonth)}</p>
          {enabledMenus?.payments !== false && <button type="button" onClick={()=>go("payments")} className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#F6D98A]">View payments <ChevronRight className="size-4" aria-hidden="true"/></button>}
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/20 pt-4">
            <div className="min-w-0"><p className="text-xs text-[#E5C488]">Outstanding balance</p><p className="mt-1 break-words text-lg font-semibold tabular-nums">{formatCurrency(m.outstanding)}</p></div>
            <div className="min-w-0"><p className="text-xs text-[#E5C488]">Active orders</p><p className="mt-1 text-lg font-semibold tabular-nums">{m.activeOrders.length}</p></div>
          </div>
        </section>
      )}
      {owner && (
        <section aria-label="Action centre" className="mb-4 rounded-2xl border border-[#EADDE0] bg-white p-4">
          <h2 className="mb-3 font-semibold text-[#351823]">Action centre</h2>
          <div className="grid gap-2">
            {([
              {key:"orders",label:"Overdue deliveries",count:m.overdueOrdersCount,icon:AlertCircle},
              {key:"orders",label:"Due within 7 days",count:m.dueSoonCount,icon:Timer},
              {key:"fittings",label:"Upcoming fittings",count:m.upcomingFittingsCount,icon:CalendarDays},
              {key:"tasks",label:"Overdue tasks",count:m.overdueTaskCount,icon:ClipboardList},
            ] as const).filter(item=>enabledMenus?.[item.key]!==false).map(({key,label,count,icon:Icon})=>(
              <button key={label} type="button" onClick={()=>go(key==="fittings"||key==="tasks"?"board":key)} className="flex min-h-12 items-center gap-3 rounded-xl bg-[#FCF8F9] px-3 text-left text-sm text-[#351823] focus-visible:ring-2 focus-visible:ring-[#C9972B]">
                <Icon className="size-5 shrink-0 text-[#580F2B]" aria-hidden="true"/>
                <span className="flex-1">{label}</span><span className="font-semibold tabular-nums">{count}</span><ChevronRight className="size-4 shrink-0" aria-hidden="true"/>
              </button>
            ))}
          </div>
        </section>
      )}

      {owner&&<section aria-label="Smart assistant" className="mb-5 rounded-xl border border-[#EADDE0] bg-white p-4 sm:p-5">
        <div className="flex items-center gap-3"><Sparkles className="size-5 text-[#800020]"/><div><h2 className="font-display text-lg font-semibold text-[#4C0920]">Studio Smart Assistant</h2><p className="text-xs text-stone-600">Live recommendations from your recorded studio activity</p></div></div>
        {(()=>{const items: {key:MenuKey;label:string;detail:string;count:number;group:string;action:()=>void}[]=[
          {key:"orders",label:"Overdue deliveries",detail:"Review deadlines and confirm production progress.",count:m.overdueOrdersCount,group:"urgent",action:()=>go("orders")},
          {key:"tasks",label:"Overdue tasks",detail:"Review unfinished tasks and responsibilities.",count:m.overdueTaskCount,group:"urgent",action:()=>go("tasks")},
          {key:"orders",label:"Deliveries due within seven days",detail:"Confirm readiness and customer commitments.",count:m.dueSoonCount,group:"upcoming",action:()=>go("orders")},
          {key:"fittings",label:"Upcoming fittings",detail:"Review appointments and prepare garments.",count:m.upcomingFittingsCount,group:"upcoming",action:()=>go("board")},
          {key:"payments",label:"Outstanding balance above threshold",detail:formatCurrency(m.outstanding,data?.settings?.currency||"GHS")+" recorded outstanding. Review balances before contacting customers.",count:m.outstandingOverThreshold?1:0,group:"finance",action:()=>go("payments")},
          {key:"orders",label:"Ready for collection",detail:"Confirm collection arrangements with customers.",count:m.readyOrders.length,group:"upcoming",action:()=>go("orders")}
        ];const visible=items.filter(i=>i.count>0&&enabledMenus?.[i.key]!==false&&roleAccess?.access[i.key]?.view!==false);const shown=visible.filter(i=>assistantFilter==="all"||i.group===assistantFilter);return <><div role="group" aria-label="Recommendation category" className="my-3 flex flex-wrap gap-2">{["all","urgent","upcoming","finance"].map(k=><button key={k} type="button" aria-pressed={assistantFilter===k} onClick={()=>setAssistantFilter(k)} className={`rounded-md border px-3 py-2 text-xs capitalize ${assistantFilter===k?"bg-[#800020] text-white":"bg-white text-[#800020]"}`}>{k} · {visible.filter(i=>k==="all"||i.group===k).length}</button>)}</div><div className="grid gap-2 sm:grid-cols-2" aria-live="polite">{shown.map(i=><button key={i.label} type="button" onClick={i.action} className="flex items-center gap-3 rounded-lg border p-3 text-left hover:bg-[#FCF8F9]"><span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#F4E6EB] font-semibold text-[#800020]">{i.count}</span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{i.label}</span><span className="block text-xs text-stone-600">{i.detail}</span></span><ChevronRight className="size-4 shrink-0"/></button>)}{!shown.length&&<p className="py-3 text-sm text-stone-500">No matching recommendations from the available records.</p>}</div></>})()}
        <p className="mt-3 text-xs text-stone-500">Rule-based guidance, not automated messages or background reminders. Review records before taking action.</p>
      </section>}

      {/* ---------- Atelier quick actions ---------- */}
      {owner && (
        <section aria-label="Quick actions" className="mb-5 rounded-2xl border border-[#EADDE0] bg-white p-4 shadow-sm md:p-5 animate-fade-in-up motion-reduce:animate-none">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="mt-1 font-display text-lg font-semibold text-[#3B0010]">Quick actions</h2>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 @min-[620px]:grid-cols-4">
            {(() => {
              // The highlighted action is the next sensible step for this studio.
              const noCustomers = m.customers.length === 0;
              const noOrders = m.orders.length === 0;
              const bookFitting = () => {
                if (noOrders) {
                  toast("Fittings are booked from an order. Create an order first.");
                  go(noCustomers ? "customers" : "new-order", noCustomers ? { params: { add: "1" } } : undefined);
                } else {
                  go("order", { id: m.orders[0].id });
                }
              };
              const items: { key: string; label: string; detail: string; icon: typeof ShoppingBag; action: () => void; primary?: boolean }[] = [
                { key: "orders", label: "New order", detail: noCustomers ? "Add a client first" : "Start a client order", icon: ShoppingBag, action: () => (noCustomers ? go("customers", { params: { add: "1" } }) : go("new-order")), primary: !noCustomers },
                { key: "customers", label: "Add client", detail: "Save name and phone", icon: UserCheck, action: () => go("customers", { params: { add: "1" } }), primary: noCustomers },
                { key: "fittings", label: "Book fitting", detail: noOrders ? "After your first order" : "From an order", icon: CalendarDays, action: bookFitting },
                { key: "payments", label: "Payments", detail: "Review money received", icon: Wallet, action: () => go("payments") },
                { key: "customers", label: "Record a measurement", detail: "Choose a customer", icon: UserCheck, action: () => go("customers",{params:{measure:"1"}}) },
                { key: "quote", label: "Quick Quote", detail: "Quick quote from your costs", icon: Coins, action: () => go("quote") },
                { key: "accra-runs", label: "Market Runs", detail: "Fabric and trims list", icon: Timer, action: () => go("accra-runs") },
              ];
              return items.filter((i) => enabledMenus?.[i.key as MenuKey] !== false);
            })().map(({ label, icon: Icon, action, primary }) => (
              <button
                key={label}
                type="button"
                onClick={action}
                className={`group flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border p-2 text-center transition duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9972B] ${primary ? "border-[#800020] bg-[#800020] text-white hover:bg-[#650019]" : "border-[#EADDE0] bg-[#FCF8F5] text-[#3B0010] hover:border-[#C9972B] hover:bg-[#FBF3DC]/50"}`}
              >
                <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${primary ? "bg-white/12 text-[#F6D98A]" : "bg-[#F5E8EB] text-[#800020]"}`}>
                  <Icon className="size-5" strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold leading-tight">{label}</span>
                  
                </span>
                <ArrowRight className={`hidden size-4 shrink-0 ${primary ? "text-white/70" : "text-[#865A1D]"}`} />
              </button>
            ))}
            <a href="/manage/ready-to-wear" onClick={e=>{e.preventDefault();go("ready-to-wear")}} className="group flex min-h-[88px] items-center gap-3 rounded-xl border border-[#EADDE0] bg-[#FCF8F5] p-3 text-[#3B0010] hover:border-[#C9972B] focus-visible:ring-2 focus-visible:ring-[#C9972B]"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#F5E8EB] text-[#800020]"><ShoppingBag className="size-5"/></span><span className="min-w-0"><span className="block text-sm font-semibold">Ready-to-Wear Shop</span></span></a>
          </div>
        </section>
      )}

      {owner && <section className="mb-5 rounded-xl border border-[#EADDE0] bg-white p-4 sm:p-5" aria-label="Studio command centre">
        <div className="grid gap-5 @min-[760px]:grid-cols-2">
          <div>
            <h3 className="font-semibold text-[#351823]">Studio search</h3>
            <label className="sr-only" htmlFor="workspace-search">Search customers, orders and tools</label>
            <input id="workspace-search" value={workspaceSearch} onChange={e=>setWorkspaceSearch(e.target.value)} type="search" maxLength={120} placeholder="Customer, order or tool" className="mt-2 min-h-12 w-full rounded-xl border border-[#EADDE0] px-3 text-base"/>
            {workspaceSearch.trim() ? <div className="mt-2 max-h-72 overflow-y-auto divide-y" aria-live="polite">
              {(()=>{const q=workspaceSearch.trim().toLowerCase();const tools = ([["customers","Customers"],["orders","Orders"],["quote","Quick Quotes"],["payments","Payments"],["board","Production Board"],["accra-runs","Market Runs"],["assets","Inventory"],["team","Team"],["settings","Settings"]] as const).filter(([key,label])=>enabledMenus?.[key]!==false && label.toLowerCase().includes(q)).map(([key,label])=>({id:key,label,detail:"Tool",action:()=>go(key)}));const results=[
                ...tools,
                ...(enabledMenus?.customers===false?[]:m.customers.filter(c=>[c.name,c.phone,c.email].some(v=>v?.toLowerCase().includes(q))).map(c=>({id:c.id,label:c.name,detail:"Customer",action:()=>go("customer",{id:c.id})}))),
                ...(enabledMenus?.orders===false?[]:m.orders.filter(o=>[o.id,o.garmentDesign,o.customer?.name].some(v=>v?.toLowerCase().includes(q))).map(o=>({id:o.id,label:o.garmentDesign||"Order",detail:o.status,action:()=>go("order",{id:o.id})})))
              ].slice(0,12);return results.length?results.map(x=><button key={x.detail+x.id} type="button" onClick={x.action} className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm"><span>{x.label}</span><span className="text-xs text-stone-500">{x.detail}</span></button>):<p className="py-3 text-sm text-stone-500">No matching records or tools.</p>})()}
            </div>:<p className="mt-2 text-xs text-stone-500"></p>}
          </div>
          <div>
            <h3 className="font-semibold text-[#351823]">Order activity</h3>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Filter order activity">
              {["All","In Production","Fitting","Ready"].map(status=><button key={status} type="button" aria-pressed={activityFilter===status} onClick={()=>setActivityFilter(status)} className={`min-h-12 rounded-xl px-3 py-2 text-xs font-medium ${activityFilter===status?"bg-[#800020] text-white":"bg-[#F8F0F2] text-[#800020]"}`}>{status}</button>)}
            </div>
            <div className="mt-2 divide-y" aria-live="polite">
              {enabledMenus?.orders===false?<p className="py-3 text-sm text-stone-500">Orders are disabled in your studio settings.</p>:(()=>{const list=m.orders.filter(o=>activityFilter==="All"||o.status===activityFilter).slice().sort((a,b)=>Date.parse(b.updatedAt||b.createdAt)-Date.parse(a.updatedAt||a.createdAt)).slice(0,5);return list.length?list.map(o=><button key={o.id} type="button" onClick={()=>go("order",{id:o.id})} className="flex w-full items-center justify-between gap-3 py-3 text-left"><span className="min-w-0"><span className="block truncate text-sm font-medium">{o.garmentDesign||"Untitled garment"}</span><span className="block text-xs text-stone-500">{o.customer?.name||"Customer order"} · {shortDate(o.deliveryDate)}</span></span><StatusBadge status={o.status}/></button>):<p className="py-3 text-sm text-stone-500">No orders in this stage.</p>})()}
            </div>
          </div>
        </div>
      </section>}

      {/* ---------- Money row (Madam only) ---------- */}
      {owner && (
        <div className="grid grid-cols-2 gap-2 mb-4 @min-[880px]:grid-cols-4 @min-[880px]:gap-4 animate-fade-in-up motion-reduce:animate-none">
          <PremiumMetric
            label="Booked Sales This Month"
            tone="violet"
            accent
            icon={TrendingUp}
            spark={m.salesSpark}
            sub={`${
              m.orders.filter((o) => sameMonth(o.orderDate, new Date())).length
            } orders booked`}
            value={<AnimatedNumber value={m.salesThisMonth} format="currency" />}
          />
          <PremiumMetric
            label="Money Received"
            tone="green"
            accent
            icon={Wallet}
            spark={m.paymentsSpark}
            trend={m.receivedTrend as "up" | "down" | "flat"}
            trendLabel={m.receivedTrendLabel}
            sub="Payments collected this month"
            value={<AnimatedNumber value={m.receivedThisMonth} format="currency" />}
          />
          <PremiumMetric
            label="Outstanding"
            tone="amber"
            icon={AlertCircle}
            accent={m.outstandingOverThreshold}
            sub={
              m.outstandingOverThreshold
                ? `Above your ${formatCurrency(m.outstandingAlertThreshold)} alert threshold`
                : "Across all orders"
            }
            value={<AnimatedNumber value={m.outstanding} format="currency" />}
          />
          <PremiumMetric
            label="Estimated Order Profit"
            tone="blue"
            icon={Sparkles}
            sub="All-time order value − estimated order costs"
            value={<AnimatedNumber value={m.profit} format="currency" />}
          />
        </div>
      )}

      {owner && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500"><span>Updated {new Date(dataUpdatedAt).toLocaleTimeString()}</span><button type="button" disabled={isFetching} onClick={()=>void refetch()} className="min-h-11 px-2 font-medium text-[#800020]">{isFetching?"Refreshing…":"Refresh dashboard"}</button></div>}
      {/* ---------- Work + People grid ---------- */}
      <div className="grid grid-cols-1 xl:grid-cols-3 xl:items-start gap-4 mb-4">
        {/* Left 2/3 column — stack of section cards */}
        <div className="xl:col-span-2 flex flex-col gap-4">
          {/* Active Orders */}
          <div className="animate-fade-in-up motion-reduce:animate-none">
            <SectionCard
              title="Active Orders"
              action={
                <button
                  onClick={() => go("orders")}
                  className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
                >
                  View all
                  <ChevronRight className="w-3 h-3" />
                </button>
              }
              bodyClassName="p-4"
            >
              {m.activeOrders.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="No active orders right now"
                  description="When you create an order for a customer, its progress will appear here."
                  action={
                    owner || canCreateOrders() ? (
                      <PremiumButton variant="primary" size="sm" onClick={() => (m.customers.length > 0 ? go("new-order") : go("customers", { params: { add: "1" } }))}>
                        <Plus className="w-4 h-4" />
                        {m.customers.length > 0 ? "Add an order" : "Add your first customer"}
                      </PremiumButton>
                    ) : undefined
                  }
                />
              ) : (
                <div
                  className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 -mx-1 px-1"
                  style={{ scrollbarWidth: "thin" }}
                >
                  {m.activeOrders.slice(0, 10).map((o) => (
                    <button
                      key={o.id}
                      onClick={() => go("order", { id: o.id })}
                      className="text-left snap-start shrink-0 w-60 rounded-xl border border-[#EEDFE3] p-4 lift hover:border-[#800020]/30 transition group bg-white"
                    >
                      <p className="text-sm font-medium text-[#2F151B] leading-snug line-clamp-2 min-h-[2.5rem] group-hover:text-[#800020]">
                        {o.garmentDesign || "Untitled garment"}
                      </p>
                      <p className="text-xs text-stone-400 mt-2">
                        Deliver {shortDate(o.deliveryDate)}
                      </p>
                      <div className="mt-3">
                        <StatusBadge status={o.status} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>

          <details className="group rounded-xl border border-[#EEDFE3] bg-white mb-3"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-[#35121D] [&::-webkit-details-marker]:hidden"><span>Production overview</span><span className="flex items-center gap-2 text-xs font-normal text-stone-600">{m.activeOrders.length} active<ChevronRight className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" /></span></summary><div className="px-2 pb-2 sm:px-3">{/* Status Pipeline */}
          <SectionCard title="Production overview">
            <div className="space-y-3">
              {m.statusCounts.map(({ status, count }) => {
                const total = m.statusCounts.reduce((sum, item) => sum + item.count, 0);
                const share = total > 0 ? Math.round(count / total * 100) : 0;
                return (
                  <div key={status} className="rounded-xl border border-[#EEDFE3] bg-white p-3">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-[#2F151B]">{status}</span>
                      <span className="text-sm font-semibold tabular-nums text-[#800020]">{count}</span>
                    </div>
                    <div role="progressbar" aria-label={status + " share of orders"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} className="h-2 overflow-hidden rounded-full bg-[#F5E8EB]">
                      <div className="h-full rounded-full bg-[#800020]" style={{width: share + "%"}} />
                    </div>
                  </div>
                );
              })}
              {enabledMenus?.orders !== false && <button type="button" onClick={() => go("orders")} className="flex min-h-11 w-full items-center justify-between rounded-xl bg-[#FAF0F2] px-3 text-sm font-semibold text-[#800020]">View orders <ChevronRight className="size-4" aria-hidden="true"/></button>}
            </div>
          </SectionCard>

          </div></details>
          {/* Upcoming Fittings */}
          <SectionCard
            title="Upcoming Fittings"
            action={
              <button
                onClick={() => go("board")}
                className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
              >
                All fittings
                <ChevronRight className="w-3 h-3" />
              </button>
            }
            bodyClassName="p-0"
          >
            {m.upcomingFittings.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No fittings scheduled"
                description="Fittings are booked from an order. Open an order and add one."
                action={
                  m.orders.length > 0 ? (
                    <PremiumButton variant="outline" size="sm" onClick={() => go("order", { id: m.orders[0].id })}>
                      Open an order
                    </PremiumButton>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y divide-[#EEDFE3]">
                {m.upcomingFittings.map((f) => {
                  const order = m.orders.find((o) => o.id === f.orderId);
                  return (
                    <button
                      key={f.id}
                      onClick={() => order && go("order", { id: order.id })}
                      className="flex items-center justify-between px-5 py-3.5 w-full text-left hover:bg-[#FAF0F2] transition group"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#2F151B] group-hover:text-[#800020] truncate">
                          {order?.garmentDesign?.slice(0, 48) || "Order fitting"}
                        </p>
                        <p className="text-xs text-stone-400 mt-0.5">
                          {formatDate(f.date)}
                        </p>
                      </div>
                      <StatusBadge status={f.status} />
                    </button>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>

        {/* Right 1/3 — Staff Workload / My Open Tasks / My Trainees (trainer) */}
        {trainer ? (
          <TrainerTraineesCard users={m.staffWorkload.map((w) => w.user)} />
        ) : (
        <SectionCard
          title={staff ? "My Open Tasks" : "Staff Workload"}
          action={
            <button
              onClick={() => go("tasks")}
              className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
            >
              {staff ? "Open" : "All tasks"}
              <ChevronRight className="w-3 h-3" />
            </button>
          }
          bodyClassName={staff ? "p-5" : "p-0"}
        >
          {staff ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="font-display text-6xl font-semibold text-[#800020] leading-none">
                <AnimatedNumber value={m.openTasks.length} />
              </div>
              <p className="text-xs text-stone-400 mt-3">
                open tasks in the studio
              </p>
              <PremiumButton
                variant="outline"
                size="sm"
                className="mt-5"
                onClick={() => go("tasks")}
              >
                Go to Tasks
                <ArrowRight className="w-3.5 h-3.5" />
              </PremiumButton>
            </div>
          ) : m.staffWorkload.length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title="No team members yet"
              description="Add a team member to see their workload here."
              action={
                <PremiumButton variant="outline" size="sm" onClick={() => go("team")}>
                  <Plus className="w-4 h-4" /> Add a team member
                </PremiumButton>
              }
            />
          ) : (
            <div className="divide-y divide-[#EEDFE3]">
              {m.staffWorkload.map(({ user, openTasks, activeOrders, capacityPct, overCapacity }) => (
                <div
                  key={user.id}
                  className="flex items-center gap-3 px-5 py-3.5 hover:bg-[#FAF0F2] transition"
                >
                  <div
                    className={`w-9 h-9 rounded-full bg-gradient-to-br ${avatarGradient(
                      user.id || user.email || "?"
                    )} flex items-center justify-center text-xs font-semibold text-white shrink-0 shadow-sm`}
                  >
                    {(user.fullName || user.email || "?").charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#2F151B] truncate">
                      {user.fullName || user.email}
                    </p>
                    <p
                      className={`text-xs ${
                        overCapacity ? "text-[#8E3232] font-medium" : "text-stone-400"
                      }`}
                    >
                      {activeOrders} active order{activeOrders !== 1 ? "s" : ""}
                      {overCapacity ? " — over capacity" : ""}
                    </p>
                    <div className="mt-1.5 h-1 w-full max-w-[140px] rounded-full bg-[#EEDFE3] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          overCapacity ? "bg-[#8E3232]" : "bg-[#800020]"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, capacityPct))}%` }}
                      />
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center justify-center min-w-7 h-6 px-2 text-xs font-semibold text-white bg-[#800020] rounded-full"
                    title={`${openTasks} open task${openTasks !== 1 ? "s" : ""}`}
                  >
                    {openTasks}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
        )}
      </div>

      {/* ---------- Madam-only premium sections ---------- */}
      {owner && (
        <>
          <details className="group rounded-xl border border-[#EEDFE3] bg-white mb-3"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-[#35121D] [&::-webkit-details-marker]:hidden"><span>Income trends</span><span className="flex items-center gap-2 text-xs font-normal text-stone-600">Last 6 months<ChevronRight className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" /></span></summary><div className="px-2 pb-2 sm:px-3">{/* Income Trend */}
          <div className="mb-4">
            <SectionCard
              title="Income Trend"
              action={
                <span className="text-[11px] uppercase tracking-[0.18em] text-stone-400">
                  Last 6 months · Total{" "}
                  <span className="text-[#2F151B] font-semibold tabular-nums">
                    {formatCurrency(m.totalReceived6m)}
                  </span>
                </span>
              }
              bodyClassName="p-4"
            >
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={m.incomeSeries}
                    margin={{ top: 8, right: 8, bottom: 0, left: 4 }}
                  >
                    <defs>
                      <linearGradient
                        id="burgundyGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#800020"
                          stopOpacity={0.35}
                        />
                        <stop
                          offset="100%"
                          stopColor="#800020"
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="#EEDFE3"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: "#6F565D" }}
                      axisLine={{ stroke: "#EEDFE3" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: "#6F565D" }}
                      axisLine={false}
                      tickLine={false}
                      width={76}
                      tickFormatter={(v: number | string) =>
                        formatCurrency(Number(v))
                      }
                    />
                    <Tooltip
                      formatter={(value: number | string) => [
                        formatCurrency(Number(value)),
                        "Received",
                      ]}
                      contentStyle={{
                        border: "1px solid #EEDFE3",
                        borderRadius: 8,
                        fontSize: 12,
                        background: "#FFFFFF",
                      }}
                      labelStyle={{ color: "#2F151B", fontWeight: 600 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      stroke="#800020"
                      strokeWidth={2}
                      fill="url(#burgundyGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </SectionCard>
          </div>

          </div></details>
          {/* Business Health + Needs Attention */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
            <SectionCard title="Business Health">
              <div className="flex items-center gap-2.5 mb-5">
                <span
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide border rounded-md ${healthPillClass}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${healthDotClass}`}
                  />
                  {m.healthStatus}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <HealthMetric
                  icon={Coins}
                  label="Avg Margin / Order"
                  value={m.avgMargin}
                  format="currency"
                />
                <HealthMetric
                  icon={CircleDollarSign}
                  label="Outstanding"
                  value={m.outstanding}
                  format="currency"
                />
                <HealthMetric
                  icon={Timer}
                  label="Overdue Tasks"
                  value={m.overdueTaskCount}
                  format="plain"
                />
                <HealthMetric
                  icon={PackageCheck}
                  label="Ready for Collection"
                  value={m.readyOrders.length}
                  format="plain"
                />
              </div>
            </SectionCard>

            <SectionCard title="Smart Assistant · Needs Attention">
              <p className="mb-3 text-xs text-stone-500">Recommendations from your studio records. Review before taking action.</p>
              <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Recommendation category">{["all","production","finance","tasks"].map(k=><button key={k} type="button" aria-pressed={priorityFilter===k} onClick={()=>setPriorityFilter(k)} className={`rounded-md px-3 py-2 text-xs font-semibold capitalize ${priorityFilter===k?"bg-[#800020] text-white":"bg-[#F8F0F2] text-[#800020]"}`}>{k}</button>)}</div>
              {(()=>{
                const items=[
                  {key:"late",category:"production",count:m.overdueOrdersCount,label:"Overdue deliveries",detail:"Review delivery commitments and contact affected clients.",menu:"orders",action:()=>go("orders")},
                  {key:"tasks",category:"tasks",count:m.overdueTaskCount,label:"Overdue tasks",detail:"Review unfinished tasks and agree on deadlines.",menu:"tasks",action:()=>go("tasks")},
                  {key:"due",category:"production",count:m.dueSoonCount,label:"Deliveries due within seven days",detail:"Confirm production progress.",menu:"orders",action:()=>go("orders")},
                  {key:"fit",category:"production",count:m.upcomingFittingsCount,label:"Upcoming fittings",detail:"Prepare garments and confirm appointments.",menu:"fittings",action:()=>go("board")},
                  {key:"ready",category:"production",count:m.readyOrders.length,label:"Ready for collection",detail:"Coordinate collection or delivery.",menu:"orders",action:()=>go("orders")},
                  {key:"balance",category:"finance",count:m.outstandingOverThreshold?1:0,label:"Outstanding balance above threshold",detail:formatCurrency(m.outstanding,data?.settings?.currency||"GHS")+" outstanding. Review customer balances.",menu:"payments",action:()=>go("payments")},
                  {key:"capacity",category:"tasks",count:m.staffWorkload.filter(w=>w.overCapacity).length,label:"Staff above typical order capacity",detail:"Review assignments before allocating more work.",menu:"board",action:()=>go("board")}
                ].filter(x=>x.count>0&&enabledMenus?.[x.menu as MenuKey]!==false&&(priorityFilter==="all"||priorityFilter===x.category));
                return <div aria-live="polite" className="divide-y divide-[#EEDFE3]">{items.length?items.map(x=><button key={x.key} type="button" onClick={x.action} className="flex w-full items-start gap-3 py-3 text-left hover:bg-[#FAF0F2]"><AlertCircle className="mt-1 size-4 shrink-0 text-[#800020]"/><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{x.key==="balance"?"":x.count+" "}{x.label}</span><span className="block text-xs text-stone-600">{x.detail}</span></span><ChevronRight className="mt-1 size-4 shrink-0 text-stone-500"/></button>):<p className="py-3 text-sm text-stone-500">No matching priorities in this category.</p>}</div>;
              })()}
              <details className="mt-3 text-xs text-stone-600"><summary className="cursor-pointer font-semibold">Additional business observations</summary><ul className="mt-2 space-y-2">{m.attentionItems.map((item,i)=><li key={i}>{item}</li>)}</ul></details>
            </SectionCard>
          </div>

          <details className="group rounded-xl border border-[#EEDFE3] bg-white mb-3"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-[#35121D] [&::-webkit-details-marker]:hidden"><span>AI insights</span><span className="flex items-center gap-2 text-xs font-normal text-stone-600">Explore<ChevronRight className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" /></span></summary><div className="px-2 pb-2 sm:px-3">{/* AI Trend Suggestions */}
          <div className="mb-4">
            <SectionCard
              title="AI Trend Suggestions"
              action={<Sparkles className="w-4 h-4 text-[#800020]" />}
            >
              <div className="flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#800020]/10 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-[#800020]" />
                  </div>
                  <p className="text-sm text-stone-600 leading-snug flex-1">
                    Generate AI insights from your studio's recent orders,
                    payments and customer mix. Suggestions focus on cash flow,
                    status mix and where to focus next.
                  </p>
                  <PremiumButton
                    variant="outline"
                    size="md"
                    loading={insightsLoading}
                    onClick={generateInsights}
                  >
                    {insightsLoading ? "Generating…" : "Generate insights"}
                  </PremiumButton>
                </div>

                {insights && insights.length > 0 && (
                  <ul className="space-y-2.5 border-t border-[#EEDFE3] pt-4">
                    {insights.map((s, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 text-sm animate-fade-in-up motion-reduce:animate-none"
                        style={{ animationDelay: `${i * 60}ms` }}
                      >
                        <span className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
                          <Check className="w-3 h-3 text-emerald-700" />
                        </span>
                        <span className="text-stone-700 leading-snug">{s}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {insights && insights.length === 0 && (
                  <div className="border-t border-[#EEDFE3] pt-4">
                    <EmptyState
                      icon={Sparkles}
                      title="No suggestions returned"
                      description="The AI couldn't generate insights this time — try again in a moment."
                    />
                  </div>
                )}
              </div>
            </SectionCard>
          </div>
        </div></details>
          </>
      )}

      {/* ---------- Mobile floating New Order (owners use the Quick actions panel) ---------- */}
      {canCreateOrders() && !owner && (
        <button
          onClick={() => go("new-order")}
          className="md:hidden fixed bottom-20 right-4 z-40 w-14 h-14 rounded-full bg-[#800020] text-white flex items-center justify-center shadow-lg hover:bg-[#650019] transition"
          aria-label="New Custom Order"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}
    </div>
  );
}

/* ---------- inline premium mini-metric for Business Health ---------- */

function HealthMetric({
  icon: Icon,
  label,
  value,
  format,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  format: "currency" | "plain";
}) {
  return (
    <div className="rounded-lg border border-[#EEDFE3] p-3.5 bg-white hover:border-[#800020]/20 transition">
      <div className="flex items-center gap-2 mb-2">
        <Icon className="w-3.5 h-3.5 text-stone-400" />
        <span className="text-[11px] uppercase tracking-[0.18em] text-stone-500">
          {label}
        </span>
      </div>
      <div className="font-display font-semibold text-xl text-[#2F151B] tabular-nums">
        <AnimatedNumber value={value} format={format} />
      </div>
    </div>
  );
}

/* ---------- trainer right-column: My Trainees summary ---------- */

function TrainerTraineesCard({ users }: { users: User[] }) {
  const { go } = useNav();
  const trainees = useMemo(
    () =>
      users
        .filter((u) => u.role === "trainee")
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [users]
  );

  const logsQ = useQuery<TrainingLog[]>({
    queryKey: ["training-logs"],
    queryFn: () => apiGet<TrainingLog[]>("/api/training-logs"),
  });

  const perTrainee = useMemo(() => {
    const map = new Map<
      string,
      { total: number; proficient: number; practicing: number; learning: number }
    >();
    for (const log of logsQ.data ?? []) {
      const tid = log.traineeId;
      if (!tid) continue;
      const entry = map.get(tid) ?? {
        total: 0,
        proficient: 0,
        practicing: 0,
        learning: 0,
      };
      entry.total++;
      if (log.status === "Proficient") entry.proficient++;
      else if (log.status === "Practicing") entry.practicing++;
      else if (log.status === "Learning") entry.learning++;
      map.set(tid, entry);
    }
    return map;
  }, [logsQ.data]);

  return (
    <SectionCard
      title="My Trainees"
      action={
        <button
          onClick={() => go("progress")}
          className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
        >
          All trainees
          <ChevronRight className="w-3 h-3" />
        </button>
      }
      bodyClassName="p-0"
    >
      {trainees.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No trainees yet"
          description="Add trainees from the Team view to follow their progress."
        />
      ) : (
        <div className="divide-y divide-[#EEDFE3]">
          {trainees.map((t) => {
            const stats = perTrainee.get(t.id) ?? {
              total: 0,
              proficient: 0,
              practicing: 0,
              learning: 0,
            };
            return (
              <button
                key={t.id}
                onClick={() => go("progress", { id: t.id })}
                className="flex items-center gap-3 px-5 py-3.5 w-full text-left hover:bg-[#FAF0F2] transition group"
              >
                <div
                  className={`w-9 h-9 rounded-full bg-gradient-to-br ${avatarGradient(
                    t.id || t.email || "?"
                  )} flex items-center justify-center text-xs font-semibold text-white shrink-0 shadow-sm`}
                >
                  {(t.fullName || t.email || "?").charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[#2F151B] truncate group-hover:text-[#800020] transition-colors">
                    {t.fullName || t.email}
                  </p>
                  <p className="text-xs text-stone-400">
                    {stats.total === 0
                      ? "No logs yet"
                      : `${stats.total} log${stats.total !== 1 ? "s" : ""}`}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {stats.proficient > 0 && (
                    <span className="inline-flex items-center justify-center min-w-6 h-5 px-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full tabular-nums">
                      {stats.proficient}P
                    </span>
                  )}
                  {stats.practicing > 0 && (
                    <span className="inline-flex items-center justify-center min-w-6 h-5 px-1.5 text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-full tabular-nums">
                      {stats.practicing}p
                    </span>
                  )}
                  {stats.learning > 0 && (
                    <span className="inline-flex items-center justify-center min-w-6 h-5 px-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full tabular-nums">
                      {stats.learning}L
                    </span>
                  )}
                  {stats.total === 0 && (
                    <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-[#800020] transition-colors" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

/* ---------- trainee apprenticeship dashboard ---------- */

function timeAgo(iso: string) {
  const d = new Date(iso).getTime();
  const diff = Date.now() - d;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

function TraineeDashboard({ userId }: { userId: string }) {
  const { go } = useNav();

  const tasksQ = useQuery<Task[]>({
    queryKey: ["tasks"],
    queryFn: () => apiGet<Task[]>("/api/tasks"),
  });
  const logsQ = useQuery<TrainingLog[]>({
    queryKey: ["training-logs", userId],
    queryFn: () =>
      apiGet<TrainingLog[]>(`/api/training-logs?traineeId=${userId}`),
  });
  const ordersQ = useQuery<Order[]>({
    queryKey: ["orders"],
    queryFn: () => apiGet<Order[]>("/api/orders"),
  });
  const communityQ = useQuery<CommunityPost[]>({
    queryKey: ["community"],
    queryFn: () => apiGet<CommunityPost[]>("/api/community"),
  });

  const myOpenTasks = useMemo(
    () =>
      (tasksQ.data ?? [])
        .filter((t) => t.staffId === userId && t.status !== "Done")
        .sort((a, b) => {
          const ad = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
          const bd = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
          return ad - bd;
        }),
    [tasksQ.data, userId]
  );

  const myOrders = useMemo(
    () =>
      (ordersQ.data ?? [])
        .filter((o) => o.assignedStaffId === userId)
        .sort(
          (a, b) =>
            new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime()
        )
        .slice(0, 5),
    [ordersQ.data, userId]
  );

  const skills = useMemo(() => {
    const map = new Map<
      string,
      {
        count: number;
        latest: TrainingLog | null;
        proficient: number;
        practicing: number;
        learning: number;
      }
    >();
    for (const log of logsQ.data ?? []) {
      const skill = log.skill?.trim() || "General";
      const entry = map.get(skill) ?? {
        count: 0,
        latest: null as TrainingLog | null,
        proficient: 0,
        practicing: 0,
        learning: 0,
      };
      entry.count++;
      if (log.status === "Proficient") entry.proficient++;
      else if (log.status === "Practicing") entry.practicing++;
      else if (log.status === "Learning") entry.learning++;
      if (
        !entry.latest ||
        new Date(log.date).getTime() > new Date(entry.latest.date).getTime()
      ) {
        entry.latest = log;
      }
      map.set(skill, entry);
    }
    return Array.from(map.entries())
      .map(([skill, data]) => ({ skill, ...data }))
      .sort((a, b) => b.count - a.count);
  }, [logsQ.data]);

  const recentPosts = useMemo(
    () => (communityQ.data ?? []).slice(0, 2),
    [communityQ.data]
  );

  const loading =
    tasksQ.isLoading || logsQ.isLoading || ordersQ.isLoading;

  if (loading) {
    return (
      <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:px-6 lg:pt-5 max-w-[1400px] mx-auto w-full min-w-0">
        <div className="mb-8">
          <div className="h-3 w-32 shimmer rounded mb-3" />
          <div className="h-9 w-72 shimmer rounded mb-3" />
          <div className="h-3 w-80 shimmer rounded" />
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 xl:items-start gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <div className="mt-4">
          <SkeletonList rows={3} />
        </div>
      </div>
    );
  }

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:px-6 lg:pt-5 max-w-[1400px] mx-auto w-full min-w-0">
      <PageHeader
        eyebrow="My apprenticeship"
        eyebrowIcon={GraduationCap}
        title="My Workbench"
        
      />

      {/* Hero metric — My Open Tasks */}
      <div className="grid grid-cols-1 xl:grid-cols-3 xl:items-start gap-4 mb-4">
        <div className="xl:col-span-1 animate-fade-in-up motion-reduce:animate-none">
          <PremiumMetric
            label="My Open Tasks"
            accent
            icon={ClipboardList}
            sub={
              myOpenTasks.length === 0
                ? "All caught up — nice work."
                : "Tasks assigned to you in the studio"
            }
            value={<AnimatedNumber value={myOpenTasks.length} />}
          />
          <PremiumButton
            variant="outline"
            size="sm"
            className="mt-3 w-full"
            onClick={() => go("tasks")}
          >
            Go to Tasks
            <ArrowRight className="w-3.5 h-3.5" />
          </PremiumButton>
        </div>

        {/* My Training Progress */}
        <div className="xl:col-span-2">
          <SectionCard
            title="My Training Progress"
            action={
              <button
                onClick={() => go("progress")}
                className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
              >
                View progress
                <ChevronRight className="w-3 h-3" />
              </button>
            }
            bodyClassName="p-0"
          >
            {skills.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title="No training logs yet"
                description="Log your first learning from the Progress view to start tracking your skills."
                action={
                  <PremiumButton
                    variant="outline"
                    size="sm"
                    onClick={() => go("progress")}
                  >
                    Go to Progress
                  </PremiumButton>
                }
              />
            ) : (
              <div className="divide-y divide-[#EEDFE3]/70">
                {skills.slice(0, 5).map((s) => (
                  <div
                    key={s.skill}
                    className="flex items-center gap-3 px-5 py-3.5"
                  >
                    <div className="w-8 h-8 rounded-md bg-[#800020]/8 border border-[#800020]/15 flex items-center justify-center shrink-0">
                      <Scissors className="w-3.5 h-3.5 text-[#800020]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-[#2F151B] truncate">
                        {s.skill}
                      </div>
                      <div className="text-xs text-stone-400 tabular-nums">
                        {s.count} {s.count === 1 ? "entry" : "entries"}
                        {s.proficient > 0 && ` · ${s.proficient} proficient`}
                      </div>
                    </div>
                    {s.latest && (
                      <StatusBadge status={s.latest.status} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>

      {/* My Assigned Orders + Recent Community */}
      <div className="grid grid-cols-1 xl:grid-cols-3 xl:items-start gap-4">
        {/* My Assigned Orders (NO prices) */}
        <div className="xl:col-span-2">
          <SectionCard
            title="My Assigned Orders"
            action={
              <button
                onClick={() => go("orders")}
                className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
              >
                All orders
                <ChevronRight className="w-3 h-3" />
              </button>
            }
            bodyClassName="p-0"
          >
            {myOrders.length === 0 ? (
              <EmptyState
                icon={ShoppingBag}
                title="No orders assigned yet"
                description="When the studio assigns you a garment, it'll appear here for you to follow."
              />
            ) : (
              <div className="divide-y divide-[#EEDFE3]/70">
                {myOrders.map((o) => {
                  const overdue = !!o.deliveryDate && isOverdue(o.deliveryDate);
                  return (
                    <button
                      key={o.id}
                      onClick={() => go("order", { id: o.id })}
                      className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-[#FAF0F2] transition group"
                    >
                      <div className="w-11 h-11 rounded-md overflow-hidden bg-[#FAF0F2] border border-[#EEDFE3] flex items-center justify-center shrink-0">
                        {o.designImage ? (
                          <img
                            src={o.designImage}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Scissors className="w-4 h-4 text-stone-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-[#2F151B] truncate group-hover:text-[#800020] transition-colors">
                          {o.garmentDesign || "Untitled garment"}
                        </div>
                        <div className="text-xs text-stone-400 truncate">
                          {o.customer?.name || "—"}
                          {o.deliveryDate
                            ? ` · due ${shortDate(o.deliveryDate)}`
                            : ""}
                          {overdue && (
                            <span className="text-amber-700 font-medium">
                              {" "}
                              · overdue
                            </span>
                          )}
                        </div>
                      </div>
                      <StatusBadge status={o.status} />
                    </button>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>

        {/* Recent Community teaser */}
        <div>
          <SectionCard
            title="Recent Community"
            action={
              <button
                onClick={() => go("community")}
                className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
              >
                Wall
                <ChevronRight className="w-3 h-3" />
              </button>
            }
            bodyClassName="p-0"
          >
            {recentPosts.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title="No posts yet"
                description="Share an update or question on the studio wall."
                action={
                  <PremiumButton
                    variant="outline"
                    size="sm"
                    onClick={() => go("community")}
                  >
                    Open Community
                  </PremiumButton>
                }
              />
            ) : (
              <div className="divide-y divide-[#EEDFE3]/70">
                {recentPosts.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => go("community")}
                    className="w-full text-left px-5 py-3.5 hover:bg-[#FAF0F2] transition group"
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <div className="w-6 h-6 rounded-full bg-[#800020] flex items-center justify-center text-[11px] font-semibold text-white shrink-0">
                        {(p.authorName || "?").charAt(0).toUpperCase()}
                      </div>
                      <span className="text-xs text-stone-500 truncate">
                        {p.authorName}
                      </span>
                      <span className="text-[11px] text-stone-400 ml-auto shrink-0">
                        {timeAgo(p.createdAt)}
                      </span>
                    </div>
                    {p.title && (
                      <div className="text-sm font-medium text-[#2F151B] truncate group-hover:text-[#800020] transition-colors">
                        {p.title}
                      </div>
                    )}
                    <p className="text-[12px] text-stone-500 line-clamp-2 mt-0.5">
                      {p.body}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
