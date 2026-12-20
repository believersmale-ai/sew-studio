"use client";
import { useState } from "react";
import { useNav } from "@/stores/nav";
import { useWorkspaceNavigation } from "./WorkspaceNavigationContext";
import { filterNavigationSections, navigationItemKey } from "@/lib/workspace-navigation";
import { useMenuSettings } from "@/stores/menu-settings";
import { useRoleAccess } from "@/stores/role-access";
import type { MenuKey } from "@/lib/menu-config";
import { formatCurrency, shortDate } from "@/lib/format";
import type { Order, Customer, User, Settings, Payment, Fitting } from "@/lib/types";
import { useWorkspaceActivities } from "@/hooks/useWorkspaceActivities";
import { ActivityOverview } from "@/components/atelier/ActivityOverview";
import { CleanButton, CleanDialog, CleanEmpty, CleanError, CleanField, CleanListRow, CleanLoading, CleanScreen, CleanSection, CleanValueRow } from "./WorkspaceUI";

type Summary = {
  salesThisMonth:number; receivedThisMonth:number; outstanding:number; profit:number;
  urgentOrders:Order[]; activeOrders:Order[]; orders:Order[]; customers:Customer[];
  statusCounts:{status:string;count:number}[];
  upcomingFittings:Fitting[]; upcomingFittingsCount:number;
  staffWorkload:{user:User;openTasks:number;activeOrders:number;capacityPct:number;overCapacity:boolean}[];
  staffCapacity:number; avgMargin:number; healthStatus:string;
  overdueTaskCount:number; overdueOrdersCount:number; dueSoonCount:number; readyOrders:Order[];
  incomeSeries:{key:string;label:string;total:number}[]; totalReceived6m:number;
  outstandingAlertThreshold:number; outstandingOverThreshold:boolean;

};
const stages = [
  ["Before production","Waiting"], ["Garment Production","Sewing"], ["Quality Control","Checking"], ["Done","Done"], ["Collected","Collected"]
] as const;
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
  return <CleanScreen>
    {canView("orders") && s.urgentOrders.length>0 && <section aria-label="Urgent orders" className="space-y-2">
      {s.urgentOrders.slice().sort((a,b)=>Date.parse(String(a.deliveryDate))-Date.parse(String(b.deliveryDate))).map(o=><div key={o.id} className="flex min-w-0 items-center gap-3 rounded-xl bg-[#FBF1DA] p-4"><div className="min-w-0 flex-1 text-sm"><p className="mb-1 font-semibold">{dueLabel(o.deliveryDate)}</p><p className="break-words">{orderTitle(o)}{o.customer?.name?" for "+o.customer.name:""}, {shortDate(o.deliveryDate)}. {o.status}.</p></div><CleanButton variant="link" className="shrink-0 px-0" onClick={()=>openOrder(o)}>Open</CleanButton></div>)}
    </section>}
    <CleanSection title="Money">
      <div data-dashboard-money-summary>
        <CleanValueRow label="Sales this month" value={money(s.salesThisMonth)}/>
        <CleanValueRow label="Received this month" value={money(s.receivedThisMonth)}/>
        <CleanValueRow label="Owed to you" value={money(s.outstanding)}/>
        <CleanValueRow label="Estimated profit, all time" value={money(s.profit)}/>
      </div>
    </CleanSection>
    {(canView("orders") || canView("fittings") || canView("tasks")) && <section aria-label="Studio priorities" className="rounded-2xl border border-[#E8DDE0] bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-[#3B0010]">Needs attention</h2><span className="text-xs text-stone-500">Today</span></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([
          {key:"orders",label:"Overdue orders",count:s.overdueOrdersCount,to:"orders"},
          {key:"orders",label:"Due soon",count:s.dueSoonCount,to:"orders"},
          {key:"fittings",label:"Upcoming fittings",count:s.upcomingFittingsCount,to:"fittings"},
          {key:"tasks",label:"Overdue tasks",count:s.overdueTaskCount,to:"tasks"},
        ] as const).filter(item=>canView(item.key)).map(item=><button key={item.label} type="button" onClick={()=>go(item.to)} className="min-w-0 rounded-xl border border-[#EFE6E8] bg-[#FFFCFB] p-3 text-left transition-colors hover:border-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]">
          <span className={`block text-2xl font-semibold tabular-nums ${item.count>0&&item.label.startsWith("Overdue")?"text-[#800020]":"text-[#292524]"}`}>{item.count}</span>
          <span className="mt-1 block text-xs leading-snug text-stone-600">{item.label}</span>
        </button>)}
      </div>
    </section>}
    {actions.length>0&&<section aria-label="Quick actions" className="grid grid-cols-2 gap-2.5">{actions.map((a,i)=><CleanButton key={a.title} variant={i===0?"primary":"outline"} className="min-h-12" onClick={a.action}>{a.title}</CleanButton>)}</section>}
    {canView("orders")&&<CleanSection title="Production">
      <div className="grid grid-cols-5 gap-1">{stages.map(([key,label])=>{const count=s.statusCounts.find(x=>x.status===key)?.count??0;return <button key={key} type="button" disabled={!canView("board")} onClick={()=>go("board")} className={"min-w-0 min-h-14 border-t-4 pt-2 text-center "+(count?"border-[#800020]":"border-[#E4DEDD]")}><span className="block font-semibold tabular-nums">{count}</span><span className="block break-words text-[11px] leading-tight text-stone-600 sm:text-xs">{label}</span></button>})}</div>
    </CleanSection>}
    {canView("orders")&&<CleanSection title="Active orders" action={s.activeOrders.length>10?<CleanButton variant="link" onClick={()=>go("orders")}>View all</CleanButton>:undefined}>
      {s.activeOrders.length?s.activeOrders.slice(0,10).map(o=><CleanListRow key={o.id} title={orderTitle(o)} subtitle={o.customer?.name||"Customer order"} trailing={o.deliveryDate?shortDate(o.deliveryDate):undefined} onClick={()=>openOrder(o)}/>):<CleanEmpty title="No active orders" description="Create an order to start tracking production."/>}
    </CleanSection>}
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
    <CleanDialog open={panel==="overview"} onOpenChange={v=>{if(!v)closePanel()}} title="Studio overview" description="Review studio activity, upcoming work and financial performance.">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        {updatedAt>0&&<span>Updated {new Date(updatedAt).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"})}</span>}
        <CleanButton variant="outline" disabled={refreshing} onClick={retry}>{refreshing?"Refreshing…":"Refresh"}</CleanButton>
      </div>
      <CleanSection title="Action centre">
        {canView("orders")&&<><CleanListRow title="Overdue deliveries" trailing={String(s.overdueOrdersCount)} onClick={()=>go("orders")}/><CleanListRow title="Due within 7 days" trailing={String(s.dueSoonCount)} onClick={()=>go("orders")}/><CleanListRow title="Ready for collection" trailing={String(s.readyOrders.length)} onClick={()=>go("orders")}/></>}
        {canView("fittings")&&<CleanListRow title="Upcoming fittings" trailing={String(s.upcomingFittingsCount)} onClick={()=>go("fittings")}/>}
        {canView("tasks")&&<CleanListRow title="Overdue tasks" trailing={String(s.overdueTaskCount)} onClick={()=>go("tasks")}/>}
        {canView("payments")&&s.outstandingOverThreshold&&<CleanListRow title="Outstanding above alert threshold" subtitle={"Threshold: "+money(s.outstandingAlertThreshold)} trailing={money(s.outstanding)} onClick={()=>go("payments")}/>}
        {!["orders","fittings","tasks","payments"].some(key=>canView(key as MenuKey))&&<CleanEmpty title="No available activity" description="Ask your administrator about access to studio tools."/>}
      </CleanSection>
      {canView("orders")&&<CleanSection title="Recent order activity" action={<CleanButton variant="link" onClick={()=>go("orders")}>View orders</CleanButton>}>
        {recentOrders.length?recentOrders.map(o=><CleanListRow key={o.id} title={orderTitle(o)} subtitle={[o.customer?.name,o.status].filter(Boolean).join(" · ")} trailing={shortDate(o.deliveryDate)} onClick={()=>openOrder(o)}/>):<CleanEmpty title="No orders yet" description="Create an order to track your work."/>}
      </CleanSection>}
      {canView("fittings")&&<CleanSection title="Upcoming appointments" action={<CleanButton variant="link" onClick={()=>go("fittings")}>View fittings</CleanButton>}>
        {s.upcomingFittings.length?s.upcomingFittings.map(f=>{const order=canView("orders")?s.orders.find(o=>o.id===f.orderId):undefined;return <CleanListRow key={f.id} title={order?orderTitle(order):"Scheduled fitting"} subtitle={order?.customer?.name} trailing={shortDate(f.date)} onClick={()=>order?openOrder(order):go("fittings")}/>;}):<CleanEmpty title="No fittings scheduled" description="Open Fittings to manage upcoming appointments."/>}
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
        <CleanValueRow label="Average margin per order" value={money(s.avgMargin)}/>
        <CleanValueRow label="Outstanding" value={money(s.outstanding)}/>
      </CleanSection>}
    </CleanDialog>
    <CleanDialog open={panel==="activity"} onOpenChange={v=>{if(!v)closePanel()}} title="Business activity" description="Ready-to-wear and training overview."><ActivityOverview activities={activities} users={users}/></CleanDialog>
  </CleanScreen>;
}
