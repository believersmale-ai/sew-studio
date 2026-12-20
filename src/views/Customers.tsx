"use client";

import { useEffect, useMemo, useState } from "react";
import {usePage,PageControls} from "@/components/atelier/PageControls";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  Search,
  Phone,
  Mail,
  MapPin,
  Users,
  Crown,
  Heart,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPost } from "@/lib/api";
import type { Customer, Order } from "@/lib/types";
import {
  ENTRY_SOURCES,
  CUSTOMER_TYPES,
  PREFERRED_STYLES,
} from "@/lib/format";
import { useNav } from "@/stores/nav";
import { useAuth } from "@/stores/auth";
import { useRole } from "@/stores/role";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { PageHeader } from "@/components/atelier/PageHeader";
import { ResponsiveForm } from "@/components/atelier/ResponsiveForm";
import { SectionCard } from "@/components/atelier/SectionCard";
import { PremiumMetric } from "@/components/atelier/PremiumMetric";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import {
  EmptyState,
  SkeletonList,
} from "@/components/atelier/EmptyState";

interface CustomerWithCount extends Customer {
  _orderCount?: number;
}

const GENDERS = ["Female", "Male", "Other"];

interface CustomerForm {
  name: string;
  phone: string;
  email: string;
  gender: string;
  city: string;
  entrySource: string;
  referredBy: string;
  customerType: string;
  preferredStyles: string;
  notes: string;
}

const EMPTY_FORM: CustomerForm = {
  name: "",
  phone: "",
  email: "",
  gender: "",
  city: "",
  entrySource: "",
  referredBy: "",
  customerType: "",
  preferredStyles: "",
  notes: "",
};

const ALL_STYLES = "All Styles";

