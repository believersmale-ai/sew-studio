"use client";

import { useMemo, useState } from "react";
import {usePage,PageControls,useStudioPageSize} from "@/components/atelier/PageControls";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  Search,
  Phone,
  Mail,
  MapPin,
  Users,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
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
import {CustomerCollectionNotice} from "@/components/atelier/CustomerPrivacy";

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
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import {
  EmptyState,
  SkeletonList,
} from "@/components/atelier/EmptyState";

interface CustomerWithCount extends Customer {
  _orderCount?: number;
}

type CustomerFilters = { source: string; type: string; segment: string; sort: string };
const DEFAULT_FILTERS: CustomerFilters = { source: "all", type: "all", segment: "all", sort: "name" };
const SORT_LABELS: Record<string, string> = { name: "Name A–Z", recent: "Newest customers", orders: "Most orders" };

function filterRoster(customers: CustomerWithCount[], search: string, filters: CustomerFilters) {
  const q = search.trim().toLowerCase();
  const digits = q.replace(/[^0-9]/g, "");
  const phoneSearch = /^[+0-9()\s-]+$/.test(q) && digits.length >= 3;
  const normalizePhone = (value: string) => value.replace(/[^0-9]/g, "").replace(/^233(?=\d{9}$)/, "0");
  return customers.filter((c) => {
    const matchesSearch = !q || (c.name || "").toLowerCase().includes(q) ||
      (c.phone || "").toLowerCase().includes(q) ||
      (phoneSearch && normalizePhone(c.phone || "").includes(normalizePhone(digits))) ||
      (c.email || "").toLowerCase().includes(q) || (c.city || "").toLowerCase().includes(q) ||
      (c.preferredStyles || "").toLowerCase().includes(q);
    const matchesSource = filters.source === "all" || (c.entrySource || "Other") === filters.source;
    const matchesType = filters.type === "all" || (c.customerType || "") === filters.type;
    const n = c._orderCount;
    const matchesSegment = filters.segment === "all" ||
      (n !== undefined && (filters.segment === "repeat" ? n >= 2 : filters.segment === "first" ? n === 1 : n === 0));
    return matchesSearch && matchesSource && matchesType && matchesSegment;
  }).sort((a, b) => filters.sort === "orders" ? (b._orderCount ?? -1) - (a._orderCount ?? -1) :
    filters.sort === "recent" ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() :
    (a.name || "").localeCompare(b.name || ""));
}

