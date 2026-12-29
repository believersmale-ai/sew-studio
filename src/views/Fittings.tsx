"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarDays,
  AlertCircle,
  ChevronRight,
  CalendarClock,
  CheckCircle2,
  Scissors,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { PremiumMetric } from "@/components/atelier/PremiumMetric";
import { AnimatedNumber } from "@/components/atelier/AnimatedNumber";
import { EmptyState, SkeletonList } from "@/components/atelier/EmptyState";
import { StatusBadge } from "@/components/atelier/StatusBadge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiDelete, apiGet } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { compareFittingsByDate, formatFittingDate, fittingScheduleStatus, isUpcomingFitting } from "@/lib/fitting-status";
import type { Customer, Fitting } from "@/lib/types";
import { useNav } from "@/stores/nav";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { useRole } from "@/stores/role";
import { ConfirmDeleteDialog } from "@/components/atelier/ConfirmDeleteDialog";
import { cn } from "@/lib/utils";

interface FittingWithOrder extends Fitting {
  order: {
    id: string;
    garmentDesign: string;
    customer: Customer;
  };
}

interface DashboardFittingsResponse {
  fittings: FittingWithOrder[];
}

type StatusFilter = "All" | "Scheduled" | "Overdue" | "Completed" | "Alterations Needed";

const STATUS_FILTERS: StatusFilter[] = [
  "All",
  "Scheduled",
  "Overdue",
  "Completed",
  "Alterations Needed",
];

function sameMonth(d: string | Date | null | undefined, ref: Date) {
  if (!d) return false;
  const x = new Date(d);
  if (isNaN(x.getTime())) return false;
  return x.getMonth() === ref.getMonth() && x.getFullYear() === ref.getFullYear();
}

function initialsOf(name: string) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

