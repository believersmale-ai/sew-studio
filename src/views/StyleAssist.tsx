"use client";

import * as React from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Sparkles,
  ArrowLeft,
  Check,
  X,
  Loader2,
  Wand2,
  ShoppingBag,
  Star,
  Palette,
  Shirt,
  Scissors,
  ChevronDown,
  ShieldCheck,
  ImageIcon,
  FileText,
} from "lucide-react";

import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { EmptyState, SkeletonCard } from "@/components/atelier/EmptyState";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { StatusBadge } from "@/components/atelier/StatusBadge";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { api, apiGet, apiPost, apiPatch, apiErrorMessage } from "@/lib/api";
import { useNav } from "@/stores/nav";
import type {
  Customer,
  Order,
  MeasurementSet,
  CustomerFeedback,
  StyleConcept,
} from "@/lib/types";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { GarmentAudience } from "@/lib/style-assist-policy";

// ============================================================
// Types
// ============================================================

interface DesignRequest {
  garmentAudience: GarmentAudience;
  garmentType: string;
  occasion: string;
  desiredLook: string;
  season: string;
  budget: string;
  fabricAvailable: string;
  colourPreference: string;
  designerDirection: string;
}

interface ConceptDraft {
  tempId: string;
  originalRequest?: DesignRequest;
  originalConfidence?: DataConfidence;
  conceptName: string;
  silhouette?: string | null;
  neckline?: string | null;
  sleeveStyle?: string | null;
  length?: string | null;
  fabric?: string | null;
  colour?: string | null;
  detailing?: string | null;
  embellishment?: string | null;
  whyThisMayWork?: string | null;
  fitConsiderations?: string | null;
  matchPercent?: number | null;
  designDirection?: string | null;
  imageUrl?: string | null;
}

type DataConfidence = "Limited" | "Good" | "Complete";

interface CustomerDetail {
  customer: Customer;
  orders: Order[];
  measurements: MeasurementSet[];
  feedback: CustomerFeedback[];
  styleConcepts: StyleConcept[];
}

interface ConceptFields {
  originalRequest?: DesignRequest;
  garmentType?: string;
  id?: string;
  tempId?: string;
  conceptName: string;
  silhouette?: string | null;
  neckline?: string | null;
  sleeveStyle?: string | null;
  length?: string | null;
  fabric?: string | null;
  colour?: string | null;
  detailing?: string | null;
  embellishment?: string | null;
  whyThisMayWork?: string | null;
  fitConsiderations?: string | null;
  matchPercent?: number | null;
  designDirection?: string | null;
  imageUrl?: string | null;
  status?: string;
}

// ============================================================
// Constants
// ============================================================

const EMPTY_REQUEST: DesignRequest = {
  garmentAudience: "unspecified",
  garmentType: "",
  occasion: "",
  desiredLook: "",
  season: "",
  budget: "",
  fabricAvailable: "",
  colourPreference: "",
  designerDirection: "",
};

const GARMENT_AUDIENCES: Array<{value:GarmentAudience;label:string;example:string}> = [
  {value:"unspecified",label:"Any",example:"Evening gown, Agbada, suit…"},
  {value:"menswear",label:"Menswear",example:"Kaftan, Agbada, tailored suit…"},
  {value:"womenswear",label:"Womenswear",example:"Kaba and slit, dress, trouser suit…"},
  {value:"unisex",label:"Unisex",example:"Shirt, tunic, jacket, trousers…"},
];

// Keep the canonical garment type untouched. Retain an explicitly selected
// collection as a human-readable footer in the existing free-text design notes.
function savedDesignDirection(brief:DesignRequest,direction?:string|null):string|undefined {
  if(brief.garmentAudience==="unspecified")return direction??undefined;
  const label=GARMENT_AUDIENCES.find(x=>x.value===brief.garmentAudience)?.label;
  return [direction,label?"[Studio garment collection: "+label+"]":""].filter(Boolean).join("\n");
}
function conceptGarmentContext(concept:ConceptFields,request:DesignRequest):{garmentAudience:GarmentAudience;garmentType:string} {
  if(concept.originalRequest) return {garmentAudience:concept.originalRequest.garmentAudience,garmentType:concept.originalRequest.garmentType};
  if(typeof concept.garmentType==="string"){
    const note=concept.designDirection?.match(/(?:^|\n)\[Studio garment collection: (Menswear|Womenswear|Unisex)\]$/)?.[1];
    const audience=GARMENT_AUDIENCES.find(x=>x.label===note)?.value??"unspecified";
    return {garmentAudience:audience,garmentType:concept.garmentType};
  }
  return {garmentAudience:request.garmentAudience,garmentType:request.garmentType};
}

const SEASONS = [
  "Dry Season",
  "Harmattan",
  "Raining Season",
  "Festive",
  "Year-round",
];

const REJECT_REASONS = [
  "Too bold",
  "Wrong colour",
  "Wrong silhouette",
  "Over budget",
  "Too fitted",
  "Too loose",
  "Fabric unavailable",
  "Other",
];

// ============================================================
// Helpers
// ============================================================

function styleTimeout(ms:number):AbortSignal{
  if(typeof AbortSignal.timeout==="function") return AbortSignal.timeout(ms);
  const controller=new AbortController();
  setTimeout(()=>controller.abort(new DOMException("Request timed out","TimeoutError")),ms);
  return controller.signal;
}

