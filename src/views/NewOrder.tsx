"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Pencil, TrendingUp, User as UserIcon, Shirt, CalendarDays, Wallet, Users, Ruler } from "lucide-react";

import { apiGet, apiPost } from "@/lib/api";
import { orderSaveFeedback, shouldRetryOrderSave } from "@/lib/order-save-feedback";
import { useNav } from "@/stores/nav";
import { validAssistantDay } from "@/lib/studio-assistant-dialogue";
import { useRole } from "@/stores/role";
import { useAuth } from "@/stores/auth";
import { getOrderCostDraft, removeOrderCostDraft, saveOrderCostDraft, type OrderCostDraft } from "@/lib/order-cost-draft";
import { parseCostDraftWrite } from "@/lib/order-cost-draft-sync";
import { ORDER_STATUSES, PRIORITY_LEVELS, todayISO, formatCurrency, formatDate, orderOverheadMargin, overheadRecoveryRatePercent, defaultMarkupPercent, suggestedPriceFor } from "@/lib/format.ts";
import type { Customer, MeasurementSet, Order, Settings, User } from "@/lib/types";

import { CleanLoading, CleanError } from "@/components/atelier/clean/WorkspaceUI";
import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { ImageUpload } from "@/components/atelier/ImageUpload";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { AnimatedNumber } from "@/components/atelier/AnimatedNumber";
import { EmptyState } from "@/components/atelier/EmptyState";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FIELD_BY_KEY, formatValue, toCm } from "@/lib/measurements";
import { Lock } from "lucide-react";