export default function Customers() {
  const { go } = useNav();
  const measuring = useNav((state) => state.params.measure === "1");
  const [pageSize, setPageSize] = useState(3);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const syncPageSize = () => setPageSize(desktop.matches ? 12 : 3);
    syncPageSize();
    desktop.addEventListener("change", syncPageSize);
    return () => desktop.removeEventListener("change", syncPageSize);
  }, []);
  const { user } = useAuth();
  const { canSeeAllCustomers, canCreateOrders } = useRole();
  // Staff + trainees only see customers whose orders are assigned to them.
  const scopeToMine = !!user && !canSeeAllCustomers();
  const canCreate = canCreateOrders();
  const qc = useQueryClient();
  const [segment,setSegment]=useState("all");
  const [sort,setSort]=useState("name");
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  // The first-steps card sends owners here with ?add so the form is already open.
  const [addOpen, setAddOpen] = useState(() => useNav.getState().params.add === "1");

  const { data: customers = [], isLoading, isError, refetch } = useQuery<CustomerWithCount[]>({
    queryKey: ["customers"],
    queryFn: () => apiGet<CustomerWithCount[]>("/api/customers"),
  });

  // Fallback for client-side order counts when the collection endpoint
  // doesn't include `_orderCount`. Also used to derive the visible customer
  // set for staff/trainees (only customers of orders assigned to them).
  const { data: orders = [], isLoading: ordersLoading, isError: ordersError, refetch: retryOrders } = useQuery<Order[]>({
    queryKey: ["orders"],
    queryFn: () => apiGet<Order[]>("/api/orders"),
    retry: false,
  });

  const rosterLoading=isLoading||(scopeToMine&&ordersLoading);
  const rosterError=isError||(scopeToMine&&ordersError);
  const myCustomerIds = useMemo(() => {
    if (!scopeToMine || !user) return null;
    const set = new Set<string>();
    for (const o of orders) {
      if (o.assignedStaffId === user.id && o.customerId) {
        set.add(o.customerId);
      }
    }
    return set;
  }, [orders, scopeToMine, user]);

  const orderCounts = useMemo(() => {
    const map = new Map<string, number>();
    const visible = scopeToMine && user
      ? orders.filter((o) => o.assignedStaffId === user.id)
      : orders;
    for (const o of visible) {
      map.set(o.customerId, (map.get(o.customerId) ?? 0) + 1);
    }
    return map;
  }, [orders, scopeToMine, user]);

  const enriched = useMemo(
    () =>
      customers
        .filter((c) => !myCustomerIds || myCustomerIds.has(c.id))
        .map((c) => ({
          ...c,
          _orderCount: scopeToMine ? (orderCounts.get(c.id) ?? 0) : (c._orderCount ?? (ordersLoading||ordersError ? undefined : orderCounts.get(c.id) ?? 0)),
        })),
    [customers, orderCounts, myCustomerIds, scopeToMine, ordersLoading, ordersError]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/[^0-9]/g, "");
    const phoneSearch = /^[+0-9()\s-]+$/.test(q) && digits.length >= 3;
    const normalizePhone = (value: string) => value.replace(/[^0-9]/g, "").replace(/^233(?=\d{9}$)/, "0");
    return enriched.filter((c) => {
      const matchesSearch =
        !q ||
        (c.name || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (phoneSearch && normalizePhone(c.phone || "").includes(normalizePhone(digits))) ||
        (c.email || "").toLowerCase().includes(q) || (c.city || "").toLowerCase().includes(q) || (c.preferredStyles || "").toLowerCase().includes(q);
      const matchesSource =
        sourceFilter === "all" || (c.entrySource || "Other") === sourceFilter;
      const matchesType =
        typeFilter === "all" || (c.customerType || "") === typeFilter;
      const n=c._orderCount;
      const matchesSegment=segment==="all"||(n!==undefined&&(segment==="repeat"?n>=2:segment==="first"?n===1:n===0));
      return matchesSearch && matchesSource && matchesType && matchesSegment;
    }).sort((a,b)=>sort==="orders"?(b._orderCount??-1)-(a._orderCount??-1):sort==="recent"?new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime():(a.name||"").localeCompare(b.name||""));
  }, [enriched, search, sourceFilter, typeFilter, segment, sort]);

  const sourceBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of enriched) {
      const src = c.entrySource || "Other";
      map.set(src, (map.get(src) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [enriched]);

  const stats = useMemo(() => {
    const total = enriched.length;
    const vips = enriched.filter(
      (c) => (c.customerType || "").toLowerCase().includes("vip")
    ).length;
    const bridal = enriched.filter(
      (c) => (c.customerType || "").toLowerCase().includes("bridal")
    ).length;
    const now = new Date();
    const newThisMonth = enriched.filter((c) => {
      const d = new Date(c.createdAt);
      return (
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear()
      );
    }).length;
    return { total, vips, bridal, newThisMonth, repeat: enriched.filter(c=>(c._orderCount??0)>=2).length };
  }, [enriched]);

  const handleCreated = () => {
    qc.invalidateQueries({ queryKey: ["customers"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    setAddOpen(false);
    toast.success("Customer added");
  };

  const paging=usePage(filtered,pageSize,JSON.stringify([search,sourceFilter,typeFilter,segment,sort]));

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:pt-5 max-w-[1200px] mx-auto w-full" data-atelier-surface="customers">
      <PageHeader
        title="Customers"
        actions={
          canCreate ? (
            <PremiumButton
              variant="primary"
              size="md"
              onClick={() => setAddOpen(true)}
            >
              <UserPlus className="w-4 h-4" />
              Add customer
            </PremiumButton>
          ) : undefined
        }
      />

      {measuring && <p role="status" className="mb-4 rounded-lg border border-[#EEDFE3] bg-white p-3 text-sm font-medium text-[#580F2B]">Select the customer you want to take measurements for.</p>}

      {/* The form lives on the page (desktop) or in a pop-up (phone/tablet). It must never sit inside the button. */}
      {canCreate && <AddCustomerDialog open={addOpen} onOpenChange={setAddOpen} onCreated={handleCreated} existingCustomers={enriched} onOpenCustomer={(id)=>{setAddOpen(false);go("customer",{id});}} />}

      {!rosterLoading&&!rosterError&&enriched.length>0&&<p className="mb-4 pb-3 text-sm text-stone-600">{stats.vips} VIP{stats.vips===1?"":"s"} · {stats.newThisMonth} new this month</p>}

      {/* Search + filter bar */}
      <SectionCard bodyClassName="p-4" className="mb-6">
        <div className="grid grid-cols-1 @min-[680px]:grid-cols-3 gap-3">
          <div className="relative md:col-span-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
            <Input
              placeholder="Search customers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 min-h-12 bg-white border-[#EEDFE3] rounded-md"
              aria-label="Search customers"
            />
          </div>
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger aria-label="Filter by entry source" className="w-full min-h-12 bg-white border-[#EEDFE3] rounded-md">
              <SelectValue placeholder="Entry source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              {ENTRY_SOURCES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger aria-label="Filter by customer type" className="w-full min-h-12 bg-white border-[#EEDFE3] rounded-md">
              <SelectValue placeholder="Customer type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {CUSTOMER_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3"><select aria-label="Customer order segment" className="min-h-12 rounded-xl border p-2 text-base" value={segment} onChange={e=>setSegment(e.target.value)}><option value="all">All customers</option><option value="repeat">Repeat customers (2+ orders)</option><option value="first">One order</option><option value="none">No orders yet</option></select><select aria-label="Sort customers" className="min-h-12 rounded-xl border p-2 text-base" value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Name A–Z</option><option value="recent">Newest customers</option><option value="orders">Most orders</option></select></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600"><span>{rosterLoading||rosterError?"—":`${filtered.length} of ${enriched.length} ${enriched.length===1?"customer":"customers"}`}{!rosterLoading&&!rosterError&&enriched.every(c=>c._orderCount!==undefined)&&` · ${stats.repeat} repeat ${stats.repeat===1?"customer":"customers"}`}</span><button type="button" className="min-h-12 font-medium underline text-[#800020]" onClick={()=>{setSearch("");setSourceFilter("all");setTypeFilter("all");setSegment("all");setSort("name");}}>Reset filters</button></div>
      </SectionCard>
      {!scopeToMine&&ordersError&&<p role="alert" className="mb-4 text-sm">Some order counts may be unavailable. <button className="underline" onClick={()=>void retryOrders()}>Retry</button></p>}
      {/* Client sources breakdown */}
      {!rosterLoading&&!rosterError&&sourceBreakdown.length > 0 && (
        <SectionCard title="Customer sources" className="mb-4" bodyClassName="p-4">
          <div className="flex flex-wrap gap-2">
            {sourceBreakdown.map(([src, count]) => (
              <button
                key={src}
                aria-pressed={sourceFilter === src}
                onClick={() =>
                  setSourceFilter((cur) => (cur === src ? "all" : src))
                }
                className={
                  "rounded-xl border min-h-11 px-3 py-2 text-xs flex items-center gap-2 transition-all lift " +
                  (sourceFilter === src
                    ? "border-[#800020]/40 bg-[#800020]/5"
                    : "border-[#EEDFE3] bg-white hover:border-[#800020]/30")
                }
              >
                <span className="text-stone-500">{src}</span>
                <span className="font-semibold text-[#2F151B] tabular-nums">
                  {count}
                </span>
              </button>
            ))}
          </div>
          <PageControls {...paging}/>
        </SectionCard>
      )}

      {/* Customer list */}
      {rosterLoading ? (
        <SectionCard bodyClassName="p-0">
          <SkeletonList rows={4} />
        </SectionCard>
      ) : rosterError ? (<SectionCard><p role="alert" className="p-4 text-sm">Could not load customer roster. <button className="underline" onClick={()=>{void refetch();if(scopeToMine)void retryOrders();}}>Retry</button></p></SectionCard>) : filtered.length === 0 ? (
        <SectionCard bodyClassName="p-0">
          <EmptyState
            icon={Users}
            title={
              scopeToMine
                ? "No customers assigned to you yet"
                : search || sourceFilter !== "all" || typeFilter !== "all" || segment !== "all"
                ? "No customers match your filters"
                : "No customers found"
            }
            description={
              scopeToMine
                ? "When the studio assigns you an order, the customer will appear here."
                : search || sourceFilter !== "all" || typeFilter !== "all" || segment !== "all"
                ? "Try clearing your search or filters."
                : "Add your first customer to start building the roster."
            }
            action={
              !scopeToMine &&
              !search &&
              sourceFilter === "all" &&
              typeFilter === "all" && segment === "all" &&
              canCreate ? (
                <PremiumButton
                  variant="primary"
                  size="sm"
                  onClick={() => setAddOpen(true)}
                >
                  <UserPlus className="w-4 h-4" /> Add customer
                </PremiumButton>
              ) : !scopeToMine &&
                (search || sourceFilter !== "all" || typeFilter !== "all" || segment !== "all") ? (
                <PremiumButton
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setSourceFilter("all");
                    setTypeFilter("all");
                    setSegment("all");
                  }}
                >
                  Clear filters
                </PremiumButton>
              ) : undefined
            }
          />
        </SectionCard>
      ) : (
        <SectionCard bodyClassName="p-0">
          <div data-atelier-soft-rows>
            {paging.items.map((c) => (
              <button
                key={c.id}
                onClick={() => go("customer", { id: c.id, params: measuring ? {measure:"1"} : undefined })}
                className="group w-full flex items-center gap-3 px-3 py-4 text-left sm:px-5 hover:bg-[#FCF8F9] transition-all focus:outline-none focus-visible:bg-[#FCF8F9]"
              >
                <div
                  className="w-11 h-11 rounded-full bg-[#800020] flex items-center justify-center text-white font-sans font-semibold text-lg shrink-0 shadow-sm"
                  aria-hidden
                >
                  {(c.name || "?").charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-[#2F151B] truncate">
                    {c.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 mt-1">
                    {c.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {c.phone}
                      </span>
                    )}
                    {c.email && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                        <Mail className="w-3 h-3 shrink-0" /> {c.email}
                      </span>
                    )}
                    {c.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {c.city}
                      </span>
                    )}
                    {!c.phone && !c.email && !c.city && (
                      <span className="italic">No contact info</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0 sm:gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF0F2] border border-[#EEDFE3] px-2.5 py-1 text-xs text-stone-600">
                    <span className="font-semibold tabular-nums text-[#2F151B]">
                      {c._orderCount ?? "—"}
                    </span>
                    <span className="text-stone-400">
                      {c._orderCount === 1 ? "order" : "orders"}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-[#800020] transition-colors" />
                </div>
              </button>
            ))}
          </div>
        </SectionCard>
      )}

    </div>
  );
}

/* ---------------- Add customer Dialog ---------------- */

function AddCustomerDialog({
  open,
  onOpenChange,
  onCreated,
  existingCustomers,
  onOpenCustomer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: () => void;
  existingCustomers: CustomerWithCount[];
  onOpenCustomer: (id:string)=>void;
}) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<CustomerForm>(EMPTY_FORM);

  const [confirmedDuplicate,setConfirmedDuplicate]=useState(false);
  const normalizePhone=(value:string)=>value.replace(/[^0-9]/g,"").replace(/^233(?=\d{9}$)/,"0");
  const phone=normalizePhone(form.phone);
  const email=form.email.trim().toLowerCase();
  const matches=existingCustomers.filter(c=>(phone.length>=7 && normalizePhone(c.phone||"")===phone)||(email && (c.email||"").trim().toLowerCase()===email));
  const reset = () => {setForm(EMPTY_FORM);setConfirmedDuplicate(false);};

  const set = <K extends keyof CustomerForm>(key: K, value: CustomerForm[K]) =>
    {setConfirmedDuplicate(false);setForm((f) => ({ ...f, [key]: value }));}

  const handleOpenChange = (v: boolean) => {
    if (saving) return;
    if (!v) reset();
    onOpenChange(v);
  };

  const toggleStyle = (style: string) => {
    const current = form.preferredStyles
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const next = current.includes(style)
      ? current.filter((s) => s !== style)
      : [...current, style];
    set("preferredStyles", next.join(", "));
  };

  const selectedStyles = form.preferredStyles
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }
    if(matches.length && !confirmedDuplicate){toast.error("Review possible duplicate customers first");return;}
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        gender: form.gender || null,
        city: form.city.trim() || null,
        entrySource: form.entrySource || null,
        customerType: form.customerType || null,
        preferredStyles: form.preferredStyles.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (form.entrySource === "Referral") {
        body.referredBy = form.referredBy.trim() || null;
      }
      await apiPost("/api/customers", body);
      reset();
      onCreated();
    } catch (err) {
      toast.error("Failed to add customer", {
        description: err instanceof Error ? err.message : "Unexpected error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveForm open={open} onOpenChange={handleOpenChange} title="Add customer" description="Only the name is required.">
        <form onSubmit={handleSubmit} className="grid min-w-0 gap-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-0">
          <div className="grid gap-2">
            <Label htmlFor="c-name" className="text-xs text-stone-600">
              Name <span className="text-[#800020]">*</span>
            </Label>
            <Input
              id="c-name"
              required
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="e.g. Ama Mensah"
              className="min-h-12 rounded-xl text-base"
            />
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3">
            <div className="grid gap-2">
              <Label htmlFor="c-phone" className="text-xs text-stone-600">
                Phone
              </Label>
              <Input
                id="c-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+233…"
                className="min-h-12 rounded-xl text-base"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="c-email" className="text-xs text-stone-600">
                Email
              </Label>
              <Input
                id="c-email"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="name@email.com"
                className="min-h-12 rounded-xl text-base"
              />
            </div>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3">
            <div className="grid gap-2">
              <Label className="text-xs text-stone-600">Gender</Label>
              <Select
                value={form.gender || undefined}
                onValueChange={(v) => set("gender", v)}
              >
                <SelectTrigger className="w-full min-h-12 rounded-xl text-base">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {GENDERS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="c-city" className="text-xs text-stone-600">
                City
              </Label>
              <Input
                id="c-city"
                value={form.city}
                onChange={(e) => set("city", e.target.value)}
                placeholder="Accra"
                className="min-h-12 rounded-xl text-base"
              />
            </div>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3">
            <div className="grid gap-2">
              <Label className="text-xs text-stone-600">Entry Source</Label>
              <Select
                value={form.entrySource || undefined}
                onValueChange={(v) => set("entrySource", v)}
              >
                <SelectTrigger className="w-full min-h-12 rounded-xl text-base">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {ENTRY_SOURCES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label className="text-xs text-stone-600">Customer Type</Label>
              <Select
                value={form.customerType || undefined}
                onValueChange={(v) => set("customerType", v)}
              >
                <SelectTrigger className="w-full min-h-12 rounded-xl text-base">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {CUSTOMER_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {form.entrySource === "Referral" && (
            <div className="grid gap-2 animate-fade-in">
              <Label htmlFor="c-referred" className="text-xs text-stone-600">
                Referred By
              </Label>
              <Input
                id="c-referred"
                value={form.referredBy}
                onChange={(e) => set("referredBy", e.target.value)}
                placeholder="Referrer name"
                className="min-h-12 rounded-xl text-base"
              />
            </div>
          )}
          <div className="grid gap-2">
            <Label className="text-xs text-stone-600">Preferred Styles</Label>
            <div className="flex flex-wrap gap-1.5">
              {PREFERRED_STYLES.map((style) => {
                const active = selectedStyles.includes(style);
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => toggleStyle(style)}
                    className={
                      "text-xs px-2.5 py-1 rounded-md border transition-all " +
                      (active
                        ? "bg-[#800020]/10 border-[#800020]/40 text-[#800020]"
                        : "bg-white border-[#EEDFE3] text-stone-600 hover:border-[#800020]/30")
                    }
                  >
                    {style}
                  </button>
                );
              })}
            </div>
            <Input
              value={form.preferredStyles}
              onChange={(e) => set("preferredStyles", e.target.value)}
              placeholder="Or type comma-separated styles"
              className="min-h-12 rounded-xl text-base mt-1"
              aria-label={ALL_STYLES}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="c-notes" className="text-xs text-stone-600">
              Notes
            </Label>
            <Textarea
              id="c-notes"
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="Any extra context…"
              rows={3}
              className="rounded-md"
            />
          </div>
          {matches.length>0 && <section className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-stone-800">
            <h3 className="font-semibold">Possible duplicate in this studio</h3>
            {matches.slice(0,5).map(c=><button key={c.id} type="button" disabled={saving} onClick={()=>{reset();onOpenCustomer(c.id);}} className="block min-h-11 w-full text-left underline">{c.name}</button>)}
            <label className="flex items-center gap-2 py-2"><input type="checkbox" checked={confirmedDuplicate} onChange={e=>setConfirmedDuplicate(e.target.checked)}/> Add as a separate customer</label>
          </section>}
          <DialogFooter className="gap-2">
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => handleOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </PremiumButton>
            <PremiumButton
              type="submit"
              variant="primary"
              size="md"
              loading={saving}
              disabled={saving || (matches.length>0 && !confirmedDuplicate)}
            >
              Save customer
            </PremiumButton>
          </DialogFooter>
        </form>
    </ResponsiveForm>
  );
}