export default function Fittings() {
  const go = useNav((s) => s.go);
  const entryAttention = useNav(s => s.params.attention === "1" ? s.selectedId : null);
  const [attentionId, setAttentionId] = useState(entryAttention);
  const [search,setSearch]=useState("");
  const [limit,setLimit]=useState(15);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  useEffect(() => {
    setAttentionId(entryAttention);
    if (entryAttention) { setSearch(""); setStatusFilter("All"); setLimit(15); }
  }, [entryAttention]);
  const qc = useQueryClient();
  const owner = useRole((s) => s.isOwner)();
  const [toDelete, setToDelete] = useState<FittingWithOrder | null>(null);

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/fittings/${id}`),
    onSuccess: () => {
      toast.success("Fitting deleted");
      setToDelete(null);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["order"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { data, isLoading, isError, refetch } = useQuery<DashboardFittingsResponse>({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<DashboardFittingsResponse>("/api/dashboard"),
  });

  const fittings = data?.fittings ?? [];

  const filtered = useMemo(() => {
    return fittings.filter(f=>(!attentionId || f.id === attentionId) && (statusFilter==="All"||fittingScheduleStatus(f)===statusFilter)&&`${f.order?.customer?.name??""} ${f.order?.garmentDesign??""}`.toLowerCase().includes(search.trim().toLowerCase()));
  }, [fittings, statusFilter, search, attentionId]);
  const overdue=filtered.filter(f=>fittingScheduleStatus(f)==="Overdue").sort(compareFittingsByDate);

  const upcoming = useMemo(
    () =>
      [...filtered]
        .filter((f) => isUpcomingFitting(f))
        .sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
        ),
    [filtered]
  );

  const recent = useMemo(
    () =>
      [...filtered]
        .filter((f) => f.status !== "Scheduled" || fittingScheduleStatus(f) === "Date unavailable")
        .sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
        )
        .slice(0, limit),
    [filtered,limit]
  );

  const stats = useMemo(() => {
    const now = new Date();
    const scheduled = fittings.filter((f) => isUpcomingFitting(f)).length;
    const completedThisMonth = fittings.filter(
      (f) => f.status === "Completed" && sameMonth(f.date, now)
    ).length;
    const alterationsNeeded = fittings.filter(
      (f) => f.status === "Alterations Needed"
    ).length;
    return { scheduled, completedThisMonth, alterationsNeeded };
  }, [fittings]);

  const filtersActive = !!attentionId || search.trim() !== "" || statusFilter !== "All";
  function resetFilters() {
    setAttentionId(null);
    setSearch("");
    setStatusFilter("All");
    setLimit(15);
  }

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:pt-5 max-w-[1100px] mx-auto w-full">
      <PageHeader eyebrow="Atelier calendar" eyebrowIcon={CalendarClock} title="Fittings" />

      {attentionId && <p role="status" className="mb-3 text-sm text-stone-600">Showing fitting from your daily alert. Clear filters to see all fittings.</p>}
      <div className="mb-4 space-y-2">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <input aria-label="Search fittings" className="min-h-12 w-full min-w-0 rounded-md border bg-white px-3 text-base" placeholder="Search customer or garment" value={search} onChange={e => { setSearch(e.target.value); setLimit(15); }} />
          <Select value={statusFilter} onValueChange={value => { setStatusFilter(value as StatusFilter); setLimit(15); }}>
            <SelectTrigger className="min-h-12 w-full bg-white" aria-label="Filter by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>{STATUS_FILTERS.map(status => <SelectItem key={status} value={status}>{status === "All" ? "All fitting statuses" : status}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-stone-600">
          {!isLoading && !isError && <span role="status">{filtered.length} {filtered.length === 1 ? "fitting" : "fittings"}</span>}
          {filtersActive && <button type="button" className="min-h-11 text-[#800020] underline" onClick={resetFilters}>Clear filters</button>}
        </div>
      </div>
      {!isLoading&&!isError&&<p className="mb-4 text-sm text-stone-600">{stats.completedThisMonth} completed this month · {stats.alterationsNeeded} {stats.alterationsNeeded===1?"alteration":"alterations"} needed</p>}

      {isError ? (
        <SectionCard title="Error">
          <div className="flex items-center gap-2 text-sm text-stone-500">
            <AlertCircle className="w-4 h-4 text-[#800020]" />
            Could not load fittings. <button className="underline" onClick={()=>void refetch()}>Retry</button>
          </div>
        </SectionCard>
      ) : isLoading ? (
        <div className="grid gap-5">
          <SectionCard title="Upcoming">
            <SkeletonList rows={4} />
          </SectionCard>
          <SectionCard title="Recent">
            <SkeletonList rows={4} />
          </SectionCard>
        </div>
      ) : filtersActive && filtered.length === 0 ? (
        <SectionCard>
          <EmptyState icon={CalendarDays} title="No fittings match your filters" description="Try a different search or fitting status." />
        </SectionCard>
      ) : (
        <div className="grid gap-5">
          {overdue.length>0&&<SectionCard title={`Overdue appointments · ${overdue.length}`} bodyClassName="p-0"><ul className="divide-y">{overdue.map(f=><FittingRow key={f.id} fitting={f} onClick={()=>go("order",{id:f.orderId})} onDelete={owner?()=>setToDelete(f):undefined}/>)}</ul></SectionCard>}
          <SectionCard
            title={`Upcoming · ${upcoming.length}`}
            bodyClassName="p-0"
          >
            {upcoming.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No upcoming fittings"
                description="Fittings are booked from an order. Open an order and add one, and it will appear here."
                action={
                  owner ? (
                    <PremiumButton variant="outline" size="sm" onClick={() => go("orders")}>
                      Choose an order
                    </PremiumButton>
                  ) : undefined
                }
              />
            ) : (
              <ul className="divide-y divide-[#EEDFE3]/70">
                {upcoming.map((f) => (
                  <FittingRow
                    key={f.id}
                    fitting={f}
                    onClick={() => go("order", { id: f.orderId })}
                    onDelete={owner ? () => setToDelete(f) : undefined}
                  />
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard
            title={`Recent · ${recent.length}`}
            bodyClassName="p-0"
          >
            {recent.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No recent fittings"
                description="Completed and altered fittings will show up here."
              />
            ) : (
              <ul className="divide-y divide-[#EEDFE3]/70">
                {recent.map((f) => (
                  <FittingRow
                    key={f.id}
                    fitting={f}
                    onClick={() => go("order", { id: f.orderId })}
                    onDelete={owner ? () => setToDelete(f) : undefined}
                  />
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      )}

      {!isLoading&&!isError&&filtered.filter(f=>f.status!=="Scheduled").length>limit&&<PremiumButton variant="outline" onClick={()=>setLimit(n=>n+15)}>Load more fitting history</PremiumButton>}
      {owner && (
        <ConfirmDeleteDialog
          open={!!toDelete}
          onOpenChange={(v) => !v && setToDelete(null)}
          title="Delete this fitting?"
          description={
            <>
              The fitting for <strong>{toDelete?.order?.garmentDesign ?? "this order"}</strong>
              {toDelete ? ` on ${formatDate(toDelete.date)}` : ""} will be removed. The order itself
              is not affected.
            </>
          }
          confirmLabel="Delete fitting"
          loading={deleteMut.isPending}
          onConfirm={() => toDelete && !deleteMut.isPending && deleteMut.mutate(toDelete.id)}
        />
      )}
    </div>
  );
}

function DateChip({ iso }: { iso: string }) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) {
    return (
      <div className="w-11 h-11 rounded-md bg-[#FAF0F2] border border-[#EEDFE3] flex items-center justify-center text-[11px] text-stone-400">
        —
      </div>
    );
  }
  const month = d.toLocaleDateString("en-GB", { month: "short" });
  const day = d.getDate();
  return (
    <div className="w-11 h-11 shrink-0 rounded-md bg-[#FAF0F2] border border-[#EEDFE3] flex flex-col items-center justify-center leading-none">
      <span className="text-[11px] text-stone-400 mt-1">
        {month}
      </span>
      <span className="font-sans font-semibold tabular-nums text-[#2F151B] text-base mt-0.5">
        {day}
      </span>
    </div>
  );
}

function FittingRow({
  fitting,
  onClick,
  onDelete,
}: {
  fitting: FittingWithOrder;
  onClick: () => void;
  onDelete?: () => void;
}) {
  const status = fittingScheduleStatus(fitting);
  const overdue = status === "Overdue";
  const customerName = fitting.order?.customer?.name ?? "—";
  const garment = fitting.order?.garmentDesign ?? "—";

  return (
    <li className={cn("flex items-stretch", overdue && "bg-amber-50/60")}>
      <button
        onClick={onClick}
        className={cn(
          "grid flex-1 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-left pl-3 pr-2 py-3.5 hover:bg-[#FAF0F2] transition group @min-[560px]:flex @min-[560px]:gap-4 @min-[560px]:pl-5 @min-[560px]:pr-3",
          overdue && "bg-amber-50/60 hover:bg-amber-50"
        )}
      >
        <DateChip iso={fitting.date} />

        <div className="flex-1 min-w-0 grid gap-1">
          <p className="break-words text-sm font-medium text-[#2F151B] @min-[560px]:truncate">
            {garment}
          </p>
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full bg-[#800020]/60 shrink-0"
              )}
              aria-hidden
            />
            <p className="text-xs text-stone-500 truncate">{customerName}</p>
          </div>
        </div>

        <div className="hidden @min-[560px]:flex flex-col items-end gap-1 min-w-[140px]">
          <span
            className={cn(
              "text-xs text-stone-500",
              overdue && "text-amber-700 font-medium"
            )}
          >
            {formatFittingDate(fitting)}
          </span>
        </div>

        <StatusBadge status={status} />

        <ChevronRight className="col-start-3 row-start-1 h-4 w-4 shrink-0 text-stone-500 transition group-hover:text-stone-700" />
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete fitting"
          title="Delete fitting"
          className="shrink-0 w-11 flex items-center justify-center text-stone-400 hover:text-red-600 hover:bg-red-50 transition"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </li>
  );
}
