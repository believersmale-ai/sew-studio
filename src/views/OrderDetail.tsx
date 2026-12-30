"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Plus,
  CalendarDays,
  Phone,
  Mail,
  CheckCircle2,
  AlertCircle,
  Clock,
  StickyNote,
  Pencil,
  UserCircle2,
  MapPin,
  Sparkles,
  Image as ImageIcon,
  Link2,
  Printer,
  ReceiptText,
  FileText,
  Scissors,
  Calculator,
  Trash2,
  ChevronDown,
} from "lucide-react";

import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import { useNav } from "@/stores/nav";
import { useRole } from "@/stores/role";
import {
  formatCurrency,
  formatDate,
  shortDate,
  todayISO,
  isOverdue,
  ORDER_STATUSES,
  PRIORITY_LEVELS,
  orderOverheadMargin,
  overheadRecoveryRatePercent,
  defaultMarkupPercent,
  suggestedPriceFor,
} from "@/lib/format.ts";
import type { Order, Settings } from "@/lib/types";

import { Invoice } from "@/components/atelier/Invoice";
import { PaymentReceipts } from "@/components/atelier/PaymentReceipts";
import { receiptPayments } from "@/lib/payment-receipt";
import {formatInventoryMoney} from "@/lib/inventory-workflow";
import { OrderCostReconciliation } from "@/components/atelier/OrderCostReconciliation";
import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { ImageUpload } from "@/components/atelier/ImageUpload";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { ConfirmDeleteDialog } from "@/components/atelier/ConfirmDeleteDialog";
import { StatusBadge } from "@/components/atelier/StatusBadge";
import { StatusStepper } from "@/components/atelier/StatusStepper";
import { BespokeShipments } from "@/components/atelier/BespokeShipments";
import { DesignDecisions } from "@/components/atelier/DesignDecisions";
import { InternationalCosts } from "@/components/atelier/InternationalCosts";
import { InternationalSettlements } from "@/components/atelier/InternationalSettlements";
import { InternationalReceiptMatch } from "@/components/atelier/InternationalReceiptMatch";
import { QualityInspections } from "@/components/atelier/QualityInspections";
import { ProductionStageTracker } from "@/components/atelier/ProductionStageTracker";
import { formatFittingDate, fittingScheduleStatus, isUpcomingFitting } from "@/lib/fitting-status";
import { ALL_STAGES, completedCount, daysSinceProductionStarted, logOf } from "@/lib/production-stages";
import { EmptyState, SkeletonCard } from "@/components/atelier/EmptyState";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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

