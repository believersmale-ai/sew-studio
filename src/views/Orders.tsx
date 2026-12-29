"use client";

import { useEffect, useMemo, useState } from "react";
import {usePage,PageControls,useStudioPageSize} from "@/components/atelier/PageControls";
import { useQuery } from "@tanstack/react-query";
import {
  Plus,
  Search,
  ArrowLeft,
  AlertCircle,
  ShoppingBag,
  CheckCircle2,
  Clock,
  Scissors,
} from "lucide-react";

import { apiGet } from "@/lib/api";
import { useNav } from "@/stores/nav";
import { useAuth } from "@/stores/auth";
import { useRole } from "@/stores/role";
import { useMenuSettings } from "@/stores/menu-settings";
import { useRoleAccess } from "@/stores/role-access";
import {
  formatCurrency,
  shortDate,
  isOverdue,
  ORDER_STATUSES,
} from "@/lib/format";
import { isActiveStudioOrder, isCollectedStudioOrder, isWaitingStudioOrder } from "@/lib/production-stages";
import { compareFittingsByDate, formatFittingDate, isUpcomingFitting } from "@/lib/fitting-status";
import type { Order, Settings, User, Task } from "@/lib/types";

import { invoiceNumber } from "@/components/atelier/Invoice";
import { PageHeader } from "@/components/atelier/PageHeader";
import { ResponsiveForm } from "@/components/atelier/ResponsiveForm";
import NewOrder from "@/views/NewOrder";
import DesignPlanner from "@/components/atelier/design-planner/DesignPlanner";
import { useFormMode } from "@/hooks/use-form-mode";
import { SectionCard } from "@/components/atelier/SectionCard";
import { PremiumMetric } from "@/components/atelier/PremiumMetric";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { StatusBadge } from "@/components/atelier/StatusBadge";
import { EmptyState, SkeletonList } from "@/components/atelier/EmptyState";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const AVATAR_GRADIENTS = [
  "from-[#800020] to-[#800020]",
  "from-[#5F464C] to-[#5F464C]",
  "from-[#4d6b4a] to-[#4d6b4a]",
  "from-[#8a5a2b] to-[#8a5a2b]",
  "from-[#800020] to-[#800020]",
];

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function hashIndex(s: string, mod: number) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % mod;
}

function sameMonth(dateStr?: string | null) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  const now = new Date();
  return (
    d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
  );
}

function awaitingDelivery(o: Order) { return !["Completed", "Collected/Delivered"].includes(o.status); }
function late(o: Order) { return awaitingDelivery(o) && !!o.deliveryDate && isOverdue(o.deliveryDate); }
function dueSoon(o: Order) { if (!awaitingDelivery(o) || !o.deliveryDate || late(o)) return false; const end = new Date(); end.setHours(23,59,59,999); end.setDate(end.getDate()+7); return new Date(o.deliveryDate).getTime() <= end.getTime(); }

export default function Orders() {
  const user = useAuth(s=>s.user);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const params=useNav(s=>s.params);const go=useNav(s=>s.go);
  const owner = user?.role === "madam";
  // Re-key the child on membership/studio change; editable drafts and query
  // state must never move across studio or account boundaries.
  if (owner && (plannerOpen||params.designPlanner==="1") && user?.shopId) return <DesignPlanner key={user.shopId+":"+user.id} studioId={user.shopId} ownerId={user.id} onBack={()=>{setPlannerOpen(false);if(params.designPlanner==="1")go("orders");}}/>;
  return <OrderList onDesignPlanner={owner ? ()=>setPlannerOpen(true):undefined}/>;
}