function listToChips(s?: string | null): string[] {
  if (!s) return [];
  return s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function conceptKey(c: ConceptFields): string {
  return c.id ?? c.tempId ?? "";
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");
}

// ============================================================
// Main view
// ============================================================

export default function StyleAssist() {
  const { selectedId, go } = useNav();

  if (!selectedId) {
    return <CustomerPicker onPick={(id) => go("style-assist", { id })} />;
  }

  return <StyleAssistForCustomer key={selectedId} customerId={selectedId} />;
}

// ============================================================
// Customer Picker — premium centered
// ============================================================

function CustomerPicker({ onPick }: { onPick: (id: string) => void }) {
  const [search,setSearch]=useState("");
  const { data: customers, isLoading, isError, refetch } = useQuery<Customer[]>({
    queryKey: ["customers"],
    queryFn: () => apiGet<Customer[]>("/api/customers"),
  });

  return (
    <div className="p-3 sm:p-5 lg:p-7 max-w-[1300px] mx-auto w-full min-w-0">
      <PageHeader
        eyebrow="Design Studio"
        eyebrowIcon={Sparkles}
        title="Style assist"
        subtitle="Generate bespoke concepts, visualize them, and convert to orders."
      />

      <div className="flex items-start justify-center">
        <div className="w-full max-w-lg">
          <SectionCard bodyClassName="p-0 overflow-hidden">
            <div className="border-b border-[#E4DEDD] pb-4">
              <h2 className="text-base font-semibold">Choose a customer</h2>
              <p className="mt-1 text-sm text-stone-600">Use the garment brief to create concepts. Review the customer’s measurements separately.</p>
            </div>

            {/* Picker body */}
            <div className="py-4 space-y-3">
              <Label className="text-sm text-stone-700 font-medium">
                Select customer
              </Label>
              <Input aria-label="Search customers" placeholder="Search by customer name" value={search} onChange={e=>setSearch(e.target.value)}/>
              <Select onValueChange={onPick} disabled={isLoading || isError}>
                <SelectTrigger aria-label="Choose a customer" className="w-full h-11 rounded-md text-sm">
                  <SelectValue
                    placeholder={
                      isError
                        ? "Could not load customers"
                        : isLoading
                        ? "Loading customers…"
                        : "Choose a customer…"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {customers?.filter(c=>c.name.toLowerCase().includes(search.trim().toLowerCase())).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      <span className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#800020]/10 text-[#800020] text-[11px] font-semibold inline-flex items-center justify-center">
                          {initials(c.name)}
                        </span>
                        {c.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isError && (
                <p className="text-xs text-red-600">
                  We couldn&apos;t reach the customer list. <button type="button" className="underline" onClick={()=>void refetch()}>Retry</button>
                </p>
              )}

            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Style Assist for a selected customer
// ============================================================

function StyleAssistForCustomer({ customerId }: { customerId: string }) {
  const { go } = useNav();

  const { data, isLoading, isError, refetch } = useQuery<CustomerDetail>({
    queryKey: ["customer", customerId],
    queryFn: () => apiGet<CustomerDetail>(`/api/customers/${customerId}`),
  });

  // local UI state
  const usage = useQuery<{plan:string;textProvider:string|null;imageProvider:string|null;period:string;imagePeriod:string;textReady:boolean;imageReady:boolean;textRemaining:number;imageRemaining:number}>({
    queryKey:["style-assist-status",customerId],queryFn:()=>apiGet("/api/style-assist/status"),retry:false,staleTime:0,
  });
  const [consent,setConsent]=useState(false);
  const [source,setSource]=useState<"guide"|"ai"|null>(null);
  const [request, setRequest] = useState<DesignRequest>(EMPTY_REQUEST);
  const [drafts, setDrafts] = useState<ConceptDraft[]>([]);
  const [dataConfidence, setDataConfidence] = useState<DataConfidence | null>(
    null
  );
  const [confidenceNote, setConfidenceNote] = useState<string>("");
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [visualizingKeys, setVisualizingKeys] = useState<Set<string>>(
    new Set()
  );
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const customer = data?.customer;
  const measurements = data?.measurements ?? [];
  const orders = data?.orders ?? [];
  const feedback = data?.feedback ?? [];
  const savedConcepts = (data?.styleConcepts ?? []).filter(
    (c) => c.status !== "Rejected"
  );

  const latestSet = measurements
    .slice()
    .sort(
      (a, b) =>
        new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime()
    )[0];

  // ---------- generate ----------
  const handleGenerate = async (mode:"guide"|"ai") => {
    if(mode==="ai" && (!consent || !usage.data?.textRemaining)) return;
    if (generating || savingKey || visualizingKeys.size) return;
    if (request.budget.trim() && (!Number.isFinite(Number(request.budget)) || Number(request.budget)<0)) { toast.error("Enter a valid non-negative budget."); return; }
    if (!request.garmentType.trim()) {
      toast.error("Please specify a garment type.");
      return;
    }
    if (drafts.length && !window.confirm("Replace unsaved concepts with a new generation?")) return;
    const originalRequest={...request};
    setGenerationError("");
    setGenerating(true);
    try {
      const payload = {
        customerId,mode,consent,
        request: {
          ...request,
          budget: request.budget ? Number(request.budget) : undefined,
        },
      };
      const res = await api<{
        source:"guide"|"ai";
        dataConfidence: DataConfidence;
        confidenceNote: string;
        concepts: Omit<ConceptDraft, "tempId">[];
      }>("/api/style-assist/generate", {method:"POST",body:JSON.stringify(payload),signal:styleTimeout(60_000)});

      setSource(res.source);
      setDataConfidence(res.dataConfidence);
      setConfidenceNote(res.confidenceNote ?? "");
      const newDrafts: ConceptDraft[] = (res.concepts ?? []).map((c, i) => ({
        ...c,
        tempId: `draft-${Date.now()}-${i}`,
        originalRequest,
        originalConfidence: res.dataConfidence,
      }));
      setDrafts(newDrafts);
      toast.success(
        `Generated ${newDrafts.length} concept${
          newDrafts.length === 1 ? "" : "s"
        }.`,
        { description: res.confidenceNote || undefined }
      );
    } catch (e) {
      setGenerationError(apiErrorMessage(e));
      toast.error("Could not generate concepts.", {
        description: apiErrorMessage(e),
      });
    } finally {
      setGenerating(false);
      void usage.refetch();
    }
  };

  // ---------- visualize ----------
  const handleVisualize = async (concept: ConceptFields) => {
    const key = conceptKey(concept);
    if (!key || generating || savingKey || visualizingKeys.size || !consent || !usage.data?.imageRemaining) return;
    setVisualizingKeys((prev) => new Set(prev).add(key));
    try {
      const res = await api<{ imageUrl: string }>(
        "/api/style-assist/visualize",
        {method:"POST",signal:styleTimeout(70_000),body:JSON.stringify({consent,
          concept: {conceptName:concept.conceptName,silhouette:concept.silhouette??"",fabric:concept.fabric??"",
            colour:concept.colour??"",neckline:concept.neckline??"",sleeveStyle:concept.sleeveStyle??"",
            length:concept.length??"",embellishment:concept.embellishment??"",...conceptGarmentContext(concept,request)}
        })}
      );
      const imageUrl = res.imageUrl;
      if (!imageUrl) throw new Error("No concept image was returned.");

      if (concept.id) {
        await apiPatch<StyleConcept>(`/api/style-concepts/${concept.id}`, {
          imageUrl,
        });
        await refetch();
      } else if (concept.tempId) {
        setDrafts((prev) =>
          prev.map((d) =>
            d.tempId === concept.tempId ? { ...d, imageUrl } : d
          )
        );
      }
      toast.success("Concept visualized.");
    } catch (e) {
      toast.error("Could not visualize concept.", {
        description: apiErrorMessage(e),
      });
    } finally {
      void usage.refetch();
      setVisualizingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  // ---------- save (approve / reject) ----------
  const buildSavePayload = (
    draft: ConceptDraft,
    status: "Approved" | "Rejected",
    rejectionReason?: string
  ) => ({
    customerId,
    garmentType: (draft.originalRequest ?? request).garmentType,
    occasion: (draft.originalRequest ?? request).occasion || undefined,
    desiredLook: (draft.originalRequest ?? request).desiredLook || undefined,
    season: (draft.originalRequest ?? request).season || undefined,
    budget: (draft.originalRequest ?? request).budget ? Number((draft.originalRequest ?? request).budget) : undefined,
    colourPreference: (draft.originalRequest ?? request).colourPreference || undefined,
    fabricAvailable: (draft.originalRequest ?? request).fabricAvailable || undefined,
    designerDirection: (draft.originalRequest ?? request).designerDirection || undefined,
    conceptName: draft.conceptName,
    silhouette: draft.silhouette,
    neckline: draft.neckline,
    sleeveStyle: draft.sleeveStyle,
    length: draft.length,
    fabric: draft.fabric,
    colour: draft.colour,
    detailing: draft.detailing,
    embellishment: draft.embellishment,
    whyThisMayWork: draft.whyThisMayWork,
    fitConsiderations: draft.fitConsiderations,
    matchPercent: draft.matchPercent,
    designDirection: savedDesignDirection(draft.originalRequest ?? request,draft.designDirection),
    imageUrl: draft.imageUrl,
    status,
    rejectionReason,
    dataConfidence: draft.originalConfidence ?? dataConfidence ?? undefined,
  });

  const handleApprove = async (draft: ConceptDraft) => {
    if (savingKey || generating || visualizingKeys.has(draft.tempId)) return;
    setSavingKey(draft.tempId);
    try {
      await apiPost<StyleConcept>(
        "/api/style-concepts",
        buildSavePayload(draft, "Approved")
      );
      setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId));
      await refetch();
      toast.success("Concept approved and saved.", {
        description: draft.conceptName,
      });
    } catch (e) {
      toast.error("Could not save concept.", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleReject = async (draft: ConceptDraft, reason: string) => {
    if (savingKey || generating || visualizingKeys.has(draft.tempId)) return;
    setSavingKey(draft.tempId);
    try {
      await apiPost<StyleConcept>(
        "/api/style-concepts",
        buildSavePayload(draft, "Rejected", reason)
      );
      setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId));
      await refetch();
      toast.success("Concept dismissed.", {
        description: reason,
      });
    } catch (e) {
      toast.error("Could not save dismissal.", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSavingKey(null);
    }
  };

  // ---------- convert to order ----------
  const handleConvert = (concept: ConceptFields) => {
    const garment = [
      concept.conceptName,
      concept.silhouette,
      concept.fabric,
      concept.colour,
    ]
      .filter(Boolean)
      .join(" — ");
    go("new-order", { params: { customerId, garment } });
    toast.success("Opening new order with concept details…");
  };

  // ---------- render ----------

  if (isLoading) {
    return (
      <div className="p-3 sm:p-5 lg:p-7 max-w-[1300px] mx-auto w-full min-w-0">
        <PageHeader
          eyebrow="Design Studio"
          eyebrowIcon={Sparkles}
          title="Style assist"
          subtitle="Loading the customer profile…"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <SkeletonCard className="h-[520px]" />
          <div className="lg:col-span-2 space-y-5">
            <SkeletonCard className="h-72" />
            <SkeletonCard className="h-80" />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !customer) {
    return (
      <div className="p-3 sm:p-5 lg:p-7 max-w-[1300px] mx-auto w-full min-w-0">
        <PageHeader
          eyebrow="Design Studio"
          eyebrowIcon={Sparkles}
          title="Style assist"
        />
        <SectionCard title="Could not load customer">
          <EmptyState
            icon={Sparkles}
            title="We couldn't load this customer's profile"
            description="Please try again or pick another customer."
            action={
              <PremiumButton variant="outline" onClick={() => refetch()}>
                Retry
              </PremiumButton>
            }
          />
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-5 lg:p-7 max-w-[1300px] mx-auto w-full min-w-0">
      {/* Back link */}
      <button
        onClick={() => go("customer", { id: customerId })}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-[#800020] mb-1 transition group break-words text-left"
      >
        <ArrowLeft className="w-4 h-4 shrink-0 group-hover:-translate-x-0.5 transition-transform" />{" "}
        Back to {customer.name}
      </button>

      <div className="rounded-lg border border-[#ECDFD3] bg-[#FCF8F4] p-2.5 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#30161E]">Design studio</h2>
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[#612139] border border-[#EAD8DD]">
            <span className="size-2 rounded-full bg-current" aria-hidden="true" />
            {usage.isLoading ? "Checking AI" : usage.data?.textReady || usage.data?.imageReady ? "AI available" : "Free style guide"}
          </span>
        </div>
        <ol aria-label="Style Assist workflow" data-keep-cols className="mt-2 grid grid-cols-3 gap-1 rounded-md bg-white border border-[#EADCD3] p-1 text-xs text-stone-700">
          {["Brief","Concepts","Review"].map((step,i)=><li key={step} aria-current={(drafts.length?1:savedConcepts.length?2:0)===i?"step":undefined} className={cn("min-w-0 flex items-center justify-center gap-1 rounded-md py-1.5 text-center", (drafts.length?1:savedConcepts.length?2:0)===i && "bg-[#800020] text-white font-semibold")}>
            <span className="font-semibold" aria-hidden="true">{String(i+1).padStart(2,"0")}</span>{step}
          </li>)}
        </ol>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2.5fr)] gap-3 lg:gap-5 items-start">
        <aside className="min-w-0">
          <div className="rounded-xl bg-white border border-[#EAD8DD] p-2.5 sm:p-4">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#F4E8EA] text-[#800020] font-semibold">{initials(customer.name)}</span>
              <div className="min-w-0">
                 <p className="text-xs font-medium text-stone-600">Selected customer</p>
                 <h3 className="font-semibold text-[#30161E] break-words">{customer.name}</h3>
                 <p className="text-xs text-stone-600">{latestSet?"Measurements on file":"No measurements on file"} · {orders.length} order{orders.length===1?"":"s"}</p>
              </div>
            </div>
            <details className="group mt-2">
              <summary className="flex min-h-11 list-none cursor-pointer items-center justify-between gap-2 border-t border-[#EAD8DD] text-sm font-medium text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">Customer style reference <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"/></summary>
              <p className="text-xs leading-relaxed text-stone-700 mb-2">Studio reference only. Measurements and personal details stay separate from the AI brief.</p>
              <CustomerStyleProfile customer={customer} latestSet={latestSet} orders={orders} feedback={feedback} dataConfidence={dataConfidence} confidenceNote={confidenceNote} />
            </details>
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <DesignRequestForm
            value={request}
            onChange={setRequest}
            onGenerate={handleGenerate}
            generating={generating}
            consent={consent}
            onConsent={setConsent}
            usage={usage.data}
            usageLoading={usage.isLoading}
            generationError={generationError}
          />

          <section aria-label="Concepts and review" className="space-y-4">
            <div className="flex items-center gap-2"><span className="flex size-8 shrink-0 items-center justify-center bg-[#F5E9EB] rounded-full text-sm text-[#800020] font-semibold">02</span><div><h2 className="font-semibold text-[#30161E]">Concepts & review</h2><p className="text-xs text-stone-700">Inspiration, not sewing patterns.</p></div></div>
          {/* Skeleton loaders while generating */}
          {generating && drafts.length === 0 && (
            <div role="status" aria-live="polite" className="rounded-xl border border-[#EAD8DD] p-4 bg-white">
              <p className="flex items-center gap-2 text-sm font-semibold text-[#800020]"><Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none"/> Generating concepts…</p>
              <p className="mt-1 text-sm text-stone-700">Your brief stays here while the response is prepared.</p>
              <div aria-hidden="true" className="mt-3"><ConceptSkeleton /></div>
            </div>
          )}

          {/* Empty state */}
          {drafts.length === 0 &&
            savedConcepts.length === 0 &&
            !generating && (
              <SectionCard>
                <EmptyState
                  icon={Sparkles}
                  title="No concepts yet"
                  description="Generate concepts to begin."
                />
              </SectionCard>
            )}

          {/* Drafts */}
          {drafts.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                
                <span className="text-sm text-[#612139] font-semibold" role="status">
                  {source==="guide"?"Style guide (not AI-generated)":"AI concepts"} · {drafts.length}
                </span>
                <Separator className="flex-1" />
              </div>
              {drafts.map((draft, idx) => (
                <div
                  key={draft.tempId}
                  className="animate-fade-in-up"
                  style={{ animationDelay: `${idx * 80}ms` }}
                >
                  <ConceptCard
                    concept={draft}
                    isDraft
                    onApprove={() => handleApprove(draft)}
                    onReject={(reason) => handleReject(draft, reason)}
                    onVisualize={() => handleVisualize(draft)}
                    onConvert={() => handleConvert(draft)}
                    visualizing={visualizingKeys.has(draft.tempId)}
                    canVisualize={consent && Boolean(usage.data?.imageRemaining) && !visualizingKeys.size}
                    saving={!!savingKey || generating}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Saved concepts */}
          {savedConcepts.length > 0 && (
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-2 px-1">
                <Star className="w-3.5 h-3.5 text-[#800020]" />
                <span className="text-sm text-[#612139] font-semibold">
                  Saved Concepts · {savedConcepts.length}
                </span>
                <Separator className="flex-1" />
              </div>
              {savedConcepts.map((concept, idx) => (
                <div
                  key={concept.id}
                  className="animate-fade-in-up"
                  style={{ animationDelay: `${idx * 80}ms` }}
                >
                  <ConceptCard
                    concept={concept}
                    isDraft={false}
                    onVisualize={() => handleVisualize(concept)}
                    onConvert={() => handleConvert(concept)}
                    visualizing={visualizingKeys.has(concept.id)}
                    canVisualize={consent && Boolean(usage.data?.imageRemaining) && !visualizingKeys.size}
                    saving={false}
                  />
                </div>
              ))}
            </div>
          )}
          </section>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Customer Style Profile (premium left rail)
// ============================================================

function CustomerStyleProfile({
  customer,
  latestSet,
  orders,
  feedback,
  dataConfidence,
  confidenceNote,
}: {
  customer: Customer;
  latestSet?: MeasurementSet;
  orders: Order[];
  feedback: CustomerFeedback[];
  dataConfidence: DataConfidence | null;
  confidenceNote: string;
}) {
  const styleChips = listToChips(customer.preferredStyles);
  const colorChips = listToChips(customer.favouriteColours);
  const avoidChips = listToChips(customer.coloursToAvoid);
  const fabricChips = listToChips(customer.favouriteFabrics);
  const recentOrders = orders.slice(0, 3);
  const recentFeedback = feedback.slice(0, 2);

  const confidenceConfig: Record<
    DataConfidence,
    { color: string; dot: string; ring: string }
  > = {
    Limited: {
      color: "text-amber-700 bg-amber-50 border-amber-200",
      dot: "bg-amber-500",
      ring: "ring-amber-200",
    },
    Good: {
      color: "text-sky-700 bg-sky-50 border-sky-200",
      dot: "bg-sky-500",
      ring: "ring-sky-200",
    },
    Complete: {
      color: "text-emerald-700 bg-emerald-50 border-emerald-200",
      dot: "bg-emerald-500",
      ring: "ring-emerald-200",
    },
  };

  return (
    <SectionCard bodyClassName="p-0">
      <div className="space-y-3">
        {/* Preferred styles */}
        {styleChips.length > 0 && (
          <div>
            <SectionLabel>Preferred Styles</SectionLabel>
            <div className="flex flex-wrap gap-1.5">
              {styleChips.map((s) => (
                <span
                  key={s}
                  className="rounded-md bg-[#800020]/8 text-[#800020] px-2 py-1 text-xs font-medium"
                >
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Definition grid */}
        <div className="grid grid-cols-2 gap-3">
          <DefCell
            label="Favourite Colours"
            value={
              colorChips.length > 0 ? colorChips.join(", ") : "—"
            }
          />
          <DefCell
            label="Colours to Avoid"
            value={
              avoidChips.length > 0 ? avoidChips.join(", ") : "—"
            }
            accent="avoid"
          />
          <DefCell
            label="Favourite Fabrics"
            value={
              fabricChips.length > 0 ? fabricChips.join(", ") : "—"
            }
          />
          <DefCell
            label="Preferred Fit"
            value={customer.preferredFit || "—"}
          />
        </div>

        {/* Design preferences + style notes */}
        {(customer.designPreferences || customer.styleNotes) && (
          <div className="space-y-2.5">
            {customer.designPreferences && (
              <TintedNote
                label="Design preferences"
                value={customer.designPreferences}
              />
            )}
            {customer.styleNotes && (
              <TintedNote
                label="Style notes"
                value={customer.styleNotes}
                subtle
              />
            )}
          </div>
        )}

        <Separator />

        {/* Latest measurements */}
        <div>
          <SectionLabel>Latest Measurements</SectionLabel>
          {latestSet ? (
            <div className="grid grid-cols-2 gap-2">
              <MeasureCell
                label="Bust"
                value={latestSet.bust}
                unit={latestSet.unit}
              />
              <MeasureCell
                label="Waist"
                value={latestSet.waist}
                unit={latestSet.unit}
              />
              <MeasureCell
                label="Hip"
                value={latestSet.hip}
                unit={latestSet.unit}
              />
              <MeasureCell
                label="Height"
                value={customer.height ?? null}
                unit="cm"
              />
              <p className="col-span-2 text-[11px] text-stone-400 mt-1">
                Taken {shortDate(latestSet.dateTaken)}
              </p>
            </div>
          ) : (
            <p className="text-sm text-stone-400">No measurements on file.</p>
          )}
        </div>

        <Separator />

        {/* Previous orders */}
        <div>
          <SectionLabel>
            Previous Orders · {orders.length}
          </SectionLabel>
          {recentOrders.length > 0 ? (
            <ul className="space-y-2">
              {recentOrders.map((o) => (
                <li
                  key={o.id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="text-[#2F151B] truncate text-[13px]">
                    {o.garmentDesign}
                  </span>
                  <StatusBadge status={o.status} className="shrink-0" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-400">No previous orders.</p>
          )}
        </div>

        {/* Recent feedback */}
        {recentFeedback.length > 0 && (
          <>
            <Separator />
            <div>
              <SectionLabel>Recent Feedback</SectionLabel>
              <ul className="space-y-2.5">
                {recentFeedback.map((f) => (
                  <li key={f.id} className="text-sm">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="inline-flex items-center gap-0.5">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={cn(
                              "w-3 h-3",
                              i < f.rating
                                ? "text-[#800020] fill-[#800020]"
                                : "text-stone-300"
                            )}
                          />
                        ))}
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {f.type}
                      </span>
                    </div>
                    {f.feedback && (
                      <p className="text-stone-600 text-xs leading-relaxed italic">
                        &ldquo;{f.feedback}&rdquo;
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {/* Data confidence (after first generation) */}
        {dataConfidence && (
          <>
            <Separator />
            <div>
              <SectionLabel>Data Confidence</SectionLabel>
              <div
                className={cn(
                  "inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border",
                  confidenceConfig[dataConfidence].color
                )}
              >
                <span
                  className={cn(
                    "w-1.5 h-1.5 rounded-full ring-2",
                    confidenceConfig[dataConfidence].dot,
                    confidenceConfig[dataConfidence].ring
                  )}
                />
                {dataConfidence}
              </div>
              {confidenceNote && (
                <p className="text-xs text-stone-500 mt-2 leading-relaxed">
                  {confidenceNote}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </SectionCard>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs text-stone-700 font-semibold mb-1.5">
      {children}
    </p>
  );
}

function DefCell({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "avoid";
}) {
  return (
    <div className="rounded-md bg-[#FCF8F9] border border-[#EEDFE3] p-2.5">
      <p
        className={cn(
          "text-xs font-semibold mb-1",
          accent === "avoid" ? "text-orange-800" : "text-stone-700"
        )}
      >
        {label}
      </p>
      <p className="text-[13px] text-[#2F151B] leading-snug break-words">
        {value}
      </p>
    </div>
  );
}

function MeasureCell({
  label,
  value,
  unit,
}: {
  label: string;
  value?: number | null;
  unit: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-2 py-1.5 rounded-md bg-white border border-[#EEDFE3] clean-surface">
      <span className="text-[11px] text-stone-400 font-semibold">
        {label}
      </span>
      <span className="text-sm font-semibold text-[#2F151B] tabular-nums">
        {value != null ? `${value} ${unit}` : "—"}
      </span>
    </div>
  );
}

function TintedNote({
  label,
  value,
  subtle,
}: {
  label: string;
  value: string;
  subtle?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-md border-l-2 pl-3 py-1.5",
        subtle
          ? "bg-stone-50 border-stone-300"
          : "bg-[#800020]/4 border-[#800020]/30"
      )}
    >
      <p className="text-[11px] text-stone-500 font-semibold mb-0.5">
        {label}
      </p>
      <p className="text-xs text-[#2F151B] leading-relaxed">{value}</p>
    </div>
  );
}

// ============================================================
// Design Request Form (premium)
// ============================================================

function DesignRequestForm({
  value,
  onChange,
  onGenerate,
  generating,consent,onConsent,usage,usageLoading,generationError,
}: {
  value: DesignRequest;
  onChange: (v: DesignRequest) => void;
  onGenerate: (mode:"guide"|"ai") => void;
  generating: boolean;
  consent: boolean;
  onConsent: (value:boolean)=>void;
  usage?: {period:string;imagePeriod:string;textProvider:string|null;imageProvider:string|null;textReady:boolean;imageReady:boolean;textRemaining:number;imageRemaining:number};
  usageLoading:boolean;
  generationError:string;
}) {
  const set = <K extends keyof DesignRequest>(
    k: K,
    v: DesignRequest[K]
  ) => onChange({ ...value, [k]: v });

  return (
    <SectionCard
      className="rounded-xl border border-[#EAD8DD] px-3 sm:px-4 py-2"
    >
      <div className="flex items-center gap-2 mb-3"><span className="flex size-8 shrink-0 items-center justify-center bg-[#F5E9EB] rounded-full text-sm text-[#800020] font-semibold">01</span><div><h2 className="font-semibold text-[#30161E]">Garment brief</h2><p className="text-xs text-stone-700">Only garment type is required.</p></div></div>
      <fieldset className="mb-3 min-w-0">
        <legend className="text-sm font-semibold text-[#30161E] mb-1.5">Garment collection <span className="font-normal text-xs text-stone-600">(optional)</span></legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" data-keep-cols>
          {GARMENT_AUDIENCES.map(option=><button key={option.value} type="button" aria-pressed={value.garmentAudience===option.value} onClick={()=>set("garmentAudience",option.value)}
            className={cn("min-h-11 min-w-0 break-words rounded-lg border px-2 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]",value.garmentAudience===option.value?"bg-[#800020] border-[#800020] text-white":"bg-white border-[#E4D3D7] text-[#612139] hover:bg-[#FCF8F9]")}>{option.label}</button>)}
        </div>
        <p className="text-xs text-stone-700 mt-1.5">Clothing collection only, not customer gender.</p>
      </fieldset>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3">
        <Field
          id="sa-garment"
          label="Garment Type"
          required
        >
          <Input
            id="sa-garment"
            aria-required="true"
            className="rounded-lg min-h-11"
            placeholder={GARMENT_AUDIENCES.find(x=>x.value===value.garmentAudience)?.example ?? GARMENT_AUDIENCES[0].example}
            value={value.garmentType}
            onChange={(e) => set("garmentType", e.target.value)}
          />
        </Field>

        <Field id="sa-occasion" label="Occasion">
          <Input
            id="sa-occasion"
            className="rounded-lg min-h-11"
            placeholder="Wedding, work event…"
            value={value.occasion}
            onChange={(e) => set("occasion", e.target.value)}
          />
        </Field>

        <Field id="sa-look" label="Desired Look">
          <Input
            id="sa-look"
            className="rounded-lg min-h-11"
            placeholder="Elegant, dramatic…"
            value={value.desiredLook}
            onChange={(e) => set("desiredLook", e.target.value)}
          />
        </Field>

      </div>

      <details className="group mt-3 rounded-lg border border-[#EAD8DD] bg-white px-3">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 list-none text-sm font-medium text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">More garment details <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180"/></summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3 pb-3">
          <p className="sm:col-span-2 text-xs text-stone-700">All garment types remain available for every collection.</p>
        <Field id="sa-season" label="Season">
          <Select
            value={value.season}
            onValueChange={(v) => set("season", v)}
          >
            <SelectTrigger id="sa-season" className="w-full rounded-lg min-h-11">
              <SelectValue placeholder="Select season" />
            </SelectTrigger>
            <SelectContent>
              {SEASONS.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field id="sa-budget" label="Budget (GHS)">
          <Input
            id="sa-budget"
            type="number"
            min={0}
            step="0.01"
            className="rounded-lg min-h-11 tabular-nums"
            placeholder="e.g. 2500"
            value={value.budget}
            onChange={(e) => set("budget", e.target.value)}
          />
        </Field>

        <Field id="sa-fabric" label="Fabric Available">
          <Input
            id="sa-fabric"
            className="rounded-lg min-h-11"
            placeholder="Italian lace, silk…"
            value={value.fabricAvailable}
            onChange={(e) => set("fabricAvailable", e.target.value)}
          />
        </Field>

        <div className="sm:col-span-2">
          <Field id="sa-colour" label="Colour Preference">
            <Input
              id="sa-colour"
              className="rounded-lg min-h-11"
              placeholder="e.g. Burgundy"
              value={value.colourPreference}
              onChange={(e) => set("colourPreference", e.target.value)}
            />
          </Field>
        </div>

        <div className="sm:col-span-2">
          <Field id="sa-direction" label="Designer Direction">
            <Textarea
              id="sa-direction"
              rows={3}
              className="rounded-lg resize-y min-h-20"
              placeholder="e.g. relaxed fit, African print"
              value={value.designerDirection}
              onChange={(e) => set("designerDirection", e.target.value)}
            />
          </Field>
        </div>
        </div>
      </details>

      <div className="space-y-2.5 mt-3 pt-3 border-t border-[#EEDFE3]">
        <div className="rounded-lg bg-[#FCF8F4] border border-[#ECDFD3] p-3">
          <h3 className="text-sm font-semibold text-[#30161E]">AI allowance</h3>
          {usage ? <div className="grid grid-cols-2 gap-2 mt-2" role="status" aria-live="polite">
            <div className="min-w-0 rounded-md border border-[#ECDFD3] bg-white p-2"><p className="flex items-center gap-1 text-xs text-stone-700"><FileText aria-hidden="true" className="size-3 shrink-0"/> Concepts</p><p className="text-xl leading-tight text-[#800020] font-semibold tabular-nums">{usage.textRemaining}</p><p className="text-xs break-words text-stone-700">Remaining · {usage.period}</p></div>
            <div className="min-w-0 rounded-md border border-[#ECDFD3] bg-white p-2"><p className="flex items-center gap-1 text-xs text-stone-700"><ImageIcon aria-hidden="true" className="size-3 shrink-0"/> Sketches</p><p className="text-xl leading-tight text-[#800020] font-semibold tabular-nums">{usage.imageRemaining}</p><p className="text-xs break-words text-stone-700">Remaining · {usage.imagePeriod}</p></div>
          </div> : <p role="status" className="mt-1 text-sm text-stone-700">{usageLoading?"Checking AI availability…":"AI allowance unavailable."}</p>}
          <details className="group mt-1">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 list-none text-xs font-medium text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">Allowance details <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180"/></summary>
            <p className="text-xs text-stone-700 leading-relaxed pb-1">Shared daily limits apply. Unused trial sketches do not roll over. Each sketch request uses one allowance, including uncertain provider failures.</p>
          </details>
          {!usage?.imageReady && !usageLoading && <p className="mt-2 text-xs font-medium text-[#800020]">AI sketches are not connected. Ask the platform administrator.</p>}
        </div>
        <div className="rounded-lg border border-[#EAD8DD] p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#30161E]"><ShieldCheck aria-hidden="true" className="size-4 text-[#800020]"/> AI privacy & permission</h3>
          <p className="mt-1 text-xs text-stone-700 leading-relaxed">Only non-identifying garment descriptions go to AI. No names, contact details, sensitive notes or measurements.</p>
          <details className="group mt-1">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 list-none text-xs font-medium text-[#800020] [&::-webkit-details-marker]:hidden">AI providers and data use <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180"/></summary>
            <p className="text-xs text-stone-700 leading-relaxed pb-2">Only the non-identifying garment brief or selected garment description is sent. Concepts: {usage?.textProvider??"the selected provider"}. Sketches: {usage?.imageProvider??"the selected provider"}. Confirm that the customer has agreed to this use.</p>
          </details>
          <label className="flex items-start min-h-11 gap-2 text-sm leading-snug text-[#30161E] cursor-pointer rounded-md bg-[#FCF8F9] p-2">
            <input type="checkbox" checked={consent} onChange={e=>onConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#800020]" />
            I have customer permission to send this non-identifying garment description to AI.
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <PremiumButton onClick={()=>onGenerate("ai")} loading={generating} disabled={generating || !consent || !usage?.textRemaining || !value.garmentType.trim()} size="lg"><Sparkles aria-hidden="true" className="size-4 shrink-0"/> Generate AI concepts</PremiumButton>
          <PremiumButton onClick={()=>onGenerate("guide")} disabled={generating || !value.garmentType.trim()} variant="outline">Free style guide (not AI)</PremiumButton>
        </div>
        <p className="text-xs text-stone-700">Free guide: no external AI or allowance used.</p>
        {generationError && <div role="alert" className="rounded-lg border border-[#E8B6B6] bg-[#FFF6F5] p-3 text-sm text-[#8A2020]"><p className="font-semibold">Could not generate concepts</p><p className="mt-1">{generationError} Your brief is still here. You can retry or use the free style guide.</p></div>}
        {!value.garmentType.trim() && <p className="text-xs text-stone-700">Enter a garment type to begin.</p>}
        {value.garmentType.trim() && !consent && <p className="text-xs text-stone-700">Confirm permission to enable AI, or use the free guide.</p>}
      </div>
    </SectionCard>
  );
}

function Field({
  id,
  label,
  required,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label
        htmlFor={id}
        className="text-sm text-[#30161E] font-medium"
      >
        {label}
        {required && <span className="text-[#800020] ml-0.5">*</span>}
      </Label>
      {children}
    </div>
  );
}

// ============================================================
// Concept Card — premium lookbook style
// ============================================================

function ConceptCard({
  concept,
  isDraft,
  onApprove,
  onReject,
  onVisualize,
  onConvert,
  visualizing,
  canVisualize,
  saving,
}: {
  concept: ConceptFields;
  isDraft: boolean;
  onApprove?: () => void;
  onReject?: (reason: string) => void;
  onVisualize: () => void;
  onConvert: () => void;
  visualizing: boolean;
  canVisualize:boolean;
  saving: boolean;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [imageLoaded, setImageLoaded] = useState(false);

  const status = concept.status;
  const showStatusBadge = !isDraft && !!status && status !== "Suggested";

  const specs = [
    {
      label: "Silhouette",
      value: concept.silhouette,
      icon: Shirt,
    },
    { label: "Neckline", value: concept.neckline, icon: null },
    { label: "Sleeve", value: concept.sleeveStyle, icon: null },
    { label: "Length", value: concept.length, icon: null },
    {
      label: "Fabric",
      value: concept.fabric,
      icon: Scissors,
    },
    {
      label: "Colour",
      value: concept.colour,
      icon: Palette,
    },
    { label: "Detailing", value: concept.detailing, icon: null },
    { label: "Embellishment", value: concept.embellishment, icon: null },
  ].filter((s) => s.value);

  return (
    <div className="rounded-xl border border-[#EEDFE3] bg-white overflow-hidden">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-2 px-3 sm:px-4 py-3 border-b border-[#EEDFE3]">
        <div className="flex-1 min-w-0">
          <h4
            className="font-sans font-semibold text-[#2F151B] leading-snug break-words"
            style={{ fontSize: "clamp(18px, 2vw, 22px)" }}
          >
            {concept.conceptName}
          </h4>
          {showStatusBadge && (
            <div className="mt-2">
              <StatusBadge status={status!} />
            </div>
          )}
        </div>
        {concept.matchPercent != null && (
          <div className="relative shrink-0">
            {/* Burgundy gradient pill */}
            <div className="inline-flex items-center gap-1 text-xs font-semibold text-white px-2.5 py-1.5 rounded-full bg-[#800020]">
              
              {concept.matchPercent}% estimated match
            </div>
          </div>
        )}
      </div>

      <div className="p-3 sm:p-4 space-y-3">
        {/* Image area — premium lookbook frame */}
        <div className="relative">
          <div className={cn("relative bg-[#FCF8F4] rounded-lg overflow-hidden border border-[#ECDFD3]",concept.imageUrl||visualizing?"aspect-[2/3] max-w-[340px] mx-auto":"min-h-[118px]")}>
            {concept.imageUrl ? (
              <>
                {!imageLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 text-[#800020] animate-spin" />
                  </div>
                )}
                <img
                  src={concept.imageUrl}
                  alt={`Concept visualization for ${concept.conceptName}`}
                  className={cn(
                    "w-full h-full object-contain transition-opacity duration-500 motion-reduce:transition-none",
                    imageLoaded ? "opacity-100" : "opacity-0"
                  )}
                  style={{
                    boxShadow: "inset 0 0 60px rgba(15,23,42,0.08)",
                  }}
                  onLoad={() => setImageLoaded(true)}
                />
              </>
            ) : visualizing ? (
              // Shimmer + spinner overlay
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                <div className="absolute inset-0 shimmer opacity-50" />
                <div className="relative w-14 h-14 rounded-full bg-white/80 border border-[#800020]/20 backdrop-blur-sm flex items-center justify-center elevate-sm">
                  <Loader2 className="w-6 h-6 text-[#800020] animate-spin" />
                </div>
                <p className="relative text-[11px] text-[#800020] font-semibold">
                  Painting your concept…
                </p>
                <p className="relative text-[11px] text-stone-400 max-w-[200px] text-center">
                  Rendering a bespoke visualization
                </p>
              </div>
            ) : (
              // Empty visualize CTA
              <button
                type="button"
                onClick={onVisualize}
                disabled={!canVisualize}
                className="disabled:opacity-70 absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-1.5 px-2 group hover:bg-[#f5f0eb]/60 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#800020]"
                aria-label="Visualize concept"
              >
                <div className="size-8 rounded-full bg-white border border-[#800020]/30 flex items-center justify-center group-hover:bg-[#800020] group-hover:border-[#800020] transition">
                  <Wand2 className="w-5 h-5 text-[#800020] group-hover:text-white transition" />
                </div>
                <div className="text-center">
                  <p className="text-xs text-[#800020] font-semibold">
                    Create AI sketch
                  </p>
                  <p className="text-xs text-stone-700 max-w-[220px] mt-1 leading-snug">
                    {canVisualize?"Uses 1 sketch allowance":"Permission and sketch allowance required"}
                  </p>
                </div>
              </button>
            )}
          </div>

          {/* Decorative corner label */}
          {concept.imageUrl && (
            <div className="absolute top-2 left-2 px-2 py-1 rounded-full bg-white border border-[#EEDFE3] text-xs text-[#800020] font-semibold">
              AI Visual
            </div>
          )}
        </div>

        {concept.imageUrl && <p className="text-xs text-stone-700 text-center">AI visual · Design inspiration only, not a sewing-ready pattern.</p>}
        {/* Specs grid */}
        {specs.some(s=>["Silhouette","Fabric","Colour","Length"].includes(s.label)) && (
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2.5">
            {specs.filter(s=>["Silhouette","Fabric","Colour","Length"].includes(s.label)).map((s) => (
              <div key={s.label} className="min-w-0">
                <dt className="flex items-center gap-1 text-xs text-stone-700 font-semibold">
                  {s.icon && <s.icon className="w-2.5 h-2.5 text-[#800020]/60" />}
                  {s.label}
                </dt>
                <dd className="text-[13px] text-[#2F151B] mt-0.5 break-words leading-snug">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {(specs.some(s=>!["Silhouette","Fabric","Colour","Length"].includes(s.label)) || concept.whyThisMayWork || concept.fitConsiderations || concept.designDirection) && (
          <details className="group rounded-lg px-3 border border-[#EAD8DD]">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 list-none text-sm font-medium text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">Design & fit details <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180"/></summary>
            <div className="space-y-3 pb-3">
              {specs.some(s=>!["Silhouette","Fabric","Colour","Length"].includes(s.label)) && (
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2.5">
                  {specs.filter(s=>!["Silhouette","Fabric","Colour","Length"].includes(s.label)).map(s=>(
                    <div key={s.label} className="min-w-0"><dt className="text-xs text-stone-700 font-semibold">{s.label}</dt><dd className="text-[13px] text-[#2F151B] break-words leading-snug">{s.value}</dd></div>
                  ))}
                </dl>
              )}
        {/* Why this may work */}
        {concept.whyThisMayWork && (
          <div className="bg-[#800020]/4 border-l-2 border-[#800020]/30 pl-3 py-2 rounded-r-md">
            <p className="text-[11px] text-[#800020] font-semibold mb-1">
              Why this may work
            </p>
            <p className="text-[13px] text-[#2F151B] leading-relaxed">
              {concept.whyThisMayWork}
            </p>
          </div>
        )}

        {/* Fit considerations + Design direction */}
        {(concept.fitConsiderations || concept.designDirection) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {concept.fitConsiderations && (
              <div>
                <p className="flex items-center gap-1 text-xs text-stone-700 font-semibold mb-1">
                  <Scissors className="w-3 h-3 text-[#800020]/60" />
                  Fit Considerations
                </p>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {concept.fitConsiderations}
                </p>
              </div>
            )}
            {concept.designDirection && (
              <div>
                <p className="flex items-center gap-1 text-xs text-stone-700 font-semibold mb-1">
                  
                  Design Direction
                </p>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {concept.designDirection}
                </p>
              </div>
            )}
          </div>
        )}

            </div>
          </details>
        )}

        {/* Actions */}
        {rejecting ? (
          <div className="pt-4 border-t border-[#EEDFE3]/70 space-y-2.5">
            <p className="text-[11px] text-stone-500 font-semibold">
              Reason for dismissal
            </p>
            <div className="flex flex-wrap gap-1.5">
              {REJECT_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={reason===r}
                  onClick={() => setReason(r)}
                  className={cn(
                    "text-sm min-h-11 px-2.5 py-1 rounded-full border transition",
                    reason === r
                      ? "bg-[#800020] text-white border-[#800020]"
                      : "border-[#EEDFE3] text-stone-500 hover:border-stone-300 bg-white"
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            <Textarea
              rows={2}
              className="rounded-md resize-none text-sm"
              aria-label="Reason for dismissal"
              placeholder="Add details or write your own reason…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex gap-2">
              <PremiumButton
                variant="outline"
                size="sm"
                onClick={() => {
                  setRejecting(false);
                  setReason("");
                }}
              >
                Cancel
              </PremiumButton>
              <PremiumButton
                variant="danger"
                size="sm"
                disabled={!reason.trim()}
                onClick={() => {
                  onReject?.(reason.trim());
                  setRejecting(false);
                  setReason("");
                }}
              >
                <X className="w-3.5 h-3.5" /> Confirm Dismiss
              </PremiumButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-[#EEDFE3]/70">
            {isDraft && (
              <>
                <PremiumButton
                  variant="primary"
                  size="sm"
                  onClick={onApprove}
                  loading={saving}
                  className="bg-[#4A6B53] hover:bg-[#128037]"
                >
                  <Check className="w-3.5 h-3.5" /> Approve
                </PremiumButton>
                <PremiumButton
                  variant="outline"
                  size="sm"
                  onClick={() => setRejecting(true)}
                  disabled={saving}
                  className="text-stone-500"
                >
                  <X className="w-3.5 h-3.5" /> Reject
                </PremiumButton>
              </>
            )}

            <PremiumButton
              variant="primary"
              size="sm"
              onClick={onConvert}
              className="w-full sm:w-auto sm:ml-auto"
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Convert to Order
            </PremiumButton>


          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Concept Skeleton (premium shimmer)
// ============================================================

function ConceptSkeleton() {
  return (
    <div className="surface-premium rounded-xl border border-[#EEDFE3] elevate-sm overflow-hidden">
      {/* Header shimmer */}
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b border-[#EEDFE3]/70">
        <div className="space-y-2 flex-1">
          <div className="h-5 w-2/3 shimmer rounded-md" />
          <div className="h-3 w-20 shimmer rounded" />
        </div>
        <div className="h-7 w-20 shimmer rounded-full" />
      </div>
      <div className="p-5 space-y-4">
        {/* Image shimmer */}
        <div className="aspect-[4/5] max-w-[280px] mx-auto w-full shimmer rounded-lg" />
        {/* Specs shimmer */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-2 w-12 shimmer rounded" />
              <div className="h-3 w-16 shimmer rounded" />
            </div>
          ))}
        </div>
        {/* Why box shimmer */}
        <div className="h-16 shimmer rounded-md" />
        {/* Actions shimmer */}
        <div className="flex gap-2 pt-4 border-t border-[#EEDFE3]/70">
          <div className="h-8 w-20 shimmer rounded-md" />
          <div className="h-8 w-20 shimmer rounded-md" />
          <div className="h-8 w-32 shimmer rounded-md ml-auto" />
        </div>
      </div>
    </div>
  );
}
