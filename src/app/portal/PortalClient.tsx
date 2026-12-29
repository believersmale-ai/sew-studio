"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Scissors,
  CheckCircle2,
  CreditCard,
  CalendarDays,
  MessageSquare,
  MessageCircle,
  Smartphone,
  Sparkles,
  Phone,
  Mail,
  ArrowRight,
  Loader2,
  AlertCircle,
  Bell,
  ShieldCheck,
  Percent,
  Scissors as ScissorsIcon,
  Wallet,
} from "lucide-react";
import { isPortalToken,PORTAL_FILE,portalLink } from "@/lib/customer-portal-token";
import { StatusBadge } from "@/components/atelier/StatusBadge";
import { StatusStepper } from "@/components/atelier/StatusStepper";
import { PageHeader, SectionCard } from "@/components/atelier/_portal";
import { formatCurrency, formatDate, shortDate, ORDER_STATUSES, setStudioCurrency } from "@/lib/format";
import type { Order } from "@/lib/types";

interface ShopPolicies {
  depositPercent: number;
  rushFeePercent: number;
  quoteValidDays: number;
  fullBalanceBeforePickup: boolean;
  fittingsIncluded: number;
  alterationsWindowDays: number;
  depositPolicyText: string;
  alterationsPolicyText: string;
  cancellationPolicyText: string;
}

interface PortalData {
  customer: { id: string; name: string };
  shop: { id: string; name: string; currency: string; policies?: ShopPolicies | null; contactPhone?:string|null; contactEmail?:string|null };
  orders: Order[];
}
interface PortalNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  statusFrom?: string | null;
  statusTo?: string | null;
  readAt?: string | null;
  createdAt: string;
  direction?: string;
  channel?: string;
  recipient?: string | null;
  deliveryStatus?: string;
  sentAt?: string;
  order?: { id: string; garmentDesign: string } | null;
}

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
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const NOTIF_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  status_change: CheckCircle2,
  payment_received: CreditCard,
  fitting_scheduled: CalendarDays,
  fitting_completed: CheckCircle2,
  ready_for_collection: Sparkles,
  delivered: CheckCircle2,
  message: MessageSquare,
};

// Channel badge styling — emerald WhatsApp, sky SMS, violet Email, stone In-app.
const CHANNEL_META: Record<
  string,
  { label: string; icon: React.ComponentType<{ className?: string }>; class: string }
