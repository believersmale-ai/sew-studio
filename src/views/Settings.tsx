"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Settings as SettingsIcon,
  Save,
  Percent,
  Scissors,
  MessagesSquare,
  ShieldCheck,
  Store,
  Coins,
  Gauge,
  Plus,
  X,
  Phone,
  Mail,
  MapPin,
  Hash,
  Receipt,
  Crown,
} from "lucide-react";
import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiGet, apiPatch, apiErrorMessage } from "@/lib/api";
import { useRole } from "@/stores/role";
import { formatCurrency, setStudioCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OverheadItem, Settings as ShopSettings } from "@/lib/types";
import { PlanSettingsPanel } from "@/views/PlanSettingsPanel";
import { DEFAULT_GARMENT_LABOUR, DEFAULT_QUOTE_COMPLEXITIES, parseGarmentLabour, parseQuoteComplexities, validateQuotePricing, type GarmentLabourRate, type QuoteComplexityLevel } from "@/lib/quote-pricing";

// ISO 4217 currency codes. Formatting itself is done by Intl.NumberFormat, so
// symbols/placement are always correct for whichever code is chosen.
const CURRENCIES = [
  { value: "GHS", label: "GHS — Ghanaian Cedi" },
  { value: "NGN", label: "NGN — Nigerian Naira" },
  { value: "KES", label: "KES — Kenyan Shilling" },
  { value: "UGX", label: "UGX — Ugandan Shilling" },
  { value: "TZS", label: "TZS — Tanzanian Shilling" },
  { value: "RWF", label: "RWF — Rwandan Franc" },
  { value: "ZAR", label: "ZAR — South African Rand" },
  { value: "XOF", label: "XOF — West African CFA Franc" },
  { value: "XAF", label: "XAF — Central African CFA Franc" },
  { value: "EGP", label: "EGP — Egyptian Pound" },
  { value: "MAD", label: "MAD — Moroccan Dirham" },
  { value: "USD", label: "USD — US Dollar" },
  { value: "EUR", label: "EUR — Euro" },
  { value: "GBP", label: "GBP — British Pound" },
  { value: "CAD", label: "CAD — Canadian Dollar" },
  { value: "AUD", label: "AUD — Australian Dollar" },
  { value: "AED", label: "AED — UAE Dirham" },
  { value: "INR", label: "INR — Indian Rupee" },
] as const;

const SETTINGS_TABS = [
  { key: "general", label: "General & business", icon: Store },
  { key: "costing", label: "Costing & overhead", icon: Coins },
  { key: "operations", label: "Operations & alerts", icon: Gauge },
  { key: "policies", label: "Pricing & policies", icon: ShieldCheck },
  { key: "plan", label: "Plan & upgrades", icon: Crown },
] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number]["key"];

const DEFAULT_POLICY_COPY = {
  deposit:
    "A {deposit}% deposit confirms your order and covers your fabric and materials. Work begins once it's received — the balance is cleared before the garment is released.",
  alterations:
    "You have {days} days after delivery to bring your garment back for a complimentary fit adjustment. After that, alterations are billed separately.",
  cancellation:
    "Deposits are non-refundable once fabric has been purchased or cutting has begun. Cancellations made before work starts may be eligible for a partial refund.",
};

/** Fills the {token} placeholders in the starter copy with live values, so
 *  the owner sees realistic text the moment they change a number above —
 *  purely a first-fill convenience, never overwrites something they typed. */
function fillTemplate(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ""));
}

function newItemId() {
  return Math.random().toString(36).slice(2, 10);
}