export default function OrderDetail() {
  const { selectedId, go, params } = useNav();
  const qc = useQueryClient();
  const { canSeeBusiness, isOwner } = useRole();
  const canSeeMoney = canSeeBusiness();
  const owner = isOwner();
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [generatingPortal, setGeneratingPortal] = useState(false);
  const [tab, setTab] = useState<"invoice" | "receipts" | "production" | "costing" | null>(()=>canSeeMoney && params.receipt ? "receipts" : params.recordPayment==="1"&&canSeeMoney?"invoice":null);
  const [autoPayment,setAutoPayment] = useState(()=>params.recordPayment==="1"&&canSeeMoney);
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(() => params.receipt || null);

  const { data: order, isLoading, isError, error, refetch } = useQuery<Order>({
    queryKey: ["order", selectedId],
    queryFn: () => apiGet<Order>(`/api/orders/${selectedId}`),
    enabled: !!selectedId,
    retry: 1,
  });

  const { data: settings, isLoading: settingsLoading, isError: settingsError, refetch: refetchSettings } = useQuery<Settings>({
    queryKey: ["settings"],
    queryFn: () => apiGet<Settings>("/api/settings"),
  });

  const {data:inventoryUsage,isError:inventoryUsageError,refetch:retryInventoryUsage}=useQuery<{lines:{id:string;name:string;unit:string;quantityDelta:number;costImpact:number|null}[];totalMaterialCost:number;unpriced:number}>({
    queryKey:["order-inventory",selectedId],queryFn:()=>apiGet(`/api/orders/${selectedId}/inventory`),enabled:!!selectedId&&canSeeMoney
  });
  const currency = settings?.currency || "GHS";
  // Standard overhead recovery: this order's share of overhead is a % of its
  // direct (non-labour) cost — see orderOverheadMargin in lib/format.ts.
  const overhead = useMemo(
    () => (order ? orderOverheadMargin(order, settings) : 0),
    [order, settings]
  );
  const overheadRate = useMemo(() => overheadRecoveryRatePercent(settings), [settings]);
  // Minimum selling price that recovers fabric + labour + overhead (no profit).
  const breakEvenPrice = useMemo(
    () =>
      (Number(order?.fabricCost) || 0) +
      (Number(order?.labourCost) || 0) +
      (Number(order?.otherCost) || 0) +
      overhead,
    [order, overhead]
  );

  const paid = useMemo(
    () =>
      order?.payments?.reduce(
        (sum, p) => sum + (Number(p.amount) || 0),
        0
      ) ?? 0,
    [order]
  );
  const outstanding = useMemo(() => {
    const selling = Number(order?.sellingPrice) || 0;
    return Math.max(0, selling - paid);
  }, [order, paid]);
  const trueCost = useMemo(() => {
    const fabric = Number(order?.fabricCost) || 0;
    const labour = Number(order?.labourCost) || 0;
    const other = Number(order?.otherCost) || 0;
    return fabric + labour + other + overhead;
  }, [order, overhead]);
  const suggestedPrice = useMemo(
    () =>
      order?.suggestedPrice != null && Number(order.suggestedPrice) > 0
        ? Number(order.suggestedPrice)
        : suggestedPriceFor(trueCost, order?.markupPercent ?? defaultMarkupPercent(settings)),
    [order, trueCost, settings]
  );
  const estMargin = useMemo(() => {
    const selling = Number(order?.sellingPrice) || 0;
    return selling - trueCost;
  }, [order, trueCost]);

  const paidPct = order && order.sellingPrice > 0
    ? Math.min(100, Math.round((paid / order.sellingPrice) * 100))
    : 0;

  const daysInProduction = daysSinceProductionStarted(order);

  // Keep the existing controls and endpoint, with immediate guarding across all stage controls.
  type StageChange = string | { stageUpdate: { stage: string; state: "done" | "skipped" | "pending" } };
  type StageControl = "invoice" | "journey" | "checklist";
  const stageSaveInFlight = useRef(false);
  const statusMut = useMutation({
    mutationFn: ({ orderId, change }: { orderId: string; change: StageChange; control: StageControl }) =>
      apiPatch<Order>(`/api/orders/${orderId}`, typeof change === "string" ? { status: change } : change),
    onSuccess: (updated, { orderId }) => {
      qc.setQueryData(["order", orderId], updated);
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onSettled: () => { stageSaveInFlight.current = false; },
  });
  const saveStageChange = (change: StageChange, control: StageControl) => {
    if (!selectedId || stageSaveInFlight.current || (typeof change === "string" && change === order?.status)) return;
    stageSaveInFlight.current = true;
    statusMut.mutate({ orderId: selectedId, change, control });
  };
  const stageFeedback = (control: StageControl) => {
    const active = statusMut.variables?.orderId === selectedId && statusMut.variables?.control === control;
    const change = active ? statusMut.variables?.change : undefined;
    const saved = change === undefined ? "" : typeof change === "string"
      ? `Status updated to ${statusMut.data?.status ?? change}.`
      : `${change.stageUpdate.stage}: ${change.stageUpdate.state === "done" ? "completed" : change.stageUpdate.state === "skipped" ? "marked not needed" : "reopened"}.`;
    const message = !active ? "" : statusMut.isPending ? "Saving stage…"
      : statusMut.isError ? "Could not save the stage. Try again."
      : statusMut.isSuccess ? saved : "";
    return <div data-stage-feedback={control} className="min-w-0 text-sm" aria-atomic="true" role="status">
      {message && <p className={cn("rounded-lg px-3 py-2", statusMut.isError ? "bg-red-50 text-red-800" : "bg-[#f8eef1] text-[#581731]")}>{message}</p>}
    </div>;
  };

  // Edit order details (owner)
  const editMut = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiPatch<Order>(`/api/orders/${selectedId}`, body),
    onSuccess: (updated) => {
      toast.success("Order updated");
      qc.setQueryData(["order", selectedId], updated);
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      setEditOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Delete order (owner)
  const deleteMut = useMutation({
    mutationFn: () => apiDelete(`/api/orders/${selectedId}`),
    onSuccess: () => {
      toast.success("Order deleted");
      setDeleteOpen(false);
      qc.removeQueries({ queryKey: ["order", selectedId] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
      qc.invalidateQueries({ queryKey: ["customer"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      go("orders");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Payment mutation
  const payMut = useMutation({
    mutationFn: (body: { amount: number; method?: string; note?: string; requestId: string }) =>
      apiPost(`/api/orders/${selectedId}/payments`, body),
    onSuccess: async () => {
      toast.success("Payment recorded");
      await qc.invalidateQueries({ queryKey: ["order", selectedId] });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Fitting mutation
  const fitMut = useMutation({
    mutationFn: (body: { date: string; notes?: string }) =>
      apiPost(`/api/orders/${selectedId}/fittings`, {
        ...body,
        status: "Scheduled",
      }),
    onSuccess: async () => {
      toast.success("Fitting scheduled");
      await qc.invalidateQueries({ queryKey: ["order", selectedId] });
      qc.invalidateQueries({queryKey:["orders"]});qc.invalidateQueries({queryKey:["dashboard"]});
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Task mutation (uses /api/tasks with orderId)
  const taskMut = useMutation({
    mutationFn: (body: {
      title: string;
      priority: string;
      dueDate?: string;
    }) =>
      apiPost(`/api/tasks`, {
        ...body,
        orderId: selectedId,
        status: "To Do",
      }),
    onSuccess: async () => {
      toast.success("Task added");
      await qc.invalidateQueries({ queryKey: ["order", selectedId] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Notes mutation
  const notesMut = useMutation({
    mutationFn: (notes: string) =>
      apiPatch<Order>(`/api/orders/${selectedId}`, { notes }),
    onSuccess: async (updated) => {
      toast.success("Notes saved");
      qc.setQueryData(["order", selectedId], updated);
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Design image mutation
  const imageMut = useMutation({
    mutationFn: (designImage: string) =>
      apiPatch<Order>(`/api/orders/${selectedId}`, { designImage }),
    onSuccess: async (updated) => {
      toast.success("Design image updated");
      qc.setQueryData(["order", selectedId], updated);
      qc.invalidateQueries({ queryKey: ["orders"] });
      setImageDialogOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!selectedId) {
    return (
      <div className="@container p-3 sm:p-5 max-w-[1300px] mx-auto w-full">
        <SectionCard>
          <EmptyState
            icon={AlertCircle}
            title="No order selected"
            description="Select an order."
          />
        </SectionCard>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="@container p-3 sm:p-5 max-w-[1300px] mx-auto w-full">
        <button
          onClick={() => go("orders")}
          className="inline-flex min-h-12 items-center gap-1.5 text-sm text-stone-500 hover:text-[#800020] transition mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to orders
        </button>
        <SectionCard>
          <EmptyState
            icon={AlertCircle}
            title="Couldn't open this order"
            description={
              error instanceof Error && error.message
                ? error.message
                : "Something went wrong loading this order. It may have been removed, or you may not have access to it."
            }
            action={
              <PremiumButton variant="outline" onClick={() => refetch()}>
                Try again
              </PremiumButton>
            }
          />
        </SectionCard>
      </div>
    );
  }

  if (isLoading || !order) {
    return (
      <div className="@container p-3 sm:p-5 max-w-[1300px] mx-auto w-full">
        <button
          onClick={() => go("orders")}
          className="inline-flex min-h-12 items-center gap-1.5 text-sm text-stone-500 hover:text-[#800020] transition mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to orders
        </button>
        <div className="h-28 w-full rounded-xl bg-[#FCF8F9] border border-[#EEDFE3] shimmer mb-6" />
        <div className="grid grid-cols-1 @min-[900px]:grid-cols-3 gap-4">
          <div className="@min-[900px]:col-span-2 space-y-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      </div>
    );
  }

  const overdue = !!order.deliveryDate && isOverdue(order.deliveryDate);
  const custGrad =
    AVATAR_GRADIENTS[
      hashIndex(order.customer?.id || order.id, AVATAR_GRADIENTS.length)
    ];


  const activeTab: "invoice" | "receipts" | "production" | "costing" =
    !canSeeMoney && (tab === "invoice" || tab === "receipts" || tab === "costing") ? "production" : tab ?? "production";
  const TABS = [
    { key: "production" as const, label: "Order Journey", icon: Scissors },
    ...(canSeeMoney ? [{ key: "invoice" as const, label: "Invoice", icon: FileText }, { key: "receipts" as const, label: "Receipts", icon: ReceiptText }] : []),
    ...(canSeeMoney ? [{ key: "costing" as const, label: "Costing", icon: Calculator }] : []),
  ];

  const receiptableIds = new Set(receiptPayments(order.payments, order.id).map(p => p.id));
  const financialsBlock = (
    <>
          
          {canSeeMoney ? (
          <SectionCard
            title="Financials"
            action={<PaymentDialog key={selectedId} currency={currency} onConfirm={(b) => payMut.mutateAsync(b)} />}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-5">
              <Stat
                label="Selling price"
                value={formatCurrency(order.sellingPrice, currency)}
                primary
              />
              <Stat
                label="Paid so far"
                value={formatCurrency(paid, currency)}
                sub={`${paidPct}% of total`}
              />
              <Stat
                label="Outstanding balance"
                value={formatCurrency(outstanding, currency)}
                tone={outstanding > 0 ? "warn" : "ok"}
              />
              <Stat
                label="Fabric cost"
                value={formatCurrency(order.fabricCost, currency)}
              />
              <Stat
                label="Labour cost"
                value={formatCurrency(order.labourCost, currency)}
              />
              <Stat
                label="Other costs"
                value={formatCurrency(order.otherCost ?? 0, currency)}
              />
              <Stat
                label={order.overheadAmountSnapshot != null ? "Running costs (saved with order)" : overheadRate > 0 ? `Running costs (${overheadRate.toFixed(1)}% of ${settings?.overheadAllocationMethod === "revenue" ? "price before overhead" : "fabric cost"})` : "Running costs"}
                value={formatCurrency(overhead, currency)}
              />
              <Stat
                label="Estimated true cost"
                value={formatCurrency(trueCost, currency)}
              />
              <Stat
                label="Break-even price"
                value={formatCurrency(breakEvenPrice, currency)}
              />
              <Stat
                label={
                  order.markupPercent != null
                    ? `Suggested Price (${Number(order.markupPercent)}% mark-up)`
                    : "Suggested Price"
                }
                value={formatCurrency(suggestedPrice, currency)}
                sub={
                  Number(order.sellingPrice) === suggestedPrice
                    ? "Final price matches"
                    : `Final price ${formatCurrency(Math.abs((Number(order.sellingPrice) || 0) - suggestedPrice), currency)} ${(Number(order.sellingPrice) || 0) > suggestedPrice ? "above" : "below"}`
                }
              />
              <Stat
                label="Est. margin"
                value={formatCurrency(estMargin, currency)}
                tone={estMargin >= 0 ? "ok" : "warn"}
              />
            </div>

            {/* Paid progress bar */}
            {order.sellingPrice > 0 && (
              <div className="mb-5">
                <div className="flex justify-between text-[11px] uppercase tracking-[0.18em] text-stone-500 mb-1.5">
                  <span>Payment progress</span>
                  <span className="tabular-nums">{paidPct}%</span>
                </div>
                <div className="h-2 w-full bg-[#EEDFE3] rounded-full overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      paidPct >= 100 ? "bg-emerald-500" : "bg-[#800020]"
                    )}
                    style={{ width: `${paidPct}%` }}
                  />
                </div>
              </div>
            )}

            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-stone-500 font-semibold mb-2.5">
                Payments
              </div>
              {order.payments && order.payments.length > 0 ? (
                <div className="divide-y divide-[#EEDFE3]/70 border border-[#EEDFE3] rounded-md overflow-hidden">
                  {order.payments
                    .slice()
                    .sort(
                      (a, b) =>
                        new Date(b.date).getTime() - new Date(a.date).getTime()
                    )
                    .map((p) => (
                      <div
                        key={p.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FCF8F9]/60"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#2F151B] tabular-nums">
                              {formatCurrency(p.amount, currency)}
                            </div>
                            <div className="text-xs text-stone-400">
                              {formatDate(p.date)}
                              {p.method ? ` · ${p.method}` : ""}
                              {p.note ? ` · ${p.note}` : ""}
                            </div>
                          </div>
                        </div>
                        {receiptableIds.has(p.id) && <button type="button" className="shrink-0 min-h-11 rounded-md border border-[#E4DEDD] px-3 text-xs font-semibold text-[#800020] hover:bg-[#FCF8F9] print:hidden" onClick={() => { setReceiptPaymentId(p.id); setTab("receipts"); }}>Receipt</button>}
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-stone-400">
                  No payments recorded yet.
                </p>
              )}
            </div>
          </SectionCard>
          ) : (
            <SectionCard title="Production">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-5">
                <Stat
                  label="Current Status"
                  valueNode={<StatusBadge status={order.status} />}
                />
                {daysInProduction !== null && <Stat
                  label="Days in production"
                  value={`${daysInProduction}`}
                  sub={daysInProduction === 1 ? "day" : "days"}
                />}
                <Stat
                  label="Fittings"
                  value={`${(order.fittings ?? []).filter(f => isUpcomingFitting(f)).length}`}
                  sub="upcoming"
                />
                <Stat
                  label="Open Tasks"
                  value={`${(order.tasks ?? []).filter((t) => t.status !== "Done").length}`}
                  sub={`${order.tasks?.length ?? 0} total`}
                />
                <Stat
                  label="Priority"
                  valueNode={
                    order.priority ? (
                      <StatusBadge status={order.priority} dot={false} />
                    ) : (
                      <span className="text-stone-400">—</span>
                    )
                  }
                />
                <Stat
                  label="Assigned To"
                  value={order.assignedStaff?.fullName || "Unassigned"}
                />
              </div>
              <div className="rounded-md border border-[#EEDFE3] bg-[#FAF0F2] p-3.5 text-[12px] text-stone-600 leading-relaxed">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-stone-500 font-semibold mb-1.5">
                  <Sparkles className="w-3 h-3 text-[#800020]" />
                  Note
                </div>
                Financial details are managed by the studio. Focus on the
                production milestones below — fittings and tasks keep the
                garment moving.
              </div>
            </SectionCard>
          )}

    </>
  );

  return (
    <div className="@container p-3 sm:p-5 max-w-[1300px] mx-auto w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 print:hidden">
        <button
          onClick={() => go("orders")}
          className="inline-flex min-h-12 items-center gap-1.5 text-sm text-stone-500 hover:text-[#800020] transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to orders
        </button>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
        {activeTab === "invoice" && (
          <>
            <Select
              value={order.status}
              onValueChange={(v) => saveStageChange(v, "invoice")}
              disabled={statusMut.isPending}
            >
              <SelectTrigger aria-label="Change order status" className="flex-1 sm:flex-none sm:w-[180px] rounded-md h-9 text-sm bg-white">
                <SelectValue placeholder="Change status" />
              </SelectTrigger>
              <SelectContent>
                {ORDER_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {stageFeedback("invoice")}
            <PremiumButton variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" /> Print
            </PremiumButton>
          </>
        )}
        {owner && (
          <>
            <PremiumButton variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="w-3.5 h-3.5" /> Edit order
            </PremiumButton>
            <PremiumButton
              variant="outline"
              size="sm"
              onClick={() => setDeleteOpen(true)}
              className="text-red-700 hover:text-red-700 hover:border-red-300 hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </PremiumButton>
          </>
        )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Order sections"
        className="mb-3 flex flex-wrap gap-1 border-b border-[#EEDFE3] print:hidden"
      >
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setTab(key)}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors",
              activeTab === key
                ? "border-[#800020] text-[#800020]"
                : "border-transparent text-stone-500 hover:text-[#2F151B]"
            )}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === "invoice" && canSeeMoney && (
        <div className="mx-auto w-full max-w-[860px]">
          <Invoice
            order={order}
            settings={settings}
            currency={currency}
            paymentAction={<PaymentDialog currency={currency} initialOpen={autoPayment} onInitialOpenConsumed={()=>setAutoPayment(false)} onConfirm={(b) => payMut.mutateAsync(b)} />}
          />
        </div>
      )}

      {activeTab === "receipts" && canSeeMoney && (
        <div className="mx-auto w-full max-w-[760px]">
          {settingsLoading ? <p role="status" className="p-3 text-sm text-stone-600">Loading studio details…</p> : settingsError || !settings ? <p role="alert" className="p-3 text-sm text-stone-600">Studio details unavailable. <button type="button" className="font-semibold text-[#800020] underline" onClick={() => void refetchSettings()}>Retry</button></p> : <PaymentReceipts key={order.id} order={order} settings={settings} selectedPaymentId={receiptPaymentId} onSelectPayment={setReceiptPaymentId} onViewInvoice={() => setTab("invoice")}/>}
        </div>
      )}

      {owner&&activeTab !== "receipts"&&<button type="button" className="mb-3 min-h-11 rounded-lg border px-3 text-sm text-[#800020]" onClick={()=>go("customer",{id:order.customerId,params:{measure:"1"}})}>Record a measurement</button>}
      {activeTab === "costing" && canSeeMoney && (
        <div className="mx-auto w-full max-w-[900px] space-y-4">
          {financialsBlock}
          {inventoryUsageError&&<p className="text-sm text-amber-800">Inventory material usage could not be loaded. <button type="button" className="underline" onClick={()=>void retryInventoryUsage()}>Retry</button></p>}
          {!!inventoryUsage?.lines.length&&<SectionCard title="Actual stock used"><div className="space-y-3 p-3">
            <div className="rounded-lg border border-[#EEDFE3] bg-[#FAF4F6] p-3"><p className="text-xs text-stone-600">Tracked material cost to date</p><p className="text-xl font-semibold text-[#800020] tabular-nums">{formatInventoryMoney(inventoryUsage.totalMaterialCost,currency)}</p><p className="text-xs mt-1 text-stone-600">Actual stock movements are separate from the original quote. Review the actual cost breakdown at completion.</p></div>
            {!!inventoryUsage.unpriced&&<p className="text-xs text-amber-800">Some older movements have no recorded unit cost.</p>}
            {inventoryUsage.lines.map(line=><div key={line.id} className="flex flex-wrap justify-between gap-2 border-b border-[#EEDFE3] py-2 text-sm"><span>{line.name} · {Math.abs(line.quantityDelta)} {line.unit} {line.quantityDelta<0?"issued":"returned"}</span><span className="font-medium tabular-nums">{line.costImpact===null?"Unpriced":formatInventoryMoney(line.costImpact,currency)}</span></div>)}
          </div></SectionCard>}
          {owner && <SectionCard title="Estimated → Quoted → Actual → Final Profit"><OrderCostReconciliation orderId={order.id} currency={currency}/></SectionCard>}
        </div>
      )}

      {activeTab === "production" && (
        <>
      {/* Hero design image */}
      {order.designImage ? (
        <div className="relative mb-6 animate-fade-in-up">
          <img
            src={order.designImage}
            alt={order.garmentDesign || "Design image"}
            className="w-full aspect-video rounded-xl object-cover elevate-md bg-[#FAF0F2]"
          />
          {canSeeMoney && (
            <button
              onClick={() => setImageDialogOpen(true)}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/95 backdrop-blur border border-[#EEDFE3] rounded-md hover:bg-white transition elevate-sm"
            >
              <Pencil className="w-3 h-3" /> Edit image
            </button>
          )}
        </div>
      ) : canSeeMoney ? (
        <button
          onClick={() => setImageDialogOpen(true)}
          className="w-full mb-6 aspect-video rounded-xl border-2 border-dashed border-[#EEDFE3] bg-[#FAF0F2] flex flex-col items-center justify-center gap-2 hover:border-[#800020]/40 hover:bg-[#FCF8F9] transition group animate-fade-in-up"
        >
          <div className="w-10 h-10 rounded-full bg-white border border-[#EEDFE3] flex items-center justify-center">
            <ImageIcon className="w-4 h-4 text-stone-400 group-hover:text-[#800020] transition" />
          </div>
          <span className="text-xs text-stone-500 group-hover:text-[#800020] font-medium">
            Add a design image
          </span>
          <span className="text-[11px] text-stone-400">
            Paste a photo or illustration URL
          </span>
        </button>
      ) : null}

      {/* Premium header band */}
      <div className="rounded-xl elevate-md surface-premium border border-[#EEDFE3] p-6 mb-6 animate-fade-in-up">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="min-w-0 flex-1">
            <h2
              className="font-sans font-semibold text-[#2F151B] leading-[1.1]"
              style={{ fontSize: "clamp(26px, 3.4vw, 34px)" }}
            >
              {order.garmentDesign}
            </h2>
            <button
              onClick={() => go("customer", { id: order.customerId })}
              className="inline-flex items-center gap-2 mt-2 group"
            >
              <div
                className={cn(
                  "w-6 h-6 rounded-full bg-gradient-to-br flex items-center justify-center text-white text-[11px] font-semibold",
                  custGrad
                )}
              >
                {initials(order.customer?.name || "?")}
              </div>
              <span className="text-sm text-[#800020] hover:underline font-medium">
                {order.customer?.name || "—"}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4 text-[12px] text-stone-500">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5" />
                Ordered {formatDate(order.orderDate)}
              </span>
              <span
                className={cn(
                  "flex items-center gap-1.5",
                  overdue && "text-amber-700 font-semibold"
                )}
              >
                <Clock className="w-3.5 h-3.5" />
                Delivery{" "}
                {order.deliveryDate ? formatDate(order.deliveryDate) : "—"}
                {overdue && (
                  <span className="text-[11px] uppercase tracking-wide ml-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> overdue
                  </span>
                )}
              </span>
              {order.priority && (
                <StatusBadge status={order.priority} dot={false} />
              )}
              {order.assignedStaff && (
                <span className="flex items-center gap-1.5">
                  <UserCircle2 className="w-3.5 h-3.5" />
                  {order.assignedStaff.fullName}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canSeeMoney ? (
              <Select
                value={order.status}
                onValueChange={(v) => saveStageChange(v, "journey")}
                disabled={statusMut.isPending}
              >
                <SelectTrigger aria-label="Change order status" className="w-full sm:w-[180px] rounded-md h-9 text-sm bg-white">
                  <SelectValue placeholder="Change status" />
                </SelectTrigger>
                <SelectContent>
                  {ORDER_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <StatusBadge status={order.status} />
            )}
          </div>
        </div>
      </div>

      {stageFeedback("journey")}
      <div data-order-stage-surface>
      {/* Order Journey / Stepper */}
      <SectionCard
        title="Order journey"
        className="mb-6"
        bodyClassName="pt-6"
      >
        <StatusStepper current={order.status} />
      </SectionCard>

      {/* Detailed production stages */}
      <SectionCard
        title="Production Stages"
        description={`${completedCount(logOf(order))} of ${ALL_STAGES.length} stages completed.`}
        className="mb-6"
        bodyClassName="pt-4"
      >
        <ProductionStageTracker
          log={logOf(order)}
          disabled={statusMut.isPending}
          onChange={(stage, state) => saveStageChange({ stageUpdate: { stage, state } }, "checklist")}
        />
        {stageFeedback("checklist")}
      </SectionCard>
      </div>

      <div className="mb-4">
        <OrderDisclosure key={"quality-"+order.id} title="Quality inspections">
          <QualityInspections key={order.id} orderId={order.id} canInspect={canSeeMoney}/>
        </OrderDisclosure>
      </div>
          <div className="grid grid-cols-1 @min-[900px]:grid-cols-3 gap-4">
            <div className="@min-[900px]:col-span-2 space-y-4 min-w-0">
              {!canSeeMoney && financialsBlock}
          {/* Fittings */}
          <SectionCard
            title="Fittings"
            action={<div className="flex flex-wrap gap-2"><FittingDialog initialOpen={params.scheduleFitting==="1"} onConfirm={(b) => fitMut.mutate(b)} />{owner&&<PremiumButton variant="outline" size="sm" onClick={()=>go("customer",{id:order.customerId,params:{measure:"1"}})}>Record a measurement</PremiumButton>}</div>}
          >
            {order.fittings && order.fittings.length > 0 ? (
              <div className="space-y-2.5">
                {order.fittings.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-start justify-between gap-3 p-3.5 border border-[#EEDFE3] rounded-md hover:bg-[#FCF8F9]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#2F151B] flex items-center gap-1.5">
                        <CalendarDays className="w-3.5 h-3.5 text-stone-400" />
                        {formatFittingDate(f)}
                      </div>
                      {f.notes && (
                        <div className="text-[12px] text-stone-500 mt-1">
                          {f.notes}
                        </div>
                      )}
                    </div>
                    <StatusBadge status={fittingScheduleStatus(f)} />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={CalendarDays}
                title="No fittings scheduled"
                description=""
              />
            )}
          </SectionCard>

          {/* Tasks */}
          <SectionCard
            title="Tasks"
            action={<TaskDialog onConfirm={(b) => taskMut.mutate(b)} />}
          >
            {order.tasks && order.tasks.length > 0 ? (
              <div className="space-y-2.5">
                {order.tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 p-3.5 border border-[#EEDFE3] rounded-md hover:bg-[#FCF8F9]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#2F151B] truncate">
                        {t.title}
                      </div>
                      <div className="text-xs text-stone-400 mt-0.5">
                        {t.dueDate ? `Due ${shortDate(t.dueDate)}` : "No due date"}
                        {t.staff ? ` · ${t.staff.fullName}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusBadge status={t.priority} dot={false} />
                      <StatusBadge status={t.status} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={CheckCircle2}
                title="No tasks for this order"
                description=""
              />
            )}
          </SectionCard>

          {/* Notes */}
          <SectionCard title="Notes">
            <NotesEditor
              initial={order.notes || ""}
              onSave={(v) => notesMut.mutate(v)}
              saving={notesMut.isPending}
            />
          </SectionCard>
        </div>

        {/* RIGHT 1/3 */}
        <div className="space-y-4">
          {/* Customer snapshot */}
          <SectionCard title="Customer Snapshot">
            {order.customer ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "w-12 h-12 rounded-full bg-gradient-to-br flex items-center justify-center text-white text-sm font-semibold elevate-xs",
                      custGrad
                    )}
                  >
                    {initials(order.customer.name)}
                  </div>
                  <div className="min-w-0">
                    <button
                      onClick={() =>
                        go("customer", { id: order.customerId })
                      }
                      className="text-sm font-semibold text-[#2F151B] hover:text-[#800020] transition-colors truncate block"
                    >
                      {order.customer.name}
                    </button>
                    {order.customer.customerType && (
                      <div className="mt-0.5">
                        <StatusBadge
                          status={order.customer.customerType}
                          dot={false}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2 text-[12px] text-stone-600">
                  {order.customer.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      {order.customer.phone}
                    </div>
                  )}
                  {order.customer.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span className="truncate">{order.customer.email}</span>
                    </div>
                  )}
                  {order.customer.city && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      {order.customer.city}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#EEDFE3]/70 space-y-2 text-[12px]">
                  <Row
                    label="Entry Source"
                    value={order.customer.entrySource}
                  />
                  <Row
                    label="Preferred Styles"
                    value={order.customer.preferredStyles}
                  />
                </div>

                <PremiumButton
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => go("customer", { id: order.customerId })}
                >
                  <UserCircle2 className="w-3.5 h-3.5" /> View profile
                </PremiumButton>

                {owner && (
                  <PremiumButton
                    variant="outline"
                    size="sm"
                    className="w-full"
                    loading={generatingPortal}
                    onClick={async () => {
                      setGeneratingPortal(true);
                      try {
                        const res = await apiPost<{ token: string; url: string }>(
                          `/api/customers/${order.customerId}/portal-token`,
                          {}
                        );
                        const fullUrl = `${window.location.origin}${res.url}`;
                        await navigator.clipboard.writeText(fullUrl);
                        toast.success("Portal link copied — share it with the customer.");
                      } catch {
                        toast.error("Could not generate the portal link.");
                      } finally {
                        setGeneratingPortal(false);
                      }
                    }}
                  >
                    <Link2 className="w-3.5 h-3.5" /> Copy tracking link
                  </PremiumButton>
                )}
                {owner && <PremiumButton variant="ghost" size="sm" className="w-full" disabled={generatingPortal}
                  onClick={async()=>{
                    if(!window.confirm("Revoke this customer’s existing tracking link? They will need a newly shared link to view orders."))return;
                    setGeneratingPortal(true);
                    try{await apiDelete(`/api/customers/${order.customerId}/portal-token`);toast.success("Tracking link revoked. Copy a new link when needed.");}
                    catch{toast.error("Could not revoke the tracking link.");}
                    finally{setGeneratingPortal(false);}
                  }}>Revoke tracking link</PremiumButton>}
              </div>
            ) : (
              <p className="text-sm text-stone-400">No customer linked.</p>
            )}
          </SectionCard>

          {/* Timeline */}
          <SectionCard title="Timeline">
            <div className="space-y-3 text-[12px] text-stone-600">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-3.5 h-3.5 text-stone-400" />
                <span>
                  Created{" "}
                  <span className="text-[#2F151B] font-medium">
                    {formatDate(order.createdAt)}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-stone-400" />
                <span>
                  Last updated{" "}
                  <span className="text-[#2F151B] font-medium">
                    {formatDate(order.createdAt)}
                  </span>
                </span>
              </div>
              {daysInProduction !== null && <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[#800020]" />
                <span>
                  In production for{" "}
                  <span className="text-[#2F151B] font-medium tabular-nums">
                    {daysInProduction} day{daysInProduction === 1 ? "" : "s"}
                  </span>
                </span>
              </div>}
            </div>
          </SectionCard>
        </div>
      </div>

      {canSeeMoney && (
        <section key={"order-tools-"+order.id} aria-label="Additional order tools" className="mt-4 space-y-2 print:hidden">
          <h3 className="px-1 text-sm font-semibold text-[#2F151B]">Additional order tools</h3>
          <OrderDisclosure title="Customer design decisions">
            <DesignDecisions key={"design-"+order.id} orderId={order.id} design={order.garmentDesign} image={order.designImage ?? null}/>
          </OrderDisclosure>
          <OrderDisclosure title="Shipping & delivery">
            <BespokeShipments key={"shipments-"+order.id} orderId={order.id}/>
          </OrderDisclosure>
          <OrderDisclosure title="International order costs">
            <InternationalCosts key={"international-costs-"+order.id} orderId={order.id}/>
          </OrderDisclosure>
          <OrderDisclosure title="International quotations & settlements">
            <InternationalSettlements key={"settlements-"+order.id} orderId={order.id}/>
          </OrderDisclosure>
          <OrderDisclosure title="International receipt reconciliation">
            <InternationalReceiptMatch key={"receipt-match-"+order.id} orderId={order.id}/>
          </OrderDisclosure>
        </section>
      )}

        </>
      )}

      {owner && (
        <>
          <EditOrderDialog
            open={editOpen}
            onOpenChange={setEditOpen}
            order={order}
            canEditMoney={canSeeMoney}
            settings={settings}
            saving={editMut.isPending}
            onSave={(body) => editMut.mutate(body)}
          />
          <ConfirmDeleteDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title="Delete this order?"
            description={
              <>
                <strong>{order.garmentDesign}</strong> will be permanently removed together with
                its payments, fittings and tasks. This can&apos;t be undone.
              </>
            }
            confirmLabel="Delete order"
            loading={deleteMut.isPending}
            onConfirm={() => deleteMut.mutate()}
          />
        </>
      )}

      {/* Design image editor */}
      <EditImageDialog
        open={imageDialogOpen}
        onOpenChange={setImageDialogOpen}
        initial={order.designImage || ""}
        saving={imageMut.isPending}
        onSave={(url) => imageMut.mutate(url)}
      />
    </div>
  );
}


/* ---------- Helpers ---------- */

// Native disclosure keeps form drafts and existing query state intact while
// hiding optional tools from the everyday order journey.
function OrderDisclosure({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group/order-tool min-w-0 rounded-lg border border-[#EEDFE3] bg-white clean-disclosure">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-[#2F151B] hover:bg-[#FCF8F9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 break-words">{title}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-[#800020] group-open/order-tool:rotate-180 motion-safe:transition-transform" />
      </summary>
      <div className="min-w-0 border-t border-[#EEDFE3] p-2 sm:p-3 [&>section]:mb-0 [&>div]:mb-0">
        {children}
      </div>
    </details>
  );
}

function Stat({
  label,
  value,
  valueNode,
  primary,
  tone,
  sub,
}: {
  label: string;
  value?: string;
  valueNode?: React.ReactNode;
  primary?: boolean;
  tone?: "ok" | "warn";
  sub?: string;
}) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.18em] text-stone-500 font-semibold">
        {label}
      </div>
      {valueNode ? (
        <div className="mt-1.5">{valueNode}</div>
      ) : (
        <div
          className={cn(
            "mt-1 text-lg font-display font-semibold tabular-nums",
            primary && "text-[#2F151B]",
            tone === "ok" && "text-emerald-700",
            tone === "warn" && "text-amber-700",
            !primary && !tone && "text-[#2F151B]"
          )}
        >
          {value}
        </div>
      )}
      {sub && <div className="text-[11px] text-stone-400 mt-0.5">{sub}</div>}
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-3">
      <span className="text-stone-400">{label}</span>
      <span className="text-[#2F151B] text-right">{value}</span>
    </div>
  );
}

function NotesEditor({
  initial,
  onSave,
  saving,
}: {
  initial: string;
  onSave: (v: string) => void;
  saving: boolean;
}) {
  const [val, setVal] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setVal(initial);
  }

  if (!editing) {
    return (
      <div>
        {initial ? (
          <p className="text-sm text-stone-700 whitespace-pre-wrap leading-relaxed">
            {initial}
          </p>
        ) : (
          <p className="text-sm text-stone-400">No notes yet.</p>
        )}
        <div className="mt-3">
          <PremiumButton
            variant="outline"
            size="sm"
            onClick={() => setEditing(true)}
          >
            <StickyNote className="w-3.5 h-3.5" /> Edit notes
          </PremiumButton>
        </div>
      </div>
    );
  }
  return (
    <div>
      <Textarea
        value={val}
        onChange={(e) => setVal(e.target.value)}
        rows={5}
        placeholder="Notes about this order…"
        className="rounded-md"
      />
      <div className="flex gap-2 mt-3">
        <PremiumButton
          size="sm"
          loading={saving}
          disabled={saving}
          onClick={() => {
            onSave(val);
            setEditing(false);
          }}
        >
          Save
        </PremiumButton>
        <PremiumButton
          variant="outline"
          size="sm"
          onClick={() => {
            setVal(initial);
            setEditing(false);
          }}
        >
          Cancel
        </PremiumButton>
      </div>
    </div>
  );
}

/* ---------- Dialogs ---------- */

function PaymentDialog({
  onConfirm,
  currency,
  initialOpen = false,
  onInitialOpenConsumed,
}: {
  currency: string;
  initialOpen?: boolean;
  onInitialOpenConsumed?: ()=>void;
  onConfirm: (b: { amount: number; method?: string; note?: string; requestId: string }) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(initialOpen);
  useEffect(()=>{if(initialOpen)onInitialOpenConsumed?.();},[initialOpen,onInitialOpenConsumed]);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [note, setNote] = useState("");
  const [pending,setPending]=useState(false);
  const [requestId,setRequestId]=useState<string|null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if(pending) return;
        setOpen(v);
        if (!v) {
          setRequestId(null);
          setAmount("");
          setNote("");
          setMethod("Cash");
        }
      }}
    >
      <DialogTrigger asChild>
        <PremiumButton size="sm">
          <Plus className="w-3.5 h-3.5" /> Record payment
        </PremiumButton>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Amount ({currency}) *</Label>
            <Input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="rounded-md mt-1 tabular-nums"
            />
          </div>
          <div>
            <Label>Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger className="rounded-md mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["Cash", "Transfer", "Card", "Cheque"].map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Note</Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Optional"
              className="rounded-md mt-1"
            />
          </div>
        </div>
        <DialogFooter>
          <PremiumButton
            variant="outline"
            disabled={pending}
            onClick={() => {setOpen(false);setRequestId(null);setAmount("");setNote("");setMethod("Cash");}}
          >
            Cancel
          </PremiumButton>
          <PremiumButton
            loading={pending}
            disabled={!amount || Number(amount) <= 0}
            onClick={async () => {
              if(pending) return;
              const key=requestId??crypto.randomUUID();
              setRequestId(key);setPending(true);
              try { await onConfirm({
                requestId:key,
                amount: Number(amount),
                method,
                note: note || undefined,
              });
              setOpen(false);setRequestId(null);setAmount("");setNote("");setMethod("Cash");
              } catch { /* Mutation reports the error; retain request ID for retry. */ } finally {setPending(false);}
            }}
          >
            Save payment
          </PremiumButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FittingDialog({
  onConfirm, initialOpen=false,
}: {
  initialOpen?: boolean;
  onConfirm: (b: { date: string; notes?: string }) => void;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const fittingDate = time && date ? new Date(`${date}T${time}`) : null;
  const validDate = Boolean(date) && (fittingDate === null || Number.isFinite(fittingDate.getTime()));

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setNotes("");
          setDate(todayISO());
          setTime("");
        }
      }}
    >
      <DialogTrigger asChild>
        <PremiumButton variant="outline" size="sm">
          <Plus className="w-3.5 h-3.5" /> Schedule Fitting
        </PremiumButton>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Schedule fitting</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="order-fitting-date">Fitting date *</Label>
            <Input
              id="order-fitting-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-md mt-1"
            />
          </div>
          <div>
            <Label htmlFor="order-fitting-time">Fitting time (optional)</Label>
            <Input id="order-fitting-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1 rounded-md" />
            <p className="mt-1 text-xs text-stone-600">Uses your device’s local time.</p>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Any prep notes for this fitting…"
              className="rounded-md mt-1"
            />
          </div>
        </div>
        <DialogFooter>
          <PremiumButton variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </PremiumButton>
          <PremiumButton
            disabled={!validDate}
            onClick={() => {
              if (!validDate) return;
              onConfirm({ date: fittingDate?.toISOString() ?? date, notes: notes || undefined });
              setOpen(false);
            }}
          >
            Schedule
          </PremiumButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TaskDialog({
  onConfirm,
}: {
  onConfirm: (b: { title: string; priority: string; dueDate?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [dueDate, setDueDate] = useState("");

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setTitle("");
          setPriority("Medium");
          setDueDate("");
        }
      }}
    >
      <DialogTrigger asChild>
        <PremiumButton variant="outline" size="sm">
          <Plus className="w-3.5 h-3.5" /> Add task
        </PremiumButton>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add task</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Title *</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Source fabric"
              className="rounded-md mt-1"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger className="rounded-md mt-1 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITY_LEVELS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Due date</Label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="rounded-md mt-1"
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <PremiumButton variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </PremiumButton>
          <PremiumButton
            disabled={!title.trim()}
            onClick={() => {
              onConfirm({
                title: title.trim(),
                priority,
                dueDate: dueDate || undefined,
              });
              setOpen(false);
            }}
          >
            Add task
          </PremiumButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Design image editor ---------- */

function EditImageDialog({
  open,
  onOpenChange,
  initial,
  saving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial: string;
  saving: boolean;
  onSave: (url: string) => void;
}) {
  const [url, setUrl] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setUrl(initial);
  }

  const trimmed = url.trim();

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) {
          setUrl(initial);
        }
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Design image</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <ImageUpload
            kind="design"
            shape="wide"
            value={url}
            onChange={setUrl}
            label="Upload picture"
            hint="Photo or sketch of the style · leave empty to remove the current picture"
          />
        </div>
        <DialogFooter>
          <PremiumButton
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </PremiumButton>
          <PremiumButton
            loading={saving}
            disabled={saving}
            onClick={() => onSave(trimmed)}
          >
            Save image
          </PremiumButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Order details editor (owner) ---------- */

function toDateInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function EditOrderDialog({
  open,
  onOpenChange,
  order,
  canEditMoney,
  settings,
  saving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  order: Order;
  canEditMoney: boolean;
  settings: Settings | undefined;
  saving: boolean;
  onSave: (body: Record<string, unknown>) => void;
}) {
  const [garmentDesign, setGarmentDesign] = useState(order.garmentDesign);
  const [deliveryDate, setDeliveryDate] = useState(toDateInput(order.deliveryDate));
  const [priority, setPriority] = useState(order.priority || "Medium");
  const [sellingPrice, setSellingPrice] = useState(String(order.sellingPrice ?? 0));
  const [fabricCost, setFabricCost] = useState(String(order.fabricCost ?? 0));
  const [labourCost, setLabourCost] = useState(String(order.labourCost ?? 0));
  const [otherCost, setOtherCost] = useState(String(order.otherCost ?? 0));
  const [markupPercent, setMarkupPercent] = useState(
    String(order.markupPercent ?? defaultMarkupPercent(settings))
  );
  // True Costing suggestion for the figures currently in the form.
  const editTrueCost =
    (Number(fabricCost) || 0) +
    (Number(labourCost) || 0) +
    (Number(otherCost) || 0) +
    orderOverheadMargin({ fabricCost: Number(fabricCost) || 0 }, settings);
  const editSuggested = suggestedPriceFor(editTrueCost, Number(markupPercent) || 0);

  function reset() {
    setGarmentDesign(order.garmentDesign);
    setDeliveryDate(toDateInput(order.deliveryDate));
    setPriority(order.priority || "Medium");
    setSellingPrice(String(order.sellingPrice ?? 0));
    setFabricCost(String(order.fabricCost ?? 0));
    setLabourCost(String(order.labourCost ?? 0));
    setOtherCost(String(order.otherCost ?? 0));
    setMarkupPercent(String(order.markupPercent ?? defaultMarkupPercent(settings)));
  }

  const valid = garmentDesign.trim().length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit order</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-1.5">
            <Label htmlFor="eo-design">Garment / design</Label>
            <Input
              id="eo-design"
              value={garmentDesign}
              onChange={(e) => setGarmentDesign(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="eo-delivery">Delivery date</Label>
              <Input
                id="eo-delivery"
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="eo-priority">Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger id="eo-priority" className="w-full bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITY_LEVELS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {canEditMoney && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="eo-price">Final selling price</Label>
                <Input
                  id="eo-price"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="eo-markup">Mark-up on true cost (%)</Label>
                <Input
                  id="eo-markup"
                  type="number"
                  min={0}
                  step="0.5"
                  inputMode="decimal"
                  value={markupPercent}
                  onChange={(e) => setMarkupPercent(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#EEDFE3] bg-[#FCF8F9] px-3 py-2 text-xs text-stone-600">
                <span>
                  True cost <strong className="tabular-nums">{formatCurrency(editTrueCost, settings?.currency)}</strong> · suggested price{" "}
                  <strong className="tabular-nums text-[#800020]">{formatCurrency(editSuggested, settings?.currency)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSellingPrice(String(editSuggested))}
                  className="font-medium text-[#800020] underline underline-offset-2"
                >
                  Use suggested price
                </button>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="eo-fabric">Fabric cost</Label>
                <Input
                  id="eo-fabric"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={fabricCost}
                  onChange={(e) => setFabricCost(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="eo-other">Other costs</Label>
                <Input
                  id="eo-other"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={otherCost}
                  onChange={(e) => setOtherCost(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="eo-labour">Labour cost</Label>
                <Input
                  id="eo-labour"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={labourCost}
                  onChange={(e) => setLabourCost(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <PremiumButton variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </PremiumButton>
          <PremiumButton
            loading={saving}
            disabled={!valid}
            onClick={() =>
              onSave({
                garmentDesign: garmentDesign.trim(),
                deliveryDate: deliveryDate || null,
                priority,
                ...(canEditMoney
                  ? {
                      sellingPrice: Number(sellingPrice) || 0,
                      fabricCost: Number(fabricCost) || 0,
                      labourCost: Number(labourCost) || 0,
                      otherCost: Number(otherCost) || 0,
                      markupPercent: Number(markupPercent) || 0,
                      suggestedPrice: editTrueCost > 0 ? editSuggested : null,
                    }
                  : {}),
              })
            }
          >
            Save changes
          </PremiumButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