function CustomerFilterFields({ value, onChange, labelled = false }: {
  value: CustomerFilters;
  onChange: (next: CustomerFilters) => void;
  labelled?: boolean;
}) {
  const fields: { key: keyof CustomerFilters; title: string; label: string; options: readonly (readonly [string, string])[] }[] = [
    { key: "source", title: "Entry source", label: "Filter by entry source", options: [["all", "All sources"], ...ENTRY_SOURCES.map(s => [s, s] as const)] },
    { key: "type", title: "Customer type", label: "Filter by customer type", options: [["all", "All types"], ...CUSTOMER_TYPES.map(t => [t, t] as const)] },
    { key: "segment", title: "Customer segment", label: "Customer order segment", options: [["all", "All customers"], ["repeat", "Repeat customers (2+ orders)"], ["first", "One order"], ["none", "No orders yet"]] },
    { key: "sort", title: "Sort by", label: "Sort customers", options: Object.entries(SORT_LABELS) },
  ] as const;
  return <>{fields.map(({ key, title, label, options }) => (
    <label key={key} className="relative block min-w-0">
      {labelled && <span className="mb-1.5 block text-sm font-medium text-[#60454F]">{title}</span>}
      <select aria-label={label} value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        className="min-h-12 w-full min-w-0 appearance-none rounded-xl border border-[#EEDFE3] bg-white px-3 pr-9 text-sm text-[#2F151B] focus-visible:outline-2 focus-visible:outline-[#800020]">
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute bottom-4 right-3 size-4 text-stone-500" />
    </label>
  ))}</>;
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
  const pageSize = useStudioPageSize(3, 12);
  const { user } = useAuth();
  const { canSeeAllCustomers, canCreateOrders } = useRole();
  // Staff + trainees only see customers whose orders are assigned to them.
  const scopeToMine = !!user && !canSeeAllCustomers();
  const canCreate = canCreateOrders();
  const qc = useQueryClient();
  const [filters, setFilters] = useState<CustomerFilters>(DEFAULT_FILTERS);
  const { source: sourceFilter, type: typeFilter, segment, sort } = filters;
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pendingFilters, setPendingFilters] = useState<CustomerFilters>(DEFAULT_FILTERS);
  const [pendingResetSearch, setPendingResetSearch] = useState(false);
  const activeFilterCount = Object.keys(DEFAULT_FILTERS).filter(key => filters[key as keyof CustomerFilters] !== DEFAULT_FILTERS[key as keyof CustomerFilters]).length;
  const resetFilters = () => { setSearch(""); setFilters(DEFAULT_FILTERS); };
  const changeFilterSheet = (open: boolean) => {
    if (open) { setPendingFilters(filters); setPendingResetSearch(false); }
    setFiltersOpen(open);
  };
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

  const filtered = useMemo(() => filterRoster(enriched, search, filters), [enriched, search, filters]);
  const pendingCount = useMemo(() => filterRoster(enriched, pendingResetSearch ? "" : search, pendingFilters).length, [enriched, search, pendingFilters, pendingResetSearch]);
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

      {!rosterLoading&&!rosterError&&enriched.length>0&&<p className="mb-4 mt-2 text-xs text-stone-600">{stats.vips} VIP{stats.vips===1?"":"s"} · {stats.newThisMonth} new this month{stats.repeat>0 && ` · ${stats.repeat} repeat`}</p>}

      {/* Keep the roster above secondary tools on narrow screens. */}
      <div className="mb-3" data-customer-toolbar>
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-500 pointer-events-none" />
            <Input placeholder="Search customers" value={search} onChange={(e) => setSearch(e.target.value)}
              className="pl-9 min-h-12 bg-white border-[#EEDFE3] rounded-xl" aria-label="Search customers" />
          </div>
          <div className="shrink-0 @min-[680px]:hidden">
            <Sheet open={filtersOpen} onOpenChange={changeFilterSheet}>
              <SheetTrigger asChild>
                <button type="button" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#EEDFE3] bg-white px-3 text-sm font-semibold text-[#800020] focus-visible:outline-2 focus-visible:outline-[#800020]">
                  <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
                  Filters{activeFilterCount>0 && <span className="rounded-full bg-[#800020] px-1.5 py-0.5 text-[10px] text-white">{activeFilterCount}</span>}
                </button>
              </SheetTrigger>
              <SheetContent side="bottom" className="gap-3 rounded-t-2xl bg-white px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]" aria-describedby="customer-filter-description">
                <div className="mx-auto h-1 w-10 rounded-full bg-[#E4D5DA]" aria-hidden="true" />
                <SheetTitle className="pr-12 text-xl font-semibold text-[#2F151B]">Filters</SheetTitle>
                <SheetDescription id="customer-filter-description" className="sr-only">Choose filters and sort order, then apply to the customers list.</SheetDescription>
                <div className="grid gap-3"><CustomerFilterFields value={pendingFilters} onChange={setPendingFilters} labelled /></div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button type="button" className="min-h-12 rounded-xl border border-[#EEDFE3] bg-white px-2 text-sm font-semibold text-[#800020]" onClick={() => {setPendingFilters(DEFAULT_FILTERS);setPendingResetSearch(true);}}>Reset filters</button>
                  <button type="button" className="min-h-12 rounded-xl bg-[#800020] px-2 text-sm font-semibold text-white" onClick={() => {setFilters(pendingFilters);if(pendingResetSearch)setSearch("");setFiltersOpen(false);}}>
                    {rosterLoading || rosterError ? "Apply filters" : `Show ${pendingCount} ${pendingCount===1?"customer":"customers"}`}
                  </button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
        <div className="mt-3 hidden @min-[680px]:grid @min-[680px]:grid-cols-2 @min-[940px]:grid-cols-4 gap-2" data-customer-desktop-filters>
          <CustomerFilterFields value={filters} onChange={setFilters} />
        </div>
        {(activeFilterCount>0||search) && <button type="button" className="mt-1 min-h-11 text-xs font-medium underline text-[#800020]" onClick={resetFilters}>Reset filters</button>}
      </div>
      {!scopeToMine&&ordersError&&<p role="alert" className="mb-4 text-sm">Some order counts may be unavailable. <button className="underline" onClick={()=>void retryOrders()}>Retry</button></p>}
      {!rosterLoading&&!rosterError&&<div className="mb-3 mt-4 flex flex-wrap items-center justify-between gap-2" data-customer-list-heading>
        <h2 className="text-base font-semibold text-[#2F151B]" aria-live="polite">{filtered.length===enriched.length ? `${enriched.length} ${enriched.length===1?"customer":"customers"}` : `${filtered.length} of ${enriched.length} ${enriched.length===1?"customer":"customers"}`}</h2>
        <span className="text-xs text-stone-500">{SORT_LABELS[sort]}</span>
      </div>}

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
                    resetFilters();
                  }}
                >
                  Clear filters
                </PremiumButton>
              ) : undefined
            }
          />
        </SectionCard>
      ) : (
        <div className="min-w-0">
          <div data-customer-list className="flex flex-col gap-2">
            {paging.items.map((c) => (
              <button
                key={c.id}
                onClick={() => go("customer", { id: c.id, params: measuring ? {measure:"1"} : undefined })}
                className="group w-full min-w-0 flex items-center gap-2 rounded-xl border border-[#EEDFE3] bg-white px-3 py-3.5 text-left sm:gap-3 sm:px-5 hover:bg-[#FCF8F9] transition-colors focus-visible:outline-2 focus-visible:outline-[#800020] focus-visible:bg-[#FCF8F9]"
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
                    {c.entrySource && <span>{c.entrySource}</span>}
                    {!c.phone && !c.email && !c.city && !c.entrySource && (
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
          {paging.pages>1 && <div className="mt-2"><PageControls {...paging}/></div>}
        </div>
      )}
      {/* Source breakdown remains available without displacing customer records. */}
      {!rosterLoading&&!rosterError&&sourceBreakdown.length>0 && (
        <details className="group/customer-sources mt-6 border-t border-[#EEDFE3] pt-2" data-customer-sources>
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-[#2F151B] focus-visible:outline-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">
            <span>Customer sources</span>
            <span className="ml-auto text-xs font-normal text-stone-500">{sourceBreakdown.length===1 ? `${sourceBreakdown[0][0]} · ${sourceBreakdown[0][1]}` : `${sourceBreakdown.length} sources`}</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-stone-500 group-open/customer-sources:rotate-180" />
          </summary>
          <div className="flex flex-wrap gap-2 pb-2">
            {sourceBreakdown.map(([src,count]) => (
              <button key={src} type="button" aria-pressed={sourceFilter===src}
                onClick={()=>setFilters(cur=>({...cur,source:cur.source===src?"all":src}))}
                className={"min-h-11 rounded-xl border px-3 py-2 text-xs "+(sourceFilter===src?"border-[#800020] bg-[#FAF0F2] text-[#800020]":"border-[#EEDFE3] bg-white text-stone-600")}>
                {src} <strong className="ml-1 tabular-nums">{count}</strong>
              </button>
            ))}
          </div>
        </details>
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
          <CustomerCollectionNotice/>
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