export default function NewOrder({ embedded = false, onClose, onCreated }: { embedded?: boolean; onClose?: () => void; onCreated?: (id: string) => void } = {}) {
  const { go, params } = useNav();
  const qc = useQueryClient();
  const { canCreateOrders } = useRole();
  const canCreate = canCreateOrders();
  const userId = useAuth(state => state.user?.id);
  const studioId = useAuth(state => state.user?.shopId);
  const signedIn = useAuth(state => state.status === "authenticated");

  const { data: customers, isLoading:loadingCustomers, isError:customerError, refetch:retryCustomers } = useQuery<Customer[]>({
    queryKey: ["customers"],
    queryFn: () => apiGet<Customer[]>("/api/customers"),
  });
  const { data: users, isLoading:loadingUsers, isError:userError, refetch:retryUsers } = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: () => apiGet<User[]>("/api/users"),
  });

  // Prefill from params (decode garment if present)
  const decodedGarment = useMemo(() => {
    if (!params.garment) return "";
    try {
      return decodeURIComponent(params.garment);
    } catch {
      return params.garment;
    }
  }, [params.garment]);

  const [customerId, setCustomerId] = useState(params.customerId || "");
  const [garmentDesign, setGarmentDesign] = useState(decodedGarment);
  const [designImage, setDesignImage] = useState("");
  const [orderDate, setOrderDate] = useState(todayISO());
  const [deliveryDate, setDeliveryDate] = useState(() => validAssistantDay(params.assistantDeliveryDate));
  const [status, setStatus] = useState<string>("Enquiry");
  const [assignedStaffId, setAssignedStaffId] = useState<string>("none");
  const [sellingPrice, setSellingPrice] = useState(params.quotePrice || "");
  const [fabricCost, setFabricCost] = useState(params.quoteFabricCost || "");
  const [customerSuppliedFabric,setCustomerSuppliedFabric]=useState(params.quoteCustomerFabric??"unknown");
  const [labourCost, setLabourCost] = useState(params.quoteLabourCost || "");
  const [otherCost, setOtherCost] = useState(params.quoteOtherCost || "");
  // null = use the studio default from Settings until the owner types one.
  const [markupInput, setMarkupInput] = useState<string | null>(params.quoteMarkup || null);
  // True once the owner has typed their own final price; until then the price
  // follows the True Costing suggestion as the costs change.
  const [priceEdited, setPriceEdited] = useState(!!params.quotePrice);
  const [priority, setPriority] = useState<string>("Medium");
  const [notes, setNotes] = useState(params.quoteSummary || "");

  const { data: settings, isLoading:loadingSettings, isError:settingsError, refetch:retrySettings } = useQuery<Settings>({
    queryKey: ["settings"],
    queryFn: () => apiGet<Settings>("/api/settings"),
  });
  const currency = settings?.currency || "GHS";
  const draftScope = useMemo(() => canCreate && signedIn && userId && studioId ? { userId, studioId } : null, [canCreate, signedIn, userId, studioId]);
  const [localDraft, setLocalDraft] = useState<ReturnType<typeof getOrderCostDraft>["status"]>("empty");
  const [draftMessage, setDraftMessage] = useState("");
  const [reviewRestore, setReviewRestore] = useState(false);
  const restoredLocalDraft = useRef(false);
  const hasCostDraftSettings = Boolean(settings);
  type SyncedDraft = { revision: string; fields: OrderCostDraft & { currency: string } };
  type SyncedView = { studioId: string; ownerId: string; draft: SyncedDraft | null };
  const [checkedSync, setCheckedSync] = useState<SyncedView | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const shownSync = checkedSync?.studioId === studioId && checkedSync?.ownerId === userId ? checkedSync : null;
  useEffect(() => {
    restoredLocalDraft.current = false;
    setReviewRestore(false);
    setDraftMessage("");
    if (!draftScope || !hasCostDraftSettings) { setLocalDraft("empty"); return; }
    try { setLocalDraft(getOrderCostDraft(window.sessionStorage, draftScope, currency).status); }
    catch { setLocalDraft("unavailable"); }
  }, [draftScope, currency, hasCostDraftSettings]);

  const costingDraftValues = (): OrderCostDraft => ({
    fabric: fabricCost, labour: labourCost, other: otherCost, markup: markupInput, manualPrice: priceEdited ? sellingPrice : null,
  });
  const changeSync = async (intent: "check" | "save" | "remove") => {
    if (!draftScope || !settings || syncBusy || (intent !== "check" && !shownSync)) return;
    const scope = draftScope;
    const stillSameOwner = () => {
      const state = useAuth.getState();
      return state.status === "authenticated" && state.user?.id === scope.userId && state.user.shopId === scope.studioId;
    };
    const revision = shownSync?.draft?.revision ?? null;
    const fields = intent === "save" ? { ...costingDraftValues(), currency } : null;
    if (intent !== "check" && !parseCostDraftWrite({ studioId: scope.studioId, revision, fields })) {
      setSyncMessage("Check that the costing amounts are valid before syncing."); return;
    }
    if (fields && ![fields.fabric, fields.labour, fields.other, fields.markup, fields.manualPrice].some(x => x !== null && x !== "")) {
      setSyncMessage("Enter at least one costing amount before syncing."); return;
    }
    setSyncBusy(true);
    setSyncMessage(intent === "check" ? "Checking for a synced draft…" : "Updating synced draft…");
    try {
      const res = await fetch("/api/orders/cost-draft", intent === "check"
        ? { cache: "no-store" }
        : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studioId: scope.studioId, revision, fields }) });
      const data = await res.json();
      if (!stillSameOwner()) return;
      if (res.status === 409) {
        setCheckedSync(null);
        setSyncMessage("The saved draft or studio changed. Check the synced draft again. Your current costing is unchanged.");
        return;
      }
      if (!res.ok || data.studioId !== scope.studioId) throw new Error("unavailable");
      if (data.draft !== null && (typeof data.draft?.revision !== "string" || !data.draft.fields ||
          !parseCostDraftWrite({ studioId: scope.studioId, revision: data.draft.revision, fields: data.draft.fields }))) throw new Error("invalid response");
      setCheckedSync({ studioId: scope.studioId, ownerId: scope.userId, draft: data.draft });
      setSyncMessage(intent === "save" ? "Costing synced. No order was sent."
        : intent === "remove" ? "Synced costing removed." : data.draft ? "Synced costing ready to review." : "No synced costing draft yet.");
    } catch {
      if (stillSameOwner()) setSyncMessage("Could not confirm sync. Your current costing is unchanged. Check again when connected.");
    } finally {
      setSyncBusy(false);
    }
  };
  const useSyncedCosting = () => {
    const fields = shownSync?.draft?.fields;
    if (!fields || fields.currency !== currency) return;
    setFabricCost(fields.fabric); setLabourCost(fields.labour); setOtherCost(fields.other);
    setMarkupInput(fields.markup); setSellingPrice(fields.manualPrice ?? ""); setPriceEdited(fields.manualPrice !== null);
    setSyncMessage("Synced costing applied. Review it before creating your order.");
  };
  const keepCosting = () => {
    if (!draftScope) return;
    try {
      const result = saveOrderCostDraft(window.sessionStorage, draftScope, currency, costingDraftValues());
      if (result === "saved") {
        setLocalDraft("available");
        setReviewRestore(false);
        setDraftMessage("Costing saved in this tab. No order was sent.");
      } else if (result === "empty") setDraftMessage("Enter a cost or price before saving a draft.");
      else if (result === "invalid") setDraftMessage("Draft amounts must be non-negative decimals, up to four decimal places.");
      else setDraftMessage("This browser could not save a draft in this tab.");
    } catch { setDraftMessage("This browser could not save a draft in this tab."); }
  };
  const restoreCosting = () => {
    if (!draftScope) return;
    try {
      const result = getOrderCostDraft(window.sessionStorage, draftScope, currency);
      setLocalDraft(result.status);
      if (result.status !== "available") {
        setReviewRestore(false);
        setDraftMessage("This costing draft cannot be restored. Current entries were not changed.");
        return;
      }
      const current = costingDraftValues();
      if (!reviewRestore && Object.values(current).some(value => value !== null && value !== "")
        && JSON.stringify(current) !== JSON.stringify(result.values)) {
        setReviewRestore(true);
        setDraftMessage("This will replace the current costing values only. Review them before continuing.");
        return;
      }
      const { fabric, labour, other, markup, manualPrice } = result.values;
      setFabricCost(fabric); setLabourCost(labour); setOtherCost(other); setMarkupInput(markup);
      setSellingPrice(manualPrice ?? ""); setPriceEdited(manualPrice !== null);
      restoredLocalDraft.current = true;
      setReviewRestore(false);
      setDraftMessage("Costing restored. Recheck the values before you create the order.");
    } catch { setDraftMessage("This browser could not open the saved costing draft."); }
  };
  const forgetCosting = () => {
    if (!draftScope) return;
    try {
      if (removeOrderCostDraft(window.sessionStorage, draftScope)) {
        restoredLocalDraft.current = false;
        setLocalDraft("empty"); setReviewRestore(false); setDraftMessage("Saved costing draft removed from this tab.");
        return;
      }
    } catch { /* current form values are never removed */ }
    setDraftMessage("This browser could not remove the saved costing draft.");
  };
  // Standard method: overhead margin = % of the order's non-labour (fabric) cost.
  const markupPercent = markupInput !== null ? Math.max(0, Number(markupInput) || 0) : defaultMarkupPercent(settings);
  const overhead = useMemo(
    () => orderOverheadMargin({ fabricCost: Number(fabricCost) || 0, labourCost:Number(labourCost)||0,otherCost:Number(otherCost)||0,markupPercent }, settings),
    [fabricCost,labourCost,otherCost,markupPercent, settings]
  );
  const overheadRate = useMemo(() => overheadRecoveryRatePercent(settings), [settings]);

  // True Costing: materials + labour + other costs + studio overhead share,
  // then the mark-up on top gives the suggested price.
  const trueCost = useMemo(
    () => (Number(fabricCost) || 0) + (Number(labourCost) || 0) + (Number(otherCost) || 0) + overhead,
    [fabricCost, labourCost, otherCost, overhead]
  );
  const suggestedPrice = useMemo(() => suggestedPriceFor(trueCost, markupPercent), [trueCost, markupPercent]);
  // The price shown in the field: the owner's own figure once they have typed
  // one, otherwise the live suggestion (blank while there is no cost yet).
  const sellingPriceValue = priceEdited ? sellingPrice : trueCost > 0 ? String(suggestedPrice) : "";
  const priceDiff = (Number(sellingPriceValue) || 0) - suggestedPrice;
  const estMargin = useMemo(() => {
    const s = Number(sellingPriceValue) || 0;
    return s - trueCost;
  }, [sellingPriceValue, trueCost]);

  // The chosen customer's latest measurements, shown beside the form so the
  // order is booked against the actual fit profile.
  const { data: customerDetail } = useQuery<{ measurements: MeasurementSet[] }>({
    queryKey: ["customer", customerId],
    queryFn: () => apiGet<{ measurements: MeasurementSet[] }>(`/api/customers/${customerId}`),
    enabled: !!customerId,
  });
  const latestMeasurement = useMemo(() => {
    const list = customerDetail?.measurements ?? [];
    return [...list].sort((a, b) => new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime())[0];
  }, [customerDetail]);
  const selectedCustomer = (customers || []).find((c) => c.id === customerId);
  const depositPercent = Number(settings?.depositPercent) || 0;
  const price = Number(sellingPriceValue) || 0;
  const depositDue = Math.round(price * depositPercent) / 100;
  const balanceDue = price - depositDue;

  const attempt = useRef<Record<string, unknown> | null>(null);
  const saving = useRef(false);
  const [saveError, setSaveError] = useState<ReturnType<typeof orderSaveFeedback> | null>(null);
  const buildPayload = () => {
      const body: Record<string, unknown> = {
        requestId: crypto.randomUUID(),
        customerId,
        quoteCostLines: params.quoteCostLines || JSON.stringify([
          { key: "materials", label: "Fabric / materials", amount: Math.max(0, Number(fabricCost) || 0) },
          { key: "labour", label: "Labour", amount: Math.max(0, Number(labourCost) || 0) },
          { key: "other", label: "Other production costs", amount: Math.max(0, Number(otherCost) || 0) },
          { key: "overhead", label: "Studio overhead allocation", amount: overhead },
        ]),
        quotedPrice: params.quotePrice || undefined,
        garmentDesign: garmentDesign.trim(),
        orderDate,
        status,
        priority,
        sellingPrice: Number(sellingPriceValue) || 0,
        fabricCost: Number(fabricCost) || 0,
        customerSuppliedFabric: customerSuppliedFabric==="unknown"?null:customerSuppliedFabric==="yes",
        labourCost: Number(labourCost) || 0,
        otherCost: Number(otherCost) || 0,
        markupPercent,
        suggestedPrice: trueCost > 0 ? suggestedPrice : null,
        notes: notes.trim() || undefined,
      };
      if (deliveryDate) body.deliveryDate = deliveryDate;
      if (assignedStaffId && assignedStaffId !== "none")
        body.assignedStaffId = assignedStaffId;
      if (designImage.trim()) body.designImage = designImage.trim();
      return body;
  };
  const createMut = useMutation({
    networkMode: "always",
    retry: shouldRetryOrderSave,
    retryDelay: 500,
    mutationFn: async (payload: Record<string, unknown>) => {
      const result = await apiPost<Order & { saveOutcome?: "created" | "recovered" }>("/api/orders/reliable-save", payload);
      if (result.id !== payload.requestId || !["created", "recovered"].includes(result.saveOutcome ?? "")) {
        throw new Error("Could not verify the saved order.");
      }
      return result;
    },
    onSuccess: async (created) => {
      attempt.current = null;
      if (draftScope && restoredLocalDraft.current) {
        try { removeOrderCostDraft(window.sessionStorage, draftScope); } catch { /* never interrupt a confirmed order */ }
      }
      toast.success(created.saveOutcome === "recovered" ? "Order was already saved. No duplicate was created." : "Order created");
      void qc.invalidateQueries({ queryKey: ["orders"] });
      if (onCreated) onCreated(created.id);
      else go("order", { id: created.id });
    },
  });

  const valid = !!customerId && !!garmentDesign.trim() && !!orderDate;

  const saveOrder = async () => {
    if (!canCreate || saving.current || (!valid && !attempt.current)) return;
    saving.current = true;
    setSaveError(null);
    try {
      attempt.current ??= buildPayload();
      await createMut.mutateAsync(attempt.current);
    } catch (error) {
      const feedback = orderSaveFeedback(error);
      if (feedback.confirmedRejected) attempt.current = null;
      setSaveError(feedback);
    } finally {
      saving.current = false;
    }
  };
  const formLocked = createMut.isPending || (!!saveError && !saveError.confirmedRejected);
  const saveActions = (
    <div className="space-y-2">
      {saveError && <p role="alert" className="rounded-lg border border-[#E3C8CC] bg-[#FFF8F8] px-3 py-2 text-sm text-[#512331]">{saveError.message} Your entries are still here.</p>}
      <div className={cn("flex flex-col gap-2", embedded && "sm:flex-row-reverse")}>
        <PremiumButton type="button" className={cn("w-full", embedded && "sm:w-auto")}
          loading={createMut.isPending} disabled={!valid && !attempt.current} onClick={() => void saveOrder()}>
          {createMut.isPending ? (createMut.failureCount ? "Confirming save…" : "Saving…") : saveError ? "Retry save" : "Create order"}
        </PremiumButton>
        <PremiumButton type="button" variant="outline" className={cn("w-full", embedded && "sm:w-auto")}
          onClick={() => (onClose ? onClose() : go("orders"))} disabled={createMut.isPending}>Cancel</PremiumButton>
      </div>
    </div>
  );

  // Safety-net guard: only owners can create orders. The nav hides this view
  // from non-owners, but if a trainee/staff reaches it directly we render an
  // EmptyState instead of the form.
  if (!canCreate) {
    return (
      <div className="px-4 pb-6 pt-4 sm:px-6 lg:px-8 lg:pt-5 max-w-[820px] mx-auto w-full">
        <button
          onClick={() => go("orders")}
          className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-[#800020] transition mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to orders
        </button>
        <PageHeader
          eyebrow="New commission"
          eyebrowIcon={Pencil}
          title="New order"
          subtitle="Capture every detail so production can begin."
        />
        <SectionCard>
          <EmptyState
            icon={Lock}
            title="You don't have permission to create orders"
            description="Only the studio owner can commission new orders. If you believe this is a mistake, please speak with Madam."
            action={
              <PremiumButton
                variant="outline"
                size="sm"
                onClick={() => go("dashboard")}
              >
                Back to dashboard
              </PremiumButton>
            }
          />
        </SectionCard>
      </div>
    );
  }

  if(loadingCustomers||loadingUsers||loadingSettings)return <div className="p-5"><CleanLoading label="Loading order form…"/></div>;
  if(customerError||userError||settingsError)return <div className="p-5"><CleanError title="Could not load the order form" retry={()=>{void retryCustomers();void retryUsers();void retrySettings();}}/></div>;
  return (
    <div className={embedded ? "w-full" : "px-4 pb-6 pt-4 sm:px-6 lg:px-8 lg:pt-5 max-w-[1180px] mx-auto w-full"}>
      {!embedded && (
        <>
          <button
            onClick={() => go("orders")}
            className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-[#800020] transition mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to orders
          </button>

          <PageHeader
            eyebrow="Order booking"
            eyebrowIcon={Pencil}
            title="New order"
          />
        </>
      )}

      <div className={embedded ? "grid gap-5 items-start" : "grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start"}>
        <fieldset className="min-w-0 space-y-5" aria-label="Order details" disabled={formLocked} inert={formLocked}>
            <details open className="group rounded-xl border border-[#EEDFE3] bg-white clean-disclosure"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">1. Customer<span aria-hidden="true" className="group-open:rotate-180">⌄</span></summary><div className="px-2 pb-2"><SectionCard className="animate-fade-in-up">
              <div className="space-y-4">
                <div>
                  <Label>
                    Customer <span className="text-[#800020]">*</span>
                  </Label>
                  <Select value={customerId} onValueChange={setCustomerId}>
                    <SelectTrigger className="rounded-md mt-1.5 w-full bg-white">
                      <SelectValue placeholder="Select a customer…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(customers || []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                          {c.phone ? ` · ${c.phone}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {customers && customers.length === 0 && (
                    <p className="text-xs text-stone-400 mt-1">
                      No customers found. Add one from the Customers view.
                    </p>
                  )}
                </div>
                {customerId && !latestMeasurement && customerDetail && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                    No measurements on file for this customer. You can still book the order and record
                    measurements from their profile.
                  </p>
                )}
              </div>
            </SectionCard></div></details>

            <details open className="group rounded-xl border border-[#EEDFE3] bg-white clean-disclosure"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">2. Garment &amp; style<span aria-hidden="true" className="group-open:rotate-180">⌄</span></summary><div className="px-2 pb-2"><SectionCard className="animate-fade-in-up">
              <div className="space-y-4">
                <div>
                  <Label>
                    Garment description <span className="text-[#800020]">*</span>
                  </Label>
                  <Textarea
                    value={garmentDesign}
                    onChange={(e) => setGarmentDesign(e.target.value)}
                    rows={3}
                    placeholder="Silhouette, fabric, colour, detailing…"
                    className="rounded-md mt-1.5"
                  />
                </div>
                <div>
                  <Label>Style reference picture</Label>
                  <div className="mt-1.5">
                    <ImageUpload
                      kind="design"
                      shape="wide"
                      value={designImage}
                      onChange={setDesignImage}
                      label="Upload picture"
                      hint="Photo or sketch of the style · optional"
                    />
                  </div>
                </div>
              </div>
            </SectionCard></div></details>

            <details className="group rounded-xl border border-[#EEDFE3] bg-white clean-disclosure"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">3. Schedule &amp; priority<span aria-hidden="true" className="group-open:rotate-180">⌄</span></summary><div className="px-2 pb-2"><SectionCard className="animate-fade-in-up">
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>
                      Order date <span className="text-[#800020]">*</span>
                    </Label>
                    <Input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className="rounded-md mt-1.5" />
                  </div>
                  <div>
                    <Label>Promised delivery date</Label>
                    <Input type="date" min={orderDate} value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className="rounded-md mt-1.5" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Status</Label>
                    <Select value={status} onValueChange={setStatus}>
                      <SelectTrigger className="rounded-md mt-1.5 w-full bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ORDER_STATUSES.map((st) => (
                          <SelectItem key={st} value={st}>
                            {st}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Priority</Label>
                    <Select value={priority} onValueChange={setPriority}>
                      <SelectTrigger className="rounded-md mt-1.5 w-full bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRIORITY_LEVELS.map((pr) => (
                          <SelectItem key={pr} value={pr}>
                            {pr}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </SectionCard></div></details>

            <details open className="group rounded-xl border border-[#EEDFE3] bg-white clean-disclosure"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">4. Pricing · True cost<span aria-hidden="true" className="group-open:rotate-180">⌄</span></summary><div className="px-2 pb-2"><SectionCard className="animate-fade-in-up">
              <div className="space-y-4">
                <p className="text-xs text-stone-500">
                  Enter what this job really costs. We add your studio overhead and your mark-up to suggest a price.
                  You can change the final price whenever you like.
                </p>
                {draftScope && <section aria-label="Local costing draft" className="space-y-2 rounded-lg bg-[#faf2f4] p-3">
                  <p className="text-sm font-semibold text-[#512331]">Costing draft in this tab</p>
                  <p className="text-xs leading-relaxed text-stone-700">Optional. Saves only costing numbers for up to 24 hours in this browser tab. No customer details, measurements or order are sent. It does not open Studio offline. To move costing to another device after reconnecting, use the separate sync controls.</p>
                  {localDraft === "currency-changed" && <p className="text-sm text-[#512331]">Studio currency changed. The previous draft cannot be reused.</p>}
                  <div className="flex flex-wrap gap-2">
                    <PremiumButton type="button" variant="outline" size="sm" onClick={keepCosting}>
                      {localDraft === "available" || localDraft === "currency-changed" ? "Replace saved costing draft" : "Save costing draft"}
                    </PremiumButton>
                    {localDraft === "available" && <PremiumButton type="button" variant="outline" size="sm" onClick={restoreCosting}>
                      {reviewRestore ? "Confirm replacement of current costing" : "Restore costing draft"}
                    </PremiumButton>}
                    {reviewRestore && <PremiumButton type="button" variant="outline" size="sm" onClick={()=>{setReviewRestore(false);setDraftMessage("Current costing kept.");}}>Keep current costing</PremiumButton>}
                    {(localDraft === "available" || localDraft === "currency-changed") && <PremiumButton type="button" variant="outline" size="sm" onClick={forgetCosting}>Remove costing draft</PremiumButton>}
                  </div>
                  <p role="status" aria-atomic="true" className="text-sm text-[#512331]">{draftMessage}</p>
                </section>}
                {draftScope && <details className="space-y-2 rounded-lg bg-[#faf2f4] p-3">
                  <summary className="min-h-11 cursor-pointer pt-2 text-sm font-semibold text-[#512331]">Sync costing between devices</summary>
                  <p className="text-xs leading-relaxed text-stone-700">After reconnecting, optionally keep one numeric draft for this studio under your account. Restore a local draft first if you want to sync it. No customer or order details are included.</p>
                  <div className="flex flex-wrap gap-2">
                    <PremiumButton type="button" variant="outline" size="sm" disabled={syncBusy} onClick={() => void changeSync("check")}>Check synced costing</PremiumButton>
                    {shownSync && <PremiumButton type="button" variant="outline" size="sm" disabled={syncBusy} onClick={() => void changeSync("save")}>{shownSync.draft ? "Replace synced costing with current values" : "Sync current costing"}</PremiumButton>}
                  </div>
                  {shownSync?.draft && <div className="space-y-2 rounded-md bg-white p-2">
                    <p className="text-sm font-medium">Saved costing ({shownSync.draft.fields.currency})</p>
                    <dl className="grid grid-cols-2 gap-1 text-xs">
                      {([["Materials", "fabric"], ["Labour", "labour"], ["Other", "other"], ["Mark-up", "markup"], ["Manual price", "manualPrice"]] as const).map(([label, key]) => <div key={key} className="min-w-0 break-words"><dt>{label}</dt><dd>{shownSync.draft?.fields[key] || "Not set"}</dd></div>)}
                    </dl>
                    {shownSync.draft.fields.currency !== currency && <p className="text-xs">Studio currency changed. This draft cannot be applied.</p>}
                    <div className="flex flex-wrap gap-2">
                      <PremiumButton type="button" variant="outline" size="sm" disabled={syncBusy || shownSync.draft.fields.currency !== currency} onClick={useSyncedCosting}>Apply saved numbers to this form</PremiumButton>
                      <PremiumButton type="button" variant="outline" size="sm" disabled={syncBusy} onClick={() => void changeSync("remove")}>Remove synced costing</PremiumButton>
                    </div>
                  </div>}
                  <p role="status" aria-atomic="true" className="text-sm text-[#512331]">{syncMessage}</p>
                </details>}
                <label className="block text-sm text-stone-600">Fabric source<select aria-label="Fabric source" className="mt-1 block min-h-12 w-full rounded-md border border-[#D2B9BF] bg-white px-3 text-base" value={customerSuppliedFabric} onChange={e=>setCustomerSuppliedFabric(e.target.value)}><option value="unknown">Not specified</option><option value="no">Studio supplies fabric</option><option value="yes">Customer supplies fabric</option></select></label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <Label>Materials / fabric ({currency})</Label>
                    <Input type="number" aria-label="Materials cost" inputMode="decimal" min="0" value={fabricCost} onChange={(e) => setFabricCost(e.target.value)} placeholder="0" className="rounded-md mt-1.5 tabular-nums" />
                  </div>
                  <div>
                    <Label>Labour ({currency})</Label>
                    <Input type="number" inputMode="decimal" min="0" value={labourCost} onChange={(e) => setLabourCost(e.target.value)} placeholder="0" className="rounded-md mt-1.5 tabular-nums" />
                  </div>
                  <div>
                    <Label>Other costs ({currency})</Label>
                    <Input type="number" inputMode="decimal" min="0" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} placeholder="Thread, zips, transport…" className="rounded-md mt-1.5 tabular-nums" />
                  </div>
                </div>

                <dl className="rounded-md border border-[#EEDFE3] bg-[#FCF8F9] px-4 py-3 space-y-1.5 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-stone-500">
                      Studio overhead share
                      <span className="block text-xs text-stone-400">
                        {overheadRate > 0 ? `${overheadRate.toFixed(1)}% of ${settings?.overheadAllocationMethod==="revenue"?"pre-overhead sales value":"materials cost"}, added automatically` : "Flat per-order overhead from Settings"}
                      </span>
                    </dt>
                    <dd className="font-medium tabular-nums text-[#2F151B]">{formatCurrency(overhead, currency)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-[#EEDFE3] pt-1.5">
                    <dt className="font-medium text-[#2F151B]">True cost</dt>
                    <dd className="font-semibold tabular-nums text-[#2F151B]">{formatCurrency(trueCost, currency)}</dd>
                  </div>
                </dl>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Mark-up on true cost (%)</Label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.5"
                      value={markupInput ?? String(markupPercent)}
                      onChange={(e) => setMarkupInput(e.target.value)}
                      className="rounded-md mt-1.5 tabular-nums"
                    />
                    <p className="text-xs text-stone-400 mt-1">Starts from the default set in Settings.</p>
                  </div>
                  <div>
                    <Label>Suggested price ({currency})</Label>
                    <div className="mt-1.5 flex h-9 items-center rounded-md border border-[#EEDFE3] bg-white px-3 text-sm font-semibold tabular-nums text-[#800020] clean-surface">
                      {trueCost > 0 ? formatCurrency(suggestedPrice, currency) : "Add costs to see a price"}
                    </div>
                  </div>
                </div>

                <div>
                  <Label>Final selling price ({currency})</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={sellingPriceValue}
                    onChange={(e) => {
                      setPriceEdited(true);
                      setSellingPrice(e.target.value);
                    }}
                    placeholder="0"
                    className="rounded-md mt-1.5 tabular-nums"
                  />
                  {priceEdited && trueCost > 0 ? (
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                      <span>
                        {priceDiff === 0
                          ? "Matches the suggested price."
                          : `You set this ${formatCurrency(Math.abs(priceDiff), currency)} ${priceDiff > 0 ? "above" : "below"} the suggested price.`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPriceEdited(false);
                          setSellingPrice("");
                        }}
                        className="font-medium text-[#800020] underline underline-offset-2"
                      >
                        Use suggested price
                      </button>
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-stone-400">Filled in from the costs above. Type over it to set your own price.</p>
                  )}
                </div>
              </div>
            </SectionCard></div></details>

            <details className="group rounded-xl border border-[#EEDFE3] bg-white clean-disclosure"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">5. Production<span aria-hidden="true" className="group-open:rotate-180">⌄</span></summary><div className="px-2 pb-2"><SectionCard className="animate-fade-in-up">
              <div className="space-y-4">
                <div>
                  <Label>Assigned to</Label>
                  <Select value={assignedStaffId} onValueChange={setAssignedStaffId}>
                    <SelectTrigger className="rounded-md mt-1.5 w-full bg-white">
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Unassigned</SelectItem>
                      {(users || []).map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.fullName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Production notes</Label>
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Special instructions, fittings, references…" className="rounded-md mt-1.5" />
                </div>
              </div>
            </SectionCard></div></details>

        </fieldset>

        {/* Order summary */}
        <aside className="lg:sticky lg:top-6 space-y-4">
          <SectionCard title="Order summary" className="animate-fade-in-up">
            <dl className="space-y-2.5">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-stone-500">Customer</dt>
                  <dd className="text-right font-medium text-[#2F151B]">{selectedCustomer?.name || "—"}</dd>
                </div>
                <div className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-stone-500">Garment</dt>
                  <dd className="text-right font-medium text-[#2F151B]"><span className="line-clamp-2">{garmentDesign.trim() || "—"}</span></dd>
                </div>
                <div className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-stone-500">Delivery</dt>
                  <dd className="text-right font-medium text-[#2F151B]">{deliveryDate || "Not set"}</dd>
                </div>
            </dl>
            <div className="my-4 h-px bg-[#EEDFE3]" />
            <dl className="space-y-2.5">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-stone-500">Selling price</dt>
                  <dd className="text-right font-medium text-[#2F151B]">{formatCurrency(price, currency)}</dd>
                </div>
                <div className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-stone-500">Deposit due ({depositPercent}%)</dt>
                  <dd className="text-right font-medium text-[#2F151B]">{formatCurrency(depositDue, currency)}</dd>
                </div>
                <div className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-stone-500">Balance on collection</dt>
                  <dd className="text-right font-medium text-[#2F151B]">{formatCurrency(balanceDue, currency)}</dd>
                </div>
            </dl>
            <div className={cn("mt-4 flex items-center justify-between gap-3 rounded-md border p-3", estMargin >= 0 ? "bg-emerald-50/60 border-emerald-200" : "bg-amber-50/60 border-amber-200")}>
              <div className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] font-semibold text-stone-500">
                <TrendingUp className={cn("w-4 h-4", estMargin >= 0 ? "text-emerald-600" : "text-amber-600")} />
                Est. margin
              </div>
              <div className={cn("font-display font-semibold tabular-nums", estMargin >= 0 ? "text-emerald-700" : "text-amber-700")}>
                <AnimatedNumber value={estMargin} format="currency" currency={currency} duration={400} />
              </div>
            </div>
            <p className="mt-2 text-[11px] text-stone-400">Selling price − true cost (materials, labour, other costs and overhead).</p>
          </SectionCard>

          <details className="group rounded-xl border border-[#EEDFE3] bg-white clean-disclosure"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">Measurements on file<span aria-hidden="true" className="group-open:rotate-180">⌄</span></summary><div className="px-2 pb-2"><SectionCard>
            {latestMeasurement ? (
                  <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-xs">
                    {(["height", "bust", "waist", "hip", "shoulder", "backLength", "sleeve", "inseam"] as const).map((key) => {
                      const raw = (latestMeasurement as unknown as Record<string, number | null | undefined>)[key];
                      const cm = toCm(raw, latestMeasurement.unit);
                      return (
                        <div key={key}>
                          <dt className="text-stone-400">{FIELD_BY_KEY[key].label.replace(/ \(.*\)$/, "")}</dt>
                          <dd className="font-semibold tabular-nums text-[#2F151B]">{cm != null ? `${formatValue(cm, "cm")} cm` : "—"}</dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : (
                  <p className="text-xs text-stone-400">{customerId ? "None recorded yet." : "Select a customer to see their measurements."}</p>
                )}
            {latestMeasurement && (
              <p className="mt-3 text-[11px] text-stone-400">Last measured {formatDate(latestMeasurement.dateTaken)}</p>
            )}
          </SectionCard></div></details>

          {!embedded && saveActions}
        </aside>
      </div>
      {embedded && (
        <div className="sticky bottom-[calc(-1*max(1.5rem,env(safe-area-inset-bottom)))] z-10 -mx-4 mt-5 border-t border-[#EEDFE3] bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
          {saveActions}
        </div>
      )}
    </div>
  );
}
