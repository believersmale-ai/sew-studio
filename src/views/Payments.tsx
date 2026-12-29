"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import {usePage,PageControls,useStudioPageSize} from "@/components/atelier/PageControls";
import { useQuery } from "@tanstack/react-query";
import { CashMovementSummary } from "@/components/atelier/CashMovementSummary";
import { CashExpenses } from "@/components/atelier/CashExpenses";
import { ChevronDown, Lock, Wallet } from "lucide-react";
import { apiGet } from "@/lib/api";
import { useNav } from "@/stores/nav";
import { useRole } from "@/stores/role";
import { receiptNumber, receiptCurrency, formatReceiptAmount } from "@/lib/payment-receipt";
import { bookedOrderProfitSummary, formatCurrency, formatDate } from "@/lib/format";
import type { Order, Settings } from "@/lib/types";
import { PageHeader } from "@/components/atelier/PageHeader";
import { ResourceRegister } from "@/components/atelier/ResourceRegister";
import { SectionCard } from "@/components/atelier/SectionCard";
import { MetricCard } from "@/components/atelier/MetricCard";
import { EmptyState } from "@/components/atelier/EmptyState";
import { PremiumButton } from "@/components/atelier/PremiumButton";

function PaymentDisclosure({ title, children }: { title: string; children: ReactNode }) {
  return <details className="group clean-disclosure payment-disclosure">
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">
      {title}
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
    </summary>
    <div className="pb-3">{children}</div>
  </details>;
}