export default function Settings() {
  const queryClient = useQueryClient();
  const canManageQuotePricing = useRole(s => s.role === "madam");
  const setStudioName = useRole((s) => s.setStudioName);
  const setOwnerLabel = useRole((s) => s.setOwnerLabel);

  const { data, isLoading, isError } = useQuery<ShopSettings>({
    queryKey: ["settings"],
    queryFn: () => apiGet<ShopSettings>("/api/settings"),
  });

  const [tab, setTab] = useState<SettingsTab>("general");
  const [studioName, setStudioNameField] = useState("");
  const [ownerGender, setOwnerGender] = useState("Female");
  const [currency, setCurrency] = useState("GHS");

  // Contact & registration
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [address, setAddress] = useState("");
  const [taxId, setTaxId] = useState("");
  const [invoicePrefix, setInvoicePrefix] = useState("INV");

  // Overhead & costing
  const [overheadItems, setOverheadItems] = useState<OverheadItem[]>([]);
  const [newItemName, setNewItemName] = useState("");
  const [newItemAmount, setNewItemAmount] = useState("");
  const [overheadAmount, setOverheadAmount] = useState<number>(0);
  const [overheadAllocationMethod,setOverheadAllocationMethod]=useState<'material'|'revenue'>('revenue');
  const [overheadRevenueBasis,setOverheadRevenueBasis]=useState(0);
  const [normalOrders,setNormalOrders]=useState("");
  const [averageOrderPrice,setAverageOrderPrice]=useState("");
  const updateSalesEstimate=(orders:string,price:string)=>{if(orders!==""&&price!==""){const total=Number(orders)*Number(price);if(Number.isFinite(total)&&total>=0&&total<=100000000)setOverheadRevenueBasis(total);}};
  const [overheadRecoveryBasis, setOverheadRecoveryBasis] = useState<number>(0);
  const [selfPayout, setSelfPayout] = useState<number>(0);
  const [defaultMarkupPercent, setDefaultMarkupPercent] = useState<number>(30);

  // Capacity & alerts
  const [outstandingBalanceAlertThreshold, setOutstandingBalanceAlertThreshold] =
    useState<number>(2000);
  const [typicalActiveOrdersPerStaff, setTypicalActiveOrdersPerStaff] = useState<number>(4);

  // Business policies
  const [depositPercent, setDepositPercent] = useState<number>(50);
  const [rushFeePercent, setRushFeePercent] = useState<number>(25);
  const [quoteValidDays, setQuoteValidDays] = useState<number>(14);
  const [garmentLabour, setGarmentLabour] = useState<GarmentLabourRate[]>(() => DEFAULT_GARMENT_LABOUR.map(x => ({ ...x })));
  const [complexityLevels, setComplexityLevels] = useState<QuoteComplexityLevel[]>(() => DEFAULT_QUOTE_COMPLEXITIES.map(x => ({ ...x })));
  const [newGarmentName, setNewGarmentName] = useState("");
  const [newComplexityName, setNewComplexityName] = useState("");
  const [fullBalanceBeforePickup, setFullBalanceBeforePickup] = useState(true);
  const [fittingsIncluded, setFittingsIncluded] = useState<number>(2);
  const [alterationsWindowDays, setAlterationsWindowDays] = useState<number>(14);
  const [depositPolicyText, setDepositPolicyText] = useState("");
  const [alterationsPolicyText, setAlterationsPolicyText] = useState("");
  const [cancellationPolicyText, setCancellationPolicyText] = useState("");

  const hydrated = useRef<ShopSettings | null>(null);
  const [baseline, setBaseline] = useState<Record<string, unknown> | null>(null);
  const [formReady, setFormReady] = useState(false);
  // Do not replace unsaved edits during background query refetches.
  useEffect(() => {
    if (!data || hydrated.current) return;
    hydrated.current = data;
    setStudioNameField(data.studioName ?? "");
    setOwnerGender(data.ownerGender === "Male" || data.ownerGender === "Master" ? "Male" : "Female");
    setCurrency(data.currency ?? "GHS");
    setOverheadAmount(data.overheadAmount ?? 0);
    setOverheadRecoveryBasis(data.overheadRecoveryBasis ?? 0);
    setOverheadAllocationMethod(data.overheadAllocationMethod ?? 'material');
    setOverheadRevenueBasis(data.overheadRevenueBasis ?? 0);
    setSelfPayout(data.selfPayout ?? 0);
    setDefaultMarkupPercent(data.defaultMarkupPercent ?? 30);

    setContactPhone(data.contactPhone ?? "");
    setContactEmail(data.contactEmail ?? "");
    setAddress(data.address ?? "");
    setTaxId(data.taxId ?? "");
    setInvoicePrefix(data.invoicePrefix || "INV");

    setOverheadItems(
      (data.overheadItems ?? []).map((it) => ({ ...it, id: it.id || newItemId() }))
    );
    setOutstandingBalanceAlertThreshold(data.outstandingBalanceAlertThreshold ?? 2000);
    setTypicalActiveOrdersPerStaff(data.typicalActiveOrdersPerStaff ?? 4);

    setDepositPercent(data.depositPercent ?? 50);
    setRushFeePercent(data.rushFeePercent ?? 25);
    setQuoteValidDays(data.quoteValidDays ?? 14);
    setGarmentLabour(parseGarmentLabour(data.quoteGarmentLabour));
    setComplexityLevels(parseQuoteComplexities(data.quoteComplexityLevels));
    setFullBalanceBeforePickup(data.fullBalanceBeforePickup ?? true);
    setFittingsIncluded(data.fittingsIncluded ?? 2);
    setAlterationsWindowDays(data.alterationsWindowDays ?? 14);
    setDepositPolicyText(
      data.depositPolicyText || fillTemplate(DEFAULT_POLICY_COPY.deposit, { deposit: data.depositPercent ?? 50 })
    );
    setAlterationsPolicyText(
      data.alterationsPolicyText ||
        fillTemplate(DEFAULT_POLICY_COPY.alterations, { days: data.alterationsWindowDays ?? 14 })
    );
    setCancellationPolicyText(data.cancellationPolicyText || DEFAULT_POLICY_COPY.cancellation);
    setFormReady(true);
  }, [data]);

  const overheadItemsTotal = useMemo(
    () => overheadItems.reduce((s, it) => s + (Number(it.amount) || 0), 0),
    [overheadItems]
  );
  const effectiveOverheadPerOrder = overheadItemsTotal > 0 ? overheadItemsTotal : overheadAmount;
  // Standard overhead recovery rate = total overhead ÷ direct-cost base (excl. labour).
  const recoveryRate =
    (overheadAllocationMethod==='revenue'?overheadRevenueBasis:overheadRecoveryBasis)>0 ? effectiveOverheadPerOrder/(overheadAllocationMethod==='revenue'?overheadRevenueBasis:overheadRecoveryBasis)*100 : 0;

  function addOverheadItem() {
    const name = newItemName.trim();
    const amount = Number(newItemAmount);
    if (!name || !newItemAmount.trim() || !Number.isFinite(amount) || amount < 0) { toast.error("Enter an overhead name and a valid non-negative amount."); return; }
    setOverheadItems((prev) => [...prev, { id: newItemId(), name, amount }]);
    setNewItemName("");
    setNewItemAmount("");
  }

  function removeOverheadItem(id: string) {
    setOverheadItems((prev) => prev.filter((it) => it.id !== id));
  }

  const draft = {

        studioName: studioName.trim(),
        ownerGender,
        currency,
        overheadAmount,
        overheadRecoveryBasis,
        overheadAllocationMethod,
        overheadRevenueBasis,
        selfPayout,
        defaultMarkupPercent,
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim(),
        address: address.trim(),
        taxId: taxId.trim(),
        invoicePrefix: invoicePrefix.trim() || "INV",
        overheadItems: overheadItems.map(({ id, name, amount }) => ({ id, name, amount })),
        outstandingBalanceAlertThreshold,
        typicalActiveOrdersPerStaff,
        depositPercent,
        rushFeePercent,
        quoteValidDays,
        ...(canManageQuotePricing ? {
          quoteGarmentLabour: garmentLabour.map(x => ({ name: x.name.trim(), baseLabour: x.baseLabour })),
          quoteComplexityLevels: complexityLevels.map(x => ({ name: x.name.trim(), multiplier: x.multiplier })),
        } : {}),
        fullBalanceBeforePickup,
        fittingsIncluded,
        alterationsWindowDays,
        depositPolicyText: depositPolicyText.trim(),
        alterationsPolicyText: alterationsPolicyText.trim(),
        cancellationPolicyText: cancellationPolicyText.trim(),
  };
  const draftKey = JSON.stringify(draft);
  useEffect(() => {
    if (formReady && !baseline) setBaseline(JSON.parse(draftKey));
  }, [draftKey, formReady, baseline]);
  const changed = Object.fromEntries(Object.entries(draft).filter(([key, value]) => baseline && JSON.stringify(value) !== JSON.stringify(baseline[key])));
  const dirty = Object.keys(changed).length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const saveMutation = useMutation({
    mutationFn: (patch: Record<string, unknown>) => apiPatch<ShopSettings>("/api/settings", patch),
    onSuccess: (updated, patch) => {
      setBaseline(previous => ({ ...previous, ...patch }));
      toast.success("Settings saved");
      queryClient.setQueryData(["settings"], updated);
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      // Keep the sidebar / header labels in sync immediately.
      setStudioCurrency(updated.currency);
      setStudioName(updated.studioName);
      setOwnerLabel(updated.ownerGender === "Male" ? "Master" : "Madam");
    },
    onError: (err: Error) => toast.error(apiErrorMessage(err, err.message)),
  });

  if (isLoading) {
    return (
      <div className="px-4 pb-6 pt-4 sm:px-6 lg:px-8 lg:pt-5 max-w-2xl mx-auto w-full">
        <PageHeader eyebrow="Admin" title="Studio Settings" eyebrowIcon={SettingsIcon} />
        <div className="mt-6 space-y-4">
          <div className="h-40 rounded-xl bg-stone-100 animate-pulse" />
          <div className="h-56 rounded-xl bg-stone-100 animate-pulse" />
          <div className="h-72 rounded-xl bg-stone-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="px-4 pb-6 pt-4 sm:px-6 lg:px-8 lg:pt-5 max-w-2xl mx-auto w-full">
        <PageHeader eyebrow="Admin" title="Studio Settings" eyebrowIcon={SettingsIcon} />
        <p className="mt-6 text-sm text-red-600">
          Couldn&apos;t load settings. Try refreshing the page.
        </p>
      </div>
    );
  }

  return (
    <div className="px-4 pb-6 pt-4 sm:px-6 lg:px-8 lg:pt-5 max-w-6xl mx-auto w-full pb-28">
      <PageHeader
        eyebrow="Admin"
        title="Studio Settings"
        eyebrowIcon={SettingsIcon}
      />

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!studioName.trim()) { setTab("general"); toast.error("Enter your studio name."); return; }
          if (contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) { setTab("general"); toast.error("Enter a valid contact email."); return; }
          const limits: [number, number, number, string, SettingsTab][] = [[overheadAmount,0,100000000,"Overhead","costing"],[overheadRecoveryBasis,0,100000000,"Recovery basis","costing"],[overheadRevenueBasis,0,100000000,"Monthly revenue","costing"],[selfPayout,0,100000000,"Owner payout","costing"],[defaultMarkupPercent,0,1000,"Markup","costing"],[outstandingBalanceAlertThreshold,0,100000000,"Balance alert","operations"],[typicalActiveOrdersPerStaff,1,10000,"Staff capacity","operations"],[depositPercent,0,100,"Deposit","policies"],[rushFeePercent,0,100,"Rush fee","policies"],[quoteValidDays,0,3650,"Quote validity","policies"],[fittingsIncluded,0,1000,"Fittings","policies"],[alterationsWindowDays,0,3650,"Alterations window","policies"]];
          const invalid = limits.find(([value,min,max]) => !Number.isFinite(value) || value < min || value > max);
          if (invalid) { setTab(invalid[4]); toast.error(`${invalid[3]} must be between ${invalid[1]} and ${invalid[2]}.`); return; }
          const pricingError = canManageQuotePricing && ("quoteGarmentLabour" in changed || "quoteComplexityLevels" in changed) ? validateQuotePricing(garmentLabour, complexityLevels) : null;
          if (pricingError) { setTab("policies"); toast.error(pricingError); return; }
          if (dirty && !saveMutation.isPending) saveMutation.mutate(changed);
        }}
        className="mt-6"
      >
        <div className="grid gap-3 lg:gap-6 xl:grid-cols-[220px_minmax(0,1fr)] items-start">
          <div className="xl:hidden"><label htmlFor="settings-section" className="mb-1 block text-xs font-semibold text-stone-600">Settings section</label><select id="settings-section" value={tab} onChange={e=>{const next=SETTINGS_TABS.find(t=>t.key===e.target.value);if(next)setTab(next.key);}} className="min-h-12 w-full rounded-xl border border-[#EEDFE3] bg-white px-3 text-base font-semibold text-[#580F2B]">{SETTINGS_TABS.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></div>
          <nav aria-label="Settings sections" className="hidden xl:sticky xl:top-6 xl:grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1 min-w-0 rounded-lg border border-[#E4DEDD] bg-white p-2">
            {SETTINGS_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                aria-current={tab === t.key ? "page" : undefined}
                aria-controls={`settings-${t.key}`}
                className={cn(
                  "flex min-w-0 items-center gap-2 rounded-md px-3 min-h-11 py-2 text-left text-xs sm:text-sm leading-tight transition",
                  tab === t.key ? "bg-[#800020] text-white font-medium" : "text-stone-600 hover:bg-stone-50"
                )}
              >
                <t.icon className="w-4 h-4 shrink-0" />
                <span className="min-w-0 break-words">{t.label}</span>
              </button>
            ))}
          </nav>

          <div className="min-w-0">
          {tab === "plan" && <div id="settings-plan"><PlanSettingsPanel /></div>}
          <div id="settings-general" className={tab === "general" ? "grid gap-5" : "hidden"}>
            <div className="pb-1">
              <h2 className="font-sans font-semibold text-[#30272A] text-lg leading-tight">General & business details</h2>
              
            </div>
        <SectionCard title="Studio identity" action={<Store className="w-4 h-4 text-stone-400" />}>
          <div className="grid gap-4 p-1">
            <div className="grid gap-1.5">
              <Label htmlFor="studio-name">Studio name</Label>
              <Input
                id="studio-name"
                value={studioName}
                onChange={(e) => setStudioNameField(e.target.value)}
                placeholder="e.g. Adom Couture"
              />
            </div>

            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="owner-gender">Your gender</Label>
                <Select value={ownerGender} onValueChange={setOwnerGender}>
                  <SelectTrigger id="owner-gender" className="w-full bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Male">Male</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="currency">Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger id="currency" className="w-full bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-xs text-stone-500 -mt-1">
              The owner role is automatically shown as &ldquo;Madam&rdquo; or &ldquo;Master&rdquo; across the app based on this.
            </p>

            <div className="h-px bg-[#EEDFE3]" />

            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="contact-phone" className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-stone-400" /> Studio phone
                </Label>
                <Input
                  id="contact-phone"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+233 24 000 0000"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="contact-email" className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-stone-400" /> Studio email
                </Label>
                <Input
                  id="contact-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="hello@yourstudio.com"
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="address" className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-stone-400" /> Studio address
              </Label>
              <Input
                id="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop number, street, city"
              />
            </div>

            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="tax-id" className="flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-stone-400" /> Tax / business reg. no.
                </Label>
                <Input
                  id="tax-id"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-prefix" className="flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-stone-400" /> Invoice prefix
                </Label>
                <Input
                  id="invoice-prefix"
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                  placeholder="INV"
                  maxLength={8}
                />
              </div>
            </div>
          </div>
        </SectionCard>
          </div>
          <div id="settings-costing" className={tab === "costing" ? "grid gap-5" : "hidden"}>
            <div className="pb-1">
              <h2 className="font-sans font-semibold text-[#30272A] text-lg leading-tight">Costing & overhead</h2>
              <p className="text-sm text-stone-500 mt-1 max-w-xl">Monthly overheads and the selected recovery method for new orders.</p>
            </div>
        <SectionCard title="1. What do you pay each month to keep the shop running?" action={<Coins className="w-4 h-4 text-stone-400" />}>
          <div className="grid gap-4 p-1">
            <p className="text-xs text-stone-500 -mt-1">
              Rent, electricity, data, transport and maintenance.
            </p>

            {overheadItems.length > 0 && (
              <div className="rounded-lg border border-[#EEDFE3] divide-y divide-[#EEDFE3] overflow-hidden bg-white">
                {overheadItems.map((it) => (
                  <div key={it.id} className="flex items-center gap-3 px-3.5 py-2.5">
                    <span className="text-sm text-[#2F151B] flex-1 truncate">{it.name}</span>
                    <span className="text-sm font-medium tabular-nums text-stone-600">
                      {formatCurrency(it.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeOverheadItem(it.id)}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-stone-400 hover:text-red-600 hover:bg-red-50 transition shrink-0"
                      aria-label={`Remove ${it.name}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-3 px-3.5 py-2.5 bg-[#FAF0F2]">
                  <span className="text-xs font-semibold uppercase tracking-wide text-stone-500 flex-1">
                    Monthly total
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-[#800020]">
                    {formatCurrency(overheadItemsTotal)}
                  </span>
                  <span className="w-6 h-6 shrink-0" />
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Input
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="e.g. Electricity"
                className="bg-white min-w-0 flex-1"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addOverheadItem();
                  }
                }}
              />
              <Input
                type="number"
                min={0}
                step="0.01"
                value={newItemAmount}
                onChange={(e) => setNewItemAmount(e.target.value)}
                placeholder="Monthly amount"
                className="bg-white sm:w-40"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addOverheadItem();
                  }
                }}
              />
              <PremiumButton type="button" onClick={addOverheadItem} className="shrink-0">
                <Plus className="w-4 h-4" />
                Add
              </PremiumButton>
            </div>

            <div className="h-px bg-[#EEDFE3]" />

            <div className="rounded-lg border border-[#EEDFE3] bg-[#FAF0F2] p-4 grid gap-3">
              <div>
                <p className="text-sm font-semibold text-[#2F151B]">2. How much do you expect to sell?</p><details open={overheadAllocationMethod==="material"}><summary className="cursor-pointer py-2 text-xs font-medium">Advanced: allocation method</summary><label className="block text-sm">Allocation method<select className="block w-full rounded-md border p-3" value={overheadAllocationMethod} onChange={e=>setOverheadAllocationMethod(e.target.value==="revenue"?"revenue":"material")}><option value="revenue">Revenue-based</option><option value="material">Material-based</option></select></label></details>
                <p className="text-xs text-stone-500 mt-0.5">
                  {overheadAllocationMethod==="revenue" ? "Monthly overhead divided by expected monthly sales revenue. Applied to the order’s price before overhead (materials, labour, other costs and mark-up)." : "Best when most orders use fabric and materials you buy."}
                </p>
              </div>
              {overheadAllocationMethod === "revenue" ? (
                <div className="grid gap-1.5">
                  <p className="text-xs text-stone-500">Best when clients often bring their own fabric, or when your work is mostly skill and time.</p>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,145px),1fr))] gap-3"><div className="grid gap-1"><Label htmlFor="normal-orders">Orders in a normal month</Label><Input id="normal-orders" type="number" min={0} step={1} value={normalOrders} onChange={e=>{setNormalOrders(e.target.value);updateSalesEstimate(e.target.value,averageOrderPrice);}} placeholder="Optional"/></div><div className="grid gap-1"><Label htmlFor="average-order-price">Average price of an order ({currency})</Label><Input id="average-order-price" type="number" min={0} step="0.01" value={averageOrderPrice} onChange={e=>{setAverageOrderPrice(e.target.value);updateSalesEstimate(normalOrders,e.target.value);}} placeholder="Optional"/></div></div><Label htmlFor="revenue-basis">Expected monthly sales ({currency})</Label>
                  <p id="revenue-basis-help" className="text-xs text-stone-600">The total money you expect customers to pay you in a month, with all orders added together.</p>
                  <Input id="revenue-basis" aria-describedby="revenue-basis-help" type="number" min={0} step="0.01" value={overheadRevenueBasis || ""} onChange={e => {setNormalOrders("");setAverageOrderPrice("");setOverheadRevenueBasis(Math.max(0, Number(e.target.value) || 0));}} />
                </div>
              ) : (
                <div className="grid gap-1.5">
                  <Label htmlFor="recovery-basis">Average monthly direct costs, excluding labour ({currency})</Label>
                  <p id="recovery-basis-help" className="text-xs text-stone-600">What you spend on fabric and accessories in an average month, not including labour.</p>
                  <Input id="recovery-basis" aria-describedby="recovery-basis-help" type="number" min={0} step="0.01" value={overheadRecoveryBasis} onChange={e => setOverheadRecoveryBasis(Math.max(0, Number(e.target.value) || 0))} />
                </div>
              )}
              <div className="rounded-xl bg-white border border-[#EEDFE3] px-4 py-4 space-y-2" aria-live="polite"><h3 className="text-sm font-semibold">3. Your share on each order</h3>
                {(overheadAllocationMethod === "revenue" ? overheadRevenueBasis : overheadRecoveryBasis) > 0 ? (
                  <>
                    <p className="text-xl font-semibold text-[#800020]">Each example order carries about {formatCurrency((overheadAllocationMethod==="revenue" ? 2600 : 400)*recoveryRate/100,currency)} of running costs.</p><p className="text-xs text-stone-600 tabular-nums">
                      Overhead recovery rate: {recoveryRate.toFixed(1)}% <span className="font-normal text-stone-600">({formatCurrency(effectiveOverheadPerOrder, currency)} ÷ {formatCurrency(overheadAllocationMethod === "revenue" ? overheadRevenueBasis : overheadRecoveryBasis, currency)})</span>
                    </p>
                    <p className="text-xs text-stone-600">
                      {overheadAllocationMethod === "revenue"
                        ? `Each order adds ${recoveryRate.toFixed(1)}% of its price before overhead. An order priced at ${formatCurrency(2600, currency)} before overhead carries ${formatCurrency(2600 * recoveryRate / 100, currency)}.`
                        : `Each order adds ${recoveryRate.toFixed(1)}% of its material cost. An order with ${formatCurrency(400, currency)} of materials carries ${formatCurrency(400 * recoveryRate / 100, currency)}.`}
                    </p>
                    {recoveryRate > 40 && <p role="status" className="text-xs text-amber-800 bg-amber-50 rounded-md p-2">Your overhead is high compared with your {overheadAllocationMethod === "revenue" ? "expected sales" : "expected material spending"}. Please check both figures.</p>}
                  </>
                ) : (
                  <p className="text-xs text-stone-600">Overhead recovery rate: Not set. {overheadAllocationMethod === "revenue" ? "Enter expected monthly sales revenue." : "Enter average monthly material costs. Until this is set, the existing fallback overhead applies."}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="overhead">Overhead per order</Label>
                <Input
                  id="overhead"
                  type="number"
                  min={0}
                  step="0.01"
                  value={overheadAmount}
                  onChange={(e) => setOverheadAmount(Number(e.target.value) || 0)}
                  disabled={overheadItemsTotal > 0}
                  className={overheadItemsTotal > 0 ? "opacity-50" : undefined}
                />
                <p className="text-xs text-stone-500">
                  A flat fallback amount per order — used only while the recovery rate above isn&apos;t set
                  and no items are listed in the Overhead Breakdown.
                </p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="payout">Owner self-payout</Label>
                <Input
                  id="payout"
                  type="number"
                  min={0}
                  step="0.01"
                  value={selfPayout}
                  onChange={(e) => setSelfPayout(Number(e.target.value) || 0)}
                />
                <p className="text-xs text-stone-500">Your own monthly draw from the studio.</p>
              </div>
            </div>

            <div className="rounded-lg border border-[#EEDFE3] bg-[#FAF0F2] p-4 grid gap-3">
              <div>
                <p className="text-sm font-semibold text-[#2F151B]">Mark-up on True Cost</p>
                <p className="text-xs text-stone-500 mt-0.5">
                  When you book an order, the price is worked out from its True Cost (materials, labour,
                  other costs and overhead) plus this mark-up. You can still change the final price on every order.
                </p>
              </div>
              <div className="grid gap-1.5 sm:max-w-[220px]">
                <Label htmlFor="default-markup">Default mark-up (%)</Label>
                <Input
                  id="default-markup"
                  type="number"
                  min={0}
                  max={1000}
                  step="0.5"
                  value={defaultMarkupPercent}
                  onChange={(e) => setDefaultMarkupPercent(Math.min(1000, Math.max(0, Number(e.target.value) || 0)))}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-lg bg-[#FAF0F2] border border-[#EEDFE3] px-4 py-3">
              <span className="text-xs font-medium text-stone-500">
                Total monthly overhead right now
              </span>
              <span className="text-sm font-semibold text-[#800020] tabular-nums">
                {formatCurrency(effectiveOverheadPerOrder)}
              </span>
            </div>
          </div>
        </SectionCard>
          </div>
          <div id="settings-operations" className={tab === "operations" ? "grid gap-5" : "hidden"}>
            <div className="pb-1">
              <h2 className="font-sans font-semibold text-[#30272A] text-lg leading-tight">Operations & alerts</h2>
              <p className="text-sm text-stone-500 mt-1 max-w-xl">Capacity and outstanding-balance alerts used by the dashboard.</p>
            </div>
        <SectionCard title="Alerts &amp; capacity" action={<Gauge className="w-4 h-4 text-stone-400" />}>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-4 p-1">
            <div className="grid gap-1.5">
              <Label htmlFor="outstanding-threshold">Outstanding balance alert threshold</Label>
              <Input
                id="outstanding-threshold"
                type="number"
                min={0}
                step="0.01"
                value={outstandingBalanceAlertThreshold}
                onChange={(e) => setOutstandingBalanceAlertThreshold(Number(e.target.value) || 0)}
              />
              <p className="text-xs text-stone-500">
                You&apos;ll be alerted on the Dashboard when total outstanding across orders exceeds this.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-capacity">Typical active work per staff member</Label>
              <Input
                id="staff-capacity"
                type="number"
                min={1}
                value={typicalActiveOrdersPerStaff}
                onChange={(e) => setTypicalActiveOrdersPerStaff(Number(e.target.value) || 1)}
              />
              <p className="text-xs text-stone-500">
                Active orders a staff member typically handles at once — used to flag workload on the
                Dashboard when someone is over capacity.
              </p>
            </div>
          </div>
        </SectionCard>
          </div>
          <div id="settings-policies" className={tab === "policies" ? "grid gap-5" : "hidden"}>
            <div className="pb-1">
              <h2 className="font-sans font-semibold text-[#30272A] text-lg leading-tight">Pricing policies & terms</h2>
              <p className="text-sm text-stone-500 mt-1 max-w-xl">Deposits, rush fees, fittings and the client-facing terms shown on quotes and invoices.</p>
            </div>
        {canManageQuotePricing && <details className="rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">Garment labour prices</summary><div className="px-2 pb-2"><SectionCard title="Garment labour prices" action={<Scissors className="size-4 text-stone-400" />}>
          <div className="space-y-3 p-1">
            <p className="text-xs text-stone-500">Default labour prices for new quotes.</p>
            {garmentLabour.map((item, index) => (
              <div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_44px] items-end gap-3 rounded-lg border border-[#EEDFE3] p-3 [&>div:first-child]:col-span-2">
                <div className="min-w-0"><Label htmlFor={`garment-name-${index}`}>Garment</Label><Input id={`garment-name-${index}`} maxLength={80} value={item.name} onChange={e=>setGarmentLabour(prev=>prev.map((x,i)=>i===index?{...x,name:e.target.value}:x))} /></div>
                <div className="min-w-0"><Label htmlFor={`garment-price-${index}`}>Base labour ({currency})</Label><Input id={`garment-price-${index}`} type="number" min={0} max={10000000} step="0.01" value={item.baseLabour} onChange={e=>setGarmentLabour(prev=>prev.map((x,i)=>i===index?{...x,baseLabour:Number(e.target.value)}:x))} /></div>
                <button type="button" aria-label={`Remove ${item.name}`} disabled={garmentLabour.length <= 1} onClick={()=>setGarmentLabour(prev=>prev.filter((_,i)=>i!==index))} className="grid size-11 place-items-center rounded-lg border border-[#EEDFE3] text-stone-500 disabled:opacity-40"><X className="size-4" /></button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2"><Input className="min-w-0 flex-1" maxLength={80} placeholder="New garment type" aria-label="New garment type" value={newGarmentName} onChange={e=>setNewGarmentName(e.target.value)} /><PremiumButton type="button" variant="outline" size="sm" onClick={()=>{const name=newGarmentName.trim();if(!name)return;setGarmentLabour(prev=>[...prev,{name,baseLabour:0}]);setNewGarmentName("");}}><Plus className="size-4"/> Add garment</PremiumButton></div>
          </div>
        </SectionCard></div></details>}
        {canManageQuotePricing && <details className="rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">Complexity levels</summary><div className="px-2 pb-2"><SectionCard title="Complexity levels" action={<Percent className="size-4 text-stone-400" />}>
          <div className="space-y-3 p-1">
            <p className="text-xs text-stone-500">Labour multiplier for new quotes (1.3 = 130%).</p>
            {complexityLevels.map((item,index)=>(
              <div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_44px] items-end gap-3 rounded-lg border border-[#EEDFE3] p-3 [&>div:first-child]:col-span-2">
                <div className="min-w-0"><Label htmlFor={`complexity-name-${index}`}>Level</Label><Input id={`complexity-name-${index}`} maxLength={80} value={item.name} onChange={e=>setComplexityLevels(prev=>prev.map((x,i)=>i===index?{...x,name:e.target.value}:x))}/></div>
                <div className="min-w-0"><Label htmlFor={`complexity-multiplier-${index}`}>Multiplier ×</Label><Input id={`complexity-multiplier-${index}`} type="number" min={0.01} max={100} step={0.01} value={item.multiplier} onChange={e=>setComplexityLevels(prev=>prev.map((x,i)=>i===index?{...x,multiplier:Number(e.target.value)}:x))}/></div>
                <button type="button" aria-label={`Remove ${item.name}`} disabled={complexityLevels.length<=1} onClick={()=>setComplexityLevels(prev=>prev.filter((_,i)=>i!==index))} className="grid size-11 place-items-center rounded-lg border border-[#EEDFE3] text-stone-500 disabled:opacity-40"><X className="size-4"/></button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2"><Input className="min-w-0 flex-1" maxLength={80} placeholder="New complexity level" aria-label="New complexity level" value={newComplexityName} onChange={e=>setNewComplexityName(e.target.value)} /><PremiumButton type="button" variant="outline" size="sm" onClick={()=>{const name=newComplexityName.trim();if(!name)return;setComplexityLevels(prev=>[...prev,{name,multiplier:1}]);setNewComplexityName("");}}><Plus className="size-4"/> Add level</PremiumButton></div>
          </div>
        </SectionCard></div></details>}
        <details className="rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">Money</summary><div className="px-2 pb-2"><SectionCard
          title="Money"
          action={<Percent className="w-4 h-4 text-stone-400" />}
        >
          <div className="grid gap-5 p-1">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="deposit-percent">Deposit required (%)</Label>
                <Input
                  id="deposit-percent"
                  type="number"
                  min={0}
                  max={100}
                  value={depositPercent}
                  onChange={(e) => setDepositPercent(Number(e.target.value) || 0)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="rush-fee">Rush fee (%)</Label>
                <Input
                  id="rush-fee"
                  type="number"
                  min={0}
                  max={100}
                  value={rushFeePercent}
                  onChange={(e) => setRushFeePercent(Number(e.target.value) || 0)}
                />
              </div>
              <div className="grid gap-1.5 col-span-2 sm:col-span-1">
                <Label htmlFor="quote-valid">Quote valid for (days)</Label>
                <Input
                  id="quote-valid"
                  type="number"
                  min={0}
                  value={quoteValidDays}
                  onChange={(e) => setQuoteValidDays(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="h-px bg-[#EEDFE3]" />

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#2F151B]">Full balance before pickup</p>
                <p className="text-xs text-stone-500 mt-0.5">
                  The garment is only released once it&apos;s fully paid.
                </p>
              </div>
              <Switch checked={fullBalanceBeforePickup} onCheckedChange={setFullBalanceBeforePickup} />
            </div>
          </div>
        </SectionCard></div></details>

        <details className="rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">Fittings & alterations</summary><div className="px-2 pb-2"><SectionCard
          title="Fittings & alterations"
          action={<Scissors className="w-4 h-4 text-stone-400" />}
        >
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3 p-1">
            <div className="grid gap-1.5">
              <Label htmlFor="fittings-included">Fittings included</Label>
              <Input
                id="fittings-included"
                type="number"
                min={0}
                value={fittingsIncluded}
                onChange={(e) => setFittingsIncluded(Number(e.target.value) || 0)}
              />
              <p className="text-xs text-stone-500">Included in the order price — extra fittings are charged.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="alterations-window">Alterations window (days)</Label>
              <Input
                id="alterations-window"
                type="number"
                min={0}
                value={alterationsWindowDays}
                onChange={(e) => setAlterationsWindowDays(Number(e.target.value) || 0)}
              />
              <p className="text-xs text-stone-500">Days after delivery to bring the garment back for adjustments.</p>
            </div>
          </div>
        </SectionCard></div></details>

        <details className="rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">Customer policy wording</summary><div className="px-2 pb-2"><SectionCard
          title="In your words"
          action={<MessagesSquare className="w-4 h-4 text-stone-400" />}
        >
          <div className="grid gap-5 p-1">
            <p className="text-xs text-stone-500 -mt-1">
              These are shown to clients exactly as written, at the bottom of their portal.
            </p>

            <div className="grid gap-1.5">
              <Label htmlFor="deposit-policy-text">Deposit policy</Label>
              <Textarea
                id="deposit-policy-text"
                rows={3}
                value={depositPolicyText}
                onChange={(e) => setDepositPolicyText(e.target.value)}
                placeholder="Explain your deposit terms in plain language."
                className="bg-white"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="alterations-policy-text">Alterations policy</Label>
              <Textarea
                id="alterations-policy-text"
                rows={3}
                value={alterationsPolicyText}
                onChange={(e) => setAlterationsPolicyText(e.target.value)}
                placeholder="Explain your alterations window and any fees."
                className="bg-white"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="cancellation-policy-text">Cancellation policy</Label>
              <Textarea
                id="cancellation-policy-text"
                rows={3}
                value={cancellationPolicyText}
                onChange={(e) => setCancellationPolicyText(e.target.value)}
                placeholder="Explain what happens if a client cancels an order."
                className="bg-white"
              />
            </div>
          </div>
        </SectionCard></div></details>
          </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-[#E4DEDD] bg-white p-2 sm:px-4 sm:py-3 md:sticky md:bottom-4 z-20">
          <p role="status" className="mr-auto min-w-0 text-xs text-stone-500">{saveMutation.isPending ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}</p>
          <PremiumButton type="submit" disabled={!dirty || !formReady} loading={saveMutation.isPending} size="lg">
            <Save className="w-4 h-4" />
            Save settings
          </PremiumButton>
        </div>
      </form>
    </div>
  );
}
