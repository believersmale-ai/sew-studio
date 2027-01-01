"use client";
import { useState } from "react";
import { NewYearGreeting } from "@/components/SeasonalTheme";
import { ArrowUpRight, ArrowLeftRight, Plus, Info, ChevronDown, ChevronRight } from "lucide-react";
import { useNav } from "@/stores/nav";
import { useWorkspaceNavigation } from "./WorkspaceNavigationContext";
import { filterNavigationSections, navigationItemKey } from "@/lib/workspace-navigation";
import { useMenuSettings } from "@/stores/menu-settings";
import { useRoleAccess } from "@/stores/role-access";
import type { MenuKey } from "@/lib/menu-config";
import { BOARD_STAGE_LABELS } from "@/lib/production-stages";
import { formatCurrency, shortDate, type currentGhanaOrderProfitSummary } from "@/lib/format";
import type { Order, Customer, User, Settings, Payment, Fitting, Task } from "@/lib/types";
import { useWorkspaceActivities } from "@/hooks/useWorkspaceActivities";
import { ActivityOverview } from "@/components/atelier/ActivityOverview";
import { CleanButton, CleanDialog, CleanEmpty, CleanError, CleanField, CleanListRow, CleanLoading, CleanScreen, CleanSection, CleanValueRow } from "./WorkspaceUI";

