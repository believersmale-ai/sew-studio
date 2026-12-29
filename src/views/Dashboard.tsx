"use client";
import { productionBoardStage, BOARD_STAGE_LABELS, isActiveStudioOrder } from "@/lib/production-stages";
import { compareFittingsByDate, isUpcomingFitting } from "@/lib/fitting-status";

import { useEffect, useMemo, useState } from "react";
import { useMenuSettings } from "@/stores/menu-settings";
import { useQuery } from "@tanstack/react-query";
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
  ENTRY_SOURCES,
  currentGhanaOrderProfitSummary,
  isBookedPricedOrder,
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
import { OwnerDashboard } from "@/components/atelier/clean/OwnerDashboard";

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
  const enabledMenus = useMenuSettings(s=>s.enabled);
  const trainer = isTrainer();

  const { data, isLoading, isError, refetch, isFetching, dataUpdatedAt } = useQuery<DashboardData>({
    queryKey: ["dashboard",user?.shopId,user?.id],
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

    const bookedOrders = orders.filter(isBookedPricedOrder);
    const profitSummary = currentGhanaOrderProfitSummary(orders, settings, now);

    const receivedThisMonth = payments
      .filter((p) => sameMonth(p.date, now))
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);

    const paidByOrder = paymentTotalsByOrder(payments);
    const outstanding = orders
      .reduce((s, o) => {
        const paid = paidByOrder.get(o.id) ?? 0;
        return s + Math.max(0, (Number(o.sellingPrice) || 0) - paid);
      }, 0);

    const activeOrders = orders.filter(isActiveStudioOrder);

    const statusCounts: {status: string; count: number}[] = Object.entries(BOARD_STAGE_LABELS).map(([key,status])=>({status,count:orders.filter(o=>productionBoardStage(o)===key).length}));

    const scheduledFittings = fittings.filter(f => isUpcomingFitting(f, now.getTime()));
    const upcomingFittings = scheduledFittings
      .sort(compareFittingsByDate)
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

    const avgMargin = profitSummary.averageMargin;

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
        `${quotedCount} quotes sent are awaiting a deposit — follow up with customers.`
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
      receivedThisMonth,
      outstanding,
      outstandingAlertThreshold,
      outstandingOverThreshold: outstanding > outstandingAlertThreshold,
      staffCapacity,
      profitSummary,
      activeOrders,
      statusCounts,
      upcomingFittings,
      staffWorkload,
      avgMargin,
      healthStatus,
      overdueTaskCount: overdueTasks.length,
      overdueTasks,
      paidByOrder,
      openTasks,
      readyOrders,
      incomeSeries,
      salesSpark,
      paymentsSpark,
      receivedTrend,
      receivedTrendLabel,
      totalReceived6m,
      attentionItems: attentionItems.slice(0, 6),
      urgentOrders: [...overdueOrders, ...dueSoon],
      orders,
      customers,
      upcomingFittingsCount: scheduledFittings.length,
      overdueOrdersCount: overdueOrders.length,
      dueSoonCount: dueSoon.length,
    };
  }, [data]);

  if (owner) return <OwnerDashboard summary={m} settings={data?.settings??null} users={data?.users??[]} payments={data?.payments??[]} loading={isLoading} error={isError} retry={()=>void refetch()} refreshing={isFetching} updatedAt={dataUpdatedAt}/>;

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

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:px-6 lg:pt-5 max-w-[1400px] mx-auto w-full min-w-0">
      {/* ---------- PageHeader ---------- */}
      <PageHeader
        eyebrow={`Dashboard · ${today}`}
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


      <div>
            {/* ---------- Work + People grid ---------- */}
      <div className="grid grid-cols-1 xl:grid-cols-3 xl:items-start gap-4 mb-4">
        {/* Left 2/3 column — stack of section cards */}
        <div className="xl:col-span-2 flex flex-col gap-4">
          {/* Active Orders */}
          <div className="animate-fade-in-up motion-reduce:animate-none">
            <SectionCard
              title="Active orders"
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
                      className="text-left snap-start shrink-0 w-48 sm:w-60 rounded-xl border border-[#EEDFE3] p-3 sm:p-4 lift hover:border-[#800020]/30 transition group bg-white"
                    >
                      <p className="text-sm font-medium text-[#2F151B] leading-snug line-clamp-2 group-hover:text-[#800020]">
                        {o.garmentDesign || "Untitled garment"}
                      </p>
                      <p className="text-xs text-stone-400 mt-1">
                        {o.customer?.name ? `${o.customer.name} · ` : ""}Deliver {shortDate(o.deliveryDate)}
                      </p>
                      <div className="mt-2">
                        <StatusBadge status={o.status} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>

          <div>{/* Status Pipeline */}
          <SectionCard title="Production overview">
            <div className="space-y-2">
              {m.statusCounts.filter(({count}) => count > 0).map(({ status, count }) => {
                const total = m.statusCounts.reduce((sum, item) => sum + item.count, 0);
                const share = total > 0 ? Math.round(count / total * 100) : 0;
                return (
                  <div key={status} className="rounded-xl border border-[#EEDFE3] bg-white p-2.5 clean-surface">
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

          </div>
          {/* Upcoming Fittings */}
          <SectionCard
            title="Upcoming fittings"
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
              <div className="font-sans text-6xl font-semibold text-[#800020] leading-none">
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


      </div>
      {/* ---------- Mobile floating New Order (owners use the Quick actions panel) ---------- */}
      {canCreateOrders() && !owner && (
        <button
          onClick={() => go("new-order")}
          className="md:hidden fixed bottom-20 right-4 z-40 w-14 h-14 rounded-full bg-[#800020] text-white flex items-center justify-center shadow-lg hover:bg-[#650019] transition"
          aria-label="New custom order"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}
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
  const shopId=useAuth(s=>s.user?.shopId);

  const tasksQ = useQuery<Task[]>({
    queryKey: ["tasks"],
    queryFn: () => apiGet<Task[]>("/api/tasks"),
  });
  const logsQ = useQuery<TrainingLog[]>({
    queryKey: ["training-logs", userId],
    queryFn: () =>
      apiGet<TrainingLog[]>(`/api/training-logs?traineeId=${userId}`),
  });
  // The dashboard returns only this trainee's assigned work through the
  // server-verified union of Orders and Board access. Do not call general Orders.
  const ordersQ = useQuery<{orders:Order[];orderAccess:{orders:boolean;board:boolean}}>({
    queryKey: ["dashboard","trainee-orders",shopId,userId],
    queryFn: () => apiGet("/api/dashboard"),
  });
  const orderAccess=ordersQ.data?.orderAccess;
  const showAssigned=orderAccess?.orders===true || orderAccess?.board===true;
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
      (ordersQ.data?.orders ?? [])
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
        {(showAssigned || ordersQ.isError) && <div className="xl:col-span-2">
          <SectionCard
            title="My Assigned Orders"
            action={showAssigned ? (
              <button
                onClick={() => go(orderAccess?.orders ? "orders" : "board")}
                className="text-xs text-[#800020] font-medium hover:underline flex items-center gap-1"
              >
                {orderAccess?.orders ? "All orders" : "Production board"}
                <ChevronRight className="w-3 h-3" />
              </button>
            ) : undefined}
            bodyClassName="p-0"
          >
            {ordersQ.isError ? <EmptyState icon={AlertCircle} title="Could not load assigned work" description="Retry to check your current access." action={<PremiumButton variant="outline" size="sm" onClick={()=>void ordersQ.refetch()}>Retry</PremiumButton>}/> : myOrders.length === 0 ? (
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
                      onClick={() => orderAccess?.orders ? go("order", { id: o.id }) : go("board")}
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
        </div>}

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