/** Money in: every payment received, and what each order still owes. */
export default function Payments() {
  const { go } = useNav();
  const { canSeeBusiness, isOwner } = useRole();
  const canSee = canSeeBusiness();
  const { data: orders, isLoading, isError, refetch } = useQuery<Order[]>({ queryKey: ["orders"], queryFn: () => apiGet<Order[]>("/api/orders"), enabled: canSee });
  const { data: settings, refetch: refetchSettings } = useQuery<Settings>({ queryKey: ["settings"], queryFn: () => apiGet<Settings>("/api/settings"), enabled: canSee });
  const financeRefreshInFlight = useRef(false);
  const [financeRefresh, setFinanceRefresh] = useState<"idle" | "pending" | "success" | "error">("idle");
  const refreshFinance = async () => {
    if (!canSee || financeRefreshInFlight.current) return;
    financeRefreshInFlight.current = true;
    setFinanceRefresh("pending");
    try {
      const results = await Promise.all([refetch({ cancelRefetch: false }), refetchSettings({ cancelRefetch: false })]);
      setFinanceRefresh(results.some(result => result.isError) ? "error" : "success");
    } catch {
      setFinanceRefresh("error");
    } finally {
      financeRefreshInFlight.current = false;
    }
  };
  const [search,setSearch] = useState("");
  const [period,setPeriod] = useState("all");
  const [method,setMethod] = useState("all");

  const [receiptMonth,setReceiptMonth]=useState("all");
  const [balanceFilter,setBalanceFilter]=useState("all");
  const currency = settings?.currency || "GHS";

  const orderResults = useMemo(() => orders && settings ? bookedOrderProfitSummary(orders, settings) : null, [orders, settings]);
  const { payments, owing, received, month, outstanding } = useMemo(() => {
    const list = (orders || []).flatMap((o) => (o.payments || []).map((p) => ({ ...p, order: o })));
    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const received = list.reduce((n, p) => n + Number(p.amount || 0), 0);
    const now = new Date();
    const month = list
      .filter((p) => { const d = new Date(p.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); })
      .reduce((n, p) => n + Number(p.amount || 0), 0);
    const owing = (orders || [])
      
      .map((o) => ({ order: o, balance: Number(o.sellingPrice || 0) - (o.payments || []).reduce((n, p) => n + Number(p.amount || 0), 0) }))
      .filter((r) => r.balance > 0.005)
      .sort((a, b) => b.balance - a.balance);
    return { payments: list, owing, received, month, outstanding: owing.reduce((n, r) => n + r.balance, 0) };
  }, [orders]);

  const matches = (o: Order) => `${o.customer?.name ?? ""} ${o.garmentDesign ?? ""}`.toLowerCase().includes(search.trim().toLowerCase());
  const methods = Array.from(new Set(payments.map(p=>p.method).filter((m): m is string => typeof m === "string" && m.trim().length > 0)));
  const trend = Array.from({length:6},(_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-5+i);const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;return {key,label:d.toLocaleDateString(undefined,{month:"short",year:"2-digit"}),amount:payments.filter(p=>{const t=new Date(p.date);return t.getFullYear()===d.getFullYear()&&t.getMonth()===d.getMonth()}).reduce((n,p)=>n+Number(p.amount||0),0)}});
  const monthKey=(date:string)=>{const d=new Date(date);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`};
  const filtered = payments.filter(p=> { const d=new Date(p.date), now=new Date(); return (receiptMonth==="all"||monthKey(p.date)===receiptMonth) && matches(p.order) && (method==="all" || p.method===method) && (period==="all" || (d.getMonth()===now.getMonth() && d.getFullYear()===now.getFullYear())); });
  const balances = owing.filter(r=>matches(r.order)&&(balanceFilter==="all"||(balanceFilter==="large"?r.balance>=1000: r.balance<1000)));
  const pageSize = useStudioPageSize(3, 10);
  const receiptsPage=usePage(filtered,pageSize,JSON.stringify([search,period,method,receiptMonth]));
  const balancesPage=usePage(balances,pageSize,JSON.stringify([search,balanceFilter]));
  const exportPayments = () => {
    if (!canSee || isError || isLoading) return;
    const cell = (v: unknown) => { const raw=String(v??""); const safe=typeof v==="string" && /^\s*[=+@-]/.test(raw) ? "\u0027"+raw : raw; return '"'+safe.replace(/"/g,'""')+'"'; };
    const csv = [["Date","Customer","Garment","Method","Amount", "Currency"],...filtered.map(p=>[p.date,p.order.customer?.name,p.order.garmentDesign,p.method,Number(p.amount),currency])].map(row=>row.map(cell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"})); const a=document.createElement("a"); a.href=url; a.download="sewsiness-payments.csv"; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  if (!canSee) {
    return (
      <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:pt-5 max-w-[820px] mx-auto w-full">
        <PageHeader eyebrow="Money" eyebrowIcon={Wallet} title="Finance" />
        <SectionCard><EmptyState icon={Lock} title="Payments are for the studio owner" description="Money received and owed is only shown to the owner." /></SectionCard>
      </div>
    );
  }

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:pt-5 max-w-[1180px] mx-auto w-full" data-atelier-surface="finance">
      <PageHeader title="Finance" />
      <section aria-labelledby="finance-summary-title" className="mb-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 id="finance-summary-title" className="text-lg font-semibold text-[#351322]">Payment overview</h2>
          <button type="button" aria-label="Refresh Finance" aria-disabled={financeRefresh === "pending"}
            onClick={() => void refreshFinance()}
            className="min-h-11 rounded-lg bg-[#f8eef1] px-3 text-sm font-semibold text-[#671735] focus-visible:outline-2 focus-visible:outline-offset-2">
            {financeRefresh === "pending" ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        <dl data-finance-amounts className="grid grid-cols-2 gap-2 @min-[760px]:grid-cols-3">
          {[
            { label: "Received this month", amount: month },
            { label: "Received, all time", amount: received },
            { label: "Owed to you", amount: outstanding },
          ].map(({ label, amount }) => <div key={label} className={`min-w-0 rounded-xl p-3 ${label === "Owed to you" ? "bg-[#f5e9d8]" : "bg-[#f8eef1]"}`}>
            <dt className="text-xs text-[#5b414a]">{label}</dt>
            <dd className="mt-1 break-words text-base font-semibold tabular-nums text-[#451225] sm:text-lg">{orders ? formatCurrency(amount, currency) : "—"}</dd>
          </div>)}
        </dl>
        {orders && <p className="mt-2 text-sm text-stone-600">{owing.length} {owing.length===1?"order":"orders"} with a balance</p>}
        <p data-finance-refresh-status role="status" aria-atomic="true" className="min-h-5 text-sm text-[#5b414a]">
          {financeRefresh === "pending" ? "Refreshing Finance…"
            : financeRefresh === "success" ? "Finance updated."
            : financeRefresh === "error" ? (orders ? "Could not refresh Finance. Showing the last available figures." : "Could not refresh Finance. Try again.")
            : ""}
        </p>
      </section>
      {isOwner() && <section aria-labelledby="finance-order-results-title" className="mb-5 rounded-xl border border-[#EEDFE3] bg-white p-4">
        <h2 id="finance-order-results-title" className="text-lg font-semibold text-[#351322]">Order profit / loss · all time</h2>
        {orderResults ? <>
          <p data-finance-order-profit className="mt-1 text-2xl font-semibold tabular-nums text-[#451225]">
            {orderResults.profit === null ? "Costs needed" : formatCurrency(orderResults.profit, currency)}
          </p>
          <dl className="mt-3 grid grid-cols-1 gap-2 @min-[480px]:grid-cols-3">
            {[
              ["Booked sales", orderResults.sales],
              ["Costed sales", orderResults.costedSales],
              ["Recorded costs", orderResults.costs],
            ].map(([label, amount]) => <div key={label} className="min-w-0 rounded-lg bg-[#f8eef1] p-3">
              <dt className="text-xs text-[#5b414a]">{label}</dt>
              <dd className="break-words font-semibold tabular-nums">{formatCurrency(Number(amount), currency)}</dd>
            </div>)}
          </dl>
          {orderResults.missingCostCount > 0 && <p className="mt-2 text-sm text-[#5b414a]">
            {orderResults.missingCostCount} booked {orderResults.missingCostCount === 1 ? "order needs" : "orders need"} costing. Their sales are excluded from profit until costs are entered.
          </p>}
          <p className="mt-2 text-xs text-stone-600">Includes unpaid booked orders. This is order margin after recorded costs and allocated overhead, not cash received or profit after other business expenses.</p>
        </> : <p role="status" className="mt-2 text-sm text-stone-600">{isLoading ? "Loading order results…" : "Order results unavailable. Refresh Finance to try again."}</p>}
      </section>}
      <SectionCard className="mb-5"><div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3"><input aria-label="Search payments and balances" placeholder="Customer or garment" className="min-w-0 min-h-12 rounded-xl border bg-white px-3 text-base" value={search} onChange={e=>{setSearch(e.target.value);}}/><select aria-label="Payment period" className="w-full min-w-0 min-h-12 rounded-xl border bg-white px-3 text-base" value={period} onChange={e=>{setPeriod(e.target.value);setReceiptMonth("all");}}><option value="all">All time</option><option value="month">This month</option></select><select aria-label="Payment method" className="w-full min-w-0 min-h-12 rounded-xl border bg-white px-3 text-base" value={method} onChange={e=>{setMethod(e.target.value);}}><option value="all">All methods</option>{methods.map(m=><option key={m} value={m}>{m}</option>)}</select><PremiumButton disabled={isLoading||isError||!filtered.length} onClick={exportPayments}>Export payments</PremiumButton></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-stone-600">{receiptMonth!=="all"&&`Selected month: ${receiptMonth} · `}Filtered receipts: {isLoading||isError?"—":formatCurrency(filtered.reduce((n,p)=>n+Number(p.amount||0),0),currency)} · {isLoading||isError?"—":filtered.length} {filtered.length===1?"transaction":"transactions"}</p><button type="button" className="min-h-12 text-sm text-[#800020] underline" onClick={()=>{setSearch("");setPeriod("all");setMethod("all");setReceiptMonth("all");setBalanceFilter("all")}}>Reset filters</button></div></SectionCard>
      <div className="grid grid-cols-1 gap-5 @min-[760px]:grid-cols-2">
        <SectionCard title="Balances to collect">
          <label className="mb-3 block text-xs">Balance range<select value={balanceFilter} onChange={e=>setBalanceFilter(e.target.value)} className="mt-1 block w-full min-h-12 rounded-xl border p-2 text-base"><option value="all">All balances</option><option value="large">1,000 {currency} and above</option><option value="small">Below 1,000 {currency}</option></select></label>
          {isLoading ? <p className="p-6 text-sm text-stone-400">Loading…</p> : isError ? <p role="alert" className="p-5 text-sm">Could not load balances. <button className="underline" onClick={()=>void refetch()}>Retry</button></p> : balances.length === 0 ? (
            <EmptyState icon={Wallet} title={owing.length?"No matching balances":"Nothing owed"} description={owing.length?"Try another search.":"Every order is paid up."} />
          ) : (
            <ul data-atelier-soft-rows>
              {balancesPage.items.map(({ order, balance }) => (
                <li key={order.id}>
                  <button type="button" onClick={() => go("order", { id: order.id })} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#FBF1F3]">
                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-[#2F151B]">{order.garmentDesign}</span><span className="block text-xs text-stone-500">{order.customer?.name || "-"}</span></span>
                    <span className="text-sm font-semibold tabular-nums text-[#650019]">{formatCurrency(balance, currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        {!isError&&!isLoading&&<PageControls {...balancesPage}/>}
        </SectionCard>
        <SectionCard title="Payments and receipts">
          {isLoading ? <p className="p-6 text-sm text-stone-400">Loading…</p> : isError ? <p role="alert" className="p-5 text-sm">Could not load payments. <button className="underline" onClick={()=>void refetch()}>Retry</button></p> : filtered.length === 0 ? (
            <EmptyState icon={Wallet} title={payments.length?"No matching payments":"No payments yet"} description={payments.length?"Adjust your filters.":"Open an order and record the deposit to see it here."}
              action={<PremiumButton size="sm" onClick={() => go("orders")}>Open orders</PremiumButton>} />
          ) : (
            <ul data-atelier-soft-rows>
              {receiptsPage.items.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => go("order", { id: p.order.id, params: { receipt: p.id } })} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#FBF1F3]">
                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-[#2F151B]">{p.order.customer?.name || "-"} · {p.order.garmentDesign}</span><span className="block text-xs text-stone-500">{formatDate(p.date)}{p.method ? ` · ${p.method}` : ""}</span><span className="block break-all text-xs text-[#800020]">{receiptNumber(p)} · View receipt</span></span>
                    <span className="text-sm font-semibold tabular-nums text-emerald-700">{formatReceiptAmount(Number(p.amount), receiptCurrency(p, currency))}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!isError&&!isLoading&&<PageControls {...receiptsPage}/>}
        </SectionCard>
      </div>
      <div className="mt-5 border-t border-[#E4DEDD]">
        <PaymentDisclosure title="More finance tools">
      <div className="payment-tools [&_[data-finance-trend-row]]:mt-1 [&_[data-finance-trend-row]]:bg-[#f8eef1] [&_[data-finance-trend-row]]:aria-pressed:bg-[#edd8e1]">
        <PaymentDisclosure title="Receipt trends">
          {!isLoading&&!isError&&settings&&<SectionCard className="mb-2">
        <div className="grid gap-5 @min-[760px]:grid-cols-2">
          <div><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Last six months</h3><button type="button" onClick={()=>{setReceiptMonth("all");setPeriod("all")}} className="inline-flex min-h-11 items-center text-sm text-[#580F2B] underline">All receipts</button></div>
            <div>{trend.map(t=><button key={t.key} type="button" aria-pressed={receiptMonth===t.key} data-finance-trend-row onClick={()=>{setReceiptMonth(t.key);setPeriod("all")}} className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-sm ${receiptMonth===t.key?"font-semibold text-[#800020]":"text-stone-700"}`}><span>{t.label}</span><span className="tabular-nums">{formatCurrency(t.amount,currency)}</span></button>)}</div>
            <p className="mt-3 text-sm font-medium" aria-live="polite">{receiptMonth==="all"?"Select a month to explore receipts":formatCurrency(trend.find(t=>t.key===receiptMonth)?.amount||0,currency)+" recorded in selected month"}</p>
          </div>
          <div><h3 className="text-sm font-semibold">Largest outstanding balances</h3>{owing.length?owing.slice(0,3).map(r=><button key={r.order.id} type="button" onClick={()=>go("order",{id:r.order.id})} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-3 text-left text-sm"><span className="min-w-0 truncate">{r.order.customer?.name||r.order.garmentDesign}</span><span className="shrink-0 font-semibold text-[#800020]">{formatCurrency(r.balance,currency)}</span></button>):<p className="mt-2 text-sm text-stone-500">No outstanding balances recorded.</p>}</div>
        </div>
        <p className="mt-3 text-xs text-stone-500">Receipts are not profit. Ready-to-wear sales and other income are excluded; historical currency changes cannot be reconstructed.</p>
      </SectionCard>}
        </PaymentDisclosure>
        {isOwner()&&<PaymentDisclosure title="Cash movement"><CashMovementSummary orders={orders||[]} currency={currency} unavailable={isLoading||isError||!settings}/></PaymentDisclosure>}
        {isOwner()&&(["supplier","wage"] as const).map(kind=><PaymentDisclosure key={kind} title={kind==="supplier"?"Suppliers":"Wages"}><ResourceRegister kind={kind} currency={currency}/></PaymentDisclosure>)}
        <PaymentDisclosure title="Expenses"><CashExpenses currency={currency}/></PaymentDisclosure>
      </div>
        </PaymentDisclosure>
      </div>
    </div>
  );
}
