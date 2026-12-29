"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  closestCorners,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { LayoutGrid, AlertCircle, GripVertical, CalendarDays, UserRound, ListChecks, Search, ChevronRight, SlidersHorizontal } from "lucide-react";

import { apiGet, apiPatch, apiPost, apiErrorMessage } from "@/lib/api";
import { useNav } from "@/stores/nav";
import { useRole } from "@/stores/role";
import { useAuth } from "@/stores/auth";
import { useRoleAccess } from "@/stores/role-access";
import { useMenuSettings } from "@/stores/menu-settings";
import { getPlanEntitlements } from "@/lib/plans";
import { formatCurrency, shortDate, isOverdue } from "@/lib/format";
import { compareFittingsByDate, formatFittingDate, isUpcomingFitting } from "@/lib/fitting-status";
import type { Order, User, Task } from "@/lib/types";

import { QualityReport } from "@/components/atelier/QualityReport";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { StatusBadge } from "@/components/atelier/StatusBadge";
import { EmptyState } from "@/components/atelier/EmptyState";
import { cn } from "@/lib/utils";
import {
  ALL_STAGES,
  BOARD_STAGE_LABELS,
  isActiveStudioOrder,
  isCollectedStudioOrder,
  isWaitingStudioOrder,
  STAGE_GROUPS,
  effectiveStage,
  productionBoardStage,
  resolveMove,
  completedCount,
  logOf,
  type OrderMove,
} from "@/lib/production-stages";

type ColumnDef = {
  key: string;
  title: string;
  /** Plain-status columns: orders whose status is one of these. */
  statuses?: string[];
  /** Production columns: orders whose detailed stage belongs to this group. */
  stages?: readonly string[];
  /** Status an order gets when dropped here (plain-status columns). */
  dropStatus?: string;
};

const FINISHED = ["Collected/Delivered", "Completed"];

const BOARD_GRID = "grid min-w-0 grid-cols-1 items-start gap-2.5 @min-[790px]:grid-cols-[repeat(5,minmax(198px,1fr))]";

const BOARD_COLUMNS: ColumnDef[] = [
  {key:"waiting",title:BOARD_STAGE_LABELS.waiting},
  {key:"garment",title:BOARD_STAGE_LABELS.garment,stages:[...STAGE_GROUPS[0].stages,...STAGE_GROUPS[1].stages],dropStatus:"In Production"},
  {key:"quality",title:BOARD_STAGE_LABELS.quality,stages:["Quality Check","Final Approval"]},
  {key:"done",title:BOARD_STAGE_LABELS.done,statuses:["Ready"],stages:["Ready for Collection/Delivery"],dropStatus:"Ready"},
  {key:"collected",title:BOARD_STAGE_LABELS.collected,statuses:FINISHED,stages:["Collected/Delivered"],dropStatus:"Collected/Delivered"},
];

/** Which column an order sits in. Orders in production are placed by their detailed stage. */
function columnKeyFor(order: Pick<Order, "status" | "productionStage">): string | null {
  return productionBoardStage(order);
}

/** What the "Move to" menu sends: "stage:<name>" or "status:<name>". */
function moveFromValue(value: string): OrderMove {
  return value.startsWith("stage:") ? { productionStage: value.slice(6) } : { status: value.slice(7) };
}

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

function matchesPriority(o: Order, filter: string) {
  const finished = isCollectedStudioOrder(o);
  if (filter === "active") return isActiveStudioOrder(o);
  if (filter === "waiting") return isWaitingStudioOrder(o);
  if (filter === "completed") return finished;
  if (filter === "overdue") return !finished && !!o.deliveryDate && isOverdue(o.deliveryDate);
  if (filter === "soon") return !finished && !!o.deliveryDate && !isOverdue(o.deliveryDate) && Date.parse(o.deliveryDate) <= Date.now()+7*86400000;
  if (filter === "unassigned") return !finished && !o.assignedStaffId;
  return true;
}