type Summary = {
  receivedThisMonth:number; outstanding:number; profitSummary:ReturnType<typeof currentGhanaOrderProfitSummary>;
  urgentOrders:Order[]; activeOrders:Order[]; orders:Order[]; customers:Customer[];
  statusCounts:{status:string;count:number}[];
  upcomingFittings:Fitting[]; upcomingFittingsCount:number;
  staffWorkload:{user:User;openTasks:number;activeOrders:number;capacityPct:number;overCapacity:boolean}[];
  staffCapacity:number; avgMargin:number; healthStatus:string;
  overdueTaskCount:number; overdueTasks:Task[]; paidByOrder:Map<string,number>; overdueOrdersCount:number; dueSoonCount:number; readyOrders:Order[];
  incomeSeries:{key:string;label:string;total:number}[]; totalReceived6m:number;
  outstandingAlertThreshold:number; outstandingOverThreshold:boolean;

};
const stages = Object.entries(BOARD_STAGE_LABELS);
function dueLabel(date: Order["deliveryDate"]) {
  if(!date) return "Delivery date not set";
  const d = new Date(date); const now = new Date();
  const days = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000);
  return days < 0 ? `${-days} day${days===-1?"":"s"} overdue` : days === 0 ? "Due today" : `Due in ${days} day${days===1?"":"s"}`;
}
export function OwnerDashboard({ summary:s, settings, users, payments, loading, error, retry, refreshing, updatedAt }: { summary:Summary|null; settings:Settings|null; users:User[]; payments:Payment[]; loading:boolean; error:boolean; retry:()=>void; refreshing:boolean; updatedAt:number }) {
  const {go,params}=useNav();
  const enabled=useMenuSettings(x=>x.enabled);
  const roleAccess=useRoleAccess(x=>x.data);
  const activities=useWorkspaceActivities();
  const navigation=useWorkspaceNavigation();
  const [paymentOpen,setPaymentOpen]=useState(false);
  const [profitDetailsOpen,setProfitDetailsOpen]=useState(false);
  const [fittingOpen,setFittingOpen]=useState(false);
  const [search,setSearch]=useState("");
  const canView=(key:MenuKey)=>enabled?.[key]!==false && roleAccess?.access[key]?.view!==false;
  const canEdit=(key:MenuKey)=>canView(key)&&roleAccess?.access[key]?.edit!==false;
  const panel=params.dashboardPanel;
  const closePanel=()=>go("dashboard");
  const newOrder=()=>s?.customers.length?go("new-order"):go("customers",{params:{add:"1"}});
  if(loading||(!s&&!error)) return <CleanScreen><CleanLoading label="Loading your dashboard…"/></CleanScreen>;
  if(error||!s) return <CleanScreen><CleanError title="Could not load dashboard" retry={retry}/></CleanScreen>;
  const money=(value:number)=>formatCurrency(value,settings?.currency||"GHS");
  const orderTitle=(o:Order)=>o.garmentDesign||"Untitled garment";
  const openOrder=(o:Order)=>go("order",{id:o.id});
  const q=search.trim().toLowerCase();
  const balance=(o:Order)=>Math.max(0,(Number(o.sellingPrice)||0)-(s.paidByOrder.get(o.id)??0));
  const balanceLabel=(o:Order)=>!(Number(o.sellingPrice)>0)?"No price set":balance(o)>0?"Balance: "+money(balance(o)):"Paid in full";
  const fittingDate=(value:string)=>{
    const date=new Date(value);
    if(!Number.isFinite(date.getTime())) return "Date not set";
    const hasTime=/\d{2}:\d{2}/.test(value)&&!(/T00:00:00(?:\.000)?Z$/.test(value));
    return date.toLocaleString("en-GB", {day:"numeric",month:"short",year:"numeric",...(hasTime?{hour:"numeric",minute:"2-digit"}:{}),timeZone:"Africa/Accra"});
  };
  const finances=()=>go("payments");
  const lateOrders=()=>go("orders",{params:{deadline:"late"}});
  const dueOrders=()=>go("orders",{params:{deadline:"soon"}});
  const overdueTasks=()=>go("tasks",{params:{deadline:"overdue"}});
  const nextFitting=canView("fittings")?s.upcomingFittings[0]:undefined;
  const nextFittingOrder=nextFitting&&canView("orders")?s.orders.find(o=>o.id===nextFitting.orderId):undefined;
  const thisWeekOrders=canView("orders")?s.urgentOrders.slice().sort((a,b)=>Date.parse(a.deliveryDate||"")-Date.parse(b.deliveryDate||"")).slice(0,3):[];
  const thisWeekTasks=canView("tasks")?s.overdueTasks.slice().sort((a,b)=>Date.parse(a.dueDate||"")-Date.parse(b.dueDate||"")).slice(0,3):[];
  // Search every visible destination using the same permission-filtered directory as More.
  const tools=filterNavigationSections(navigation,q).flatMap(section=>section.items
    .filter(item=>item.params?.dashboardPanel!=="search")
    .map(item=>({key:"tool:"+navigationItemKey(item),title:item.label,sub:section.label,open:()=>go(item.to,item.params?{params:item.params}:undefined)})));
  const results=q?[
    ...tools,
    ...(canView("customers")?s.customers.filter(c=>[c.name,c.phone,c.email].some(v=>v?.toLowerCase().includes(q))).map(c=>({key:"customer:"+c.id,title:c.name,sub:"Customer",open:()=>go("customer",{id:c.id})})):[]),
    ...(canView("orders")?s.orders.filter(o=>[o.id,o.garmentDesign,o.customer?.name].some(v=>v?.toLowerCase().includes(q))).map(o=>({key:"order:"+o.id,title:orderTitle(o),sub:o.customer?.name||o.status,open:()=>openOrder(o)})):[]),
  ]:[];
  const recentOrders=s.orders.slice().sort((a,b)=>Date.parse(b.updatedAt||b.createdAt)-Date.parse(a.updatedAt||a.createdAt)).slice(0,5);
  const setup = [
    {title:"Add a customer",done:s.customers.length>0,allowed:canEdit("customers"),action:()=>go("customers",{params:{add:"1"}})},
    {title:"Add an order",done:s.orders.length>0,allowed:canEdit("orders")&&canView("customers"),action:newOrder},
    {title:"Record a payment",done:payments.length>0,allowed:canEdit("payments")&&canView("orders"),action:()=>{closePanel();setPaymentOpen(true)}},
    {title:"Update order status",done:s.orders.some(o=>o.status!=="Enquiry"),allowed:canView("board"),action:()=>go("board")},
  ];
  const actions = [
    {title:"New order",allowed:canEdit("orders")&&(s.customers.length>0||canEdit("customers")),action:newOrder},
    {title:"Add customer",allowed:canEdit("customers"),action:()=>go("customers",{params:{add:"1"}})},
    {title:"Take measurement",allowed:canEdit("customers"),action:()=>go("customers",{params:{measure:"1"}})},
    {title:"Record payment",allowed:canEdit("payments")&&canView("orders"),action:()=>setPaymentOpen(true)}
  ].filter(a=>a.allowed);
  const profit=s.profitSummary;
  const currency=settings?.currency||"GHS";
  const shortMonth=profit.monthLabel.replace(/^([A-Za-z]{3})[A-Za-z]+ /,"$1 ");
  const profitTitle=profit.profit===null?"Profit / loss":profit.profit<0?"Loss":"Profit";
  const heading=(profit.missingCostCount>0&&profit.profit!==null?"Costed ":"")+profitTitle;
  const amount=(value:number)=>new Intl.NumberFormat("en-GB",{maximumFractionDigits:0}).format(value);
  const metrics=[{label:"Sales",full:"Booked sales",value:profit.sales},...(profit.missingCostCount>0?[{label:"Costed",full:"Costed sales",value:profit.costedSales}]:[]),{label:"Costs",full:"Recorded costs",value:profit.costs}];
  const urgent=s.urgentOrders.slice().sort((a,b)=>Date.parse(String(a.deliveryDate))-Date.parse(String(b.deliveryDate)));
  const urgentRow=(o:Order)=><button key={o.id} type="button" className="atelier-home-urgent-row w-full min-w-0 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]" onClick={()=>openOrder(o)}>
      <span className="min-w-0 flex-1"><span className="block break-words font-semibold text-[#301522]">{orderTitle(o)}</span><span className="block break-words text-xs text-stone-700">{[o.customer?.name,o.status,shortDate(o.deliveryDate)].filter(Boolean).join(" · ")}</span></span>
      <span className="atelier-home-urgent-badge">{dueLabel(o.deliveryDate)}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0"/>
    </button>;
  return <CleanScreen className="atelier-home-dashboard space-y-3 sm:space-y-4">
    {canView("orders") && urgent.length>0 && <section aria-label="Urgent orders" className="atelier-home-urgent">
      {urgentRow(urgent[0])}
      {urgent.length>1&&<details className="atelier-home-urgent-more"><summary className="flex min-h-11 cursor-pointer items-center justify-center gap-1 text-xs font-semibold text-[#800020]">+{urgent.length-1} more urgent {urgent.length===2?"order":"orders"}<ChevronDown aria-hidden="true" className="size-4"/></summary>{urgent.slice(1).map(urgentRow)}</details>}
    </section>}
    <section className="atelier-home-money" aria-labelledby="home-money-heading">
      <div className="atelier-home-money-heading">
        <h2 id="home-money-heading" className="text-sm font-semibold sm:text-base text-[#f8e8ee]">{heading} · {shortMonth}</h2>
        <button type="button" aria-label={profit.missingCostCount>0?"Profit calculation details. "+profit.missingCostCount+" booked "+(profit.missingCostCount===1?"order needs":"orders need")+" costing.":"Profit calculation details"} className="atelier-home-info" onClick={()=>setProfitDetailsOpen(true)}><Info aria-hidden="true" className="size-4"/>{profit.missingCostCount>0&&<span className="text-[11px] font-semibold">{profit.missingCostCount} uncosted</span>}</button>
      </div>
      <div className="atelier-home-profit-row">
        <p data-dashboard-profit className="break-words text-[clamp(1.9rem,7vw,2.75rem)] font-bold leading-tight tracking-tight tabular-nums text-white">{profit.profit===null?"Costs needed":canView("payments")?<button type="button" className="text-left hover:underline focus-visible:underline" onClick={finances}>{money(profit.profit)}</button>:money(profit.profit)}</p>
        {canView("payments")&&<button type="button" className="atelier-home-finance-link min-h-11 text-xs font-semibold text-white underline underline-offset-4" onClick={finances}>Finance <span aria-hidden="true">→</span></button>}
      </div>
      <dl data-dashboard-money-summary data-keep-cols data-metric-count={metrics.length} className="mt-2 grid gap-1.5 sm:gap-2" aria-label={"Order figures in "+currency}>
        {metrics.map(({label,full,value})=><div key={label} className="atelier-home-money-metric relative min-w-0 rounded-xl bg-white/10 px-2 py-2 text-left sm:px-3">
          <dt className="text-[11px] leading-snug text-[#f8e8ee] sm:text-xs">{label}<span className="sr-only"> ({full}, {currency})</span></dt>
          <dd className="text-xs font-semibold leading-tight tabular-nums text-white [overflow-wrap:anywhere] sm:text-sm">{amount(value)}
            {canView("payments")&&<button type="button" className="atelier-home-money-value absolute inset-0 min-h-11 w-full rounded-[inherit] hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F2D49A]" aria-label={full+": "+money(value)+" — Finance"} onClick={finances}/>}
          </dd>
        </div>)}
      </dl>
      {profit.profit===null&&<p className="mt-1 text-xs text-[#f8e8ee]">Amounts in {currency}</p>}

    </section>
    <CleanDialog open={profitDetailsOpen} onOpenChange={setProfitDetailsOpen} title={"Profit / loss · "+profit.monthLabel} description="Based on order dates in Ghana time. Profit applies only to costed orders, before other business expenses.">
      <CleanValueRow label="Booked sales" value={money(profit.sales)}/>
      <CleanValueRow label="Costed sales" value={money(profit.costedSales)}/>
      <CleanValueRow label="Recorded costs" value={money(profit.costs)}/>
      <CleanValueRow label="Order profit / loss" value={profit.profit===null?"Costs needed":money(profit.profit)}/>
      {profit.missingCostCount>0&&<p role="status" className="text-sm text-stone-700">{profit.missingCostCount} booked {profit.missingCostCount===1?"order needs":"orders need"} costing. Their sales are excluded from profit until costs are entered.</p>}
    </CleanDialog>
    {(canView("orders") || canView("fittings") || canView("tasks")) && <section aria-label="Studio priorities" className="atelier-home-panel">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-[#301522] sm:text-xl">Needs attention</h2></div>
      <div className="atelier-home-tiles">
        {([
          {key:"orders",label:"Late orders",count:s.overdueOrdersCount,open:lateOrders},
          {key:"orders",label:"Due soon",count:s.dueSoonCount,open:dueOrders},
          {key:"fittings",label:"Fittings",count:s.upcomingFittingsCount,open:()=>go("fittings")},
          {key:"tasks",label:"Overdue tasks",count:s.overdueTaskCount,open:overdueTasks},
        ] as const).filter(item=>canView(item.key)).map(item=><button key={item.label} type="button" onClick={item.open} className={"atelier-home-tile min-w-0 rounded-xl bg-[#fbf6f7] px-2 text-left ring-1 ring-inset ring-[#e8dade] motion-safe:transition-colors hover:bg-[#f5e8ed] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] "+(item.count?"min-h-[4.5rem] py-2.5":"min-h-11 py-1")}>
          <span className={`block font-semibold tabular-nums ${item.count===0?"text-sm text-stone-600":(item.label.startsWith("Overdue")||item.label.startsWith("Late"))?"text-2xl text-[#800020]":"text-2xl text-[#292524]"}`}>{item.count}</span>
          <span className="mt-1 block text-[11px] leading-snug text-stone-700 [overflow-wrap:anywhere] sm:text-xs">{item.label}</span>
        </button>)}
      </div>
    </section>}
    {actions.length>0&&<section aria-labelledby="home-quick-heading" className="atelier-home-panel">
      <h2 id="home-quick-heading" className="mb-3 text-lg font-semibold text-[#301522] sm:text-xl">Quick actions</h2>
      <div className="atelier-home-tiles">
        {actions.map((a,i)=>{
          const Glyph=a.title==="Take measurement"?ArrowLeftRight:a.title==="Record payment"?ArrowUpRight:Plus;
          return <CleanButton key={a.title} variant={i===0?"primary":"outline"} className="atelier-home-action min-h-[4.5rem] flex-col gap-1.5 rounded-xl px-1.5 py-2 text-[11px] sm:px-2 sm:text-xs" onClick={a.action}>
            <span aria-hidden="true" className="atelier-home-action-icon grid size-7 place-items-center rounded-lg"><Glyph className="size-3.5"/></span>
            <span className="[overflow-wrap:anywhere]">{a.title}</span>
          </CleanButton>;
        })}
      </div>
    </section>}
    <NewYearGreeting variant="workspace-compact" />
    {(thisWeekOrders.length>0||thisWeekTasks.length>0||nextFitting||canView("payments")&&s.outstanding>0||canEdit("fittings")&&canView("orders")&&s.orders.length>0)&&<CleanSection title="Next 7 days" className="atelier-home-panel" action={canEdit("fittings")&&canView("orders")?<CleanButton variant="link" onClick={()=>setFittingOpen(true)}>Schedule fitting</CleanButton>:undefined}>
      {thisWeekOrders.map(o=><CleanListRow key={o.id} title={orderTitle(o)} subtitle={o.customer?.name} trailing={dueLabel(o.deliveryDate)} onClick={()=>openOrder(o)}/>)}
      {thisWeekTasks.map(t=><CleanListRow key={t.id} title={t.title} subtitle="Overdue task" trailing={shortDate(t.dueDate)} onClick={overdueTasks}/>)}
      {nextFitting&&<CleanListRow title="Next fitting" subtitle={nextFittingOrder?orderTitle(nextFittingOrder):undefined} trailing={fittingDate(nextFitting.date)} onClick={()=>nextFittingOrder?openOrder(nextFittingOrder):go("fittings")}/>}
      {canView("payments")&&s.outstanding>0&&<CleanListRow title="Payments to follow up" trailing={money(s.outstanding)} onClick={finances}/>}
    </CleanSection>}
    {canView("orders")&&<CleanSection title="Production" className="atelier-home-panel">
      <div className="grid grid-cols-5 gap-1">{stages.map(([key,label])=>{const count=s.statusCounts.find(x=>x.status===label)?.count??0;return <button key={key} type="button" disabled={!canView("board")} onClick={()=>go("board",{params:{boardStage:key}})} className={"min-w-0 min-h-14 border-t-4 pt-2 text-center "+(count?"border-[#800020]":"border-[#E4DEDD]")}><span className="block font-semibold tabular-nums">{count}</span><span className="block break-words text-[11px] leading-tight text-stone-600 sm:text-xs">{label}</span></button>})}</div>
    </CleanSection>}
    {canView("orders")&&<CleanSection title="Active orders" action={s.activeOrders.length>10?<CleanButton variant="link" onClick={()=>go("orders")}>View all</CleanButton>:undefined}>
      {s.activeOrders.length?<div data-dashboard-active-orders>{s.activeOrders.slice(0,10).map(o=><CleanListRow key={o.id} title={orderTitle(o)} subtitle={[o.customer?.name||"Customer order",canView("payments")?balanceLabel(o):null].filter(Boolean).join(" · ")} trailing={o.deliveryDate?shortDate(o.deliveryDate):undefined} onClick={()=>openOrder(o)}/>)}</div>:<CleanEmpty title="No active orders" description="Create an order to start tracking production."/>}
    </CleanSection>}
    <CleanDialog open={fittingOpen} onOpenChange={setFittingOpen} title="Schedule fitting" description="Choose an order to schedule its fitting.">
      {s.orders.length?s.orders.map(o=><CleanListRow key={o.id} title={orderTitle(o)} subtitle={o.customer?.name||"Customer order"} onClick={()=>{setFittingOpen(false);go("order",{id:o.id,params:{scheduleFitting:"1"}})}}/>):<CleanEmpty title="No orders yet" description="Create an order before scheduling a fitting."/>}
    </CleanDialog>
    <CleanDialog open={paymentOpen} onOpenChange={setPaymentOpen} title="Record payment" description="Choose the order to record its payment.">
      {s.orders.length?s.orders.map(o=><CleanListRow key={o.id} title={orderTitle(o)} subtitle={o.customer?.name||"Customer order"} trailing={shortDate(o.deliveryDate)} onClick={()=>{setPaymentOpen(false);go("order",{id:o.id,params:{recordPayment:"1"}})}}/>):<CleanEmpty title="No orders yet" description="Create an order before recording a payment." action={canEdit("orders")?<CleanButton variant="outline" onClick={()=>{setPaymentOpen(false);newOrder()}}>New order</CleanButton>:undefined}/>}
    </CleanDialog>
    <CleanDialog open={panel==="search"} onOpenChange={v=>{if(!v)closePanel()}} title="Search studio records" description="Find customers and orders, or jump to a studio tool.">
      <CleanField label="Search" htmlFor="studio-search"><input id="studio-search" type="search" className="min-h-11 w-full rounded-md border border-[#D2C4C8] px-3 text-base" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Customer, order or tool"/></CleanField>
      {q&&(results.length?results.map(r=><CleanListRow key={r.key} title={r.title} subtitle={r.sub} onClick={r.open}/>):<CleanEmpty title="No matching results" description="Try another name or search term."/>)}
    </CleanDialog>
    <CleanDialog open={panel==="setup"} onOpenChange={v=>{if(!v)closePanel()}} title="Studio setup" description={`${setup.filter(x=>x.done).length} of 4 steps complete.`}>
      {setup.map(step=><CleanListRow key={step.title} title={step.title} trailing={step.done?"Done":step.allowed?"Open":"Unavailable"} onClick={!step.done&&step.allowed?step.action:undefined}/>)}
    </CleanDialog>
    <CleanDialog open={panel==="overview"} onOpenChange={v=>{if(!v)closePanel()}} title="Studio insights" description="Review studio activity, upcoming work and financial performance.">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        {updatedAt>0&&<span>Updated {new Date(updatedAt).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"})}</span>}
        <CleanButton variant="outline" disabled={refreshing} onClick={retry}>{refreshing?"Refreshing…":"Refresh"}</CleanButton>
      </div>
      <CleanSection title="Action centre">
        {canView("orders")&&<><CleanListRow title="Overdue deliveries" trailing={String(s.overdueOrdersCount)} onClick={lateOrders}/><CleanListRow title="Due within 7 days" trailing={String(s.dueSoonCount)} onClick={dueOrders}/><CleanListRow title="Ready for collection" trailing={String(s.readyOrders.length)} onClick={()=>go("orders")}/></>}
        {canView("fittings")&&<CleanListRow title="Upcoming fittings" trailing={String(s.upcomingFittingsCount)} onClick={()=>go("fittings")}/>}
        {canView("tasks")&&<CleanListRow title="Overdue tasks" trailing={String(s.overdueTaskCount)} onClick={overdueTasks}/>}
        {canView("payments")&&s.outstandingOverThreshold&&<CleanListRow title="Outstanding above alert threshold" subtitle={"Threshold: "+money(s.outstandingAlertThreshold)} trailing={money(s.outstanding)} onClick={()=>go("payments")}/>}
        {!["orders","fittings","tasks","payments"].some(key=>canView(key as MenuKey))&&<CleanEmpty title="No available activity" description="Ask your administrator about access to studio tools."/>}
      </CleanSection>
      {canView("orders")&&<CleanSection title="Recent order activity" action={<CleanButton variant="link" onClick={()=>go("orders")}>View orders</CleanButton>}>
        {recentOrders.length?recentOrders.map(o=><CleanListRow key={o.id} title={orderTitle(o)} subtitle={[o.customer?.name,o.status].filter(Boolean).join(" · ")} trailing={shortDate(o.deliveryDate)} onClick={()=>openOrder(o)}/>):<CleanEmpty title="No orders yet" description="Create an order to track your work."/>}
      </CleanSection>}
      {canView("fittings")&&<CleanSection title="Upcoming appointments" action={<CleanButton variant="link" onClick={()=>go("fittings")}>View fittings</CleanButton>}>
        {s.upcomingFittings.length?s.upcomingFittings.map(f=>{const order=canView("orders")?s.orders.find(o=>o.id===f.orderId):undefined;return <CleanListRow key={f.id} title={order?orderTitle(order):"Scheduled fitting"} subtitle={order?.customer?.name} trailing={fittingDate(f.date)} onClick={()=>order?openOrder(order):go("fittings")}/>;}):<CleanEmpty title="No fittings scheduled" description="Open Fittings to manage upcoming appointments."/>}
      </CleanSection>}
      {canView("team")&&<CleanSection title="Staff workload" action={<CleanButton variant="link" onClick={()=>go("team")}>View team</CleanButton>}>
        {s.staffWorkload.length?s.staffWorkload.map(w=><CleanListRow key={w.user.id} title={w.user.fullName} subtitle={[canView("orders")?`${w.activeOrders} active order${w.activeOrders===1?"":"s"}`:null,canView("tasks")?`${w.openTasks} open task${w.openTasks===1?"":"s"}`:null].filter(Boolean).join(" · ")} trailing={canView("orders")&&w.overCapacity?"Above capacity":undefined}/>):<CleanEmpty title="No team members yet" description="Add team members to assign work."/>}
        {canView("orders")&&<p className="mt-2 text-xs text-stone-600">Typical capacity: {s.staffCapacity} active order{s.staffCapacity===1?"":"s"} per person.</p>}
      </CleanSection>}
      {canView("payments")&&<CleanSection title="Income received (last 6 months)" action={<CleanButton variant="link" onClick={()=>go("payments")}>View payments</CleanButton>}>
        <CleanValueRow label="Total received" value={money(s.totalReceived6m)}/>
        {s.incomeSeries.some(x=>x.total!==0)?s.incomeSeries.map(x=><CleanValueRow key={x.key} label={x.label} value={money(x.total)}/>):<CleanEmpty title="No recorded payments in this period" description="Record payments to see your income history."/>}
      </CleanSection>}
      {canView("orders")&&canView("payments")&&<CleanSection title="Business health">
        {canView("tasks")&&<CleanValueRow label="Status" value={s.healthStatus}/>}
        <CleanValueRow label="Average margin per costed order this month" value={s.profitSummary.profit===null?"Costs needed":money(s.avgMargin)}/>
        <CleanValueRow label="Outstanding" value={money(s.outstanding)}/>
      </CleanSection>}
    </CleanDialog>
    <CleanDialog open={panel==="activity"} onOpenChange={v=>{if(!v)closePanel()}} title="Business activity" description="Ready-to-wear and training overview."><ActivityOverview activities={activities} users={users}/></CleanDialog>
  </CleanScreen>;
}