> = {
  whatsapp: { label: "WhatsApp", icon: MessageCircle, class: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  sms: { label: "SMS", icon: Smartphone, class: "bg-sky-50 text-sky-700 border-sky-200" },
  email: { label: "Email", icon: Mail, class: "bg-violet-50 text-violet-700 border-violet-200" },
  in_app: { label: "In-app", icon: Bell, class: "bg-stone-100 text-stone-600 border-stone-200" },
};

// Direction tag — Auto = stone neutral, Manual = burgundy accent.
const DIRECTION_META: Record<string, { label: string; class: string }> = {
  auto: { label: "Auto", class: "bg-stone-100 text-stone-500 border-stone-200" },
  manual: { label: "Manual", class: "bg-[#800020]/8 text-[#800020] border-[#800020]/20" },
};

function readPresentedToken(url:URL):string|null {
  const hashToken=new URLSearchParams(url.hash.slice(1)).get("token");
  const legacy=url.searchParams.get("token");
  const credential=hashToken??legacy;
  return isPortalToken(credential)?credential:null;
}

function PortalDesignImage({src,token}:{src:string;token:string}){
  const protectedFile=PORTAL_FILE.test(src);
  const [image,setImage]=useState<string|null>(null);
  useEffect(()=>{
    if(!protectedFile)return;
    let alive=true,objectUrl:string|null=null;
    const controller=new AbortController();
    setImage(null);
    fetch(src,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",referrerPolicy:"no-referrer",signal:controller.signal})
     .then(async res=>{
       if(!res.ok || !/^image\/(?:png|jpeg|webp|gif)$/i.test(res.headers.get("content-type")??""))throw Error();
       const blob=await res.blob();if(!alive)return;
       objectUrl=URL.createObjectURL(blob);setImage(objectUrl);
     }).catch(()=>{});
    return()=>{alive=false;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[src,token,protectedFile]);
  const resolved=protectedFile?image:src;
  return resolved?<img src={resolved} referrerPolicy="no-referrer" alt="" className="w-14 h-14 rounded-lg object-cover shrink-0"/>:
    <div className="w-14 h-14 rounded-lg bg-[#FCF8F9] border border-[#EEDFE3] flex items-center justify-center shrink-0"><Scissors className="w-5 h-5 text-stone-400"/></div>;
}

export function PortalClient() {
  const [token,setToken]=useState<string|null>(null);
  const [data, setData] = useState<PortalData | null>(null);
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");

  useEffect(()=>{
    const read=()=>{
      const credential=readPresentedToken(new URL(window.location.href));
      // Keep old valid query links working, immediately removing their query
      // credential before the first API request. New links are fragment only.
      if(credential)window.history.replaceState(null,"",portalLink(credential));
      setToken(credential);setLoading(Boolean(credential));
    };
    read();
    window.addEventListener("popstate",read);window.addEventListener("hashchange",read);
    return()=>{window.removeEventListener("popstate",read);window.removeEventListener("hashchange",read);};
  },[]);

  useEffect(() => {
    if (!token) return;
    const controller=new AbortController();
    let cancelled=false,readTimer:ReturnType<typeof setTimeout>|undefined;
    const options={headers:{Authorization:`Bearer ${token}`},cache:"no-store" as const,referrerPolicy:"no-referrer" as const,signal:controller.signal};
    setLoading(true);setData(null);setNotifications([]);setError("");
    Promise.all([
      fetch("/api/portal/access",options).then(r=>r.json()),
      fetch("/api/portal/access/notifications",options).then(r=>r.json()),
    ]).then(([d,n])=>{
      if(cancelled)return;
      if(d.error){setError(d.error);return;}
      setData(d);
      if(d.orders?.length)setExpandedOrder(d.orders[0].id);
      setNotifications(Array.isArray(n)?n:[]);
      if(Array.isArray(n))readTimer=setTimeout(()=>{
        fetch("/api/portal/access/notifications",{...options,method:"PATCH"}).catch(()=>{});
      },1500);
    }).catch(()=>{if(!cancelled)setError("Tracking is temporarily unavailable. Please try again.");})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;controller.abort();if(readTimer)clearTimeout(readTimer);};
  }, [token]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.readAt).length,
    [notifications]
  );

  // ─── No token: show the entry screen ───────────────────────────
  if (!token && !loading) {
    return (
      <div className="min-h-dvh flex flex-col bg-[#FCF8F9]">
        <div className="relative h-[38vh] min-h-[260px] overflow-hidden bg-[#800020]">
          <img src="/atelier-login.jpg" alt="Atelier" className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-br from-[#800020]/85 via-[#650019]/65 to-[#2F151B]/80" />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent to-[#FCF8F9]" />
          <div className="relative h-full flex flex-col items-center justify-center text-white px-6 text-center">
            <div className="w-14 h-14 rounded-full border border-white/40 flex items-center justify-center backdrop-blur-sm bg-white/5 animate-fade-in-up">
              <Scissors className="w-6 h-6" />
            </div>
            <h1 className="font-sans font-semibold mt-4 animate-fade-in-up" style={{ fontSize: "clamp(28px, 6vw, 38px)" }}>
              Track your order
            </h1>
            <p className="text-[11px] text-white/75 mt-2 animate-fade-in-up">
              Sewsiness · Customer Portal
            </p>
          </div>
        </div>
        <div className="flex-1 flex items-start justify-center px-6 pt-2 pb-10 -mt-6 relative z-10">
          <div className="w-full max-w-md animate-fade-in-up">
            <div className="mb-6">
              <h2 className="font-sans font-semibold text-[#2F151B] leading-tight" style={{ fontSize: "clamp(24px, 5vw, 30px)" }}>
                Enter your tracking link
              </h2>
              <p className="text-sm text-stone-500 mt-2">
                Paste the tracking code your studio sent you to see your order's journey and updates.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const entered=tokenInput.trim();
                let credential=isPortalToken(entered)?entered:null;
                if(!credential){
                  try{
                    const url=new URL(entered,window.location.origin);
                    if(url.origin===window.location.origin && url.pathname==="/portal")credential=readPresentedToken(url);
                  }catch{}
                }
                if(!credential){setError("Enter the tracking link or code shared by your studio.");return;}
                window.history.replaceState(null,"",portalLink(credential));
                setError("");setLoading(true);setToken(credential);setTokenInput("");
              }}
              className="space-y-4"
            >
              <input
                type="text"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste link or tracking code" autoComplete="off" spellCheck={false}
                className="w-full h-12 bg-white border border-[#EEDFE3] rounded-xl px-4 text-sm text-[#2F151B] placeholder-stone-400 focus:outline-none focus:border-[#800020] focus:ring-4 focus:ring-[#800020]/8 transition-all elevate-sm"
              />
              {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 h-12 px-5 bg-[#800020] text-white text-sm font-medium rounded-xl hover:bg-[#650019] transition-all elevate-burgundy hover:translate-y-[-1px] group"
              >
                Track my order
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
              </button>
            </form>
            <p className="text-center text-xs text-stone-400 mt-8 leading-relaxed">
              Don't have a link? Ask the studio to send you your order tracking link.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#FCF8F9] gap-4">
        <div className="w-12 h-12 rounded-full border border-[#800020] flex items-center justify-center">
          <Scissors className="w-5 h-5 text-[#800020]" />
        </div>
        <Loader2 className="w-5 h-5 animate-spin text-[#800020]" />
        <p className="text-xs text-stone-400">Loading your orders…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#FCF8F9] gap-4 px-6 text-center">
        <div className="w-14 h-14 rounded-full bg-[#800020]/8 flex items-center justify-center">
          <AlertCircle className="w-6 h-6 text-[#800020]" />
        </div>
        <p className="font-sans text-xl font-semibold text-[#2F151B]">Link not found</p>
        <p className="text-sm text-stone-500 max-w-xs">
          {error || "This tracking link is invalid or has expired."}
        </p>
        <a href="/portal" className="mt-2 inline-flex items-center gap-2 text-sm text-[#800020] font-medium hover:underline">
          <ArrowRight className="w-4 h-4 rotate-180" /> Try a different link
        </a>
      </div>
    );
  }

  // Render every amount in this studio's own currency.
  setStudioCurrency(data.shop.currency);

  return (
    <div className="min-h-dvh bg-[#FCF8F9]">
      {/* Header band */}
      <div className="relative overflow-hidden bg-[#800020]">
        <img src="/atelier-login.jpg" alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-br from-[#800020]/90 to-[#2F151B]/85" />
        <div className="relative px-6 py-10 md:py-14 max-w-3xl mx-auto text-white">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-9 h-9 rounded-full border border-white/40 flex items-center justify-center backdrop-blur-sm bg-white/5">
              <Scissors className="w-4 h-4" />
            </div>
            <span className="font-sans text-lg font-semibold">{data.shop.name}</span>
          </div>
          <p className="text-[11px] text-white/70 mb-2">Customer Portal</p>
          <h1 className="font-sans font-semibold leading-tight" style={{ fontSize: "clamp(28px, 5vw, 38px)" }}>
            Hello, {data.customer.name.split(" ")[0]} 👋
          </h1>
          <p className="text-sm text-white/70 mt-2">
            Here's the latest on your orders. We'll alert you here whenever there's an update.
          </p>
          {unreadCount > 0 && (
            <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-sm text-xs font-medium">
              <Bell className="w-3.5 h-3.5" />
              {unreadCount} new update{unreadCount !== 1 ? "s" : ""}
            </div>
          )}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-5 md:px-6 py-8 space-y-6">
        {/* Messages timeline — channel-aware */}
        {notifications.length > 0 && (
          <SectionCard title="Messages from the studio">
            <div className="space-y-3">
              {notifications.slice(0, 8).map((n) => {
                const Icon = NOTIF_ICON[n.type] || Bell;
                const channel = n.channel ? CHANNEL_META[n.channel] : null;
                const ChannelIcon = channel?.icon;
                const direction = n.direction ? DIRECTION_META[n.direction] : null;
                return (
                  <div
                    key={n.id}
                    className={`flex gap-3 p-3 rounded-lg border transition-all ${
                      !n.readAt
                        ? "bg-[#800020]/4 border-[#800020]/15"
                        : "bg-white border-[#EEDFE3]"
                    }`}
                  >
                    <div className="w-9 h-9 rounded-full bg-[#800020]/8 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-[#800020]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <p className="text-sm font-medium text-[#2F151B] truncate">{n.title}</p>
                          {channel && ChannelIcon && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 h-[18px] rounded-full border text-[11px] font-semibold uppercase tracking-wide ${channel.class}`}
                            >
                              <ChannelIcon className="w-2.5 h-2.5" />
                              {channel.label}
                            </span>
                          )}
                          {direction && (
                            <span
                              className={`inline-flex items-center px-1.5 h-[18px] rounded-full border text-[11px] font-semibold uppercase tracking-wide ${direction.class}`}
                            >
                              {direction.label}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-stone-400 shrink-0">{timeAgo(n.sentAt || n.createdAt)}</span>
                      </div>
                      <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{n.body}</p>
                      {n.order && (
                        <p className="text-[11px] text-stone-400 mt-1 truncate">→ {n.order.garmentDesign}</p>
                      )}
                      {n.recipient && (
                        <p className="text-[11px] text-stone-400 mt-1 truncate">
                          {channel ? `via ${channel.label} · ` : ""}{n.recipient}
                        </p>
                      )}
                    </div>
                    {!n.readAt && <span className="w-2 h-2 rounded-full bg-[#800020] shrink-0 mt-1.5" />}
                  </div>
                );
              })}
            </div>
          </SectionCard>
        )}

        {/* Orders */}
        <SectionCard title={`Your orders · ${data.orders.length}`}>
          {data.orders.length === 0 ? (
            <p className="text-sm text-stone-400 py-8 text-center">No orders yet.</p>
          ) : (
            <div className="space-y-3">
              {data.orders.map((order) => {
                const expanded = expandedOrder === order.id;
                const paid = order.payments?.reduce((s, p) => s + p.amount, 0) || 0;
                return (
                  <div key={order.id} className="rounded-lg border border-[#EEDFE3] overflow-hidden">
                    <button
                      onClick={() => setExpandedOrder(expanded ? null : order.id)}
                      className="w-full flex items-center gap-4 p-4 hover:bg-[#FCF8F9] transition text-left"
                    >
                      {order.designImage ? (
                        <PortalDesignImage src={order.designImage} token={token!} />
                      ) : (
                        <div className="w-14 h-14 rounded-lg bg-[#FCF8F9] border border-[#EEDFE3] flex items-center justify-center shrink-0">
                          <Scissors className="w-5 h-5 text-stone-400" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#2F151B] truncate">{order.garmentDesign}</p>
                        <p className="text-xs text-stone-400 mt-0.5">Ordered {shortDate(order.orderDate)}</p>
                        <div className="mt-2"><StatusBadge status={order.status} /></div>
                      </div>
                      <ArrowRight className={`w-4 h-4 text-stone-400 transition-transform ${expanded ? "rotate-90" : ""}`} />
                    </button>

                    {expanded && (
                      <div className="border-t border-[#EEDFE3] p-4 space-y-5 animate-fade-in-up">
                        {/* Status stepper */}
                        <div>
                          <p className="text-[11px] text-stone-500 mb-3">Order journey</p>
                          <StatusStepper current={order.status} />
                        </div>

                        {/* Delivery + payment summary */}
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-[11px] text-stone-500 mb-1">Delivery date</p>
                            <p className="text-sm text-[#2F151B] font-medium">{formatDate(order.deliveryDate)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] text-stone-500 mb-1">Payment</p>
                            <p className="text-sm text-[#2F151B] font-medium tabular-nums">
                              {formatCurrency(paid)} <span className="text-stone-400">of {formatCurrency(order.sellingPrice)}</span>
                            </p>
                          </div>
                        </div>

                        {/* Payments */}
                        {order.payments && order.payments.length > 0 && (
                          <div>
                            <p className="text-[11px] text-stone-500 mb-2">Payments</p>
                            <div className="space-y-1.5">
                              {order.payments.map((p) => (
                                <div key={p.id} className="flex items-center justify-between text-xs">
                                  <span className="text-stone-600">{formatDate(p.date)}{p.method ? ` · ${p.method}` : ""}</span>
                                  <span className="text-[#2F151B] font-medium tabular-nums">{formatCurrency(p.amount)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Fittings */}
                        {order.fittings && order.fittings.length > 0 && (
                          <div>
                            <p className="text-[11px] text-stone-500 mb-2">Fittings</p>
                            <div className="space-y-1.5">
                              {order.fittings.map((f) => (
                                <div key={f.id} className="flex items-center justify-between text-xs">
                                  <span className="text-stone-600">{formatDate(f.date)}</span>
                                  <StatusBadge status={f.status} />
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* Contact studio */}
        <SectionCard title="Need help?">
          <div className="flex flex-wrap gap-3">
            {data.shop.contactPhone && (
              <a href={`tel:${data.shop.contactPhone.replace(/[^+0-9]/g,"")}`} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#EEDFE3] bg-white text-sm text-[#2F151B] hover:border-[#800020]/30 transition elevate-sm">
                <Phone className="w-4 h-4 text-[#800020]" /> Call the studio
              </a>
            )}
            {data.shop.contactEmail && (
              <a href={`mailto:${encodeURIComponent(data.shop.contactEmail)}`} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#EEDFE3] bg-white text-sm text-[#2F151B] hover:border-[#800020]/30 transition elevate-sm">
                <Mail className="w-4 h-4 text-[#800020]" /> Email us
              </a>
            )}
          </div>
          <p className="text-xs text-stone-400 mt-3">
            Keep this private link somewhere safe. Anyone with it can view your order tracker; do not share it publicly.
          </p>
        </SectionCard>

        {/* Business policies — the studio's own rules, shown exactly as set in Settings */}
        {data.shop.policies && (
          <SectionCard title="Studio policies">
            <div className="grid sm:grid-cols-3 gap-4 mb-5">
              <div className="rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] p-3.5">
                <div className="flex items-center gap-1.5 text-stone-400 mb-1.5">
                  <Percent className="w-3.5 h-3.5" />
                  <span className="text-[11px] ">Deposit</span>
                </div>
                <p className="text-lg font-semibold text-[#2F151B] font-sans">
                  {data.shop.policies.depositPercent}%
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  {data.shop.policies.fullBalanceBeforePickup
                    ? "Balance due before pickup"
                    : "Remainder due on delivery"}
                </p>
              </div>
              <div className="rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] p-3.5">
                <div className="flex items-center gap-1.5 text-stone-400 mb-1.5">
                  <ScissorsIcon className="w-3.5 h-3.5" />
                  <span className="text-[11px] ">Fittings</span>
                </div>
                <p className="text-lg font-semibold text-[#2F151B] font-sans">
                  {data.shop.policies.fittingsIncluded} included
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  {data.shop.policies.alterationsWindowDays}-day alterations window
                </p>
              </div>
              <div className="rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] p-3.5">
                <div className="flex items-center gap-1.5 text-stone-400 mb-1.5">
                  <Wallet className="w-3.5 h-3.5" />
                  <span className="text-[11px] ">Quotes</span>
                </div>
                <p className="text-lg font-semibold text-[#2F151B] font-sans">
                  {data.shop.policies.quoteValidDays} days
                </p>
                <p className="text-xs text-stone-400 mt-0.5">Rush fee {data.shop.policies.rushFeePercent}%</p>
              </div>
            </div>

            <div className="space-y-4">
              {data.shop.policies.depositPolicyText && (
                <div className="flex gap-3">
                  <ShieldCheck className="w-4 h-4 text-[#800020] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-medium text-[#2F151B] mb-0.5">Deposit policy</p>
                    <p className="text-xs text-stone-500 leading-relaxed">{data.shop.policies.depositPolicyText}</p>
                  </div>
                </div>
              )}
              {data.shop.policies.alterationsPolicyText && (
                <div className="flex gap-3">
                  <ScissorsIcon className="w-4 h-4 text-[#800020] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-medium text-[#2F151B] mb-0.5">Alterations policy</p>
                    <p className="text-xs text-stone-500 leading-relaxed">{data.shop.policies.alterationsPolicyText}</p>
                  </div>
                </div>
              )}
              {data.shop.policies.cancellationPolicyText && (
                <div className="flex gap-3">
                  <AlertCircle className="w-4 h-4 text-[#800020] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-medium text-[#2F151B] mb-0.5">Cancellation policy</p>
                    <p className="text-xs text-stone-500 leading-relaxed">{data.shop.policies.cancellationPolicyText}</p>
                  </div>
                </div>
              )}
            </div>
          </SectionCard>
        )}

        <p className="text-center text-xs text-stone-400 pt-2 pb-6">
          {data.shop.name} · Customer Portal
        </p>
      </div>
    </div>
  );
}