function OrderList({onDesignPlanner}:{onDesignPlanner?:()=>void}) {
  const { go, params } = useNav();
  const { user } = useAuth();
  const {
    isTrainee,
    isStaff,
    canSeeBusiness,
    canCreateOrders,
    canSeeAllCustomers,
  } = useRole();
  // Trainees always see only their own orders. Staff (non-trainee, non-trainer)
  // also see only their own orders since they can't see all customers.
  const scopeToMine =
    !!user && (isTrainee() || (isStaff() && !canSeeAllCustomers()));
  const canSeeMoney = canSeeBusiness();
  const canCreate = canCreateOrders();

  const tasksEnabled = useMenuSettings(s => s.enabled?.tasks);
  const taskAccess = useRoleAccess(s => s.data?.access.tasks?.view);
  const { data: tasks } = useQuery<Task[]>({
    queryKey: ["tasks"],
    queryFn: () => apiGet<Task[]>("/api/tasks"),
    enabled: !!user && tasksEnabled !== false && taskAccess === true,
  });
  const openTasksByOrder = useMemo(() => {
    const counts = new Map<string, number>();
    if (tasksEnabled === false || taskAccess !== true) return counts;
    for (const task of tasks ?? []) {
      if (task.orderId && task.status !== "Done") {
        counts.set(task.orderId, (counts.get(task.orderId) ?? 0) + 1);
      }
    }
    return counts;
  }, [tasks, tasksEnabled, taskAccess]);
  const orderWorkSummary = (order: Order) => {
    const next = (order.fittings ?? []).filter(f => isUpcomingFitting(f)).sort(compareFittingsByDate)[0];
    const count = openTasksByOrder.get(order.id);
    return [next ? "Next fitting: " + formatFittingDate(next) : "", count ? count + (count === 1 ? " open task" : " open tasks") : ""].filter(Boolean).join(" · ");
  };

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [staffFilter, setStaffFilter] = useState<string>("all");
  const entryDeadline = params.deadline === "late" || params.deadline === "soon" ? params.deadline : "all";
  const [deadline, setDeadline] = useState(entryDeadline);
  useEffect(() => setDeadline(entryDeadline), [entryDeadline]);
  const [sort, setSort] = useState("newest");
  const [search, setSearch] = useState("");
  const formMode = useFormMode();
  const [newOpen, setNewOpen] = useState(false);

  const { data: orders, isLoading, isError, refetch } = useQuery<Order[]>({
    queryKey: ["orders"],
    queryFn: () => apiGet<Order[]>("/api/orders"),
  });
  const { data: settings } = useQuery<Settings>({
    queryKey: ["settings"],
    queryFn: () => apiGet<Settings>("/api/settings"),
  });
  const invoicePrefix = settings?.invoicePrefix;
  const { data: users } = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: () => apiGet<User[]>("/api/users"),
  });

  const enriched = useMemo(() => {
    const base = (orders || []).map((o) => ({
      ...o,
      paid:
        o.payments?.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) ?? 0,
    }));
    if (scopeToMine && user) {
      return base.filter((o) => o.assignedStaffId === user.id);
    }
    return base;
  }, [orders, scopeToMine, user]);

  const stats = useMemo(() => {
    const total = enriched.length;
    const active = enriched.filter(isActiveStudioOrder).length;
    const waiting = enriched.filter(isWaitingStudioOrder).length;
    const ready = enriched.filter((o) => o.status === "Ready").length;
    const completedThisMonth = enriched.filter(
      (o) => isCollectedStudioOrder(o) && sameMonth(o.orderDate)
    ).length;
    return { total, active, waiting, ready, completedThisMonth, overdue: enriched.filter(late).length, upcoming: enriched.filter(dueSoon).length };
  }, [enriched]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched
      .filter(o => deadline === "all" || (deadline === "late" ? late(o) : deadline === "soon" ? dueSoon(o) : deadline === "priority" ? awaitingDelivery(o) && o.priority === "High" : awaitingDelivery(o) && !o.deliveryDate))
      .filter((o) => statusFilter === "all" || (statusFilter === "group-active" ? isActiveStudioOrder(o) : statusFilter === "group-waiting" ? isWaitingStudioOrder(o) : o.status === statusFilter))
      .filter(
        (o) => staffFilter === "all" || o.assignedStaffId === staffFilter
      )
      .filter(
        (o) =>
          !q ||
          o.garmentDesign?.toLowerCase().includes(q) ||
          o.customer?.name?.toLowerCase().includes(q) || invoiceNumber(o, invoicePrefix).toLowerCase().includes(q)
      ).sort((a,b) => sort === "deadline" ? (a.deliveryDate ? new Date(a.deliveryDate).getTime() : Infinity) - (b.deliveryDate ? new Date(b.deliveryDate).getTime() : Infinity) : new Date(b.orderDate).getTime()-new Date(a.orderDate).getTime());
  }, [enriched, statusFilter, staffFilter, search, deadline, sort, invoicePrefix]);

  const clearFilters = () => {
    setStatusFilter("all");
    setStaffFilter("all");
    setSearch("");
    setDeadline("all");
    setSort("newest");
  };

  const pageSize = useStudioPageSize(2, 10);
  const paging=usePage(rows,pageSize,JSON.stringify([search,statusFilter,staffFilter,deadline,sort]));

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:pt-5 max-w-[1300px] mx-auto w-full" data-atelier-surface="orders">
      {onDesignPlanner&&<nav className="mb-4 flex gap-6 border-b border-[#EEDFE3]" aria-label="Orders sections"><span className="flex min-h-11 items-center border-b-2 border-[#800020] px-1 text-sm font-semibold text-[#800020]">Order list</span><button type="button" onClick={onDesignPlanner} className="min-h-11 px-1 text-sm text-stone-600">Design planner</button></nav>}
      <PageHeader
        eyebrow={scopeToMine ? "My work" : "Production"}
        eyebrowIcon={ShoppingBag}
        title="Orders"
        subtitle={scopeToMine ? "Assigned orders" : undefined}
        actions={
          canCreate ? (
            <PremiumButton onClick={() => (formMode === "popup" ? setNewOpen(true) : go("new-order"))}>
              <Plus className="w-4 h-4" />
              New order
            </PremiumButton>
          ) : undefined
        }
      />

      {formMode === "popup" && (
        <ResponsiveForm open={newOpen} onOpenChange={setNewOpen} title="New order" description="Book the commission, agree the price and deposit." maxWidth="sm:max-w-[680px]">
          <NewOrder embedded onClose={() => setNewOpen(false)} onCreated={(id) => { setNewOpen(false); go("order", { id }); }} />
        </ResponsiveForm>
      )}

      {!isLoading&&!isError&&<p className="mb-3 pb-3 text-sm text-stone-600">{stats.active} active · {stats.waiting} waiting · {stats.ready} ready · {stats.completedThisMonth} completed (booked this month)</p>}
      {!isLoading&&!isError&&<div className="mb-4 flex flex-wrap gap-2">
        <PremiumButton variant="outline" aria-pressed={deadline==="late"} onClick={()=>setDeadline(deadline==="late"?"all":"late")}>Overdue ({stats.overdue})</PremiumButton>
        <PremiumButton variant="outline" aria-pressed={deadline==="soon"} onClick={()=>setDeadline(deadline==="soon"?"all":"soon")}>Due within 7 days ({stats.upcoming})</PremiumButton>
      </div>}
      {/* Filter bar */}
      <SectionCard className="mb-6" bodyClassName="py-3">
        <div className="flex flex-col @min-[680px]:flex-row @min-[680px]:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
            <Input
              aria-label="Search orders"
              placeholder="Search orders"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 rounded-xl min-h-12 bg-white"
            />
          </div>
        </div>
        <details data-atelier-soft-fold className="group mt-2 rounded-xl">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden"><span>Filters &amp; sorting</span><span className="text-xs font-normal">{[statusFilter!=="all",!scopeToMine&&staffFilter!=="all",deadline!=="all",sort!=="newest"].filter(Boolean).length || "No"} active <span aria-hidden="true" className="inline-block group-open:rotate-180">⌄</span></span></summary>
          <div className="px-3 pb-3"><div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger aria-label="Filter by status" className="w-full @min-[680px]:w-[190px] rounded-xl min-h-12 text-sm bg-white">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="group-active">Active orders</SelectItem>
              <SelectItem value="group-waiting">Waiting orders</SelectItem>
              {ORDER_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!scopeToMine && (
            <Select value={staffFilter} onValueChange={setStaffFilter}>
              <SelectTrigger aria-label="Filter by staff member" className="w-full @min-[680px]:w-[180px] rounded-xl min-h-12 text-sm bg-white">
                <SelectValue placeholder="All staff" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All staff</SelectItem>
                {(users || []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.fullName || u.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-2"><select aria-label="Delivery filter" value={deadline} onChange={e=>setDeadline(e.target.value)} className="min-h-12 rounded-xl border bg-white p-2 text-base"><option value="all">All deadlines</option><option value="late">Overdue</option><option value="soon">Due within 7 days</option><option value="priority">High priority</option><option value="missing">No delivery date</option></select><select aria-label="Sort orders" value={sort} onChange={e=>setSort(e.target.value)} className="min-h-12 rounded-xl border bg-white p-2 text-base"><option value="newest">Newest first</option><option value="deadline">Earliest delivery first</option></select></div>
</div></details>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm"><span role="status" className="text-stone-600">{isLoading||isError?"":`${rows.length} of ${enriched.length} orders`}</span><button type="button" onClick={clearFilters} className="text-xs min-h-12 font-medium underline text-[#800020]">Reset filters</button></div>
      </SectionCard>

      {/* Orders table */}
      <SectionCard bodyClassName="p-0">
        {isLoading ? (
          <SkeletonList rows={6} />
        ) : isError ? (<div role="alert" className="p-5 text-sm">Could not load orders. <button type="button" className="underline text-[#800020]" onClick={()=>void refetch()}>Try again</button></div>) : rows.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title={
              scopeToMine
                ? "No orders assigned to you yet"
                : "No orders match your filters"
            }
            description={
              scopeToMine
                ? "When the studio assigns you a garment, it'll appear here."
                : "Try adjusting your search or filters, or create a new commission."
            }
            action={
              scopeToMine ? undefined : (
                <PremiumButton variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </PremiumButton>
              )
            }
          />
        ) : (
          <>
            {/* Desktop: invoice register table */}
            <div className="hidden @min-[900px]:block overflow-x-auto scroll-slim">
              <table data-atelier-soft-table className="w-full lg:min-w-[900px] table-fixed text-sm">
                <colgroup>
                  <col className="w-[132px]" />
                  <col />
                  <col />
                  <col className="hidden lg:table-column w-[92px]" />
                  <col className="w-[92px]" />
                  <col className="w-[150px]" />
                  {canSeeMoney && (
                    <>
                      <col className="w-[112px]" />
                      <col className="w-[112px]" />
                      <col className="w-[112px]" />
                    </>
                  )}
                </colgroup>
                <thead>
                  <tr className="bg-[#FCF8F9]/60 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
                    <th className="px-4 py-3 text-left font-semibold">Invoice</th>
                    <th className="px-3 py-3 text-left font-semibold">Customer</th>
                    <th className="px-3 py-3 text-left font-semibold">Garment</th>
                    <th className="hidden lg:table-cell px-3 py-3 text-left font-semibold">Ordered</th>
                    <th className="px-3 py-3 text-left font-semibold">Delivery</th>
                    <th className="px-3 py-3 text-left font-semibold">Status</th>
                    {canSeeMoney && (
                      <>
                        <th className="px-3 py-3 text-right font-semibold">Amount</th>
                        <th className="hidden lg:table-cell px-3 py-3 text-right font-semibold">Paid</th>
                        <th className="hidden lg:table-cell px-4 py-3 text-right font-semibold">Balance</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {paging.items.map((o) => {
                    const workSummary = orderWorkSummary(o);
                    const overdue = late(o);
                    const balance = Math.max(0, (Number(o.sellingPrice) || 0) - o.paid);
                    const settled = o.sellingPrice > 0 && balance === 0;
                    return (
                      <tr
                        key={o.id}
                        onClick={() => go("order", { id: o.id })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            go("order", { id: o.id });
                          }
                        }}
                        tabIndex={0}
                        role="link"
                        className="group cursor-pointer align-middle hover:bg-[#FCF8F9] focus-visible:bg-[#FCF8F9] focus-visible:outline-none transition-colors"
                      >
                        <td className="px-4 py-3.5 text-[12px] font-medium tabular-nums text-stone-600 whitespace-nowrap">
                          {invoiceNumber(o, invoicePrefix)}
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={cn(
                                "w-8 h-8 rounded-full bg-gradient-to-br flex items-center justify-center text-white text-[11px] font-semibold shrink-0",
                                AVATAR_GRADIENTS[hashIndex(o.customer?.id || o.id, AVATAR_GRADIENTS.length)]
                              )}
                            >
                              {initials(o.customer?.name || "?")}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-medium text-[#2F151B] group-hover:text-[#800020] transition-colors">
                                {o.customer?.name || "—"}
                              </div>
                              {o.priority === "High" && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-[#800020] font-semibold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#800020]" />
                                  Priority
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="truncate text-[#2F151B]">{o.garmentDesign || "—"}</div>
                          {workSummary && <div className="text-xs text-stone-600">{workSummary}</div>}
                          {o.assignedStaff && (
                            <div className="truncate text-xs text-stone-400">
                              {o.assignedStaff.fullName}
                            </div>
                          )}
                        </td>
                        <td className="hidden lg:table-cell px-3 py-3.5 text-[12px] text-stone-500 tabular-nums whitespace-nowrap">
                          {shortDate(o.orderDate)}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-3.5 text-[12px] tabular-nums whitespace-nowrap",
                            overdue ? "text-amber-700 font-semibold" : "text-stone-500"
                          )}
                        >
                          <span className="inline-flex items-center gap-1">
                            {overdue && <AlertCircle className="w-3 h-3 shrink-0" />}
                            {o.deliveryDate ? shortDate(o.deliveryDate) : "—"}
                          </span>
                        </td>
                        <td className="px-3 py-3.5">
                          <StatusBadge status={o.status} />
                        </td>
                        {canSeeMoney && (
                          <>
                            <td className="px-3 py-3.5 text-right font-medium tabular-nums text-[#2F151B] whitespace-nowrap">
                              {formatCurrency(o.sellingPrice)}
                            </td>
                            <td className="hidden lg:table-cell px-3 py-3.5 text-right tabular-nums text-stone-600 whitespace-nowrap">
                              {formatCurrency(o.paid)}
                            </td>
                            <td
                              className={cn(
                                "hidden lg:table-cell px-4 py-3.5 text-right font-semibold tabular-nums whitespace-nowrap",
                                settled ? "text-emerald-700" : balance > 0 ? "text-[#800020]" : "text-stone-400"
                              )}
                            >
                              {settled ? "Settled" : formatCurrency(balance)}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile: one card per invoice */}
            <ul data-atelier-soft-rows className="@min-[900px]:hidden">
              {paging.items.map((o) => {
                const workSummary = orderWorkSummary(o);
                const overdue = late(o);
                const balance = Math.max(0, (Number(o.sellingPrice) || 0) - o.paid);
                const settled = o.sellingPrice > 0 && balance === 0;
                return (
                  <li key={o.id} className="rounded-xl">
                    <button
                      onClick={() => go("order", { id: o.id })}
                      className="w-full h-full min-w-0 text-left px-3 py-4 sm:px-4 active:bg-[#FCF8F9] hover:bg-[#FCF8F9] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[#2F151B]">
                            {o.customer?.name || "—"}
                          </div>
                          <div className="truncate text-[13px] text-stone-600">
                            {o.garmentDesign || "—"}
                          </div>
                        </div>
                        <StatusBadge status={o.status} />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-stone-400">
                        <span className="tabular-nums">{invoiceNumber(o, invoicePrefix)}</span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 tabular-nums",
                            overdue && "text-amber-700 font-semibold"
                          )}
                        >
                          {overdue && <AlertCircle className="w-3 h-3" />}
                          {overdue?"Overdue · ":"Due "}{o.deliveryDate ? shortDate(o.deliveryDate) : "Not scheduled"}
                        </span>
                      </div>
                      {workSummary && <p className="mt-2 text-xs text-stone-600">{workSummary}</p>}
                      {canSeeMoney && (
                        <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-md bg-[#FCF8F9] px-3 py-2 text-[12px] tabular-nums min-[420px]:grid-cols-3">
                          <div className="min-w-0">
                            <div className="text-[11px] uppercase tracking-wide text-stone-400">Amount</div>
                            <div className="font-medium text-[#2F151B]">{formatCurrency(o.sellingPrice)}</div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] uppercase tracking-wide text-stone-400">Paid</div>
                            <div className="text-stone-600">{formatCurrency(o.paid)}</div>
                          </div>
                          <div className="col-span-2 min-w-0 pt-1 text-left min-[420px]:col-span-1 min-[420px]:border-0 min-[420px]:pt-0 min-[420px]:text-right">
                            <div className="text-[11px] uppercase tracking-wide text-stone-400">Balance</div>
                            <div className={cn("font-semibold", settled ? "text-emerald-700" : balance > 0 ? "text-[#800020]" : "text-stone-400")}>
                              {settled ? "Settled" : formatCurrency(balance)}
                            </div>
                          </div>
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            <PageControls {...paging}/>
          </>
        )}
      </SectionCard>

      {/* Back link */}
      <button
        onClick={() => go("dashboard")}
        className="mt-6 inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-[#800020] transition"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to dashboard
      </button>
    </div>
  );
}