export default function ProductionBoard() {
  const { go, params } = useNav();
  const qc = useQueryClient();
  const { canSeeBusiness } = useRole();
  const authUser=useAuth(s=>s.user),roleGrant=useRoleAccess(s=>s.data),enabled=useMenuSettings(s=>s.enabled);
  const plan=authUser?.shop?getPlanEntitlements(authUser.shop.plan,authUser.shop.trial_ends_at):null;
  // Presentation remains conservative while role settings load. The existing
  // server still validates every action, assignment, plan and quality release.
  const canMove=!!authUser&&!!plan?.canWrite("board")&&enabled?.board!==false&&
    (authUser.role==="madam" || roleGrant?.access.board?.edit===true);
  const canCreate=!!authUser&&authUser.role==="madam"&&!!plan?.canWrite("orders")&&enabled?.orders!==false;
  const canShowMoney=!!authUser&&enabled?.payments!==false&&
    (authUser.role==="madam" || roleGrant?.access.payments?.view===true);
  // Owner + trainer oversee the whole shop and can filter by staff member.
  // Everyone else only ever gets their own (+ unassigned) orders back from
  // the API — that's enforced server-side, so there's nothing to filter
  // client-side, and nothing here needs to wait on auth to hydrate.
  const canFilterByStaff = canSeeBusiness();
  const [staffFilter, setStaffFilter] = useState("all");
  const [search,setSearch]=useState("");
  const [priorityFilter,setPriorityFilter]=useState("all");
  const [layout,setLayout]=useState<"board"|"list"|"quality">("board");
  const [activeId, setActiveId] = useState<string | null>(null);
  const requestedStage=BOARD_COLUMNS.some(column=>column.key===params.boardStage)?params.boardStage:"garment";
  const [selectedStage,setSelectedStage]=useState(requestedStage);
  useEffect(()=>{setSelectedStage(requestedStage);},[requestedStage]);
  const [showFilters,setShowFilters]=useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  const {
    data: orders,
    isLoading,
    isError: ordersError,
    error: ordersErrorValue,
    refetch: refetchOrders,
  } = useQuery<Order[]>({
    queryKey: ["orders","board"],
    queryFn: () => apiGet<Order[]>("/api/orders?scope=board"),
  });
  const { data: users } = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: () => apiGet<User[]>("/api/users"),
  });

  const {data:tasks,isError:tasksError}=useQuery<Task[]>({queryKey:["tasks"],queryFn:()=>apiGet<Task[]>("/api/tasks")});
  // Filter + group orders into columns
  const columns = useMemo(() => {
    const list = (orders || [])
      .filter(o => matchesPriority(o, priorityFilter))
      .filter((o) => staffFilter === "all" || o.assignedStaffId === staffFilter)
      .filter(o=>`${o.garmentDesign} ${o.customer?.name??""}`.toLowerCase().includes(search.trim().toLowerCase()))
      .map((o) => ({
        ...o,
        assignedStaff:o.assignedStaff??users?.find(u=>u.id===o.assignedStaffId),
        tasks:tasks?.filter(t=>t.orderId===o.id),
        paid:
          o.payments?.reduce(
            (sum, p) => sum + (Number(p.amount) || 0),
            0
          ) ?? 0,
      }));
    return BOARD_COLUMNS.map((col) => ({
      ...col,
      cards: list
        .filter((o) => columnKeyFor(o) === col.key)
        .sort((a, b) => {
          const sa = ALL_STAGES.indexOf(effectiveStage(a) ?? "");
          const sb = ALL_STAGES.indexOf(effectiveStage(b) ?? "");
          if (sa !== sb) return sa - sb;
          const ad = a.deliveryDate || "9999-12-31";
          const bd = b.deliveryDate || "9999-12-31";
          return ad.localeCompare(bd);
        }),
    }));
  }, [orders, staffFilter, search, priorityFilter,tasks,users]);

  const flatOrders = useMemo(() => {
    const map = new Map<string, Order & { paid?: number }>();
    (orders || [])
      .map((o) => ({
        ...o,
        paid:
          o.payments?.reduce(
            (sum, p) => sum + (Number(p.amount) || 0),
            0
          ) ?? 0,
      }))
      .forEach((o) => map.set(o.id, o));
    return map;
  }, [orders,tasks]);

  // Drag → PATCH status
  const statusMut = useMutation({
    mutationFn: ({ id, move }: { id: string; move: OrderMove }) =>
      apiPatch<Order>(`/api/orders/${id}?scope=board`, move),
    onMutate: async ({ id, move }) => {
      await qc.cancelQueries({ queryKey: ["orders"] });
      const prev = qc.getQueryData<Order[]>(["orders","board"]);
      if (prev) {
        qc.setQueryData<Order[]>(
          ["orders","board"],
          prev.map((o) =>
            o.id === id
              ? (() => {
                  const next = resolveMove(o, move);
                  return { ...o, status: next.status as Order["status"], productionStage: next.productionStage };
                })()
              : o
          )
        );
      }
      return { prev };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["orders","board"], ctx.prev);
      toast.error(apiErrorMessage(e,"Could not move order. Try again."));
    },
    onSuccess: (_updated, variables) => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["order"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      const stage = variables.move.productionStage;
      const destination = BOARD_COLUMNS.find((column) => column.key === columnKeyFor(_updated));
      if(destination)setSelectedStage(destination.key);
      toast.success(
        stage ? `Now at: ${stage}` : destination ? `Moved to ${destination.title}` : "Order updated"
      );
    },
  });

  function handleDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over || statusMut.isPending || !canMove) return;
    const orderId = String(active.id);
    const targetKey = String(over.id);
    const col = BOARD_COLUMNS.find((c) => c.key === targetKey);
    if (!col || (!col.stages && !col.dropStatus)) return;
    const order = flatOrders.get(orderId);
    if (!order) return;
    if (columnKeyFor(order) === col.key) return; // already in this column
    // Dropping on a production column starts the order at that group's first stage.
    const move: OrderMove = col.stages
      ? { productionStage: col.stages[0] }
      : { status: col.dropStatus };
    statusMut.mutate({ id: orderId, move });
  }

  const activeOrder = activeId ? flatOrders.get(activeId) : null;
  const matchingCount=columns.reduce((n,c)=>n+c.cards.length,0);

  return (
    <div className="@container w-full min-w-0 px-3 pb-6 pt-4 sm:px-5 lg:pt-5">
      <section aria-label="Production board controls" className="mb-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Production layout" className="inline-flex min-w-0 gap-0.5 rounded-lg border border-[#E8DDE0] bg-[#F7F3F4] p-1">
            {(["board","list",...(canFilterByStaff?["quality"] as const:[])] as const).map(v=><button key={v} type="button" aria-pressed={layout===v} onClick={()=>setLayout(v)} className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium capitalize focus-visible:outline-2 focus-visible:outline-[#800020]",layout===v?"bg-[#800020] text-white":"text-[#61404D] hover:bg-white")}>{v==="board"?<LayoutGrid className="size-4" aria-hidden="true"/>:v==="list"?<ListChecks className="size-4" aria-hidden="true"/>:null}{v}</button>)}
          </div>
          {canCreate&&layout!=="quality"&&<PremiumButton className="min-h-11" onClick={()=>go("new-order")}>New order</PremiumButton>}
        </div>
        {layout!=="quality"&&<>
          <div className="flex min-w-0 items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-[#826C73]" aria-hidden="true"/>
              <input aria-label="Search production orders" placeholder="Garment or customer" value={search} onChange={e=>setSearch(e.target.value)} className="block min-h-11 w-full rounded-lg border border-[#E8DDE0] bg-white pl-9 pr-3 text-sm"/>
            </label>
            <button type="button" aria-expanded={showFilters} aria-controls="board-filters" onClick={()=>setShowFilters(!showFilters)} className={cn("inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium",showFilters?"border-[#800020] bg-[#F8EDEF] text-[#800020]":"border-[#E8DDE0] bg-white text-[#51343C]")}><SlidersHorizontal className="size-4" aria-hidden="true"/>Filters{staffFilter!=="all"||priorityFilter!=="all"?<span className="size-2 rounded-full bg-[#800020]" aria-label="Active filters"/>:null}</button>
          </div>
          <div id="board-filters" hidden={!showFilters} className={cn("grid min-w-0 grid-cols-1 items-end gap-2 rounded-lg border border-[#E8DDE0] bg-white p-2.5 @min-[600px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]",!showFilters&&"hidden")}>
            {canFilterByStaff&&<label className="min-w-0 text-xs font-medium text-[#61404D]">Staff<select aria-label="Filter by staff member" value={staffFilter} onChange={e=>setStaffFilter(e.target.value)} className="mt-1 block min-h-11 w-full min-w-0 rounded-md border bg-white px-2 text-sm"><option value="all">All staff</option>{(users||[]).map(u=><option key={u.id} value={u.id}>{u.fullName||u.email}</option>)}</select></label>}
            <label className="min-w-0 text-xs font-medium text-[#61404D]">Priority<select aria-label="Filter production priorities" value={priorityFilter} onChange={e=>setPriorityFilter(e.target.value)} className="mt-1 block min-h-11 w-full min-w-0 rounded-md border bg-white px-2 text-sm">{[{key:"all",label:"All"},{key:"active",label:"Active"},{key:"waiting",label:"Waiting"},{key:"soon",label:"Due soon"},{key:"overdue",label:"Overdue"},{key:"unassigned",label:"Unassigned"},{key:"completed",label:"Completed"}].map(f=><option key={f.key} value={f.key}>{f.label} · {(orders||[]).filter(o=>columnKeyFor(o)!==null&&matchesPriority(o,f.key)&&(staffFilter==="all"||o.assignedStaffId===staffFilter)&&`${o.garmentDesign} ${o.customer?.name??""}`.toLowerCase().includes(search.trim().toLowerCase())).length}</option>)}</select></label>
            <button type="button" onClick={()=>{setSearch("");setStaffFilter("all");setPriorityFilter("all")}} className="min-h-11 text-sm font-semibold text-[#800020] underline">Reset filters</button>
          </div>
          {!isLoading&&!ordersError&&<div className="flex items-center justify-between text-xs text-[#725A61]">
            <span role="status">{matchingCount} matching {matchingCount===1?"order":"orders"}</span>
            {!canMove&&<span className="font-semibold">View only</span>}
          </div>}
        </>}
      </section>
      {layout !== "quality" && tasksError&&<p className="mb-2 text-xs text-amber-800">Task details unavailable.</p>}
      {/* Board */}
      {layout==="quality"&&canFilterByStaff?<QualityReport/>:ordersError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-[#2F151B]">We couldn't load your production board</h3>
              <p className="mt-1 text-sm text-stone-600">{ordersErrorValue instanceof Error ? ordersErrorValue.message : "Check your connection and try again."}</p>
              <PremiumButton className="mt-3" onClick={() => void refetchOrders()}>Try again</PremiumButton>
            </div>
          </div>
        </div>
      ) : isLoading ? (
        <div className="max-w-full overflow-hidden"><div className={BOARD_GRID}>
          {BOARD_COLUMNS.map((col) => (
            <div
              key={col.key}
              className="min-w-0 rounded-xl border border-[#EEDFE3] bg-[#FCF8F9]/60 p-2.5 space-y-2.5"
            >
              <div className="h-8 w-2/3 shimmer rounded" />
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-lg border border-[#EEDFE3] bg-white shimmer clean-surface"
                />
              ))}
            </div>
          ))}
        </div></div>
      ) : (orders || []).length === 0 ? (
        <div className="surface-premium border border-[#EEDFE3] rounded-lg elevate-sm p-6">
          <EmptyState
            icon={LayoutGrid}
            title="No orders on the board"
            description="Create your first commission to populate the production board."
            action={canCreate?
              <PremiumButton onClick={() => go("new-order")}>
                New order
              </PremiumButton>:undefined
            }
          />
        </div>
      ) : layout==="list" ? (
        <div className="rounded-xl border bg-white p-4 clean-surface">
          <ProductionRegister columns={columns} onOpen={id=>go("order",{id})}/>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <div role="group" aria-label="Production stages" className="mb-3 flex max-w-full gap-1.5 overflow-x-auto pb-1 @min-[790px]:hidden">
            {columns.map(col=><button key={col.key} type="button" aria-pressed={selectedStage===col.key} onClick={()=>setSelectedStage(col.key)} className={cn("inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#800020]",selectedStage===col.key?"border-[#800020] bg-[#800020] text-white":"border-[#E8DDE0] bg-white text-[#51343C]")}>{col.title}<span className={cn("rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",selectedStage===col.key?"bg-white/20":"bg-[#F5E9EB]")}>{col.cards.length}</span></button>)}
          </div>
          <div className="max-w-full min-w-0 overflow-x-auto pb-2" aria-label="Production lanes">
            <div className={BOARD_GRID} data-testid="production-board-grid">
              {columns.map(col=><Column key={col.key} col={col} total={col.cards.length} cards={col.cards} selected={selectedStage===col.key} canMove={canMove} canShowMoney={canShowMoney} onOpen={id=>go("order",{id})} onMove={(id,value)=>{if(canMove&&!statusMut.isPending)statusMut.mutate({id,move:moveFromValue(value)})}} isUpdating={statusMut.isPending}/>)}
            </div>
          </div>
          <DragOverlay dropAnimation={null}>
            {activeOrder ? (
              <Card
                order={activeOrder}
                dragging
                overlay
                onClick={() => {}}
                onMove={() => {}}
                isUpdating
                canMove={false}
                canShowMoney={canShowMoney}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

/* ---------- List / production register ---------- */

function ProductionRegister({columns,onOpen}:{columns:Array<ColumnDef & {cards:CardOrder[]}>;onOpen:(id:string)=>void}){
  const groups=columns.filter(c=>c.cards.length>0);
  if(!groups.length)return <p className="py-6 text-center text-sm text-stone-500">No matching orders. Try resetting filters.</p>;
  const nextFitting=(order:CardOrder)=>(order.fittings??[]).filter(f=>isUpcomingFitting(f)).sort(compareFittingsByDate)[0];
  const tasksLabel=(order:CardOrder)=>{
    if(!order.tasks)return "Unavailable";
    const count=order.tasks.filter(t=>t.status!=="Done").length;
    return count===0?"None":`${count} open`;
  };
  const stepLabel=(order:CardOrder)=>isWaitingStudioOrder(order)?order.status:effectiveStage(order)||order.status;
  const due=(order:CardOrder)=>{
    const overdue=!isCollectedStudioOrder(order)&&!!order.deliveryDate&&isOverdue(order.deliveryDate);
    return <span className={cn("tabular-nums text-xs font-medium",overdue?"text-rose-700":"text-stone-700")}>{order.deliveryDate?shortDate(order.deliveryDate):"Not set"}{overdue&&<span className="block text-[11px]">Overdue</span>}</span>;
  };
  const orderName=(order:CardOrder)=><button type="button" onClick={()=>onOpen(order.id)} className="block min-h-11 w-full min-w-0 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]"><span className="flex min-w-0 items-center gap-3">{order.designImage&&<img src={order.designImage} alt="" loading="lazy" className="size-10 shrink-0 rounded-md object-cover"/>}<span className="min-w-0"><span className="block break-words text-sm font-semibold text-[#35121D] hover:underline">{order.garmentDesign}</span><span className="block break-words text-xs text-stone-600">{order.customer?.name||"Customer"}</span>{["High","Urgent"].includes(order.priority||"")&&<span className="block text-[11px] font-semibold text-rose-700">{order.priority} priority</span>}{order.assignedStaff?.fullName&&<span className="block break-words text-xs text-stone-600">{order.assignedStaff.fullName}</span>}</span></span></button>;
  return <div data-production-register>
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><h2 className="text-base font-semibold text-[#35121D]">Production register</h2><p className="text-xs text-stone-500">Select a garment to open its order.</p></div>
    <div className="hidden @min-[860px]:block">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <caption className="sr-only">Orders grouped by production stage</caption>
        <colgroup><col className="w-[29%]"/><col className="w-[25%]"/><col className="w-[15%]"/><col className="w-[21%]"/><col className="w-[10%]"/></colgroup>
        <thead className="bg-[#F8F1F3] text-xs font-semibold text-[#61404D]"><tr>{["Garment / customer","Current step","Due date","Next fitting","Tasks"].map(label=><th key={label} scope="col" className="px-3 py-3">{label}</th>)}</tr></thead>
        {groups.map(group=><tbody key={group.key}>
          <tr className="border-y border-[#EADDE0] bg-[#FCF8F9]"><th scope="rowgroup" colSpan={5} className="px-3 py-2.5 text-xs font-semibold text-[#800020]">{group.title} <span className="ml-1 text-stone-500">· {group.cards.length}</span></th></tr>
          {group.cards.map(order=>{
            const fitting=nextFitting(order);
            return <tr key={order.id} className="border-b border-[#EADDE0] align-middle hover:bg-[#FCF8F9]">
              <td className="px-3 py-2">{orderName(order)}</td>
              <td className="break-words px-3 py-2 text-xs font-medium text-[#51343C]">{stepLabel(order)}</td>
              <td className="px-3 py-2">{due(order)}</td>
              <td className="break-words px-3 py-2 text-xs text-stone-600">{fitting?formatFittingDate(fitting):"None"}</td>
              <td className="break-words px-3 py-2 text-xs text-stone-700">{tasksLabel(order)}</td>
            </tr>;
          })}
        </tbody>)}
      </table>
    </div>
    <div className="@min-[860px]:hidden">
      {groups.map(group=><section key={group.key} className="mb-4 last:mb-0">
        <h3 className="border-y border-[#EADDE0] bg-[#FCF8F9] px-2 py-2 text-xs font-semibold text-[#800020]">{group.title} · {group.cards.length}</h3>
        {group.cards.map(order=>{
          const fitting=nextFitting(order);
          return <div key={order.id} className="border-b border-[#EADDE0] px-2 py-2">
            <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0 flex-1">{orderName(order)}</div><span className="max-w-[45%] shrink-0 break-words rounded-md bg-[#F8F1F3] px-2 py-1 text-right text-xs font-medium text-[#51343C]">{stepLabel(order)}</span></div>
            <dl className="mt-1 grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,.7fr)] gap-2 text-xs text-stone-600">
              <div><dt className="font-medium">Due date</dt><dd className="mt-1">{due(order)}</dd></div>
              <div><dt className="font-medium">Next fitting</dt><dd className="mt-1 break-words">{fitting?formatFittingDate(fitting):"None"}</dd></div>
              <div><dt className="font-medium">Tasks</dt><dd className="mt-1 break-words">{tasksLabel(order)}</dd></div>
            </dl>
          </div>;
        })}
      </section>)}
    </div>
  </div>;
}

/* ---------- Column ---------- */

type CardOrder = Order & { paid?: number };

function Column({
  col,
  total,
  cards,
  onOpen,
  onMove,
  isUpdating,selected,canMove,canShowMoney,
}: {
  col: ColumnDef;
  total: number;
  cards: CardOrder[];
  onOpen: (id: string) => void;
  onMove: (id: string, status: string) => void;
  isUpdating: boolean;selected:boolean;canMove:boolean;canShowMoney:boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col.key, disabled: !canMove||(!col.stages && !col.dropStatus) });
  return (
    <div
      ref={setNodeRef}
      id={`board-col-${col.key}`}
      className={cn(
        "w-full min-w-0 scroll-mt-24 rounded-lg border bg-[#F8F5F5] flex flex-col transition-colors",!selected&&"hidden @min-[790px]:flex",
        isOver
          ? "border-[#800020]/55 ring-2 ring-[#800020]/10 bg-[#F9F0F2]"
          : "border-[#E8DDE0]"
      )}
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#E8DDE0] flex gap-2 items-center justify-between bg-white rounded-t-lg border-t-4 border-t-[#800020]">
        <h3 className="min-w-0 text-sm font-semibold text-[#51343C]">
          {col.title}
        </h3>
        <span className="inline-flex shrink-0 items-center justify-center min-w-[26px] h-7 px-1.5 text-sm font-semibold text-[#2F151B] tabular-nums bg-white border border-[#EEDFE3] rounded-full">
          {total}
        </span>
      </div>

      {/* Cards */}
      <div className="space-y-2 p-2">
        {cards.length === 0 ? (
          <div className="text-xs text-stone-500 text-center py-2">
            No orders
          </div>
        ) : (
          cards.map((o) => (
            <Card
              key={o.id}
              order={o}
              onClick={() => onOpen(o.id)}
              onMove={onMove}
              isUpdating={isUpdating}
              canMove={canMove}
              canShowMoney={canShowMoney}
            />
          ))
        )}
      </div>
    </div>
  );
}

/* ---------- Card ---------- */

function Card({
  order,
  onClick,
  dragging,
  overlay,
  onMove,
  isUpdating = false,canMove,canShowMoney,
}: {
  order: CardOrder;
  onClick: () => void;
  dragging?: boolean;
  overlay?: boolean;
  onMove: (id: string, status: string) => void;
  isUpdating?: boolean;canMove:boolean;canShowMoney:boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({ id: order.id, disabled: overlay || !canMove || isWaitingStudioOrder(order) });

  const style: React.CSSProperties = {
    transform: transform ? CSS.Translate.toString(transform) : undefined,
    opacity: isDragging && !overlay ? 0.4 : 1,
    zIndex: overlay ? 50 : isDragging ? 30 : undefined,
  };

  const overdue = !isCollectedStudioOrder(order)&&!!order.deliveryDate && isOverdue(order.deliveryDate);
  const paid =
    order.paid ??
    order.payments?.reduce((s, p) => s + (Number(p.amount) || 0), 0) ??
    0;
  const paidPct =
    order.sellingPrice > 0
      ? Math.min(100, Math.round((paid / order.sellingPrice) * 100))
      : 0;
  const grad =
    AVATAR_GRADIENTS[
      hashIndex(order.customer?.id || order.id, AVATAR_GRADIENTS.length)
    ];

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "rounded-xl bg-white border border-[#E9DEE1] p-2.5 transition-colors hover:border-[#D8B8C0]",
        (dragging || overlay) && "shadow-lg border-[#800020]/40",
        overlay && "opacity-95"
      )}
    >
      {/* Top row: customer + drag handle */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={cn(
              "w-5 h-5 rounded-full bg-gradient-to-br flex items-center justify-center text-white text-[11px] font-semibold shrink-0",
              grad
            )}
          >
            {initials(order.customer?.name || "?")}
          </div>
          <div className="text-xs text-stone-500 truncate font-medium">
            {order.customer?.name || "—"}
          </div>
        </div>
        {canMove&&!isWaitingStudioOrder(order) && <button
          type="button"
          {...listeners}
          {...attributes}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Drag ${order.garmentDesign} to another stage`}
          className="hidden @min-[790px]:grid size-9 shrink-0 cursor-grab touch-none place-items-center rounded-md text-stone-400 hover:bg-[#FAF0F2] hover:text-[#800020] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C79A45] active:cursor-grabbing"
        >
          <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
        </button>}
      </div>

      {/* Garment, with a small picture only when the order has one */}
      <div className="mt-1.5 flex items-start gap-2">
        {order.designImage && (
          <img
            src={order.designImage}
            alt={`${order.garmentDesign} style`}
            loading="lazy"
            draggable={false}
            className="size-12 shrink-0 rounded-md border border-[#EEDFE3] object-cover"
          />
        )}
        <button type="button" disabled={overlay} onClick={onClick} className="min-h-11 min-w-0 flex-1 wrap-anywhere text-left text-sm font-semibold leading-snug text-[#2F151B] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">
          {order.garmentDesign}<ChevronRight className="ml-1 inline size-3.5 text-[#800020]" aria-hidden="true"/>
        </button>
      </div>

      {/* Status + priority */}
      <div className="flex items-center gap-1.5 flex-wrap mt-2">
        {isWaitingStudioOrder(order) && <StatusBadge status={order.status} />}
        {["High","Urgent"].includes(order.priority||"") && (
          <span
            className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wide text-[#800020] font-semibold"
            title={order.priority+" priority"}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#800020]" />
            {order.priority}
          </span>
        )}
      </div>

      <div className="mt-2 grid gap-1 text-xs text-[#725A61]">
        <div className="flex min-w-0 items-center gap-1.5"><CalendarDays className="size-3.5 shrink-0 text-[#800020]" aria-hidden="true"/><span className={cn("min-w-0",overdue&&"font-semibold text-rose-700")}>{order.deliveryDate?shortDate(order.deliveryDate):"No due date"}{overdue?" · Overdue":""}</span></div>
        <div className="flex min-w-0 items-center gap-1.5"><UserRound className="size-3.5 shrink-0 text-[#800020]" aria-hidden="true"/><span className="min-w-0 break-words">{order.assignedStaff?.fullName||(order.assignedStaffId?"Assigned":"Unassigned")}</span></div>
      </div>
      {/* Where the garment is in the workshop */}
      {(() => {
        const stage = effectiveStage(order);
        if (!stage || isWaitingStudioOrder(order)) return null;
        const log = logOf(order);
        const done = completedCount(log);
        const rework = stage === "Alterations Required" || stage === "Alterations in Progress";
        return (
          <div className="mt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className={cn("min-w-0 truncate font-semibold", rework ? "text-rose-700" : "text-[#8A3F06]")}>
                {rework && <span aria-hidden="true">● </span>}{stage}
              </span>
              <span className="shrink-0 tabular-nums text-stone-500">{done}/{ALL_STAGES.length} done</span>
            </div>
            <div
              className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EEDFE3]"
              role="progressbar"
              aria-label="Production progress"
              aria-valuemin={0}
              aria-valuemax={ALL_STAGES.length}
              aria-valuenow={done}
            >
              <div className={cn("h-full rounded-full transition-all", rework ? "bg-rose-600" : "bg-[#B45309]")} style={{ width: `${(done / ALL_STAGES.length) * 100}%` }} />
            </div>
          </div>
        );
      })()}


      {/* Mobile-friendly status control: drag remains available on larger screens. */}
      {!overlay && canMove && !isWaitingStudioOrder(order) && (
        <div className="mt-3" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
          <label className="sr-only" htmlFor={`move-${order.id}`}>Set the stage for {order.garmentDesign}</label>
          <select
            id={`move-${order.id}`}
            value={columnKeyFor(order)??"garment"}
            disabled={isUpdating}
            onChange={(event) => {const col=BOARD_COLUMNS.find(c=>c.key===event.target.value);if(col&&(col.stages||col.dropStatus))onMove(order.id,col.stages?`stage:${col.stages[0]}`:`status:${col.dropStatus}`)}}
            className="w-full min-w-0 min-h-11 rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] px-3 text-xs font-medium text-[#4B2630] outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10 disabled:opacity-60"
          >
            {BOARD_COLUMNS.filter(c=>c.stages||c.dropStatus).map(c=><option key={c.key} value={c.key}>{c.title}</option>)}
          </select>
        </div>
      )}

      {!overlay&&<OrderWork order={order}/>}
      {canShowMoney&&typeof order.sellingPrice==="number"&&<div className="mt-2 flex items-center justify-between border-t border-[#EEDFE3]/70 pt-2 text-xs text-[#725A61]"><span>Paid</span><span className={cn("tabular-nums font-medium",paidPct>=100&&order.sellingPrice>0&&"text-emerald-700")}>{paidPct>=100&&order.sellingPrice>0?"Paid in full":formatCurrency(paid)}</span></div>}
    </div>
  );
}

function OrderWork({order}:{order:CardOrder}){
 const {go}=useNav();const role=useRole(s=>s.role);const qc=useQueryClient();
 const user=useAuth(s=>s.user),grant=useRoleAccess(s=>s.data),enabled=useMenuSettings(s=>s.enabled);
 const plan=user?.shop?getPlanEntitlements(user.shop.plan,user.shop.trial_ends_at):null;
 const permitted=(key:"fittings"|"tasks"|"customers")=>!!plan?.canWrite(key)&&enabled?.[key]!==false&&(role==="madam"||grant?.access[key]?.edit===true);
 const [mode,setMode]=useState<"fitting"|"task"|null>(null);
 const [date,setDate]=useState("");const [title,setTitle]=useState("");
 const next=(order.fittings??[]).filter(f=>isUpcomingFitting(f)).sort(compareFittingsByDate)[0];
 const open=order.tasks?.filter(t=>t.status!=="Done");
 const mutation=useMutation({mutationFn:()=>mode==="fitting"?apiPost(`/api/orders/${order.id}/fittings`,{date,status:"Scheduled"}):apiPost("/api/tasks",{orderId:order.id,title:title.trim(),priority:"Medium",status:"To Do",dueDate:date||undefined}),onSuccess:()=>{setMode(null);setDate("");setTitle("");for(const key of ["orders","order","tasks","dashboard"])void qc.invalidateQueries({queryKey:[key]});toast.success("Saved")},onError:(e:Error)=>toast.error(apiErrorMessage(e,"Could not save. Try again."))});
 return <div className="mt-2 space-y-1 border-t pt-2 text-xs" onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
 <div className="flex flex-wrap justify-between gap-1"><span>Fitting: {next?formatFittingDate(next):"None"}</span><span>Tasks: {open?open.length:"Unavailable"}</span></div>

 <details className="group rounded-md"><summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-xs font-medium text-[#800020]">Quick actions<ChevronRight className="size-3.5 group-open:rotate-90" aria-hidden="true"/></summary><div className="flex flex-wrap gap-1.5">{(role==="madam"||role==="staff")&&permitted("fittings")&&<button type="button" className="min-h-11 rounded-md border border-[#E8DDE0] bg-white px-2 text-xs font-medium text-[#800020] hover:bg-[#F8EDEF]" onClick={()=>{setMode("fitting");setDate("");setTitle("")}}>Add fitting</button>}{role!=="trainee"&&permitted("tasks")&&<button type="button" className="min-h-11 rounded-md border border-[#E8DDE0] bg-white px-2 text-xs font-medium text-[#800020] hover:bg-[#F8EDEF]" onClick={()=>{setMode("task");setDate("");setTitle("")}}>Add task</button>}{role==="madam"&&permitted("customers")&&<button type="button" className="min-h-11 rounded-md border border-[#E8DDE0] bg-white px-2 text-xs font-medium text-[#800020] hover:bg-[#F8EDEF]" onClick={()=>go("customer",{id:order.customerId,params:{measure:"1"}})}>Record a measurement</button>}</div>
 {mode&&<form className="mt-2 space-y-2" onSubmit={e=>{e.preventDefault();if(!mutation.isPending)mutation.mutate()}}>{mode==="task"&&<input required aria-label="Task title" value={title} onChange={e=>setTitle(e.target.value)} className="w-full rounded border p-2"/>}<input aria-label={mode==="fitting"?"Fitting date":"Task due date"} type="date" required={mode==="fitting"} value={date} onChange={e=>setDate(e.target.value)} className="w-full rounded border p-2"/><button disabled={mutation.isPending||(mode==="task"&&!title.trim())} className="rounded bg-[#800020] px-3 py-2 text-white">Save</button><button type="button" disabled={mutation.isPending} className="ml-2" onClick={()=>setMode(null)}>Cancel</button></form>}</details>
 </div>
}
